export interface AgentRuleSection {
  id: string;
  title: string;
  rules: string[];
  enabled: boolean;
  builtIn?: boolean;
}

/**
 * Parses an AGENTS.md markdown document (`## Section` headings and `- bullet` lines)
 * into editable rule sections while preserving user wording.
 */
export function parseAgentsMarkdown(markdown: string, preserveEnabledFrom?: AgentRuleSection[]): AgentRuleSection[] {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const sections: AgentRuleSection[] = [];
  let current: AgentRuleSection | null = null;
  let lastRuleIndex = -1;

  const prevByTitle = new Map<string, AgentRuleSection>();
  for (const prev of preserveEnabledFrom || []) {
    prevByTitle.set(prev.title.trim().toLowerCase(), prev);
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('## ')) {
      const heading = line.slice(3).trim();
      if (!heading) continue;
      const matchedPrev = prevByTitle.get(heading.toLowerCase());
      current = {
        id: matchedPrev?.id || `rule-sec-${sections.length + 1}-${heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'custom'}`,
        title: heading,
        rules: [],
        enabled: matchedPrev ? matchedPrev.enabled : true,
        builtIn: matchedPrev?.builtIn,
      };
      sections.push(current);
      lastRuleIndex = -1;
      continue;
    }

    if (!current) {
      current = {
        id: 'rule-sec-general',
        title: 'Zasady ogólne',
        rules: [],
        enabled: true,
      };
      sections.push(current);
      lastRuleIndex = -1;
    }

    const bulletMatch = line.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      current.rules.push(bulletMatch[1].trim());
      lastRuleIndex = current.rules.length - 1;
    } else if (lastRuleIndex >= 0) {
      current.rules[lastRuleIndex] = `${current.rules[lastRuleIndex]} ${line}`;
    } else {
      current.rules.push(line);
      lastRuleIndex = current.rules.length - 1;
    }
  }

  return sections.filter((s) => s.title.trim().length > 0 && s.rules.length > 0);
}

/**
 * Formats editable sections back into a clean Windows-compatible AGENTS.md file.
 */
export function formatAgentsMarkdown(sections: AgentRuleSection[], includeDisabledComments = false): string {
  const blocks: string[] = [];
  for (const section of sections) {
    if (!section.enabled && !includeDisabledComments) continue;
    const header = section.enabled ? `## ${section.title.trim()}` : `## ${section.title.trim()} (wyłączone)`;
    const bullets = section.rules
      .map((r) => r.trim())
      .filter(Boolean)
      .map((r) => `- ${r}`);
    if (bullets.length === 0) continue;
    blocks.push(`${header}\n${bullets.join('\n')}`);
  }
  return blocks.join('\n\n') + (blocks.length > 0 ? '\n' : '');
}

/**
 * Builds the concise runtime prompt block injected into Local Agent, HUD, and Codex threads.
 */
export function buildActiveAgentRulesPrompt(sections: AgentRuleSection[]): string {
  const active = sections.filter((s) => s.enabled && s.rules.some((r) => r.trim().length > 0));
  if (active.length === 0) return '';
  return active
    .map((s) => {
      const items = s.rules
        .map((r) => r.trim())
        .filter(Boolean)
        .map((r) => `- ${r}`)
        .join('\n');
      return `## ${s.title.trim()}\n${items}`;
    })
    .join('\n\n');
}

export function countActiveAgentRules(sections: AgentRuleSection[]): {
  activeSections: number;
  totalSections: number;
  activeRulesCount: number;
} {
  const active = sections.filter((s) => s.enabled);
  const activeRulesCount = active.reduce(
    (sum, s) => sum + s.rules.filter((r) => r.trim().length > 0).length,
    0
  );
  return {
    activeSections: active.length,
    totalSections: sections.length,
    activeRulesCount,
  };
}
