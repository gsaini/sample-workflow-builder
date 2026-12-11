import { pgTable, serial, integer, text, varchar, timestamp, jsonb } from 'drizzle-orm/pg-core';

export const workflows = pgTable('workflows', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 256 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const steps = pgTable('steps', {
  id: serial('id').primaryKey(),
  workflowId: serial('workflow_id').references(() => workflows.id).notNull(),
  name: varchar('name', { length: 256 }).default('Unnamed Step').notNull(), // Added name for the step
  type: varchar('type', { length: 256 }).notNull(), // e.g., 'llm', 'data_loader', 'output_parser'
  config: jsonb('config').default('{}').notNull(), // Store step-specific configuration
  positionX: integer('position_x').default(0).notNull(),
  positionY: integer('position_y').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const connections = pgTable('connections', {
  id: serial('id').primaryKey(),
  workflowId: serial('workflow_id').references(() => workflows.id).notNull(),
  sourceStepId: serial('source_step_id').references(() => steps.id).notNull(),
  targetStepId: serial('target_step_id').references(() => steps.id).notNull(),
  // sourceHandle and targetHandle might be needed if nodes have multiple input/output handles
  sourceHandle: varchar('source_handle', {length: 256}),
  targetHandle: varchar('target_handle', {length: 256}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const executions = pgTable('executions', {
  id: serial('id').primaryKey(),
  workflowId: serial('workflow_id').references(() => workflows.id).notNull(),
  status: varchar('status', { length: 256 }).default('pending').notNull(), // e.g., 'pending', 'running', 'completed', 'failed'
  input: jsonb('input').default('{}'),
  output: jsonb('output').default('{}'),
  startedAt: timestamp('started_at'),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
