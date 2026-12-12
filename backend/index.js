const dotenv = require('dotenv');

// Charger .env AVANT tout module qui lit process.env (notamment db/queries.js,
// qui construit la chaîne de connexion Postgres au moment de son import).
dotenv.config();

const express = require('express');
const client = require('prom-client');
const queries = require('./db/queries.js');
const { executeWorkflow } = require('./services/workflowExecutor.js');

const app = express();
const port = process.env.PORT || 3001;

app.use(express.json());

// ---------------------------------------------------------------------------
// Observabilité Prometheus.
// - métriques process/node par défaut (CPU, mémoire, event loop, GC...) ;
// - histogramme de la durée des requêtes HTTP, labellisé par route/statut.
// Impact volontairement minimal : un middleware et un endpoint exposé sur /metrics.
// ---------------------------------------------------------------------------
client.collectDefaultMetrics();

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Durée des requêtes HTTP en secondes',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
});

app.use((req, res, next) => {
  const done = httpRequestDuration.startTimer();
  res.on('finish', () => {
    // req.route est défini après routage : on évite ainsi les IDs dans les labels.
    const route = (req.route && req.route.path) || req.path;
    done({ method: req.method, route, status_code: String(res.statusCode) });
  });
  next();
});

app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', client.register.contentType);
    res.end(await client.register.metrics());
  } catch (error) {
    console.error('API Error generating metrics:', error);
    res.status(500).send('metrics error');
  }
});

app.get('/', (req, res) => {
  res.send('Workflow Builder Backend');
});

// Sonde de santé légère (sans accès à la base) pour Docker et Kubernetes.
// On ne teste volontairement pas Postgres ici : la readiness Kubernetes gère
// la dépendance DB séparément, et une liveness ne doit pas redémarrer le pod
// à cause d'une base momentanément indisponible.
app.get('/healthz', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Workflows API
app.post('/api/workflows', async (req, res) => {
  try {
    const newWorkflow = await queries.createWorkflow(req.body);
    res.status(201).json(newWorkflow);
  } catch (error) {
    console.error('API Error creating workflow:', error);
    res.status(500).json({ error: 'Failed to create workflow' });
  }
});

app.get('/api/workflows', async (req, res) => {
  try {
    const allWorkflows = await queries.getWorkflows();
    res.json(allWorkflows);
  } catch (error) {
    console.error('API Error getting workflows:', error);
    res.status(500).json({ error: 'Failed to retrieve workflows' });
  }
});

app.get('/api/workflows/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid workflow ID' });
    }
    const workflow = await queries.getWorkflowById(id);
    if (workflow) {
      res.json(workflow);
    } else {
      res.status(404).json({ error: 'Workflow not found' });
    }
  } catch (error) {
    console.error(`API Error getting workflow ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to retrieve workflow' });
  }
});

app.put('/api/workflows/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid workflow ID' });
    }
    const updatedWorkflow = await queries.updateWorkflow(id, req.body);
    if (updatedWorkflow) {
      res.json(updatedWorkflow);
    } else {
      res.status(404).json({ error: 'Workflow not found' });
    }
  } catch (error) {
    console.error(`API Error updating workflow ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to update workflow' });
  }
});

app.delete('/api/workflows/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid workflow ID' });
    }
    const deletedWorkflow = await queries.deleteWorkflow(id);
    if (deletedWorkflow) {
      res.status(204).send();
    } else {
      res.status(404).json({ error: 'Workflow not found' });
    }
  } catch (error) {
    console.error(`API Error deleting workflow ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to delete workflow' });
  }
});

// Steps API
app.post('/api/workflows/:workflowId/steps', async (req, res) => {
  try {
    const workflowId = parseInt(req.params.workflowId);
    if (isNaN(workflowId)) {
      return res.status(400).json({ error: 'Invalid workflow ID' });
    }
    // TODO: Validate that workflowId exists before creating step
    const newStep = await queries.createStep(workflowId, req.body);
    res.status(201).json(newStep);
  } catch (error) {
    console.error('API Error creating step:', error);
    res.status(500).json({ error: 'Failed to create step' });
  }
});

app.get('/api/workflows/:workflowId/steps', async (req, res) => {
  try {
    const workflowId = parseInt(req.params.workflowId);
    if (isNaN(workflowId)) {
      return res.status(400).json({ error: 'Invalid workflow ID' });
    }
    const steps = await queries.getStepsByWorkflowId(workflowId);
    res.json(steps);
  } catch (error) {
    console.error(`API Error getting steps for workflow ${req.params.workflowId}:`, error);
    res.status(500).json({ error: 'Failed to retrieve steps' });
  }
});

app.put('/api/steps/:stepId', async (req, res) => {
  try {
    const stepId = parseInt(req.params.stepId);
    if (isNaN(stepId)) {
      return res.status(400).json({ error: 'Invalid step ID' });
    }
    const updatedStep = await queries.updateStep(stepId, req.body);
    if (updatedStep) {
      res.json(updatedStep);
    } else {
      res.status(404).json({ error: 'Step not found' });
    }
  } catch (error) {
    console.error(`API Error updating step ${req.params.stepId}:`, error);
    res.status(500).json({ error: 'Failed to update step' });
  }
});

app.delete('/api/steps/:stepId', async (req, res) => {
  try {
    const stepId = parseInt(req.params.stepId);
    if (isNaN(stepId)) {
      return res.status(400).json({ error: 'Invalid step ID' });
    }
    // Consider implications: deleting a step should also delete related connections.
    // This can be handled here or at the database level (e.g., CASCADE delete).
    // For now, we assume connections might need separate or cascaded deletion.
    const deletedStep = await queries.deleteStep(stepId);
    if (deletedStep) {
      // Also delete connections associated with this step
      // This is a simple example; more robust logic might be needed
      // For example, finding connections where sourceStepId or targetStepId is stepId
      // And then calling deleteConnection for each.
      // This is not implemented here for brevity but is an important consideration.
      res.status(204).send();
    } else {
      res.status(404).json({ error: 'Step not found' });
    }
  } catch (error) {
    console.error(`API Error deleting step ${req.params.stepId}:`, error);
    res.status(500).json({ error: 'Failed to delete step' });
  }
});

// Connections API
app.post('/api/workflows/:workflowId/connections', async (req, res) => {
  try {
    const workflowId = parseInt(req.params.workflowId);
    if (isNaN(workflowId)) {
      return res.status(400).json({ error: 'Invalid workflow ID' });
    }
    // TODO: Validate that workflowId exists and source/target steps exist and belong to this workflow
    const connectionData = { ...req.body, workflowId };
    const newConnection = await queries.createConnection(connectionData);
    res.status(201).json(newConnection);
  } catch (error) {
    console.error('API Error creating connection:', error);
    res.status(500).json({ error: 'Failed to create connection' });
  }
});

app.get('/api/workflows/:workflowId/connections', async (req, res) => {
  try {
    const workflowId = parseInt(req.params.workflowId);
    if (isNaN(workflowId)) {
      return res.status(400).json({ error: 'Invalid workflow ID' });
    }
    const connections = await queries.getConnectionsByWorkflowId(workflowId);
    res.json(connections);
  } catch (error) {
    console.error(`API Error getting connections for workflow ${req.params.workflowId}:`, error);
    res.status(500).json({ error: 'Failed to retrieve connections' });
  }
});

app.delete('/api/connections/:connectionId', async (req, res) => {
  try {
    const connectionId = parseInt(req.params.connectionId);
    if (isNaN(connectionId)) {
      return res.status(400).json({ error: 'Invalid connection ID' });
    }
    const deletedConnection = await queries.deleteConnection(connectionId);
    if (deletedConnection) {
      res.status(204).send();
    } else {
      res.status(404).json({ error: 'Connection not found' });
    }
  } catch (error) {
    console.error(`API Error deleting connection ${req.params.connectionId}:`, error);
    res.status(500).json({ error: 'Failed to delete connection' });
  }
});

// Workflow Execution API
app.post('/api/workflows/:workflowId/execute', async (req, res) => {
  const workflowId = parseInt(req.params.workflowId);
  const inputs = req.body;

  if (isNaN(workflowId)) {
    return res.status(400).json({ error: 'Invalid workflow ID' });
  }

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders(); // Flush headers to establish SSE connection

  // Pass 'res' to the executor so it can stream SSE events
  // No await here, as executeWorkflow will handle the response stream.
  executeWorkflow(workflowId, inputs, res)
    .catch(err => {
      // This catch is for errors *before* executeWorkflow starts streaming
      // or if executeWorkflow itself throws synchronously before handling res.end()
      console.error(`Initial error before starting execution stream for workflow ${workflowId}:`, err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to start workflow execution stream' });
      } else if (!res.writableEnded) {
        // If headers were sent, try to send an error event if possible
        res.write(`data: ${JSON.stringify({ type: 'execution_error', payload: { error: err.message || 'Critical error before stream end.' } })}\n\n`);
        res.end();
      }
    });

  // Keep the connection open for SSE, res.end() will be called by executeWorkflow
  req.on('close', () => {
    console.log(`Client closed SSE connection for workflow ${workflowId} execution.`);
    // Perform any cleanup if necessary, though executeWorkflow should handle its own cleanup.
    // If executeWorkflow is still running and writing to res, it might get an error.
    // Consider a more robust way to signal the executor if the client disconnects.
  });
});


// On n'écoute que si le fichier est exécuté directement (node index.js).
// Export de l'app pour les tests unitaires : le test démarre un serveur
// éphémère sans effet de bord sur le port applicatif.
if (require.main === module) {
  app.listen(port, () => {
    console.log(`Server listening at http://localhost:${port}`);
  });
}

module.exports = app;
