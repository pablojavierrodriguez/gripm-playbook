#!/usr/bin/env node

/**
 * scripts/audit-harness.mjs
 *
 * Cross-harness instruction and MCP configuration bloat auditor (`playbook audit-harness`).
 *
 * Usage:
 *   playbook audit-harness [--repo <dir>] [--json] [--strict] [--max-lines <n>]
 */

import path from 'node:path';
import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { c } from './lib/terminal.mjs';
import { auditHarness } from './lib/harness-auditor.mjs';

function printHelp() {
  console.log(`
  ${c.bold('gripm-playbook')} ${c.dim('· Harness & MCP Bloat Auditor')}

  ${c.bold('Usage:')}
    playbook audit-harness [options]

  ${c.bold('Options:')}
    --repo <dir>       Target repository directory (default: cwd)
    --max-lines <n>    Custom error line ceiling for instruction files (default: 300)
    --strict           Exit 1 when any error finding is reported
    --json             Emit structured JSON report
    --help, -h         Show this help message
`);
}

export function parseAuditHarnessArgs(argv = []) {
  const opts = {
    repo: process.cwd(),
    json: false,
    strict: false,
    maxLines: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--repo':
      case '-r':
        opts.repo = path.resolve(argv[++i] || '.');
        break;
      case '--max-lines': {
        const raw = argv[++i];
        const parsed = Number.parseInt(raw, 10);
        if (!Number.isInteger(parsed) || parsed <= 0) {
          throw new Error(`Invalid --max-lines value "${raw}". Expected a positive integer.`);
        }
        opts.maxLines = parsed;
        break;
      }
      case '--json':
      case '--format=json':
        opts.json = true;
        break;
      case '--format': {
        const fmt = (argv[++i] || '').toLowerCase();
        if (fmt === 'json') opts.json = true;
        else if (fmt !== 'text' && fmt !== 'human') {
          throw new Error(`Invalid --format value "${fmt}". Expected: text or json.`);
        }
        break;
      }
      case '--strict':
        opts.strict = true;
        break;
      case '--help':
      case '-h':
      case 'help':
        opts.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}

function printTextReport(report) {
  console.log(`\n  ${c.bold('gripm')} ${c.dim('· Harness Audit')}\n`);
  console.log(
    `  ${c.dim('Scanned:')} ${report.summary.instructionFiles} instruction file(s), ${report.summary.mcpConfigs} MCP config(s)\n`,
  );

  if (report.findings.length === 0) {
    console.log(`  ${c.green('✔')} ${c.green('Clean harness configuration (0 errors, 0 warnings)')}\n`);
    return;
  }

  for (const f of report.findings) {
    const icon = f.severity === 'error' ? c.red('✖') : c.yellow('▲');
    const code = f.severity === 'error' ? c.red(f.code) : c.yellow(f.code);
    const loc = f.file ? c.dim(` (${f.file}${f.line ? `:${f.line}` : ''})`) : '';
    console.log(`  ${icon} ${code}  ${f.message}${loc}`);
  }

  console.log(
    `\n  ${c.dim('Summary:')} ${report.summary.errors} error(s), ${report.summary.warnings} warning(s) ${c.dim('- run `playbook explain <CODE>` for guidance')}\n`,
  );
}

export function runAuditHarness(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseAuditHarnessArgs(argv);
  } catch (err) {
    console.error(`  ${c.red('✖')} ${err.message}`);
    return 2;
  }

  if (opts.help) {
    printHelp();
    return 0;
  }

  const report = auditHarness(opts.repo, { maxLines: opts.maxLines });
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printTextReport(report);
  }

  if (opts.strict && report.summary.errors > 0) return 1;
  return 0;
}

if (isDirectEntrypoint(process.argv[1], import.meta.url)) {
  process.exit(runAuditHarness(process.argv.slice(2)));
}
