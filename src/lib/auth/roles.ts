export type AppRole = 'officer' | 'approved';

export async function resolveRoles(discordUserId: string): Promise<AppRole[]> {
  const { DISCORD_BOT_TOKEN, DISCORD_GUILD_ID, DISCORD_ROLE_APPROVED_ID, DISCORD_ROLE_OFFICER_ID } = process.env;
  if (!DISCORD_BOT_TOKEN || !DISCORD_GUILD_ID) return [];

  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${DISCORD_GUILD_ID}/members/${discordUserId}`,
      { headers: { Authorization: `Bot ${DISCORD_BOT_TOKEN}` }, cache: 'no-store' },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { roles: string[] };
    const roles: AppRole[] = [];
    if (DISCORD_ROLE_OFFICER_ID && data.roles.includes(DISCORD_ROLE_OFFICER_ID)) roles.push('officer');
    if (DISCORD_ROLE_APPROVED_ID && data.roles.includes(DISCORD_ROLE_APPROVED_ID)) roles.push('approved');
    return roles;
  } catch {
    return [];
  }
}
