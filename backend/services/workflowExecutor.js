import { StateGraph, END } from '@langchain/langgraph';
import { getWorkflowById, createExecution, updateExecution } from '../db/queries.js'; // Assuming these will be created/updated

// Helper to send SSE events
const sendSseEvent = (res, type, payload) => {
  res.write(`data: ${JSON.stringify({ type, payload })}\n\n`);
};

// Main function to execute a workflow
export async function executeWorkflow(workflowId, inputs, res) {
  let executionId;
  try {
    // 1. Record execution attempt
    const initialExecution = await createExecution({ workflowId, status: 'pending', input: inputs });
    executionId = initialExecution.id;
    sendSseEvent(res, 'execution_start', { executionId, workflowId, inputs });

    // 2. Fetch workflow details
    sendSseEvent(res, 'status_update', { message: 'Fetching workflow details...' });
    const workflow = await getWorkflowById(workflowId);
    if (!workflow || !workflow.steps || !workflow.connections) {
      throw new Error(`Workflow ${workflowId} not found or is malformed.`);
    }
    sendSseEvent(res, 'status_update', { message: 'Workflow details fetched.' });

    // 3. Construct LangGraph graph
    sendSseEvent(res, 'status_update', { message: 'Constructing execution graph...' });
    const graph = new StateGraph({
      // Define the state schema for the graph if necessary.
      // For now, assuming inputs are passed around and modified.
      // Example: channels: { input: { value: (x, y) => x ?? y, default: () => ({}) } }
      // This would require a more complex state management strategy.
      // For simplicity, we'll pass the full state to each node.
    });

    // Add nodes to the graph
    // Node execution logic will be very basic for now
    for (const step of workflow.steps) {
      graph.addNode(step.id.toString(), async (state) => {
        sendSseEvent(res, 'step_start', { stepId: step.id, name: step.name, input: state });
        // Simulate step execution based on type
        let output = `Output from ${step.name || 'Unnamed Step'} (ID: ${step.id})`;
        // TODO: Implement actual logic based on step.type and step.config
        // e.g., if (step.type === 'llm') { ... call LLM ... }
        await new Promise(resolve => setTimeout(resolve, 500)); // Simulate async work

        sendSseEvent(res, 'step_output', { stepId: step.id, name: step.name, output });
        // Nodes should return an object representing the partial state to update.
        // If the state is just a bag of values, return { [step.id_output_key]: output }
        // For now, let's assume each step adds its output to the state using its name or ID as a key.
        return { [step.name || `step_${step.id}`]: output };
      });
    }

    // Define entry point: find the first node(s) (those with no incoming connections from other steps)
    const stepIds = new Set(workflow.steps.map(s => s.id.toString()));
    const targetStepIds = new Set(workflow.connections.map(c => c.targetStepId.toString()));
    const entryNodes = workflow.steps.filter(s => !targetStepIds.has(s.id.toString()));

    if (entryNodes.length === 0 && workflow.steps.length > 0) {
        // This could be a circular graph or a single node graph.
        // If single node, that's the entry. Otherwise, it's an issue or needs specific start node.
        if (workflow.steps.length === 1) {
            graph.setEntryPoint(workflow.steps[0].id.toString());
        } else {
            // For simplicity, picking the first node if no clear entry point.
            // A more robust solution would require explicit start nodes or better graph validation.
            sendSseEvent(res, 'warning', { message: 'No clear entry node found. Using first defined step as entry. This might be incorrect.' });
            if (workflow.steps[0]) {
                 graph.setEntryPoint(workflow.steps[0].id.toString());
            } else {
                 throw new Error("No steps in workflow to set as entry point.");
            }
        }
    } else if (entryNodes.length > 1) {
        // TODO: Handle multiple entry points if the graph structure supports parallel starts.
        // For now, using the first identified entry node.
        sendSseEvent(res, 'warning', { message: `Multiple entry nodes found. Using ${entryNodes[0].name} as entry. Parallel starts not yet fully supported.` });
        graph.setEntryPoint(entryNodes[0].id.toString());
    } else if (entryNodes.length === 1) {
        graph.setEntryPoint(entryNodes[0].id.toString());
    } else {
        // No steps at all
         throw new Error("No steps in workflow to set as entry point.");
    }


    // Add edges to the graph
    for (const conn of workflow.connections) {
      graph.addEdge(conn.sourceStepId.toString(), conn.targetStepId.toString());
    }

    // Define finish point(s): find nodes with no outgoing connections
    const sourceStepIds = new Set(workflow.connections.map(c => c.sourceStepId.toString()));
    const finishNodes = workflow.steps.filter(s => !sourceStepIds.has(s.id.toString()));

    for (const node of finishNodes) {
        graph.addConditionalEdges(
            node.id.toString(),
            () => END, // Always end after a finish node for now
            {}
        );
    }
    // If there are no explicit finish nodes (e.g. single node graph, or circular)
    // and no edges were added to END, this might be an issue.
    // LangGraph requires at least one path to END.
    // If no edges defined and only one node, make it go to END.
    if (workflow.steps.length === 1 && workflow.connections.length === 0) {
        graph.addConditionalEdges(workflow.steps[0].id.toString(), () => END, {});
    }


    sendSseEvent(res, 'status_update', { message: 'Execution graph constructed. Compiling...' });
    const app = graph.compile();
    sendSseEvent(res, 'status_update', { message: 'Graph compiled. Starting execution...' });

    // 4. Execute the graph
    // The 'inputs' here should match the expected input schema of the graph if one was defined.
    const finalState = await app.invoke(inputs);
    sendSseEvent(res, 'execution_success', { results: finalState });

    // 5. Update execution record with success
    await updateExecution(executionId, { status: 'completed', output: finalState, completedAt: new Date() });

  } catch (error) {
    console.error(`Error executing workflow ${workflowId}:`, error);
    sendSseEvent(res, 'execution_error', { error: error.message, details: error.stack });
    if (executionId) {
      await updateExecution(executionId, { status: 'failed', output: { error: error.message }, completedAt: new Date() });
    }
  } finally {
    sendSseEvent(res, 'sse_close', { message: 'Closing SSE connection.' });
    res.end(); // Close the SSE connection
  }
}
