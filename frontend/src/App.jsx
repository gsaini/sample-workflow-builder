import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import WorkflowsPage from './pages/WorkflowsPage';
import WorkflowEditorPage from './pages/WorkflowEditorPage';
import WorkflowForm from './components/WorkflowForm'; // Import WorkflowForm

function App() {
  return (
    <Router>
      <Layout>
        <Routes>
          {/* Redirect base path to /workflows */}
          <Route path="/" element={<Navigate replace to="/workflows" />} />

          {/* Workflow List Page */}
          <Route path="/workflows" element={<WorkflowsPage />} />

          {/* Create New Workflow Page */}
          <Route path="/workflows/new" element={<WorkflowForm />} />

          {/* Edit Workflow Page */}
          <Route path="/workflows/:id/edit" element={<WorkflowForm />} />

          {/* Workflow Editor/Canvas Page (existing route) */}
          <Route path="/workflow/:id" element={<WorkflowEditorPage />} />

          {/* Add other routes here if needed */}
        </Routes>
      </Layout>
    </Router>
  );
}

export default App;
