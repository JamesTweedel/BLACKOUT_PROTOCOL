import { useLocation } from 'wouter';

export default function NotFound() {
  const [, setLocation] = useLocation();
  return (
    <div style={{ padding: 48, textAlign: 'center', color: '#f1f7fa', background: '#070b0e', minHeight: '100vh', fontFamily: 'sans-serif' }}>
      <h1>404 — Channel Not Found</h1>
      <button
        type="button"
        onClick={() => setLocation('/')}
        style={{ marginTop: 16, padding: '8px 16px', background: '#00cfe8', color: '#041017', border: 'none', borderRadius: 6, fontWeight: 700, cursor: 'pointer' }}
      >
        Return to Command
      </button>
    </div>
  );
}
