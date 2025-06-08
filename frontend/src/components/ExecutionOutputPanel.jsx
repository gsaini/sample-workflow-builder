import React from 'react';

function ExecutionOutputPanel({ events, onClose }) {
  if (!events || events.length === 0) {
    return (
      <div style={{ padding: '10px', borderTop: '1px solid #ccc', marginTop: '20px', background: '#f9f9f9' }}>
        <h4>Workflow Execution Output</h4>
        <p>No execution events yet. Click "Execute Workflow" to start.</p>
        {onClose && <button onClick={onClose} style={{ marginTop: '10px'}}>Close Panel</button>}
      </div>
    );
  }

  return (
    <div style={{
      position: 'fixed', // Or absolute, depending on layout
      bottom: 0,
      left: 0,
      right: 0,
      maxHeight: '40vh', // Or a fixed height
      overflowY: 'auto',
      backgroundColor: '#222', // Dark background for log-like appearance
      color: '#eee',
      padding: '15px',
      borderTop: '2px solid #444',
      boxShadow: '0 -2px 10px rgba(0,0,0,0.2)',
      zIndex: 1001, // Ensure it's above other elements if fixed
      fontSize: '0.9em',
      fontFamily: 'monospace'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
        <h4 style={{ margin: 0, color: 'white' }}>Workflow Execution Output</h4>
        {onClose && (
          <button
            onClick={onClose}
            style={{
              background: '#555', color: 'white', border: 'none',
              padding: '5px 10px', borderRadius: '3px', cursor: 'pointer'
            }}
          >
            Close
          </button>
        )}
      </div>
      <div style={{ maxHeight: 'calc(40vh - 60px)', overflowY: 'auto' }}> {/* Adjust height based on title bar */}
        {events.map((event, index) => (
          <div key={index} style={{ marginBottom: '8px', paddingBottom: '5px', borderBottom: '1px dotted #555' }}>
            <strong style={{ color: event.type === 'execution_error' ? '#ff8080' :
                                     event.type === 'execution_success' ? '#80ff80' :
                                     event.type === 'step_output' ? '#87CEFA' : // LightSkyBlue for output
                                     '#f0f0f0' }}>
              [{new Date().toLocaleTimeString()}] {event.type.replace(/_/g, ' ').toUpperCase()}:
            </strong>
            <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', margin: '5px 0 0 10px', color: '#ccc' }}>
              {typeof event.payload === 'object' ? JSON.stringify(event.payload, null, 2) : event.payload.toString()}
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
}

export default ExecutionOutputPanel;
