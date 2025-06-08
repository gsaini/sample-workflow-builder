import React, { memo } from 'react';
import { Handle, Position } from '@xyflow/react';

const CustomNode = ({ data }) => {
  return (
    <div style={{
      padding: '10px',
      border: '1px solid #777',
      borderRadius: '5px',
      background: '#fff',
      minWidth: '150px'
    }}>
      <Handle type="target" position={Position.Top} id="a" />
      <div>
        <strong>{data.label || 'Step'}</strong>
      </div>
      {data.type && <div style={{ fontSize: '0.8em', color: '#555' }}>Type: {data.type}</div>}
      {/* More details can be rendered here based on data.config or other properties */}
      <Handle type="source" position={Position.Bottom} id="b" />
    </div>
  );
};

export default memo(CustomNode);
