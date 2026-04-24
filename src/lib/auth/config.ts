import type { NextAuthConfig } from 'next-auth';
import Discord from 'next-auth/providers/discord';

export const authConfig: NextAuthConfig = {
  providers: [
    Discord({
      clientId: process.env.DISCORD_CLIENT_ID!,
      clientSecret: process.env.DISCORD_CLIENT_SECRET!,
      authorization: { params: { scope: 'identify guilds.members.read' } },
    }),
  ],
  session: { strategy: 'jwt', maxAge: 60 * 60 * 24 },
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account && profile) {
        token.discordId = (profile as any).id;
        token.accessToken = account.access_token;
        token.displayName = (profile as any).global_name ?? (profile as any).username;
        token.avatarUrl = (profile as any).avatar
          ? `https://cdn.discordapp.com/avatars/${(profile as any).id}/${(profile as any).avatar}.png`
          : null;
      }
      return token;
    },
    async session({ session, token }) {
      (session as any).discordId = token.discordId;
      (session as any).accessToken = token.accessToken;
      (session as any).displayName = token.displayName;
      (session as any).avatarUrl = token.avatarUrl;
      const { resolveRoles } = await import('@/lib/auth/roles');
      (session as any).roles = token.discordId ? await resolveRoles(token.discordId as string) : [];
      return session;
    },
  },
  pages: { signIn: '/login' },
  trustHost: true,
};
