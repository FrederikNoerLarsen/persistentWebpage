import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/auth';
import { submitApplication, upsertUser } from '@/lib/applications/service';
import { applicationLimiter } from '@/lib/ratelimit';
import { postApplicationNotification } from '@/lib/discord/webhook';

const schema = z.object({
  charName: z.string().min(2).max(24),
  className: z.string().min(1),
  spec: z.string().min(1),
  role: z.enum(['tank', 'healer', 'dps']),
  answers: z.record(z.string(), z.string().max(5000)),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  const discordId = (session as any)?.discordId as string | undefined;
  if (!discordId) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  if (!applicationLimiter.check(discordId)) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'invalid', issues: parsed.error.issues }, { status: 400 });

  const user = await upsertUser({
    discordId,
    displayName: (session as any).displayName ?? 'Unknown',
    avatarUrl: (session as any).avatarUrl ?? null,
  });
  const app = await submitApplication({
    applicantUserId: user.id,
    charName: parsed.data.charName,
    className: parsed.data.className,
    spec: parsed.data.spec,
    role: parsed.data.role,
    answers: parsed.data.answers,
  });

  const origin = req.nextUrl.origin;
  await postApplicationNotification({
    applicationId: app.id,
    charName: app.charName,
    className: app.class,
    spec: app.spec,
    role: app.role,
    siteUrl: `${origin}/admin/applications/${app.id}`,
  });

  return NextResponse.json({ id: app.id }, { status: 201 });
}
