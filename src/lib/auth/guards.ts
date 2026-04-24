import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import type { AppRole } from './roles';

export async function requireRole(required: AppRole[]) {
  const session = await auth();
  const roles = ((session as any)?.roles ?? []) as AppRole[];
  if (!session) redirect('/login');
  const ok = required.some((r) => roles.includes(r));
  if (!ok) redirect('/403');
  return { session, roles };
}

export async function getSessionRoles(): Promise<AppRole[]> {
  const session = await auth();
  return ((session as any)?.roles ?? []) as AppRole[];
}
