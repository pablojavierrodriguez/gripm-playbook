#!/usr/bin/env node

/**
 * scripts/audit-runtime.mjs
 *
 * Zero-dependency runtime UX & mobile auditor via Chrome DevTools Protocol (CDP).
 * Invoked seamlessly via `playbook audit --url <url>` or `playbook audit --cmd <cmd> --port <port>`.
 * Optional project configuration lives under `.uxaudit.json` -> `"runtime"`.
 *
 * Exit codes: 0 passed · 1 violations or ratchet regression · 2 fatal / usage error
 */

import fs from 'node:fs';
import path from 'node:path';
import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { c, printHeader } from './lib/terminal.mjs';
import { launchBrowserSession } from './lib/cdp-client.mjs';
import { startTargetServer } from './lib/runtime-server.mjs';
import { buildDomSnapshotExpression, evaluateRuntimeSnapshot } from './lib/runtime-probes.mjs';
import {
  normalizeRuntimeStates,
  stateAppliesToContext,
  executeStateActions,
  buildStateFailureEvaluation,
} from './lib/runtime-states.mjs';
import {
  resolveRuntimeBaselinePath,
  loadRuntimeBaseline,
  summarizeRuntimeResults,
  compareRuntimeBaseline,
  writeRuntimeBaseline,
} from './lib/runtime-baseline.mjs';

export const DEFAULT_VIEWPORTS = [
  { name: 'android-360', width: 360, height: 800, mobile: true },
  { name: 'ios-375', width: 375, height: 812, mobile: true },
  { name: 'desktop-1280', width: 1280, height: 800, mobile: false },
];

export function parseViewportSpec(spec) {
  if (typeof spec === 'object' && spec && Number.isFinite(spec.width) && Number.isFinite(spec.height)) {
    return {
      name: spec.name || `${spec.width}x${spec.height}`,
      width: Math.round(spec.width),
      height: Math.round(spec.height),
      mobile: typeof spec.mobile === 'boolean' ? spec.mobile : spec.width <= 480,
    };
  }
  const m = String(spec || '').trim().match(/^(\d+)x(\d+)$/i);
  if (!m) throw new Error(`Invalid viewport "${spec}". Expected WIDTHxHEIGHT (e.g. 360x800).`);
  const width = Number(m[1]);
  const height = Number(m[2]);
  return { name: `${width}x${height}`, width, height, mobile: width <= 480 };
}

export function loadRuntimeConfig(root = process.cwd(), explicitConfig = null) {
  const cfgPath = explicitConfig ? path.resolve(root, explicitConfig) : path.join(root, '.uxaudit.json');
  if (!fs.existsSync(cfgPath)) return { path: null, runtime: null };
  const raw = fs.readFileSync(cfgPath, 'utf8');
  const parsed = JSON.parse(raw);
  const runtime = parsed && typeof parsed.runtime === 'object' && parsed.runtime !== null ? parsed.runtime : null;
  return { path: cfgPath, runtime };
}

export function parseRuntimeArgs(argv = []) {
  const opts = {
    root: process.cwd(), config: null, url: null, cmd: null, port: null,
    viewports: null, themes: null, locales: null, screenshots: null, browser: null, baseline: null,
    strict: false, ratchet: false, updateBaseline: false, force: false,
    allowMissingBrowser: false, format: 'human', timeoutSec: 30, help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const readVal = (flag) => {
      if (arg.includes('=')) return arg.slice(arg.indexOf('=') + 1);
      const val = argv[++i];
      if (val === undefined) throw new Error(`Missing value for ${flag}`);
      return val;
    };

    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--strict') opts.strict = true;
    else if (arg === '--ratchet') opts.ratchet = true;
    else if (arg === '--update-baseline') opts.updateBaseline = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--allow-missing-browser') opts.allowMissingBrowser = true;
    else if (arg === '--json') opts.format = 'json';
    else if (arg === '--format' || arg.startsWith('--format=')) {
      const fmt = readVal('--format').toLowerCase();
      if (fmt !== 'human' && fmt !== 'json') throw new Error(`Invalid --format "${fmt}". Expected "human" or "json".`);
      opts.format = fmt;
    } else if (arg === '--url' || arg.startsWith('--url=')) opts.url = readVal('--url');
    else if (arg === '--cmd' || arg.startsWith('--cmd=')) opts.cmd = readVal('--cmd');
    else if (arg === '--port' || arg.startsWith('--port=')) opts.port = Number(readVal('--port'));
    else if (arg === '--config' || arg.startsWith('--config=')) opts.config = readVal('--config');
    else if (arg === '--root' || arg.startsWith('--root=') || arg === '--cwd' || arg.startsWith('--cwd=')) {
      opts.root = path.resolve(readVal(arg.split('=')[0]));
    } else if (arg === '--screenshots' || arg.startsWith('--screenshots=')) opts.screenshots = readVal('--screenshots');
    else if (arg === '--browser' || arg.startsWith('--browser=')) opts.browser = readVal('--browser');
    else if (arg === '--baseline' || arg.startsWith('--baseline=')) opts.baseline = readVal('--baseline');
    else if (arg === '--viewports' || arg.startsWith('--viewports=')) {
      opts.viewports = readVal('--viewports').split(',').map((s) => s.trim()).filter(Boolean).map(parseViewportSpec);
    } else if (arg === '--themes' || arg.startsWith('--themes=')) {
      opts.themes = readVal('--themes').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    } else if (arg === '--locales' || arg.startsWith('--locales=')) {
      opts.locales = readVal('--locales').split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--timeout' || arg.startsWith('--timeout=')) {
      const sec = Number(readVal('--timeout'));
      if (!Number.isFinite(sec) || sec <= 0) throw new Error(`Invalid --timeout "${sec}". Expected positive seconds.`);
      opts.timeoutSec = sec;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return opts;
}

function printUsage() {
  printHeader('Runtime UX Audit');
  console.log([
    'Usage:',
    '  playbook audit --url <url> [options]',
    '  playbook audit --cmd "<start command>" --port <port> [options]\n',
    'Options:',
    '  --url <url>              Running app URL to inspect',
    '  --cmd <command>          Local server command to start and stop automatically',
    '  --port <port>            Port for --cmd (waits until ready before auditing)',
    '  --viewports <list>       Comma-separated WxH list (default: 360x800,375x812,1280x800)',
    '  --themes <list>          Emulated color schemes (e.g. light,dark)',
    '  --locales <list>         Locale variants (e.g. en,es)',
    '  --screenshots <dir>      Save PNG screenshots per viewport/theme/locale/state',
    '  --strict                 Fail on mobile < 44px touch target warnings too',
    '  --ratchet / --update-baseline  Enforce or update ux-runtime-baseline.json',
    '  --format <human|json>    Output format (or --json)',
    '  --browser <path>         Explicit Chrome/Chromium executable path',
    '  --timeout <seconds>      Per-step timeout in seconds (default: 30)\n',
  ].join('\n'));
}

function buildTargetUrl(baseUrl, locale, runtimeCfg) {
  if (!locale || locale === 'default') return baseUrl;
  const routes = runtimeCfg?.localeRoutes;
  if (routes && typeof routes === 'object' && typeof routes[locale] === 'string') {
    return new URL(routes[locale], baseUrl).toString();
  }
  if (typeof runtimeCfg?.localeParam === 'string' && runtimeCfg.localeParam.trim()) {
    const u = new URL(baseUrl);
    u.searchParams.set(runtimeCfg.localeParam.trim(), locale);
    return u.toString();
  }
  return baseUrl;
}

async function navigateAndSettle(session, url, timeoutMs) {
  const loadPromise = session.waitForEvent('Page.loadEventFired', timeoutMs).catch(() => null);
  await session.send('Page.navigate', { url }, timeoutMs);
  await loadPromise;
  await session.send('Runtime.evaluate', {
    expression: 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80))))',
    awaitPromise: true,
    returnByValue: true,
  }, timeoutMs);
}

async function captureScreenshot(browser, screenshotsDir, fileStem, timeoutMs) {
  if (!screenshotsDir) return null;
  const shot = await browser.send('Page.captureScreenshot', { format: 'png' }, timeoutMs);
  const safeName = `${fileStem}.png`.replace(/[^a-zA-Z0-9._-]/g, '_');
  const screenshotPath = path.join(screenshotsDir, safeName);
  fs.writeFileSync(screenshotPath, Buffer.from(shot.data, 'base64'));
  return screenshotPath;
}

async function evaluateCurrentPage(browser, { vp, theme, locale, stateName, scenarioUrl, probeOptions, screenshotsDir, timeoutMs }) {
  const evalRes = await browser.send('Runtime.evaluate', {
    expression: buildDomSnapshotExpression(probeOptions),
    returnByValue: true,
  }, timeoutMs);

  if (evalRes.exceptionDetails) {
    throw new Error(`Runtime probe failed in page: ${evalRes.exceptionDetails.text || 'unknown error'}`);
  }

  const evaluation = evaluateRuntimeSnapshot(evalRes.result?.value, {
    ...probeOptions,
    theme,
    mobile: vp.mobile,
    expectedWidth: vp.width,
  });
  const suffix = stateName ? `#${stateName}` : '';
  const fileSuffix = stateName ? `-${stateName}` : '';
  const screenshot = await captureScreenshot(
    browser,
    screenshotsDir,
    `${vp.width}x${vp.height}-${theme}-${locale}${fileSuffix}`,
    timeoutMs,
  );

  return {
    key: `${vp.width}x${vp.height}:${theme}:${locale}${suffix}`,
    url: scenarioUrl,
    viewport: vp,
    theme,
    locale,
    state: stateName || null,
    passed: evaluation.passed,
    metrics: evaluation.metrics,
    issues: evaluation.issues,
    screenshot,
  };
}

/**
 * Programmatic runtime UX audit runner. Never calls process.exit().
 */
export async function runRuntimeAudit(rawOpts = {}) {
  const root = path.resolve(rawOpts.root || process.cwd());
  const { runtime: cfg } = loadRuntimeConfig(root, rawOpts.config || null);

  const url = rawOpts.url || cfg?.url || null;
  const cmd = rawOpts.cmd || cfg?.cmd || null;
  const port = rawOpts.port ?? cfg?.port ?? null;
  const viewports = rawOpts.viewports
    || (Array.isArray(cfg?.viewports) && cfg.viewports.length ? cfg.viewports.map(parseViewportSpec) : DEFAULT_VIEWPORTS);
  const themes = rawOpts.themes
    || (Array.isArray(cfg?.themes) && cfg.themes.length ? cfg.themes : ['light']);
  const locales = rawOpts.locales
    || (Array.isArray(cfg?.locales) && cfg.locales.length ? cfg.locales : ['default']);
  const states = normalizeRuntimeStates(rawOpts.states ?? cfg?.states ?? []);
  const screenshotsDir = rawOpts.screenshots
    ? path.resolve(root, rawOpts.screenshots)
    : (cfg?.screenshots ? path.resolve(root, cfg.screenshots) : null);
  const timeoutMs = (rawOpts.timeoutSec ?? cfg?.timeoutSec ?? 30) * 1000;

  if (!url && !cmd) {
    throw new Error('Provide --url <url> or --cmd "<command>" --port <port> (or configure "runtime" in .uxaudit.json).');
  }
  if (cmd && !port) {
    throw new Error('--cmd requires --port <port> so the auditor knows when the server is ready.');
  }

  let server = null;
  let browser = null;

  try {
    let targetBaseUrl = url;
    if (!targetBaseUrl && cmd) {
      server = await startTargetServer({ cmd, port, cwd: root, readyTimeoutMs: timeoutMs });
      targetBaseUrl = server.url;
    }

    try {
      browser = await launchBrowserSession({
        browserPath: rawOpts.browser || cfg?.browser || null,
        timeoutMs,
        forceFallback: Boolean(rawOpts.forceFallback),
      });
    } catch (err) {
      if (err.code === 'NO_BROWSER' && rawOpts.allowMissingBrowser && !rawOpts.strict) {
        return {
          ok: true,
          skipped: true,
          skipReason: err.message,
          url: targetBaseUrl,
          scenarios: [],
          summary: summarizeRuntimeResults([]),
          ratchet: { hasBaseline: false, passed: true, regressions: [], improvements: [] },
          screenshots: [],
        };
      }
      throw err;
    }

    const probeOptions = {
      strict: Boolean(rawOpts.strict),
      leftAxisSelectors: Array.isArray(cfg?.leftAxisSelectors) ? cfg.leftAxisSelectors : null,
      leftAxisTolerancePx: typeof cfg?.leftAxisTolerancePx === 'number' ? cfg.leftAxisTolerancePx : 2,
      headerMaxControls: typeof cfg?.headerMaxControls === 'number' ? cfg.headerMaxControls : null,
      headerSelector: typeof cfg?.headerSelector === 'string' ? cfg.headerSelector : 'header',
    };

    const scenarios = [];
    const savedScreenshots = [];
    if (screenshotsDir) fs.mkdirSync(screenshotsDir, { recursive: true });

    for (const theme of themes) {
      await browser.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: theme }],
      }, timeoutMs);

      for (const locale of locales) {
        if (locale !== 'default') {
          await browser.send('Emulation.setLocaleOverride', { locale }).catch(() => null);
          await browser.send('Network.enable', {}).catch(() => null);
          await browser.send('Network.setExtraHTTPHeaders', {
            headers: { 'Accept-Language': locale },
          }).catch(() => null);
        }

        const scenarioUrl = buildTargetUrl(targetBaseUrl, locale, cfg);

        for (const vp of viewports) {
          await browser.send('Emulation.setDeviceMetricsOverride', {
            width: vp.width,
            height: vp.height,
            deviceScaleFactor: vp.mobile ? 2 : 1,
            mobile: vp.mobile,
          }, timeoutMs);

          await navigateAndSettle(browser, scenarioUrl, timeoutMs);

          const baseScenario = await evaluateCurrentPage(browser, {
            vp, theme, locale, stateName: null, scenarioUrl, probeOptions, screenshotsDir, timeoutMs,
          });
          if (baseScenario.screenshot) savedScreenshots.push(baseScenario.screenshot);
          scenarios.push(baseScenario);

          for (const state of states) {
            if (!stateAppliesToContext(state, { viewport: vp, theme, locale })) continue;
            await navigateAndSettle(browser, scenarioUrl, timeoutMs);
            const actionRes = await executeStateActions(browser, state, { timeoutMs });
            if (!actionRes.ok) {
              const failureEval = buildStateFailureEvaluation(state, actionRes);
              const shotPath = await captureScreenshot(
                browser, screenshotsDir, `${vp.width}x${vp.height}-${theme}-${locale}-${state.name}`, timeoutMs,
              );
              if (shotPath) savedScreenshots.push(shotPath);
              scenarios.push({
                key: `${vp.width}x${vp.height}:${theme}:${locale}#${state.name}`,
                url: scenarioUrl, viewport: vp, theme, locale, state: state.name,
                passed: false, metrics: failureEval.metrics, issues: failureEval.issues, screenshot: shotPath,
              });
              continue;
            }
            const stateScenario = await evaluateCurrentPage(browser, {
              vp, theme, locale, stateName: state.name, scenarioUrl, probeOptions, screenshotsDir, timeoutMs,
            });
            if (stateScenario.screenshot) savedScreenshots.push(stateScenario.screenshot);
            scenarios.push(stateScenario);
          }
        }
      }
    }

    const summary = summarizeRuntimeResults(scenarios);
    const baselinePath = resolveRuntimeBaselinePath(root, rawOpts.baseline || cfg?.baseline || null);
    let baselineWrite = null;
    let ratchet = { hasBaseline: false, passed: true, regressions: [], improvements: [] };

    if (rawOpts.updateBaseline) {
      baselineWrite = writeRuntimeBaseline(baselinePath, summary, { force: Boolean(rawOpts.force) });
      if (!baselineWrite.written) {
        ratchet = { hasBaseline: true, passed: false, regressions: baselineWrite.regressions, improvements: [] };
      }
    } else if (rawOpts.ratchet || fs.existsSync(baselinePath)) {
      const existing = loadRuntimeBaseline(baselinePath);
      ratchet = compareRuntimeBaseline(summary, existing);
    }

    const allScenariosPassed = scenarios.every((s) => s.passed);
    const ok = rawOpts.updateBaseline
      ? Boolean(baselineWrite?.written)
      : (rawOpts.ratchet ? ratchet.passed && allScenariosPassed : allScenariosPassed && ratchet.passed);

    return {
      ok,
      skipped: false,
      url: targetBaseUrl,
      browserPath: browser.browserPath,
      scenarios,
      summary,
      baselinePath,
      baselineWrite,
      ratchet,
      screenshots: savedScreenshots,
    };
  } finally {
    await browser?.close();
    await server?.stop();
  }
}

function renderHumanReport(result, opts) {
  printHeader('Runtime UX Audit');
  if (result.skipped) {
    console.log(`  ${c.dim('•')} Skipped: ${result.skipReason}\n`);
    return;
  }

  console.log(`  ${c.dim('Target:')} ${result.url}`);
  for (const s of result.scenarios) {
    const badge = s.passed ? c.green('✔') : c.red('✖');
    const m = s.metrics;
    const stateTag = s.state ? ` [${s.state}]` : '';
    const summaryLine = m
      ? `overflow ${m.horizontalOverflowPx}px · touch>=24 ${m.touch24Pct}% · touch>=44 ${m.touch44Pct}% · contrast ${m.contrastPassPct}%`
      : 'state action failed';
    console.log(`  ${badge} ${c.bold(`${s.viewport.width}x${s.viewport.height}`)}${c.cyan(stateTag)} ${c.dim(`(${s.theme}, ${s.locale})`)}  ${c.dim(summaryLine)}`);
    for (const issue of s.issues) {
      const icon = issue.severity === 'ERROR' ? c.red('✖') : c.yellow('▲');
      console.log(`      ${icon} ${issue.message}`);
    }
  }

  if (result.ratchet?.regressions?.length) {
    console.log(`\n  ${c.red('✖')} Baseline regressions detected against ${path.basename(result.baselinePath)}:`);
    for (const r of result.ratchet.regressions) {
      console.log(`      ${c.red('•')} [${r.scope}] ${r.metric}: baseline ${r.baseline} -> current ${r.current}`);
    }
  }

  if (result.baselineWrite?.written) {
    console.log(`\n  ${c.green('✔')} Updated runtime baseline: ${path.relative(opts.root, result.baselinePath)}`);
  }
  if (result.screenshots?.length) {
    console.log(`  ${c.dim('Screenshots:')} ${result.screenshots.length} saved`);
  }

  if (result.ok) {
    console.log(`\n  ${c.green('✔')} Runtime UX audit passed (${result.scenarios.length} viewport check${result.scenarios.length === 1 ? '' : 's'}).\n`);
  } else {
    const hint = result.baselineWrite?.reason === 'regression'
      ? 'Fix the regressed UX metrics above before updating ux-runtime-baseline.json (or pass --force only with PO approval).'
      : 'Fix the layout/touch/contrast issues listed above and re-run: playbook audit --url ' + result.url;
    console.log(`\n  ${c.red('✖')} Runtime UX audit failed.`);
    console.log(`  ${c.dim('Next:')} ${hint}\n`);
  }
}

export async function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseRuntimeArgs(argv);
  } catch (err) {
    if (argv.includes('--json') || argv.includes('--format=json') || (argv.includes('--format') && argv[argv.indexOf('--format') + 1] === 'json')) {
      console.log(JSON.stringify({ ok: false, error: err.message }, null, 2));
    } else {
      console.error(`\n  ${c.red('✖')} ${err.message}`);
      console.error(`  ${c.dim('Next:')} Run "playbook audit --url http://localhost:3000" or "playbook audit-runtime --help".\n`);
    }
    process.exit(2);
  }

  if (opts.help) {
    printUsage();
    process.exit(0);
  }

  try {
    const result = await runRuntimeAudit(opts);
    if (opts.format === 'json') {
      console.log(JSON.stringify(result, null, 2));
    } else {
      renderHumanReport(result, opts);
    }
    process.exit(result.ok ? 0 : 1);
  } catch (err) {
    if (opts.format === 'json') {
      console.log(JSON.stringify({ ok: false, error: err.message, code: err.code || 'RUNTIME_ERROR' }, null, 2));
    } else {
      console.error(`\n  ${c.red('✖')} ${err.message}`);
      const hint = err.code === 'NO_BROWSER'
        ? 'Install Chrome/Chromium or pass --browser /path/to/chrome.'
        : 'Verify the target URL/server is reachable and re-run with --format json for details.';
      console.error(`  ${c.dim('Next:')} ${hint}\n`);
    }
    process.exit(2);
  }
}

if (isDirectEntrypoint(process.argv[1], import.meta.url)) {
  await main(process.argv.slice(2));
}
