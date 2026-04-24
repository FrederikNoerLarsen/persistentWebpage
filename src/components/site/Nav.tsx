import Link from 'next/link';
import { auth } from '@/auth';

export default async function Nav() {
  const session = await auth();
  const roles = ((session as any)?.roles ?? []) as string[];
  return (
    <nav style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
      <Link href="/">Home</Link>
      <Link href="/about">About</Link>
      <Link href="/apply">Apply</Link>
      {(roles.includes('approved') || roles.includes('officer')) && <Link href="/roster">Roster</Link>}
      {roles.includes('officer') && <Link href="/admin">Admin</Link>}
      {session ? <Link href="/logout">Sign out</Link> : <Link href="/login">Sign in</Link>}
    </nav>
  );
}
