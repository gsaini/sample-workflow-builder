import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';

function WorkflowsPage() {
  const [workflows, setWorkflows] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const fetchWorkflows = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/workflows');
      if (!response.ok) {
        throw new Error('Failed to fetch workflows');
      }
      const data = await response.json();
      setWorkflows(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkflows();
  }, []);

  const handleDelete = async (workflowId) => {
    if (window.confirm('Are you sure you want to delete this workflow?')) {
      try {
        const response = await fetch(`/api/workflows/${workflowId}`, { method: 'DELETE' });
        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.error || 'Failed to delete workflow');
        }
        // Refresh workflows list after deletion
        fetchWorkflows();
      } catch (err) {
        setError(err.message); // Display error to the user
        alert(`Error: ${err.message}`); // Or use a more sophisticated notification
      }
    }
  };

  if (isLoading) return <p>Loading workflows...</p>;
  if (error) return <p style={{ color: 'red' }}>Error: {error}</p>;

  return (
    <div>
      <h1>Workflows</h1>
      <Link to="/workflows/new">
        <button>Create New Workflow</button>
      </Link>
      {workflows.length === 0 ? (
        <p>No workflows found. Create one!</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {workflows.map((workflow) => (
            <li key={workflow.id} style={{ marginBottom: '10px', padding: '10px', border: '1px solid #ccc' }}>
              <h3 style={{ marginTop: 0 }}>
                <Link to={`/workflow/${workflow.id}`}>{workflow.name}</Link>
              </h3>
              {/* <p>{workflow.description || 'No description'}</p> */} {/* Uncomment if description is used */}
              <Link to={`/workflows/${workflow.id}/edit`}>
                <button style={{ marginRight: '5px' }}>Edit</button>
              </Link>
              <button onClick={() => handleDelete(workflow.id)} style={{ backgroundColor: 'red', color: 'white' }}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default WorkflowsPage;
