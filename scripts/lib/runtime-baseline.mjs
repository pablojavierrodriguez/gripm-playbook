/**
 * scripts/lib/runtime-baseline.mjs
 *
 * Monotonic ratchet baseline persistence for runtime UX audits
 * (ux-runtime-baseline.json). Baselines can only hold steady or improve;
 * regressions exit 1.
 */

import fs from 'node:fs';
import path from 'node:path';

export const RUNTIME_BASELINE_NAME = 'ux-runtime-baseline.json';
export const RUNTIME_BASELINE_VERSION = 1;

const HIGHER_IS_BETTER = ['touch24Pct', 'touch44Pct', 'contrastPassPct'];
const LOWER_IS_BETTER = [
  'horizontalOverflowPx',
  'occludedCount',
  'm3SpacingViolations',
  'clippedTextCount',
  'wrappedButtonCount',
  'smallTextMobilePct',
  'contrastFailCount',
  'leftAxisViolations',
  'headerDensityViolations',
];

export function summarizeRuntimeResults(results = []) {
  const scenarios = {};
  for (const entry of results) {
    if (!entry.metrics || typeof entry.metrics !== 'object') continue;
    const key = entry.key || `${entry.viewport?.width}x${entry.viewport?.height}:${entry.theme || 'default'}:${entry.locale || 'default'}`;
    scenarios[key] = { ...entry.metrics };
  }

  const metricKeys = [...HIGHER_IS_BETTER, ...LOWER_IS_BETTER];
  const aggregate = {};
  for (const metric of HIGHER_IS_BETTER) {
    const vals = results.map((r) => r.metrics?.[metric]).filter((v) => typeof v === 'number');
    aggregate[metric] = vals.length ? Math.min(...vals) : 100;
  }
  for (const metric of LOWER_IS_BETTER) {
    const vals = results.map((r) => r.metrics?.[metric]).filter((v) => typeof v === 'number');
    aggregate[metric] = vals.length ? Math.max(...vals) : 0;
  }

  return {
    version: RUNTIME_BASELINE_VERSION,
    aggregate,
    scenarios,
    metricKeys,
  };
}

export function resolveRuntimeBaselinePath(root, explicitPath = null) {
  if (explicitPath) return path.resolve(root, explicitPath);
  return path.join(root, RUNTIME_BASELINE_NAME);
}

export function loadRuntimeBaseline(baselinePath) {
  if (!fs.existsSync(baselinePath)) return null;
  const raw = fs.readFileSync(baselinePath, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || !parsed.scenarios) {
    throw new Error(`Invalid runtime baseline format in ${baselinePath}`);
  }
  return parsed;
}

function compareMetricMap(scope, currentMetrics, baselineMetrics, regressions, improvements) {
  for (const metric of HIGHER_IS_BETTER) {
    const cur = currentMetrics?.[metric];
    const base = baselineMetrics?.[metric];
    if (typeof cur !== 'number' || typeof base !== 'number') continue;
    if (cur < base) {
      regressions.push({ scope, metric, baseline: base, current: cur, direction: 'higher-is-better' });
    } else if (cur > base) {
      improvements.push({ scope, metric, baseline: base, current: cur, direction: 'higher-is-better' });
    }
  }
  for (const metric of LOWER_IS_BETTER) {
    const cur = currentMetrics?.[metric];
    const base = baselineMetrics?.[metric];
    if (typeof cur !== 'number' || typeof base !== 'number') continue;
    if (cur > base) {
      regressions.push({ scope, metric, baseline: base, current: cur, direction: 'lower-is-better' });
    } else if (cur < base) {
      improvements.push({ scope, metric, baseline: base, current: cur, direction: 'lower-is-better' });
    }
  }
}

export function compareRuntimeBaseline(currentSummary, baseline) {
  const regressions = [];
  const improvements = [];

  if (!baseline) {
    return { hasBaseline: false, passed: true, regressions, improvements };
  }

  const baseScenarios = baseline.scenarios || {};
  const curScenarios = currentSummary.scenarios || {};
  let comparedScenarios = 0;

  for (const [key, baseMetrics] of Object.entries(baseScenarios)) {
    if (curScenarios[key]) {
      comparedScenarios += 1;
      compareMetricMap(key, curScenarios[key], baseMetrics, regressions, improvements);
    }
  }

  if (comparedScenarios === 0 && baseline.aggregate && currentSummary.aggregate) {
    compareMetricMap('aggregate', currentSummary.aggregate, baseline.aggregate, regressions, improvements);
  }

  return {
    hasBaseline: true,
    passed: regressions.length === 0,
    regressions,
    improvements,
  };
}

export function writeRuntimeBaseline(baselinePath, summary, options = {}) {
  const existing = loadRuntimeBaseline(baselinePath);
  if (existing && !options.force) {
    const diff = compareRuntimeBaseline(summary, existing);
    if (!diff.passed) {
      return {
        written: false,
        reason: 'regression',
        regressions: diff.regressions,
      };
    }
  }

  const payload = {
    version: RUNTIME_BASELINE_VERSION,
    updatedAt: new Date().toISOString(),
    aggregate: summary.aggregate,
    scenarios: summary.scenarios,
  };

  fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
  fs.writeFileSync(baselinePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return { written: true, path: baselinePath, payload };
}
