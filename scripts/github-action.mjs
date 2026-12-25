#!/usr/bin/env node

/**
 * scripts/github-action.mjs
 *
 * Composite GitHub Action runner for @gripm/playbook (PLAY-113).
 * Executes deterministic codebase health audit + SARIF 2.1.0 generation,
 * opt-in static UX audit, GITHUB_OUTPUT export, and GITHUB_STEP_SUMMARY table.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { scanCodebase } from './audit-engine.mjs';
import { DEFAULT_MAX_LINES } from './check-loc.mjs';
import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { buildAuditSarif } from './lib/error-catalog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PKG_ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

function readPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8'));
    return pkg.version || '3.2.0';
  } catch {
    return '3.2.0';
  }
}

function parseBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  return String(value).trim().toLowerCase() === 'true';
}

function parsePositiveInt(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const parsed = Number.parseInt(String(value).trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function parseActionEnv(env = process.env) {
  return {
    targetPath: String(env.INPUT_PATH || '.').trim() || '.',
    strict: parseBool(env.INPUT_STRICT, false),
    sarifFile: String(env.INPUT_SARIF_FILE || 'gripm-playbook.sarif').trim() || 'gripm-playbook.sarif',
    runUxAudit: parseBool(env.INPUT_RUN_UX_AUDIT, false),
    uxProfile: String(env.INPUT_UX_PROFILE || 'all').trim() || 'all',
    maxLines: parsePositiveInt(env.INPUT_MAX_LINES),
    warnLines: parsePositiveInt(env.INPUT_WARN_LINES),
    stepSummary: parseBool(env.INPUT_STEP_SUMMARY, true),
    githubOutput: env.GITHUB_OUTPUT ? String(env.GITHUB_OUTPUT).trim() : '',
    githubStepSummary: env.GITHUB_STEP_SUMMARY ? String(env.GITHUB_STEP_SUMMARY).trim() : '',
  };
}

function mergeUxFindingsIntoSarif(sarif, uxReport) {
  if (!uxReport || !Array.isArray(uxReport.findings) || uxReport.findings.length === 0) return sarif;
  const run = sarif.runs[0];
  const existingRuleIds = new Set((run.tool.driver.rules || []).map((r) => r.id));

  for (const finding of uxReport.findings) {
    const ruleId = finding.ruleId || finding.id || 'UX-000';
    const level = finding.severity === 'ERROR' ? 'error' : finding.severity === 'WARNING' ? 'warning' : 'note';

    if (!existingRuleIds.has(ruleId)) {
      existingRuleIds.add(ruleId);
      run.tool.driver.rules.push({
        id: ruleId,
        name: finding.title || ruleId,
        shortDescription: { text: finding.title || ruleId },
        fullDescription: { text: finding.why || finding.title || ruleId },
        help: { text: finding.fix || `Inspect UX rule ${ruleId}.` },
        defaultConfiguration: { level },
      });
    }

    const result = {
      ruleId,
      level,
      message: { text: `${finding.title || ruleId}${finding.fix ? ` - ${finding.fix}` : ''}` },
    };
    if (finding.file) {
      result.locations = [
        {
          physicalLocation: {
            artifactLocation: { uri: String(finding.file).replace(/\\/g, '/') },
            ...(Number.isInteger(finding.line) && finding.line > 0 ? { region: { startLine: finding.line } } : {}),
          },
        },
      ];
    }
    run.results.push(result);
  }
  return sarif;
}

export function appendGithubOutput(outputPath, values) {
  if (!outputPath) return;
  const lines = Object.entries(values).map(([key, val]) => {
    const clean = String(val ?? '').replace(/[\r\n]+/g, ' ');
    return `${key}=${clean}`;
  });
  fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
  fs.appendFileSync(outputPath, `${lines.join('\n')}\n`, 'utf8');
}

export function formatStepSummary(data) {
  const {
    score,
    passed,
    strict,
    report,
    resolvedMax,
    criticalLocCount,
    suppressionCount,
    driftCount,
    runUxAudit,
    uxReport,
    sarifFile,
  } = data;

  const statusLabel = passed ? 'PASS' : strict ? 'FAIL (strict)' : 'WARN (non-strict)';
  const rows = [
    '| Metric | Value |',
    '| :--- | :--- |',
    `| **Status** | ${statusLabel} |`,
    `| **Health Score** | **${score}/100** |`,
    `| **Files Scanned** | ${report.summary.totalFilesScanned} |`,
    `| **Stack** | ${report.summary.stack || 'Not detected'} |`,
    `| **Critical LOC (>= ${resolvedMax})** | ${criticalLocCount} |`,
    `| **Quality Suppressions** | ${suppressionCount} |`,
    `| **Spec-to-Code Drift** | ${driftCount} |`,
    `| **Debt Markers (TODO/FIXME)** | ${report.summary.todosCount} |`,
  ];

  if (runUxAudit && uxReport) {
    rows.push(`| **UX Audit Errors / Warnings** | ${uxReport.summary.ERROR} error(s) / ${uxReport.summary.WARNING} warning(s) |`);
  }
  rows.push(`| **SARIF Report** | \`${sarifFile}\` |`);

  const lines = ['## Gripm Playbook Audit', '', ...rows, ''];

  const suppressions = report.quality?.suppressions || [];
  if (suppressions.length > 0) {
    lines.push('### Quality Suppressions', '');
    for (const s of suppressions.slice(0, 15)) {
      lines.push(`- \`${s.type}\` at \`${s.file}:${s.line}\``);
    }
    if (suppressions.length > 15) {
      lines.push(`- ... and ${suppressions.length - 15} more`);
    }
    lines.push('');
  }

  const driftDiagnostics = report.drift?.diagnostics || [];
  if (driftDiagnostics.length > 0) {
    lines.push('### Spec-to-Code Drift', '');
    for (const d of driftDiagnostics.slice(0, 15)) {
      const loc = d.file ? `\`${d.file}${d.line ? `:${d.line}` : ''}\`` : 'docs';
      lines.push(`- **${d.code}** (${loc}) - ${d.message}`);
    }
    if (driftDiagnostics.length > 15) {
      lines.push(`- ... and ${driftDiagnostics.length - 15} more`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function escapeAnnotation(text) {
  return String(text || '').replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

function emitAnnotations(report, resolvedMax, strict, logger) {
  const level = strict ? 'error' : 'warning';
  const criticalLoc = (report.loc?.violations || []).filter((v) => v.status === 'error' || v.lines >= resolvedMax);
  const suppressions = report.quality?.suppressions || [];
  let emitted = 0;
  const maxAnnotations = 20;

  for (const v of criticalLoc) {
    if (emitted >= maxAnnotations) break;
    logger(`::${level} file=${v.file}::[SLOP-003] File has ${v.lines} LOC (>= ${resolvedMax})`);
    emitted += 1;
  }
  for (const s of suppressions) {
    if (emitted >= maxAnnotations) break;
    logger(`::${level} file=${s.file},line=${s.line || 1}::[SLOP-002] ${escapeAnnotation(`Quality suppression "${s.type}"`)}`);
    emitted += 1;
  }
}

export async function runGithubAction(options = {}, logger = console.log) {
  const cfg = { ...parseActionEnv({}), ...options };
  const resolvedTarget = path.resolve(cfg.targetPath);
  const scanOptions = {};
  if (cfg.maxLines !== null) scanOptions.maxLines = cfg.maxLines;
  if (cfg.warnLines !== null) scanOptions.warnLines = cfg.warnLines;

  const report = await scanCodebase(resolvedTarget, scanOptions);
  const resolvedMax = report.loc.maxLines || DEFAULT_MAX_LINES;
  const criticalLoc = (report.loc.violations || []).filter((v) => v.status === 'error' || v.lines >= resolvedMax);
  const suppressions = report.quality.suppressions || [];
  const criticalCount = criticalLoc.length + suppressions.length;
  const driftCount = report.drift?.driftCount ?? 0;

  let uxReport = null;
  let uxErrors = 0;
  if (cfg.runUxAudit) {
    const { auditProject } = require('./audit-ux-code.cjs');
    uxReport = auditProject({ root: resolvedTarget, profile: cfg.uxProfile, strict: cfg.strict });
    uxErrors = uxReport?.summary?.ERROR ?? 0;
  }

  const sarif = buildAuditSarif(report, resolvedMax);
  sarif.runs[0].tool.driver.version = readPackageVersion();
  if (uxReport) mergeUxFindingsIntoSarif(sarif, uxReport);

  const resolvedSarifPath = path.resolve(cfg.sarifFile);
  fs.mkdirSync(path.dirname(resolvedSarifPath), { recursive: true });
  fs.writeFileSync(resolvedSarifPath, `${JSON.stringify(sarif, null, 2)}\n`, 'utf8');

  const hasFailures = criticalCount > 0 || (cfg.runUxAudit && uxErrors > 0);
  const passed = !hasFailures;
  const exitCode = cfg.strict && hasFailures ? 1 : 0;

  appendGithubOutput(cfg.githubOutput, {
    score: report.score,
    'sarif-file': cfg.sarifFile,
    'critical-count': criticalCount,
    'drift-count': driftCount,
    'ux-errors': uxErrors,
    passed: String(passed),
  });

  if (cfg.stepSummary && cfg.githubStepSummary) {
    const summaryMd = formatStepSummary({
      score: report.score,
      passed,
      strict: cfg.strict,
      report,
      resolvedMax,
      criticalLocCount: criticalLoc.length,
      suppressionCount: suppressions.length,
      driftCount,
      runUxAudit: cfg.runUxAudit,
      uxReport,
      sarifFile: cfg.sarifFile,
    });
    fs.mkdirSync(path.dirname(path.resolve(cfg.githubStepSummary)), { recursive: true });
    fs.appendFileSync(cfg.githubStepSummary, `${summaryMd}\n`, 'utf8');
  }

  emitAnnotations(report, resolvedMax, cfg.strict, logger);
  logger(
    `gripm-playbook audit: Health Score ${report.score}/100 - critical: ${criticalCount} - drift: ${driftCount}` +
      (cfg.runUxAudit ? ` - ux-errors: ${uxErrors}` : '') +
      ` - sarif: ${cfg.sarifFile} [${passed ? 'PASS' : cfg.strict ? 'FAIL' : 'WARN'}]`
  );

  return {
    exitCode,
    passed,
    score: report.score,
    sarifFile: cfg.sarifFile,
    criticalCount,
    driftCount,
    uxErrors,
    report,
    uxReport,
    sarif,
  };
}

if (process.argv[1] && isDirectEntrypoint(process.argv[1], __filename)) {
  runGithubAction(parseActionEnv(process.env))
    .then((result) => process.exit(result.exitCode))
    .catch((err) => {
      console.error(`::error::Gripm Playbook Audit failed: ${err?.message || err}`);
      process.exit(2);
    });
}
