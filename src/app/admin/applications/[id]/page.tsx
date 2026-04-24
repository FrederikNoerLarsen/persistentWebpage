import { notFound } from 'next/navigation';
import { getApplication } from '@/lib/applications/service';
import { decide } from './actions';

export default async function AdminAppDetail({ params }: { params: { id: string } }) {
  const app = await getApplication(params.id);
  if (!app) notFound();
  const answers = app.answers as Record<string, string>;
  return (
    <>
      <h1>{app.charName}</h1>
      <p><strong>Applicant:</strong> {app.applicant.displayName} (Discord: {app.applicant.discordId})</p>
      <p><strong>Class / Spec / Role:</strong> {app.class} / {app.spec} / {app.role}</p>
      <p><strong>Status:</strong> {app.status}{app.reviewer ? ` — by ${app.reviewer.displayName}` : ''}</p>
      <h2>Answers</h2>
      {Object.entries(answers).map(([k, v]) => (
        <section key={k} style={{ marginBottom: '0.75rem' }}>
          <div className="label">{k}</div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{v}</div>
        </section>
      ))}
      <form style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
        <button className="btn" formAction={async () => { 'use server'; await decide(app.id, 'accepted'); }}>Accept</button>
        <button className="btn secondary" formAction={async () => { 'use server'; await decide(app.id, 'trial'); }}>Trial</button>
        <button className="btn secondary" formAction={async () => { 'use server'; await decide(app.id, 'rejected'); }}>Reject</button>
      </form>
    </>
  );
}
