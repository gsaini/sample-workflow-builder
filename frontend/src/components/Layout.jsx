import React from 'react';
import { Link } from 'react-router-dom';

function Layout({ children }) {
  return (
    <div>
      <nav style={{ padding: '1rem', backgroundColor: '#f0f0f0', borderBottom: '1px solid #ccc' }}>
        <Link to="/workflows" style={{ marginRight: '1rem' }}>Workflows</Link>
        {/* Add other navigation links here if needed */}
      </nav>
      <main style={{ padding: '1rem' }}>
        {children}
      </main>
    </div>
  );
}

export default Layout;
