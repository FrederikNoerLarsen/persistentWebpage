import { signIn } from '@/auth';

export default function LoginPage({ searchParams }: { searchParams: { next?: string } }) {
  async function doLogin() {
    'use server';
    await signIn('discord', { redirectTo: searchParams?.next ?? '/' });
  }
  return (
    <div style={{ padding: '3rem 0', maxWidth: 420 }}>
      <h1>Sign in</h1>
      <p>Persistent uses Discord for authentication. Role-based access is derived from your roles on the guild's Discord.</p>
      <form action={doLogin}><button className="btn" type="submit">Sign in with Discord</button></form>
    </div>
  );
}
