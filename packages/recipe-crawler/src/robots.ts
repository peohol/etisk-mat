/**
 * Deterministisk, avhengighetsfri robots.txt-parser (ADR 0051/0086).
 *
 * Crawleren MÅ respektere robots.txt før den henter en oppskriftsside. Dette laget er rent og
 * testbart (ingen nettverk): `parseRobotsTxt` gjør innholdet om til grupper, og
 * `isPathAllowed`/`crawlDelaySeconds` avgjør om en sti kan hentes for vår User-Agent og hvor lenge
 * vi må vente mellom kall. Vi følger den vanlige semantikken (Google/RFC 9309): mest spesifikke
 * User-Agent-gruppe vinner, og innen gruppen avgjør den LENGSTE matchende regelen (Allow vinner ved
 * lik lengde). Tom `Disallow:` betyr «tillat alt».
 */

interface RobotsRule {
  type: "allow" | "disallow";
  path: string;
}

interface RobotsGroup {
  /** User-agent-tokens (små bokstaver) som deler dette regelsettet. */
  agents: string[];
  rules: RobotsRule[];
  crawlDelaySeconds?: number;
}

export interface RobotsTxt {
  groups: RobotsGroup[];
}

/** Parser robots.txt-tekst til grupper. Ukjente direktiver ignoreres trygt. */
export function parseRobotsTxt(content: string): RobotsTxt {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | undefined;
  // Når vi nettopp har sett en User-agent-linje samler vi påfølgende User-agent-linjer i samme
  // gruppe (flere agenter deler ett regelsett). Første regel-linje «lukker» agent-samlingen.
  let collectingAgents = false;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (line === "") continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!collectingAgents || current === undefined) {
        current = { agents: [], rules: [] };
        groups.push(current);
        collectingAgents = true;
      }
      current.agents.push(value.toLowerCase());
      continue;
    }

    if (current === undefined) continue; // direktiv før noen User-agent: ignorer
    collectingAgents = false;

    if (field === "disallow") {
      current.rules.push({ type: "disallow", path: value });
    } else if (field === "allow") {
      current.rules.push({ type: "allow", path: value });
    } else if (field === "crawl-delay") {
      const seconds = Number.parseFloat(value);
      if (Number.isFinite(seconds) && seconds >= 0) current.crawlDelaySeconds = seconds;
    }
  }

  return { groups };
}

/** Velger gruppen som gjelder for `userAgent`: eksakt token-match foretrekkes over `*`. */
function selectGroup(robots: RobotsTxt, userAgent: string): RobotsGroup | undefined {
  const ua = userAgent.toLowerCase();
  let wildcard: RobotsGroup | undefined;
  let specific: RobotsGroup | undefined;
  for (const group of robots.groups) {
    for (const agent of group.agents) {
      if (agent === "*") {
        wildcard ??= group;
      } else if (ua.includes(agent)) {
        // Mest spesifikke (lengste) token-match vinner.
        if (specific === undefined || agent.length > longestAgent(specific, ua)) {
          specific = group;
        }
      }
    }
  }
  return specific ?? wildcard;
}

function longestAgent(group: RobotsGroup, ua: string): number {
  let max = 0;
  for (const agent of group.agents) {
    if (agent !== "*" && ua.includes(agent) && agent.length > max) max = agent.length;
  }
  return max;
}

/** Lengden på den lengste regelen som matcher stien (prefiks-match, `*`/`$` støttes enkelt). */
function matchLength(rulePath: string, path: string): number {
  if (rulePath === "") return -1; // tom Disallow = matcher ikke (tillat alt)
  // Enkel wildcard-støtte: `*` = vilkårlig sekvens, `$` = slutt på sti.
  if (rulePath.includes("*") || rulePath.endsWith("$")) {
    const pattern = rulePath
      // Escape ALT inkludert `*` og `$`, deretter gjør de to robots-metategnene om igjen.
      .replace(/[.+?^${}()|[\]\\*]/g, "\\$&")
      .replace(/\\\*/g, ".*")
      .replace(/\\\$$/, "$");
    return new RegExp(`^${pattern}`).test(path) ? rulePath.length : -1;
  }
  return path.startsWith(rulePath) ? rulePath.length : -1;
}

/**
 * Er stien tillatt for `userAgent`? Bruker den LENGSTE matchende regelen; ved lik lengde vinner
 * Allow (RFC 9309). Ingen matchende gruppe / ingen matchende disallow ⇒ tillatt.
 */
export function isPathAllowed(robots: RobotsTxt, userAgent: string, path: string): boolean {
  const group = selectGroup(robots, userAgent);
  if (group === undefined) return true;
  let bestDisallow = -1;
  let bestAllow = -1;
  for (const rule of group.rules) {
    const len = matchLength(rule.path, path);
    if (len < 0) continue;
    if (rule.type === "allow") bestAllow = Math.max(bestAllow, len);
    else bestDisallow = Math.max(bestDisallow, len);
  }
  if (bestDisallow < 0) return true;
  return bestAllow >= bestDisallow;
}

/** Crawl-delay (sekunder) for vår User-Agent, hvis robots.txt oppgir det. */
export function crawlDelaySeconds(robots: RobotsTxt, userAgent: string): number | undefined {
  return selectGroup(robots, userAgent)?.crawlDelaySeconds;
}
