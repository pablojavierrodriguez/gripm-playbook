/**
 * scripts/lib/adapters.mjs
 *
 * Harness adapters and AGENTS.md parametrization.
 *
 * `AGENTS.md` stays the single canonical instruction file. Adapters are thin
 * native entry points for the harnesses that do not read it: they carry the
 * non-negotiables plus the pointer to the full rules, never a copy of them, so
 * the two cannot drift apart.
 *
 * Everything here is pure: it renders content, the caller decides where to write.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeTier,
  normalizeCommitLanguage,
  formatCommitLanguageRule,
  renderLiteAgentsMd,
  renderTierOperatingSection,
  renderTierBestPracticesSection,
  renderTierGitSection,
} from './tier-templates.mjs';
import {
  renderAntigravityAgents,
  renderCursorFrameworkRule,
  renderCursorGitRule,
  renderClaudeMd,
  renderClaudeAgents,
  renderCopilotInstructions,
  renderWindsurfRule,
  getOpenCodeInstructions,
  renderOpenCodeConfig,
  mergeOpenCodeConfig,
} from './harness-templates.mjs';
import { HARNESS_CHOICES, normalizeHarnessName } from './selection.mjs';

export {
  HARNESS_CHOICES,
  getOpenCodeInstructions,
  renderOpenCodeConfig,
  mergeOpenCodeConfig,
};

const TITLE_ANCHOR = '# Global Agent Instructions - Project Playbook';
const LANGUAGE_ANCHOR =
  '- Conversations, product documentation, and architecture decisions: **English** (or project-configured language).';
const COMMIT_LANGUAGE_ANCHOR = '- Git commits, branch names, tags, and PRs:';
const OPERATING_HEADING = '## General Behavior & Operating Principles';
const STACK_HEADING = '## Tech Stack & Architecture';
const BEST_PRACTICES_HEADING = '## Non-Negotiable Best Practices';
const GIT_HEADING = '## Git Discipline - Commits & Pushes';
const STACK_GUIDANCE = '> Configure your project stack below (replace with project-specific choices):';
const STACK_CATEGORIES = ['Frontend', 'Backend / DB', 'Styling', 'Forms & Validation', 'Testing'];

/** Maps the project language code to the label written into AGENTS.md. */
export const LANGUAGE_LABELS = { en: 'English', es: 'Spanish' };

/** True when the content is still the untouched playbook base template. */
export function isBaseTemplate(content) {
  return content.includes(STACK_GUIDANCE);
}

function replaceSection(lines, startHeading, endHeading, replacementText) {
  const startIdx = lines.findIndex((line) => line.startsWith(startHeading));
  if (startIdx === -1) return lines;

  let endIdx = lines.length;
  if (endHeading) {
    const nextIdx = lines.findIndex((line, idx) => idx > startIdx && line.startsWith(endHeading));
    if (nextIdx !== -1) {
      endIdx = nextIdx;
      while (endIdx > startIdx + 1 && (lines[endIdx - 1].trim() === '' || lines[endIdx - 1].trim() === '---')) {
        endIdx -= 1;
      }
    }
  }

  const replacementLines = replacementText.split('\n');
  return [...lines.slice(0, startIdx), ...replacementLines, ...lines.slice(endIdx)];
}

/**
 * Replaces the template anchors with the real project answers and governance tier rules.
 *
 * Throws when the template drifted, instead of silently leaving guidance text
 * behind: the base template and this file must be updated together.
 */
export function parametrizeAgentsMd(
  content,
  { projectName, language = 'en', techStack = {}, tier = 'standard', commitLanguage = null, roles = null, stacks = null },
) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  let lines = content.split(eol);
  const findLine = (prefix) => lines.findIndex((line) => line.startsWith(prefix));

  const requiredPrefixes = [
    TITLE_ANCHOR,
    LANGUAGE_ANCHOR,
    STACK_GUIDANCE,
    ...STACK_CATEGORIES.map((category) => `- **${category}:**`),
  ];
  const missing = requiredPrefixes.filter((prefix) => findLine(prefix) === -1);
  if (missing.length) {
    throw new Error(
      `AGENTS.md is the base template but drifted - missing anchor(s): ${missing.join(' ; ')}. ` +
        'Update scripts/lib/adapters.mjs together with AGENTS.md.',
    );
  }

  const effectiveTier = normalizeTier(tier);
  const effectiveCommitLanguage = normalizeCommitLanguage(commitLanguage ?? language, effectiveTier);

  if (effectiveTier === 'lite') {
    const rendered = renderLiteAgentsMd({
      projectName,
      language,
      techStack,
      commitLanguage: effectiveCommitLanguage,
      roles,
      stacks,
    });
    return eol === '\r\n' ? rendered.replace(/\n/g, '\r\n') : rendered;
  }

  const replaceAt = (prefix, replacement) => {
    const idx = findLine(prefix);
    if (idx !== -1) lines[idx] = replacement;
  };

  replaceAt(TITLE_ANCHOR, `# Global Agent Instructions - ${projectName}`);
  replaceAt(
    LANGUAGE_ANCHOR,
    `- Conversations, product documentation, and architecture decisions: **${LANGUAGE_LABELS[language] ?? LANGUAGE_LABELS.en}**.`,
  );
  replaceAt(
    COMMIT_LANGUAGE_ANCHOR,
    `- Git commits, branch names, tags, and PRs: ${formatCommitLanguageRule(effectiveCommitLanguage, effectiveTier)}`,
  );
  replaceAt(STACK_GUIDANCE, '> Auto-detected by `npx @gripm/playbook init` from `package.json`. This file is yours: edit it freely.');
  for (const category of STACK_CATEGORIES) {
    replaceAt(`- **${category}:**`, `- **${category}:** ${techStack[category] ?? 'Not detected in package.json'}`);
  }

  lines = replaceSection(lines, OPERATING_HEADING, STACK_HEADING, renderTierOperatingSection({ tier: effectiveTier, roles }));
  lines = replaceSection(lines, BEST_PRACTICES_HEADING, GIT_HEADING, renderTierBestPracticesSection({ tier: effectiveTier, stacks, techStack }));
  lines = replaceSection(lines, GIT_HEADING, null, renderTierGitSection({ tier: effectiveTier, commitLanguage: effectiveCommitLanguage }));

  return lines.join(eol);
}

/**
 * Renders the native files of each selected harness.
 * Empty (`[]` / `--harnesses none`) produces zero adapter files.
 */
export function renderAdapters(projectName, harnesses, options = {}) {
  const effectiveTier = normalizeTier(options.tier);
  const effectiveCommitLanguage = normalizeCommitLanguage(options.commitLanguage, effectiveTier);
  const stacks = Array.isArray(options.stacks) ? options.stacks : [];
  const normalized = (Array.isArray(harnesses) ? harnesses : []).map(normalizeHarnessName);
  const files = [];

  if (normalized.includes('antigravity')) {
    files.push(...renderAntigravityAgents({ tier: effectiveTier, commitLanguage: effectiveCommitLanguage }));
  }

  if (normalized.includes('cursor')) {
    files.push({
      relativePath: '.cursor/rules/gripm-framework.mdc',
      content: renderCursorFrameworkRule(projectName, { tier: effectiveTier }),
    });
    files.push({
      relativePath: '.cursor/rules/git-workflow.mdc',
      content: renderCursorGitRule({ tier: effectiveTier, commitLanguage: effectiveCommitLanguage }),
    });
  }

  if (normalized.includes('claude')) {
    files.push({
      relativePath: 'CLAUDE.md',
      content: renderClaudeMd(projectName, { tier: effectiveTier, commitLanguage: effectiveCommitLanguage }),
    });
    files.push(...renderClaudeAgents({ tier: effectiveTier, commitLanguage: effectiveCommitLanguage }));
  }

  if (normalized.includes('copilot')) {
    files.push({
      relativePath: '.github/copilot-instructions.md',
      content: renderCopilotInstructions(projectName, {
        tier: effectiveTier,
        commitLanguage: effectiveCommitLanguage,
        stacks,
      }),
    });
  }

  if (normalized.includes('windsurf')) {
    files.push({
      relativePath: '.windsurf/rules/playbook.md',
      content: renderWindsurfRule(projectName, {
        tier: effectiveTier,
        commitLanguage: effectiveCommitLanguage,
        stacks,
      }),
    });
  }

  if (normalized.includes('opencode')) {
    files.push({
      relativePath: 'opencode.json',
      content: `${JSON.stringify(renderOpenCodeConfig({ tier: effectiveTier, stacks }), null, 2)}\n`,
      mergeExisting: (existingRaw) => mergeOpenCodeConfig(existingRaw, { tier: effectiveTier, stacks }),
    });
  }

  return files;
}

export const STACK_LABELS = {
  react: 'react             -  forms (RHF + Zod), Radix/Tailwind, Recharts',
  nextjs: 'nextjs            -  App Router, RSC boundaries, caching, bundle hygiene',
  'typescript-strict': 'typescript-strict -  strict compiler posture, Zod/Valibot boundaries, narrowing',
  'node-api': 'node-api          -  Fastify/Express/NestJS/Hono validation, idempotency, errors',
  testing: 'testing           -  Vitest/RTL headless integration, Playwright hit-testing',
  'python-api': 'python-api        -  FastAPI/Pydantic v2, mypy/pyright, async I/O, pytest',
  mobile: 'mobile            -  mobile-first UX, sheets, safe areas, Capacitor',
  pwa: 'pwa               -  manifest, icons, service worker consistency',
};

export const STACK_SIGNALS = {
  react: ['react', 'react-dom', 'next'],
  nextjs: ['next'],
  'typescript-strict': ['typescript'],
  'node-api': ['express', 'fastify', '@nestjs/core', 'hono', 'koa'],
  testing: ['vitest', 'jest', '@playwright/test', 'playwright', '@testing-library/react'],
  'python-api': [],
  mobile: ['@capacitor/core', 'capacitor', 'react-native', 'expo'],
  pwa: ['vite-plugin-pwa', 'workbox-window', 'workbox-webpack-plugin', 'next-pwa'],
};

export const STACK_FILE_SIGNALS = {
  nextjs: ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs'],
  'typescript-strict': ['tsconfig.json'],
  testing: [
    'vitest.config.ts', 'vitest.config.js', 'vitest.config.mjs', 'vitest.workspace.ts',
    'jest.config.ts', 'jest.config.js', 'jest.config.mjs', 'jest.config.json',
    'playwright.config.ts', 'playwright.config.js', 'playwright.config.mjs',
    'pytest.ini', 'conftest.py',
  ],
  'python-api': ['pyproject.toml', 'requirements.txt', 'Pipfile'],
};

export const TECH_STACK_RULES = [
  {
    category: 'Frontend',
    signals: [['next', 'Next.js'], ['react', 'React'], ['vue', 'Vue'], ['svelte', 'Svelte'], ['@angular/core', 'Angular']],
  },
  {
    category: 'Backend / DB',
    signals: [
      ['@nestjs/core', 'NestJS'], ['fastify', 'Fastify'], ['express', 'Express'], ['hono', 'Hono'], ['koa', 'Koa'],
      ['postgres', 'PostgreSQL'], ['pg', 'PostgreSQL'], ['prisma', 'Prisma'], ['mongoose', 'MongoDB'], ['better-sqlite3', 'SQLite'],
    ],
  },
  {
    category: 'Styling',
    signals: [['tailwindcss', 'Tailwind CSS'], ['styled-components', 'styled-components'], ['sass', 'Sass'], ['less', 'Less']],
  },
  {
    category: 'Forms & Validation',
    signals: [['react-hook-form', 'React Hook Form'], ['zod', 'Zod'], ['yup', 'Yup'], ['ajv', 'AJV']],
  },
  {
    category: 'Testing',
    signals: [['vitest', 'Vitest'], ['jest', 'Jest'], ['@playwright/test', 'Playwright'], ['mocha', 'Mocha']],
  },
];

export const NOT_DETECTED = 'Not detected in package.json';

export function detectStacks(deps = {}, repoPath = null) {
  const safeDeps = deps && typeof deps === 'object' ? deps : {};
  const hasRepo = typeof repoPath === 'string' && repoPath.length > 0 && fs.existsSync(repoPath);

  return Object.keys(STACK_SIGNALS).filter((pack) => {
    const depHit = STACK_SIGNALS[pack].some((signal) => Boolean(safeDeps[signal]));
    if (depHit) return true;
    if (!hasRepo) return false;
    const fileSignals = STACK_FILE_SIGNALS[pack] || [];
    return fileSignals.some((file) => fs.existsSync(path.join(repoPath, file)));
  });
}

export function detectTechStack(deps) {
  const detected = {};
  for (const rule of TECH_STACK_RULES) {
    const hits = [...new Set(rule.signals.flatMap(([dep, label]) => (deps[dep] ? [label] : [])))];
    detected[rule.category] = hits.length ? hits.join(' + ') : NOT_DETECTED;
  }
  return detected;
}

export function getStackChoices(stacksObj) {
  return Object.keys(stacksObj).map((value) => ({ value, label: STACK_LABELS[value] || value }));
}

/**
 * Prints the list of supported AI harnesses to stdout.
 * @param {import('./terminal.mjs').ColorHelper} c - terminal color helpers.
 */
export function printHarnesses(c) {
  console.log(`\n  ${c.bold('gripm')} ${c.dim('· Playbook Harnesses')}\n`);
  for (const harness of HARNESS_CHOICES) {
    console.log(`  • ${c.bold(harness.value.padEnd(12))} ${harness.label}`);
  }
  console.log(
    `\n  ${c.dim('Aliases:')}       vscode-copilot -> copilot\n` +
    `  ${c.dim('Install with:')}  npx @gripm/playbook init --harnesses claude,cursor,windsurf\n` +
    `  ${c.dim('Default:')}       antigravity (AGENTS.md + .agents/) when omitted\n` +
    `  ${c.dim('No adapters:')}   npx @gripm/playbook init --harnesses none (installs zero adapters)\n` +
    `  ${c.dim('Canonical:')}     AGENTS.md is canonical (OpenCode & Antigravity read it natively)\n`,
  );
}

/**
 * Prints the CLI usage block extracted from the file-level JSDoc comment.
 * @param {string} scriptSource - raw source of the script file.
 */
export function printUsage(scriptSource) {
  console.log(
    scriptSource
      .split('*/')[0]
      .replace(/^\/\*\*?/, '')
      .replace(/^ \* ?/gm, ''),
  );
}
