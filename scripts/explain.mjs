#!/usr/bin/env node

/**
 * scripts/explain.mjs
 *
 * Offline, zero-network diagnostic explainer (`playbook explain <CODE>`).
 * Returns concise (< 20 lines) root cause, invariant, example, and exact remediation.
 */

import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { ERROR_CATALOG, getErrorCode, listErrorCodes } from './lib/error-catalog.mjs';
import { c } from './lib/terminal.mjs';

function printExplainHelp() {
  console.log(`
  ${c.bold('gripm-playbook')} ${c.dim('· Diagnostic Explainer')}

  ${c.bold('Usage:')}
    playbook explain <CODE>           Show invariant, example, and remediation for a code (e.g. GATE-002)
    playbook explain --list-codes     List all canonical diagnostic codes
    playbook explain <CODE> --json    Emit structured JSON output
`);
}

export function formatExplanation(entry) {
  const lines = [
    `${entry.code} - ${entry.title} [${entry.severity.toUpperCase()}]`,
    `Invariant: ${entry.invariant}`,
    `Cause: ${entry.summary}`,
    `Example: ${entry.example}`,
    'Remediation:',
    ...entry.remediation.map((step, idx) => `  ${idx + 1}. ${step}`),
  ];
  return lines.join('\n');
}

export function runExplain(argv = process.argv.slice(2)) {
  const args = Array.isArray(argv) ? argv : [];
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printExplainHelp();
    return 0;
  }

  const asJson = args.includes('--json') || args.includes('--format=json') || (args.includes('--format') && args[args.indexOf('--format') + 1] === 'json');
  const listAll = args.includes('--list-codes') || args.includes('--list');

  if (listAll) {
    const codes = listErrorCodes();
    if (asJson) {
      console.log(JSON.stringify({ count: codes.length, codes }, null, 2));
      return 0;
    }
    console.log(`\n  ${c.bold('Canonical Playbook Diagnostic Codes')} (${codes.length}):\n`);
    for (const entry of codes) {
      const badge = entry.severity === 'warning' ? c.yellow(entry.code.padEnd(10)) : c.cyan(entry.code.padEnd(10));
      console.log(`  ${badge} ${entry.title}`);
    }
    console.log(`\n  Run ${c.bold('playbook explain <CODE>')} for detailed remediation.\n`);
    return 0;
  }

  const target = args.find((a) => !a.startsWith('-'));
  if (!target) {
    printExplainHelp();
    return 2;
  }

  const entry = getErrorCode(target);
  if (!entry) {
    const msg = `Unknown diagnostic code "${target}". Run "playbook explain --list-codes" to list valid codes.`;
    if (asJson) {
      console.log(JSON.stringify({ ok: false, error: msg, availableCodes: ERROR_CATALOG.map((e) => e.code) }, null, 2));
    } else {
      console.error(`  ${c.red('✖')} ${msg}`);
    }
    return 1;
  }

  if (asJson) {
    console.log(JSON.stringify(entry, null, 2));
    return 0;
  }

  console.log('\n' + formatExplanation(entry) + '\n');
  return 0;
}

if (isDirectEntrypoint(process.argv[1], import.meta.url)) {
  process.exit(runExplain(process.argv.slice(2)));
}
