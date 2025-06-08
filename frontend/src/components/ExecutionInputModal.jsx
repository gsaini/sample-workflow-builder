import React, { useState } from 'react';

function ExecutionInputModal({ isOpen, onClose, onSubmit, workflowName }) {
  const [inputVariables, setInputVariables] = useState('{}'); // Store as JSON string
  const [error, setError] = useState('');

  const handleSubmit = () => {
    try {
      const parsedInputs = JSON.parse(inputVariables);
      setError('');
      onSubmit(parsedInputs);
    } catch (e) {
      setError('Invalid JSON input. Please provide a valid JSON object.');
    }
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex',
      alignItems: 'center', justifyContent: 'center', zIndex: 1000
    }}>
      <div style={{
        backgroundColor: 'white', padding: '20px', borderRadius: '8px',
        boxShadow: '0 4px 6px rgba(0,0,0,0.1)', width: '400px'
      }}>
        <h3>Execute Workflow: {workflowName || 'Workflow'}</h3>
        <p>Enter initial variables for the workflow (JSON format):</p>
        <textarea
          value={inputVariables}
          onChange={(e) => setInputVariables(e.target.value)}
          rows={5}
          style={{ width: '100%', marginBottom: '10px', fontFamily: 'monospace' }}
          placeholder='e.g., {"query": "What is the weather?", "user_id": 123}'
        />
        {error && <p style={{ color: 'red', fontSize: '0.9em' }}>{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ marginRight: '10px' }}>
            Cancel
          </button>
          <button onClick={handleSubmit} style={{ backgroundColor: '#4CAF50', color: 'white' }}>
            Execute
          </button>
        </div>
      </div>
    </div>
  );
}

export default ExecutionInputModal;
