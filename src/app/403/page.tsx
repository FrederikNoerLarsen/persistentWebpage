export default function Forbidden() {
  return (
    <main style={{ padding: '4rem 2rem', textAlign: 'center' }}>
      <h1>403 — Insufficient role</h1>
      <p>This page requires the Approved or Officer role on the Persistent Discord.</p>
      <p><a href={process.env.NEXT_PUBLIC_DISCORD_INVITE ?? '#'}>Join the Discord</a></p>
    </main>
  );
}
