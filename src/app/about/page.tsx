import { getSetting } from '@/lib/settings/store';

export default async function AboutPage() {
  const rules = await getSetting<string>('about.rulesMarkdown', '# Guild rules\n\nTBD — edit in /admin/settings.');
  const schedule = await getSetting<string>('about.scheduleMarkdown', '# Raid schedule\n\nTBD.');
  return (
    <>
      <h1>About Persistent</h1>
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{rules}</pre>
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{schedule}</pre>

      <h2>Loot System</h2>
      <p>
        Persistent uses <strong>EPGP</strong> (Effort Points / Gear Points) to distribute raid loot
        fairly. The system rewards three things in roughly equal measure:{" "}
        <strong>attendance</strong>, <strong>performance</strong>, and <strong>effort</strong>.
        Priority on any item is <code>EP / GP</code> — the highest ratio in the eligible pool wins.
      </p>

      <h3>Guiding principles</h3>
      <ul>
        <li>
          <strong>Balanced three-column reward.</strong> Attendance, performance, and effort each
          contribute comparable EP over a typical raid week. No single column dominates.
        </li>
        <li>
          <strong>Penalties only for hurting the group, not yourself.</strong> Dying to avoidable
          mechanics and dropping core class utility are penalized. Forgetting consumes or world
          buffs is silent — the missed bonus is its own cost.
        </li>
        <li>
          <strong>Automation with officers in the loop.</strong> Raid-Helper signups and
          WarcraftLogs data drive the ledger automatically. Any interpretive call is
          officer-reviewable.
        </li>
        <li>
          <strong>Full transparency.</strong> Every EP and GP change is a ledger entry with a
          reason. Officer actions are audit-logged. Standings are visible to all approved members.
        </li>
      </ul>

      <h3>How you earn EP</h3>

      <h4>Attendance (per raid night)</h4>
      <ul>
        <li><strong>Signed up before roster lock</strong> — <code>+100 EP</code></li>
        <li><strong>Attended pull</strong> (invited at raid start) — <code>+250 EP</code></li>
        <li><strong>Stayed to end of raid</strong> — <code>+250 EP</code></li>
        <li><strong>Standby</strong> (online, ready to swap, didn&apos;t go in) — <code>+250 EP</code></li>
      </ul>

      <h4>Effort (per raid night)</h4>
      <ul>
        <li>
          <strong>Consumes maintained</strong> through the raid (flask up, food buff active,
          potions used) — <code>+250 EP</code>
        </li>
        <li>
          <strong>World buff at pull of first boss</strong> — <code>+75 EP per buff</code>,
          capped at 3 (DMT counts as 1 buff). Max <code>+225 EP</code>.
        </li>
        <li>
          <strong>Class utility met</strong> — <code>+250 EP</code>, applied by officers from a
          per-raid report card covering your class&apos;s expected responsibilities (Warrior shouts
          maintained, Hunter&apos;s Mark uptime, curses applied on first global, decursing done,
          etc.).
        </li>
      </ul>

      <h4>Performance (per boss kill)</h4>
      <p>Tiered parse reward, based on WarcraftLogs percentile — role-aware:</p>
      <ul>
        <li>Below 75 — <code>0 EP</code></li>
        <li>75–84 — <code>+10 EP</code></li>
        <li>85–89 — <code>+25 EP</code></li>
        <li>90–94 — <code>+50 EP</code></li>
        <li>95+ (orange) — <code>+100 EP</code></li>
      </ul>
      <p>
        <strong>Healers</strong> use <em>Effective HPS percentile</em> (overhealing excluded) so
        meter-padding doesn&apos;t inflate reward. <strong>Tanks</strong> use WCL survival percentile
        or an officer-set tier from the report card. On add fights like Garr, <strong>off-tanks
        automatically inherit the main tank&apos;s tier</strong> if no raider died to the adds they
        were tanking.
      </p>

      <h4>Officer discretionary</h4>
      <p>
        Officers can award any amount of EP for exceptional contributions, always with a mandatory
        reason: world-buff farming for the guild, pug saves on short notice, filling a critical
        role, bringing extra consumes, etc. Logged in the audit trail.
      </p>

      <h3>Penalties</h3>
      <p>Penalties apply only to actions that hurt the raid as a whole:</p>
      <ul>
        <li>
          <strong>Died during a boss fight</strong> — <code>-50 EP</code>. Auto-applied from WCL;
          officers can reverse when the death was legitimate (healer DC, tank RNG death, etc.).
        </li>
        <li>
          <strong>Class utility egregiously missed</strong> — <code>-25 to -75 EP</code>,
          officer-set with reason.
        </li>
      </ul>
      <p>Forfeitures aren&apos;t penalties — you just don&apos;t get that night&apos;s award:</p>
      <ul>
        <li>
          <strong>No-show after signup</strong> — forfeit attendance and stayed EP. Flagged for
          officer review.
        </li>
        <li>
          <strong>Left before raid end</strong> — forfeit stayed-to-end EP only.
        </li>
      </ul>

      <h3>How GP works</h3>
      <p>
        Every item has a <strong>hand-set price</strong>, decided by officers before a new raid
        tier opens and locked for the duration of that tier. This is more officer work up front,
        but it lets us price perennial BiS items (Hand of Justice, Edgemaster&apos;s Handguards,
        etc.) fairly regardless of their raw item level.
      </p>
      <ul>
        <li>Every raider starts with a <strong>base GP of 100</strong> so PR is defined from day one.</li>
        <li><strong>Mainspec loot:</strong> charged the item&apos;s posted GP price.</li>
        <li><strong>Off-spec loot:</strong> always <strong>0 GP</strong> — off-spec gear is free.</li>
        <li><strong>Tier tokens:</strong> priced individually during the pre-tier pass.</li>
        <li><strong>BoEs:</strong> officer discretion per drop — bid out at posted price, or sent to the guild bank.</li>
      </ul>

      <h3>Priority</h3>
      <ul>
        <li><strong>Mainspec always beats off-spec</strong>, regardless of PR.</li>
        <li>Among mainspec bidders, highest <code>EP / GP</code> wins. Ties broken by officer call.</li>
        <li>
          Among off-spec bidders (free gear), the default is a <strong>random /roll</strong>. PR
          does not apply to off-spec — free gear shouldn&apos;t advantage the already-geared.
        </li>
        <li>
          <strong>Officer override for off-role contributors:</strong> if a player is regularly
          asked to fill an off-spec role (e.g. a DPS warrior used as a 3rd tank), officers can
          direct relevant off-spec gear to them without the roll. Always logged.
        </li>
      </ul>

      <h3>Trials</h3>
      <p>
        Trials earn <strong>full EP and GP from day one</strong>. Officers can flag specific
        high-value items as <strong>restricted for trials</strong> on the tier pricing page —
        trials cannot bid on those items until promoted. Enforced both in the in-game addon and
        on the server.
      </p>

      <h3>Weekly decay</h3>
      <p>
        Every <strong>Wednesday at 06:00</strong> (WoW reset day), both EP and GP decay by{" "}
        <strong>10%</strong>. Decay is applied to totals, not resets — your PR is preserved, so
        decay doesn&apos;t change relative standings between active raiders. It only narrows the
        gap between active and inactive raiders over time.
      </p>
      <ul>
        <li>
          A raider who stops attending loses standing gradually over weeks rather than instantly,
          giving time for a fair conversation before priority is gone.
        </li>
        <li>
          Decay is a single automated job, audit-logged like any other ledger write, and idempotent
          — can&apos;t double-decay in the same week.
        </li>
      </ul>

      <h3>In-raid bidding</h3>
      <p>
        In-raid loot is distributed through the <strong>CEPGP</strong> in-game addon — native UX,
        no network dependency during raid. This site is the source of truth for EPGP: officers
        export current standings and item prices from here before the raid, and import the
        addon&apos;s state back after the raid. Every loot award shows a preview diff before it is
        written to the ledger.
      </p>

      <h3>Transparency</h3>
      <p>
        Standings are visible to all approved members on the <code>/epgp</code> page. Every EP and
        GP change — attendance, parse reward, loot award, officer adjustment, weekly decay — is a
        ledger entry with a reason and timestamp, reviewable by any officer.
      </p>

      <h3>Why EPGP and not DKP or loot council?</h3>
      <p>
        Pure loot council is fast but opaque — raiders can&apos;t predict where they stand. DKP
        rewards hoarding: players sit on points and snipe priority items. EPGP&apos;s
        ratio-and-decay model keeps the incentive on <em>showing up, playing well, and coming
        prepared</em>, not on accumulating a war chest. Combined with officer-curated item pricing
        and officer discretion on judgment calls, it&apos;s the right balance of transparency and
        human fairness for a guild like Persistent.
      </p>
    </>
  );
}
