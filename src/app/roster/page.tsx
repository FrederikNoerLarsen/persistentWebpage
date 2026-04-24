import { listActiveCharacters } from '@/lib/characters/service';

export default async function RosterPage() {
  const chars = await listActiveCharacters();
  return (
    <>
      <h1>Roster</h1>
      <p>Active characters on Persistent's roster.</p>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
            <th style={{ padding: '0.5rem' }}>Name</th>
            <th style={{ padding: '0.5rem' }}>Class</th>
            <th style={{ padding: '0.5rem' }}>Spec</th>
            <th style={{ padding: '0.5rem' }}>Role</th>
            <th style={{ padding: '0.5rem' }}>Main</th>
          </tr>
        </thead>
        <tbody>
          {chars.map((c) => (
            <tr key={c.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '0.5rem' }}>{c.name}</td>
              <td style={{ padding: '0.5rem' }}>{c.class}</td>
              <td style={{ padding: '0.5rem' }}>{c.spec}</td>
              <td style={{ padding: '0.5rem' }}>{c.role}</td>
              <td style={{ padding: '0.5rem' }}>{c.isMain ? '✔' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
