import { signOut } from '@/auth';

export default function LogoutPage() {
  async function doLogout() { 'use server'; await signOut({ redirectTo: '/' }); }
  return (
    <div style={{ padding: '3rem 0', maxWidth: 420 }}>
      <h1>Sign out</h1>
      <form action={doLogout}><button className="btn secondary" type="submit">Confirm sign out</button></form>
    </div>
  );
}
