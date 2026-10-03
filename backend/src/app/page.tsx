export default function ApiHome() {
  return (
    <main style={{ maxWidth: 520, padding: 24, lineHeight: 1.6 }}>
      <h1 style={{ color: '#2c62a6', marginBottom: 8 }}>BookLife API</h1>
      <p>The backend is running.</p>
      <ul>
        <li>
          Health check:{' '}
          <a href="/api/health" style={{ color: '#234b80' }}>
            /api/health
          </a>
        </li>
        <li>The website runs separately from frontend/ (http://localhost:5174 in development).</li>
      </ul>
    </main>
  );
}
