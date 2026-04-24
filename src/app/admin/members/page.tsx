import { listAllCharacters } from '@/lib/characters/service';
import { createCharacterAction, deactivateAction } from './actions';
import { Input } from '@/components/ui/Input';

export default async function AdminMembers() {
  const chars = await listAllCharacters();
  return (
    <>
      <h1>Members</h1>
      <section className="card" style={{ marginBottom: '1rem' }}>
        <div className="label">Create character</div>
        <form action={createCharacterAction} style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr) auto', gap: '0.5rem', marginTop: '0.5rem' }}>
          <Input name="name" placeholder="Name" required />
          <Input name="className" placeholder="Class" required />
          <Input name="spec" placeholder="Spec" required />
          <select name="role" defaultValue="dps" style={{ background: 'var(--bg-elev)', color: 'var(--fg)', border: '1px solid var(--border)', padding: '0.55rem 0.75rem', borderRadius: 'var(--radius)' }}>
            <option value="tank">Tank</option><option value="healer">Healer</option><option value="dps">DPS</option>
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}><input type="checkbox" name="isMain" /> Main</label>
          <button className="btn" type="submit">Add</button>
        </form>
      </section>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
            <th style={{ padding: '0.5rem' }}>Name</th>
            <th style={{ padding: '0.5rem' }}>Class</th>
            <th style={{ padding: '0.5rem' }}>Spec</th>
            <th style={{ padding: '0.5rem' }}>Role</th>
            <th style={{ padding: '0.5rem' }}>Main</th>
            <th style={{ padding: '0.5rem' }}>Active</th>
            <th></th>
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
              <td style={{ padding: '0.5rem' }}>{c.active ? '✔' : ''}</td>
              <td style={{ padding: '0.5rem', textAlign: 'right' }}>
                {c.active && (
                  <form action={async () => { 'use server'; await deactivateAction(c.id); }}>
                    <button className="btn secondary" type="submit">Deactivate</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
