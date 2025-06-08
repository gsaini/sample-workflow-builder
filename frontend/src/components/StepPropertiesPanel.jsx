import React, { useState, useEffect } from 'react';

function StepPropertiesPanel({ selectedNode, onSave, onClose }) {
  const [name, setName] = useState('');
  const [type, setType] = useState(''); // Example: LLM, Tool, Data_Loader
  const [config, setConfig] = useState({}); // Store other config as JSON for now
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (selectedNode && selectedNode.data) {
      setName(selectedNode.data.label || '');
      setType(selectedNode.data.type || ''); // Assuming 'type' is part of node data
      setConfig(selectedNode.data.config || {});
    } else {
      // Clear form if no node is selected or node has no data
      setName('');
      setType('');
      setConfig({});
    }
  }, [selectedNode]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!selectedNode) return;

    setIsLoading(true);
    setError(null);

    const updatedStepData = {
      // workflowId is not directly needed here, it's part of the step already
      type: type, // The type of the step
      config: config, // Step-specific configuration
      // positionX, positionY are managed by ReactFlow, updated via onNodesChange
      // We only update data that's edited in this panel
      // The label in ReactFlow node data should be updated too
    };

    // The actual name/label for display is part of the node's data.label
    // The 'name' field in the database might be different or the same as label
    // For now, let's assume data.label is the primary display name
    const nodeDataToUpdate = {
        label: name, // This will be the 'name' field in the form
        type: type,
        config: config,
    }

    try {
      // The onSave function will be responsible for making the API call
      // and updating the ReactFlow nodes state
      await onSave(selectedNode.id, nodeDataToUpdate);
      // Optionally, close panel on successful save
      // if (onClose) onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfigChange = (e) => {
    const { name, value } = e.target;
    try {
        // Attempt to parse if it's a JSON field, otherwise store as string
        const parsedValue = name === "config" ? JSON.parse(value) : value;
        setConfig(prev => ({...prev, [name]: parsedValue}));
    } catch (jsonError) {
        // If JSON.parse fails, it's likely not a valid JSON string in textarea
        // We can either show an error or just store the raw string
        setConfig(prev => ({...prev, [name]: value}));
        // Optionally set a specific error for JSON format
        // setError("Invalid JSON format in config textarea.");
    }
  };


  if (!selectedNode) {
    return (
      <div style={{ padding: '10px', borderLeft: '1px solid #ccc', height: '100%' }}>
        <p>Select a step to view/edit its properties.</p>
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', borderLeft: '1px solid #ccc', background: '#f9f9f9' }}>
      <h4>Edit Step: {selectedNode.data.label || selectedNode.id}</h4>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="stepName">Name:</label>
          <input
            id="stepName"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ width: '100%', marginBottom: '10px' }}
          />
        </div>
        <div>
          <label htmlFor="stepType">Type:</label>
          <input
            id="stepType"
            type="text"
            value={type}
            onChange={(e) => setType(e.target.value)}
            placeholder="e.g., LLM, Tool, Data Loader"
            style={{ width: '100%', marginBottom: '10px' }}
          />
        </div>
        <div>
          <label htmlFor="stepConfig">Config (JSON):</label>
          <textarea
            id="stepConfig"
            name="config" // Make sure name matches for handleConfigChange
            value={typeof config === 'string' ? config : JSON.stringify(config, null, 2)}
            onChange={handleConfigChange}
            rows={5}
            style={{ width: '100%', marginBottom: '10px', fontFamily: 'monospace' }}
          />
        </div>
        <button type="submit" disabled={isLoading} style={{ marginRight: '10px' }}>
          {isLoading ? 'Saving...' : 'Save Properties'}
        </button>
        {onClose && <button type="button" onClick={onClose}>Close</button>}
      </form>
    </div>
  );
}

export default StepPropertiesPanel;
