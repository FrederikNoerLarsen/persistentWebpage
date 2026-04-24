import Link from 'next/link';
import { listApplications } from '@/lib/applications/service';

export default async function AdminApplications() {
  const apps = await listApplications();
  return (
    <>
      <h1>Applications</h1>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
            <th style={{ padding: '0.5rem' }}>When</th>
            <th style={{ padding: '0.5rem' }}>Character</th>
            <th style={{ padding: '0.5rem' }}>Class / Spec</th>
            <th style={{ padding: '0.5rem' }}>Role</th>
            <th style={{ padding: '0.5rem' }}>Status</th>
          </tr>
        </thead>
        <tbody>
          {apps.map((a) => (
            <tr key={a.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '0.5rem' }}>{a.submittedAt.toISOString().slice(0, 10)}</td>
              <td style={{ padding: '0.5rem' }}><Link href={`/admin/applications/${a.id}`}>{a.charName}</Link></td>
              <td style={{ padding: '0.5rem' }}>{a.class} / {a.spec}</td>
              <td style={{ padding: '0.5rem' }}>{a.role}</td>
              <td style={{ padding: '0.5rem' }}>{a.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
