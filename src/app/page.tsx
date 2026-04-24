import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="home-splash">
      <div className="home-splash__content">
        <h1 className="home-splash__title">Persistent</h1>
        <p className="home-splash__subtitle">Classic+ · Horde · EU</p>
        <nav className="home-splash__actions" aria-label="Primary">
          <Link href="/login" className="home-splash__btn">Sign in</Link>
          <Link href="/apply" className="home-splash__btn">Apply</Link>
          <Link href="/about" className="home-splash__btn">About</Link>
        </nav>
      </div>
    </div>
  );
}
