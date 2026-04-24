import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { auth } from '@/auth';

const PROTECTED: Array<{ prefix: string; roles: string[] }> = [
  { prefix: '/admin', roles: ['officer'] },
  { prefix: '/roster', roles: ['approved', 'officer'] },
];

export async function middleware(req: NextRequest) {
  const match = PROTECTED.find((p) => req.nextUrl.pathname.startsWith(p.prefix));
  if (!match) return NextResponse.next();
  const session = await auth();
  const roles = ((session as any)?.roles ?? []) as string[];
  if (!session) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  const ok = match.roles.some((r) => roles.includes(r));
  if (!ok) {
    const url = req.nextUrl.clone();
    url.pathname = '/403';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/admin/:path*', '/roster/:path*'] };
