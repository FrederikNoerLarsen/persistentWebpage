import { NextResponse } from 'next/server';
import { runPollWclForCode } from '@/lib/epgp/jobs/poll-wcl';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({})) as { code?: string };
  if (!body.code) return NextResponse.json({ error: 'code required' }, { status: 400 });
  try {
    await runPollWclForCode(body.code);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
