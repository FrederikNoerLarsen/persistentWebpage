export default function Footer() {
  return (
    <footer style={{ borderTop: '1px solid var(--border)', padding: '1rem 0', color: 'var(--fg-muted)', fontSize: '0.85rem' }}>
      <div className="container" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Persistent — a World of Warcraft Classic+ guild</span>
        <span>Horde · EU</span>
      </div>
    </footer>
  );
}
