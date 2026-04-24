import Link from 'next/link';
import Nav from './Nav';

export default function Header() {
  return (
    <header style={{ borderTop: '3px solid var(--accent)', borderBottom: '1px solid var(--border)', background: 'var(--bg)' }}>
      <div className="container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.9rem 1.25rem' }}>
        <Link href="/" style={{ color: 'var(--fg)', textDecoration: 'none' }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.5rem', letterSpacing: '0.15em' }}>PERSISTENT</div>
          <div className="label">HORDE · EU · CLASSIC+</div>
        </Link>
        <Nav />
      </div>
    </header>
  );
}
