import Link from 'next/link';

export default function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: '1.25rem' }}>
      <aside className="card" style={{ height: 'fit-content' }}>
        <div className="label" style={{ marginBottom: '0.5rem' }}>Admin</div>
        <nav style={{ display: 'grid', gap: '0.4rem' }}>
          <Link href="/admin">Dashboard</Link>
          <Link href="/admin/applications">Applications</Link>
          <Link href="/admin/members">Members</Link>
          <Link href="/admin/settings">Settings</Link>
        </nav>
      </aside>
      <section>{children}</section>
    </div>
  );
}
