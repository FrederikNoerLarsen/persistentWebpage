export interface ApplicationNotification {
  applicationId: string;
  charName: string;
  className: string;
  spec: string;
  role: string;
  siteUrl: string;
}

export async function postApplicationNotification(n: ApplicationNotification): Promise<void> {
  const url = process.env.DISCORD_WEBHOOK_APPLICATIONS_URL;
  if (!url) return;
  const body = {
    content: `New application: **${n.charName}** — ${n.className} (${n.spec}) — ${n.role}\n${n.siteUrl}`,
    // Prevent @everyone / @here / role-mention injection via applicant-controlled fields.
    allowed_mentions: { parse: [] as string[] },
  };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      // one retry
      await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    }
  } catch {
    // Fire-and-forget: webhook failures must not block application submission.
  }
}
