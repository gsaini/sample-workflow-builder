import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

function WorkflowForm() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState(''); // Assuming you might want a description
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const { id } = useParams(); // For editing existing workflow

  const isEditing = Boolean(id);

  // Une réponse d'erreur n'est pas toujours du JSON (404 HTML de Vite,
  // proxy indisponible, etc.). On évite ainsi le "Unexpected end of JSON input".
  const getErrorMessage = async (response, fallback) => {
    const text = await response.text();
    try {
      const data = JSON.parse(text);
      return data.error || text || fallback;
    } catch {
      return text || fallback;
    }
  };

  useEffect(() => {
    if (isEditing) {
      setIsLoading(true);
      fetch(`/api/workflows/${id}`)
        .then(async res => {
          if (!res.ok) throw new Error(await getErrorMessage(res, 'Failed to fetch workflow details'));
          return res.json();
        })
        .then(data => {
          setName(data.name);
          // setDescription(data.description || ''); // Uncomment if you add description
          setIsLoading(false);
        })
        .catch(err => {
          setError(err.message);
          setIsLoading(false);
        });
    }
  }, [id, isEditing]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsLoading(true);
    setError(null);

    const workflowData = { name }; // Add description if using: { name, description }

    try {
      const url = isEditing ? `/api/workflows/${id}` : '/api/workflows';
      const method = isEditing ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method: method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(workflowData),
      });

      if (!response.ok) {
        throw new Error(await getErrorMessage(response, `Failed to ${isEditing ? 'update' : 'create'} workflow`));
      }

      navigate('/workflows'); // Redirect to workflows list after successful submission
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading && isEditing) return <p>Loading workflow details...</p>;

  return (
    <div>
      <h2>{isEditing ? 'Edit Workflow' : 'Create New Workflow'}</h2>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="name">Workflow Name:</label>
          <input
            type="text"
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        {/* Uncomment if you add description
        <div>
          <label htmlFor="description">Description:</label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        */}
        <button type="submit" disabled={isLoading}>
          {isLoading ? (isEditing ? 'Updating...' : 'Creating...') : (isEditing ? 'Update Workflow' : 'Create Workflow')}
        </button>
      </form>
    </div>
  );
}

export default WorkflowForm;
