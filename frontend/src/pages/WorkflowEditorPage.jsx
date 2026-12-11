import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import {
  ReactFlow,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  addEdge,
  ReactFlowProvider,
  MarkerType,
  useReactFlow, // For accessing ReactFlow instance if needed for fitView etc.
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import CustomNode from '../components/CustomNode';
import StepPropertiesPanel from '../components/StepPropertiesPanel';
import ExecutionInputModal from '../components/ExecutionInputModal'; // New component
import ExecutionOutputPanel from '../components/ExecutionOutputPanel'; // New component

const nodeTypes = {
  custom: CustomNode, // Register custom node type
  input: CustomNode, // Can use CustomNode for different types or create specific ones
  output: CustomNode,
  default: CustomNode,
};

const initialNodes = []; // Start with empty, fetch from backend
const initialEdges = []; // Start with empty, fetch from backend

function WorkflowEditorPage() {
  const { id: workflowId } = useParams();
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [selectedNode, setSelectedNode] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [rfInstance, setRfInstance] = useState(null); // To store ReactFlow instance
  const [workflowName, setWorkflowName] = useState(''); // To display in modal

  // Execution related state
  const [isInputModalOpen, setIsInputModalOpen] = useState(false);
  const [executionEvents, setExecutionEvents] = useState([]);
  const [isOutputPanelOpen, setIsOutputPanelOpen] = useState(false);
  // const [eventSource, setEventSource] = useState(null); // Not using EventSource object due to POST requirement

  // Fetch workflow data (including name)
  const fetchWorkflowData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/workflows/${workflowId}`);
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || `Failed to fetch workflow ${workflowId}`);
      }
      const data = await response.json();
      setWorkflowName(data.name || `Workflow ${workflowId}`); // Set workflow name

      const fetchedNodes = (data.steps || []).map(step => ({
        id: step.id.toString(),
        type: step.type || 'custom',
        data: {
            label: step.name || `Step ${step.id}`,
            type: step.type,
            config: step.config
        },
        position: { x: step.positionX || 0, y: step.positionY || 0 },
      }));

      const fetchedEdges = (data.connections || []).map(conn => ({
        id: conn.id.toString(),
        source: conn.sourceStepId.toString(),
        target: conn.targetStepId.toString(),
        sourceHandle: conn.sourceHandle || 'b',
        targetHandle: conn.targetHandle || 'a',
        markerEnd: { type: MarkerType.ArrowClosed },
      }));

      setNodes(fetchedNodes);
      setEdges(fetchedEdges);
    } catch (err) {
      setError(err.message);
      setNodes([]);
      setEdges([]);
    } finally {
      setIsLoading(false);
    }
  }, [workflowId, setNodes, setEdges, setWorkflowName]);

  useEffect(() => {
    fetchWorkflowData();
  }, [fetchWorkflowData]);

  // NOTE: No global EventSource object to clean up here as we are using fetch streaming.
  // The stream reader is cancelled or finishes within handleStartExecution.
  // useEffect(() => {
  //   return () => {
  //     if (eventSource) { // eventSource state variable removed
  //       eventSource.close();
  //       console.log("EventSource closed on component unmount/change.");
  //     }
  //   };
  // }, [eventSource]); // eventSource state variable removed

  const onNodeClick = useCallback((event, node) => {
    setSelectedNode(node);
  }, []);

  const onPaneClick = useCallback(() => {
    setSelectedNode(null);
  }, []);

  const addNodeToBackend = async (nodeData) => {
    try {
      const response = await fetch(`/api/workflows/${workflowId}/steps`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: nodeData.type || 'default',
          name: nodeData.data.label,
          config: nodeData.data.config || {},
          positionX: nodeData.position.x,
          positionY: nodeData.position.y,
        }),
      });
      if (!response.ok) throw new Error('Failed to create step');
      fetchWorkflowData();
    } catch (err) {
      console.error("Error adding node:", err);
      setError(err.message);
    }
  };

  const onNodesDelete = useCallback(
    async (deletedNodes) => {
      for (const node of deletedNodes) {
        try {
          const response = await fetch(`/api/steps/${node.id}`, { method: 'DELETE' });
          if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error || `Failed to delete step ${node.id}`);
          }
        } catch (err) {
          console.error(`Error deleting node ${node.id}:`, err);
          setError(`Failed to delete node ${node.id}: ${err.message}. Refreshing data.`);
          fetchWorkflowData();
          break;
        }
      }
    },
    [fetchWorkflowData]
  );

  const onConnect = useCallback(
    async (params) => {
      try {
        const response = await fetch(`/api/workflows/${workflowId}/connections`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceStepId: parseInt(params.source),
            targetStepId: parseInt(params.target),
            sourceHandle: params.sourceHandle,
            targetHandle: params.targetHandle,
          }),
        });
        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error || 'Failed to create connection');
        }
        const newConnection = await response.json();
        setEdges((eds) => addEdge({ ...params, id: newConnection.id.toString(), markerEnd: { type: MarkerType.ArrowClosed } }, eds));
      } catch (err) {
        console.error("Error creating connection:", err);
        setError(err.message);
      }
    },
    [workflowId, setEdges]
  );

   const onEdgesDelete = useCallback(
    async (deletedEdges) => {
      for (const edge of deletedEdges) {
        try {
          const response = await fetch(`/api/connections/${edge.id}`, { method: 'DELETE' });
          if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error || `Failed to delete connection ${edge.id}`);
          }
        } catch (err) {
          console.error(`Error deleting edge ${edge.id}:`, err);
          setError(`Failed to delete connection ${edge.id}: ${err.message}. Refreshing data.`);
          fetchWorkflowData();
          break;
        }
      }
    },
    [fetchWorkflowData]
  );

  const handleSaveStepProperties = async (nodeId, newData) => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/steps/${nodeId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: newData.label,
            type: newData.type,
            config: newData.config
        }),
      });
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Failed to update step properties');
      }
      setNodes((nds) =>
        nds.map((node) =>
          node.id === nodeId
            ? { ...node, data: { ...node.data, ...newData } }
            : node
        )
      );
      setSelectedNode(prev => prev ? {...prev, data: {...prev.data, ...newData}} : null);
    } catch (err) {
      console.error(`Error updating step ${nodeId}:`, err);
      setError(err.message);
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const handleNodeDragStop = useCallback(async (event, node) => {
    try {
      await fetch(`/api/steps/${node.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            positionX: Math.round(node.position.x),
            positionY: Math.round(node.position.y)
        }),
      });
    } catch (err) {
      console.error(`Error updating node position ${node.id}:`, err);
      setError(`Failed to save position for node ${node.id}. It might revert on refresh.`);
    }
  }, []);

  const handleStartExecution = useCallback(async (inputs) => {
    setIsInputModalOpen(false);
    setIsOutputPanelOpen(true);
    setExecutionEvents([{ type: 'info', payload: 'Initializing execution...' }]);

    // **Revised approach for SSE with POST:**
    // 1. POST to /api/workflows/:workflowId/execute with inputs. This request's response *is* the SSE stream.
    setExecutionEvents(prev => [...prev, { type: 'info', payload: 'Requesting execution and SSE stream...' }]);

    try {
      const response = await fetch(`/api/workflows/${workflowId}/execute`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream' // Important to tell the server we expect a stream
        },
        body: JSON.stringify(inputs),
      });

      if (!response.ok || !response.body) {
        const errorPayload = await response.text();
        // Try to parse errorPayload if it's JSON from backend's error response
        try {
            const parsedError = JSON.parse(errorPayload);
            throw new Error(parsedError.error || `Failed to start execution: ${response.status}`);
        } catch (e) {
            throw new Error(`Failed to start execution: ${response.status} ${errorPayload}`);
        }
      }

      setExecutionEvents(prev => [...prev, { type: 'info', payload: 'SSE connection established. Waiting for events...' }]);

      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();

      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          setExecutionEvents(prev => [...prev, { type: 'info', payload: 'Stream finished.' }]);
          break;
        }

        const eventLines = value.split('\n\n').filter(line => line.trim() !== '');
        for (const eventLine of eventLines) {
          if (eventLine.startsWith('data: ')) {
            try {
              const jsonData = eventLine.substring(6);
              const event = JSON.parse(jsonData);
              setExecutionEvents(prev => [...prev, event]);
              if (event.type === 'sse_close' || event.type === 'execution_error' || event.type === 'execution_success') {
                reader.cancel();
                return;
              }
            } catch (e) {
              console.error('Failed to parse SSE event:', jsonData, e);
              setExecutionEvents(prev => [...prev, { type: 'error_parsing_event', payload: jsonData }]);
            }
          }
        }
      }
    } catch (err) {
      console.error('SSE Error:', err);
      setExecutionEvents(prev => [...prev, { type: 'critical_error', payload: err.message }]);
    }
  }, [workflowId]);


  if (isLoading && nodes.length === 0) return <p>Loading workflow editor...</p>;
  if (error) return <p style={{ color: 'red' }}>Error: {error}. Please try refreshing the page.</p>;

  return (
    <div style={{ display: 'flex', height: 'calc(100vh - 64px)' }}>
      <div style={{ flexGrow: 1, height: '100%' }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={onNodeClick}
          onPaneClick={onPaneClick}
          onNodesDelete={onNodesDelete}
          onEdgesDelete={onEdgesDelete}
          onNodeDragStop={handleNodeDragStop}
          nodeTypes={nodeTypes}
          fitView
          onInit={setRfInstance}
        >
          <Controls />
          <Background />
        </ReactFlow>
      </div>
      {selectedNode && (
        <div style={{ width: '300px', borderLeft: '1px solid #ccc', background: '#f9f9f9' }}>
          <StepPropertiesPanel
            selectedNode={selectedNode}
            onSave={handleSaveStepProperties}
            onClose={() => setSelectedNode(null)}
          />
        </div>
      )}
      <button
        onClick={() => {
            const newNode = {
                id: `temp-${Math.random().toString(36).substr(2, 9)}`,
                type: 'custom',
                data: { label: 'New Step', type: 'default', config: {} },
                position: { x: Math.random() * 200, y: Math.random() * 200 }
            };
            setNodes(nds => nds.concat(newNode));
            addNodeToBackend(newNode);
        }}
        style={{ position: 'absolute', top: '80px', left: '20px', zIndex: 4 }}
      >
        Add New Step
      </button>

      <button
        onClick={() => setIsInputModalOpen(true)}
        style={{ position: 'absolute', top: '120px', left: '20px', zIndex: 4, padding: '8px 15px', background: 'green', color: 'white' }}
      >
        Execute Workflow
      </button>

      <ExecutionInputModal
        isOpen={isInputModalOpen}
        onClose={() => setIsInputModalOpen(false)}
        onSubmit={handleStartExecution}
        workflowName={workflowName}
      />

      {isOutputPanelOpen && (
         <ExecutionOutputPanel
            events={executionEvents}
            onClose={() => setIsOutputPanelOpen(false)} // Allow closing the panel
         />
      )}
    </div>
  );
}

export default function WorkflowEditorPageWrapper() {
  return (
    <ReactFlowProvider>
      <WorkflowEditorPage />
    </ReactFlowProvider>
  );
}
