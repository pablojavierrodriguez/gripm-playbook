import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Mechanical prose budget (anti-prompt-bloat ratchet).
 * Keeps core governance documents and agent skills lean so they stay scannable
 * and do not flood agent context windows with duplicated ceremony.
 */
const MAX_LINES = {
  '.agents/TEAM_PLAYBOOK.md': 110,
  '.agents/STATE_MACHINE.md': 170,
  '.agents/skills/pm-orchestrator/SKILL.md': 115,
  '.agents/skills/principal-engineer/SKILL.md': 120,
  '.agents/skills/qa-auditor/SKILL.md': 125,
  '.agents/skills/market-researcher/SKILL.md': 110,
  '.agents/skills/product-designer/SKILL.md': 180,
  '.agents/skills/release-management/SKILL.md': 275,
  '.agents/skills/code-level-ux-auditor/SKILL.md': 295,
};

const MAX_BYTES = {
  '.agents/TEAM_PLAYBOOK.md': 10_500,
  '.agents/STATE_MACHINE.md': 15_000,
  '.agents/skills/pm-orchestrator/SKILL.md': 9_500,
  '.agents/skills/principal-engineer/SKILL.md': 10_500,
  '.agents/skills/qa-auditor/SKILL.md': 11_000,
  '.agents/skills/release-management/SKILL.md': 21_000,
  '.agents/skills/code-level-ux-auditor/SKILL.md': 28_000,
};

describe('Mechanical prose budget for core governance docs and skills', () => {
  test('core governance docs and skills stay within line and byte ceilings', () => {
    for (const [rel, maxLines] of Object.entries(MAX_LINES)) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
      const lines = content.split('\n').length;
      assert.ok(
        lines <= maxLines,
        `${rel} has ${lines} lines, exceeding the anti-bloat ceiling of ${maxLines} lines`,
      );
    }

    for (const [rel, maxBytes] of Object.entries(MAX_BYTES)) {
      const bytes = fs.statSync(path.join(ROOT, rel)).size;
      assert.ok(
        bytes <= maxBytes,
        `${rel} is ${bytes} bytes, exceeding the anti-bloat ceiling of ${maxBytes} bytes`,
      );
    }
  });
});
