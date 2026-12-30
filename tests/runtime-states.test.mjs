/**
 * tests/runtime-states.test.mjs
 *
 * Unit & real headless Chromium E2E tests for declarative interactive states
 * in `playbook audit --url/--cmd` (PLAY-125).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

import { normalizeRuntimeStates, stateAppliesToContext } from '../scripts/lib/runtime-states.mjs';
import { discoverBrowser } from '../scripts/lib/cdp-client.mjs';
import { runRuntimeAudit } from '../scripts/audit-runtime.mjs';

function makeTmpDir(prefix = 'runtime-states-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function startInteractiveFixtureServer() {
  const html = (brokenDrawer) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; font-family: sans-serif; font-size: 16px; background: #ffffff; color: #111827; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    button { min-width: 48px; min-height: 48px; padding: 10px 16px; font-size: 16px; background: #1d4ed8; color: #ffffff; border: none; border-radius: 6px; }
    input { min-height: 48px; padding: 10px 12px; font-size: 16px; border: 1px solid #374151; color: #111827; background: #ffffff; width: 100%; margin-top: 16px; }
    #mobile-drawer { display: none; margin-top: 16px; padding: 16px; background: #f3f4f6; color: #111827; }
    #mobile-drawer.open { display: block; }
    .overflow-box { width: 540px; height: 48px; background: #e5e7eb; color: #111827; }
    .tiny-btn { width: 18px; height: 18px; min-width: 18px; min-height: 18px; padding: 0; font-size: 10px; }
  </style>
</head>
<body>
  <header>
    <span style="font-size: 18px; font-weight: 700;">App</span>
    <button id="open-menu" type="button">Menu</button>
  </header>
  <main>
    <p id="status-line">Drawer closed</p>
    <input id="search-input" type="text" placeholder="Search items" />
    <section id="mobile-drawer" aria-label="Mobile menu">
      <p>Navigation links</p>
      ${brokenDrawer ? '<div class="overflow-box">Overflowing drawer content</div><button class="tiny-btn" type="button">X</button>' : '<button id="drawer-action" type="button">Settings</button>'}
    </section>
  </main>
  <script>
    const btn = document.getElementById('open-menu');
    const drawer = document.getElementById('mobile-drawer');
    const status = document.getElementById('status-line');
    btn.addEventListener('click', () => {
      drawer.classList.add('open');
      status.textContent = 'Drawer open';
    });
    document.getElementById('search-input').addEventListener('focus', () => {
      document.body.dataset.focused = 'search';
      if (drawer.classList.contains('open')) {
        const leak = document.createElement('div');
        leak.className = 'overflow-box';
        leak.textContent = 'LEAKED STATE';
        document.body.appendChild(leak);
      }
    });
  </script>
</body>
</html>`;

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html(req.url === '/broken-drawer'));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

test('normalizeRuntimeStates validates schema, bounds, and uniqueness', () => {
  assert.deepEqual(normalizeRuntimeStates(undefined), []);
  assert.deepEqual(normalizeRuntimeStates(null), []);

  const parsed = normalizeRuntimeStates([
    {
      name: 'mobile-menu',
      viewports: ['mobile'],
      themes: ['Dark'],
      actions: [
        { type: 'click', selector: '#open-menu' },
        { type: 'waitForSelector', selector: '#mobile-drawer' },
        { type: 'waitMs', ms: 50 },
      ],
    },
  ]);
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0].themes, ['dark']);
  assert.equal(parsed[0].actions[1].visible, true);
  assert.equal(parsed[0].actions[1].timeoutMs, 5000);

  assert.throws(() => normalizeRuntimeStates('invalid'), /must be an array/);
  assert.throws(() => normalizeRuntimeStates([{ name: 'bad name!', actions: [{ type: 'waitMs', ms: 10 }] }]), /Invalid runtime state name/);
  assert.throws(
    () => normalizeRuntimeStates([
      { name: 'dup', actions: [{ type: 'waitMs', ms: 10 }] },
      { name: 'dup', actions: [{ type: 'waitMs', ms: 10 }] },
    ]),
    /Duplicate runtime state name/,
  );
  assert.throws(() => normalizeRuntimeStates([{ name: 'x', actions: [{ type: 'eval', code: '1' }] }]), /unsupported type/);
  assert.throws(() => normalizeRuntimeStates([{ name: 'x', actions: [{ type: 'waitMs', ms: 99999 }] }]), /between 0 and/);
  assert.throws(() => normalizeRuntimeStates([{ name: 'x', actions: [{ type: 'click' }] }]), /requires a non-empty "selector"/);
});

test('stateAppliesToContext scopes states by viewport, theme, and locale', () => {
  const [state] = normalizeRuntimeStates([
    {
      name: 'mobile-es',
      viewports: ['mobile'],
      themes: ['dark'],
      locales: ['es'],
      actions: [{ type: 'waitMs', ms: 10 }],
    },
  ]);

  assert.equal(stateAppliesToContext(state, { viewport: { name: 'android-360', width: 360, height: 800, mobile: true }, theme: 'dark', locale: 'es' }), true);
  assert.equal(stateAppliesToContext(state, { viewport: { name: 'desktop-1280', width: 1280, height: 800, mobile: false }, theme: 'dark', locale: 'es' }), false);
  assert.equal(stateAppliesToContext(state, { viewport: { name: 'android-360', width: 360, height: 800, mobile: true }, theme: 'light', locale: 'es' }), false);
  assert.equal(stateAppliesToContext(state, { viewport: { name: 'android-360', width: 360, height: 800, mobile: true }, theme: 'dark', locale: 'en' }), false);
});

test('E2E: interactive states execute cleanly, isolate state, save screenshots, and ratchet baseline', async (t) => {
  const browser = discoverBrowser();
  if (!browser) {
    t.skip('No local Chrome/Chromium executable available in this environment');
    return;
  }

  const fixture = await startInteractiveFixtureServer();
  const tmpDir = makeTmpDir();
  const shotsDir = path.join(tmpDir, 'shots');

  try {
    fs.writeFileSync(
      path.join(tmpDir, '.uxaudit.json'),
      JSON.stringify({
        runtime: {
          viewports: ['360x800', '1280x800'],
          states: [
            {
              name: 'mobile-menu',
              viewports: ['mobile'],
              actions: [
                { type: 'click', selector: '#open-menu' },
                { type: 'waitForSelector', selector: '#mobile-drawer', timeoutMs: 2000 },
                { type: 'waitMs', ms: 30 },
              ],
            },
            {
              name: 'focus-search',
              viewports: ['360x800'],
              actions: [
                { type: 'focus', selector: '#search-input' },
              ],
            },
          ],
        },
      }, null, 2),
      'utf8',
    );

    // 1. Clean drawer run: base + mobile-menu + focus-search on 360x800, base only on 1280x800
    const cleanRes = await runRuntimeAudit({
      root: tmpDir,
      url: `${fixture.baseUrl}/clean-drawer`,
      screenshots: shotsDir,
      updateBaseline: true,
    });

    assert.equal(cleanRes.ok, true, `Expected clean interactive audit to pass: ${JSON.stringify(cleanRes.scenarios.map((s) => ({ k: s.key, issues: s.issues })))}`);
    assert.equal(cleanRes.baselineWrite?.written, true);

    const keys = cleanRes.scenarios.map((s) => s.key);
    assert.deepEqual(keys, [
      '360x800:light:default',
      '360x800:light:default#mobile-menu',
      '360x800:light:default#focus-search',
      '1280x800:light:default',
    ]);

    // Per-state screenshots exist
    assert.equal(cleanRes.screenshots.length, 4);
    assert.ok(fs.existsSync(path.join(shotsDir, '360x800-light-default-mobile-menu.png')));
    assert.ok(fs.existsSync(path.join(shotsDir, '360x800-light-default-focus-search.png')));

    // Baseline includes interactive state key
    const baseline = JSON.parse(fs.readFileSync(path.join(tmpDir, 'ux-runtime-baseline.json'), 'utf8'));
    assert.ok(baseline.scenarios['360x800:light:default#mobile-menu'], 'Expected baseline to store #mobile-menu metrics');

    // 2. Broken drawer run against saved baseline with --ratchet catches regression inside #mobile-menu
    const brokenRes = await runRuntimeAudit({
      root: tmpDir,
      url: `${fixture.baseUrl}/broken-drawer`,
      ratchet: true,
    });

    assert.equal(brokenRes.ok, false);
    const baseMobile = brokenRes.scenarios.find((s) => s.key === '360x800:light:default');
    const drawerMobile = brokenRes.scenarios.find((s) => s.key === '360x800:light:default#mobile-menu');
    const focusMobile = brokenRes.scenarios.find((s) => s.key === '360x800:light:default#focus-search');

    assert.equal(baseMobile.passed, true, 'Initial state should remain clean');
    assert.equal(drawerMobile.passed, false, 'Broken drawer state must fail');
    assert.equal(focusMobile.passed, true, 'Subsequent state must be isolated from previous drawer state');
    assert.ok(
      brokenRes.ratchet.regressions.some((r) => r.scope === '360x800:light:default#mobile-menu' && r.metric === 'horizontalOverflowPx'),
      `Expected ratchet regression on #mobile-menu, got ${JSON.stringify(brokenRes.ratchet.regressions)}`,
    );
  } finally {
    await fixture.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('E2E: missing selector or timeout emits clear UX-RT-STATE-ACTION diagnostic', async (t) => {
  const browser = discoverBrowser();
  if (!browser) {
    t.skip('No local Chrome/Chromium executable available in this environment');
    return;
  }

  const fixture = await startInteractiveFixtureServer();
  const tmpDir = makeTmpDir();

  try {
    const res = await runRuntimeAudit({
      root: tmpDir,
      url: `${fixture.baseUrl}/clean-drawer`,
      viewports: [{ name: 'android-360', width: 360, height: 800, mobile: true }],
      states: [
        {
          name: 'missing-modal',
          actions: [
            { type: 'waitForSelector', selector: '#non-existent-modal', timeoutMs: 250 },
          ],
        },
      ],
    });

    assert.equal(res.ok, false);
    const failed = res.scenarios.find((s) => s.key === '360x800:light:default#missing-modal');
    assert.ok(failed);
    assert.equal(failed.passed, false);
    assert.equal(failed.metrics, null);
    assert.equal(failed.issues[0].rule, 'UX-RT-STATE-ACTION');
    assert.match(failed.issues[0].message, /#non-existent-modal/);
    assert.match(failed.issues[0].message, /250ms/);
    assert.equal(res.summary.scenarios['360x800:light:default#missing-modal'], undefined);
  } finally {
    await fixture.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
