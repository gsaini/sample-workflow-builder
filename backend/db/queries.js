import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from './schema.js'; // Import all exports from schema.js
import { eq } from 'drizzle-orm';

// Charger backend/.env quel que soit le répertoire courant (node index.js,
// node backend/index.js, tests...), sans écraser les variables déjà définies
// par l'environnement (utile en Docker/Kubernetes).
dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '../.env'),
});

const connectionString = process.env.DB_URL ||
  `postgres://${process.env.DB_USER}:${process.env.DB_PASSWORD}@${process.env.DB_HOST}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME}`;

const client = postgres(connectionString);
const db = drizzle(client, { schema }); // Pass the schema to drizzle

// Workflow Queries
export async function createWorkflow(data) {
  try {
    const [newWorkflow] = await db.insert(schema.workflows).values(data).returning();
    return newWorkflow;
  } catch (error) {
    console.error('Error creating workflow:', error);
    throw error; // Re-throw to be handled by the caller
  }
}

export async function getWorkflows() {
  try {
    const allWorkflows = await db.select().from(schema.workflows);
    return allWorkflows;
  } catch (error) {
    console.error('Error getting workflows:', error);
    throw error;
  }
}

export async function getWorkflowById(id) {
  try {
    const [workflow] = await db.select().from(schema.workflows).where(eq(schema.workflows.id, id));
    if (!workflow) {
      return undefined;
    }
    const steps = await getStepsByWorkflowId(id);
    const connections = await getConnectionsByWorkflowId(id);
    return { ...workflow, steps, connections };
  } catch (error) {
    console.error(`Error getting workflow by id ${id}:`, error);
    throw error;
  }
}

export async function updateWorkflow(id, data) {
  try {
    const [updatedWorkflow] = await db.update(schema.workflows)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(schema.workflows.id, id))
      .returning();
    return updatedWorkflow; // Returns undefined if not found
  } catch (error) {
    console.error(`Error updating workflow ${id}:`, error);
    throw error;
  }
}

export async function deleteWorkflow(id) {
  try {
    const [deletedWorkflow] = await db.delete(schema.workflows)
      .where(eq(schema.workflows.id, id))
      .returning();
    return deletedWorkflow; // Returns undefined if not found
  } catch (error) {
    console.error(`Error deleting workflow ${id}:`, error);
    throw error;
  }
}

// Step Queries
export async function createStep(workflowId, data) {
  try {
    const [newStep] = await db.insert(schema.steps).values({ ...data, workflowId }).returning();
    return newStep;
  } catch (error) {
    console.error('Error creating step:', error);
    throw error;
  }
}

export async function getStepsByWorkflowId(workflowId) {
  try {
    const steps = await db.select().from(schema.steps).where(eq(schema.steps.workflowId, workflowId));
    return steps;
  } catch (error) {
    console.error(`Error getting steps for workflow ${workflowId}:`, error);
    throw error;
  }
}

export async function getStepById(stepId) {
  try {
    const [step] = await db.select().from(schema.steps).where(eq(schema.steps.id, stepId));
    return step;
  } catch (error) {
    console.error(`Error getting step by id ${stepId}:`, error);
    throw error;
  }
}

export async function updateStep(stepId, data) {
  try {
    const [updatedStep] = await db.update(schema.steps)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(schema.steps.id, stepId))
      .returning();
    return updatedStep;
  } catch (error) {
    console.error(`Error updating step ${stepId}:`, error);
    throw error;
  }
}

export async function deleteStep(stepId) {
  try {
    // Remember to also delete connections associated with this step, or handle it via CASCADE in DB
    const [deletedStep] = await db.delete(schema.steps)
      .where(eq(schema.steps.id, stepId))
      .returning();
    return deletedStep;
  } catch (error) {
    console.error(`Error deleting step ${stepId}:`, error);
    throw error;
  }
}

// Connection Queries
export async function createConnection(data) {
  try {
    const [newConnection] = await db.insert(schema.connections).values(data).returning();
    return newConnection;
  } catch (error) {
    console.error('Error creating connection:', error);
    throw error;
  }
}

export async function getConnectionsByWorkflowId(workflowId) {
  try {
    const connections = await db.select().from(schema.connections).where(eq(schema.connections.workflowId, workflowId));
    return connections;
  } catch (error) {
    console.error(`Error getting connections for workflow ${workflowId}:`, error);
    throw error;
  }
}

export async function deleteConnection(connectionId) {
  try {
    const [deletedConnection] = await db.delete(schema.connections)
      .where(eq(schema.connections.id, connectionId))
      .returning();
    return deletedConnection;
  } catch (error) {
    console.error(`Error deleting connection ${connectionId}:`, error);
    throw error;
  }
}

// Execution Queries
export async function createExecution(data) {
  try {
    // Ensure data includes workflowId and optionally input and status
    const [newExecution] = await db.insert(schema.executions).values(data).returning();
    return newExecution;
  } catch (error) {
    console.error('Error creating execution:', error);
    throw error;
  }
}

export async function updateExecution(executionId, data) {
  try {
    // Data can include status, output, startedAt, completedAt
    const updateData = { ...data };
    if (data.status && (data.status === 'completed' || data.status === 'failed') && !data.completedAt) {
      updateData.completedAt = new Date();
    }
    if (data.status && data.status === 'running' && !data.startedAt) {
      updateData.startedAt = new Date();
    }

    const [updatedExecutionRecord] = await db.update(schema.executions)
      .set(updateData)
      .where(eq(schema.executions.id, executionId))
      .returning();
    return updatedExecutionRecord;
  } catch (error) {
    console.error(`Error updating execution ${executionId}:`, error);
    throw error;
  }
}
