import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawnSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

async function runCliAsync(args, cwd) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, args, { cwd, timeout: 25000 });
    return { status: 0, stdout, stderr };
  } catch (err) {
    return { status: typeof err.code === 'number' ? err.code : 1, stdout: err.stdout || '', stderr: err.stderr || '' };
  }
}

import {
  parseCssColor,
  resolveEffectiveBackground,
  contrastRatio,
  evaluateRuntimeSnapshot,
} from '../scripts/lib/runtime-probes.mjs';
import {
  summarizeRuntimeResults,
  compareRuntimeBaseline,
  writeRuntimeBaseline,
  loadRuntimeBaseline,
} from '../scripts/lib/runtime-baseline.mjs';
import { discoverBrowser, createRfc6455Client } from '../scripts/lib/cdp-client.mjs';
import { runRuntimeAudit, parseRuntimeArgs } from '../scripts/audit-runtime.mjs';
import { resolvePyramid } from '../scripts/gate-qa.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAYBOOK_BIN = path.join(ROOT, 'scripts', 'sync-playbook.mjs');
const DETECTED_BROWSER = discoverBrowser();

function makeCleanSnapshot(width = 360, height = 800) {
  return {
    viewport: { width, height, scrollWidth: width, clientWidth: width },
    interactive: [
      {
        label: 'Primary CTA',
        tag: 'button',
        role: 'button',
        isInlineProseLink: false,
        isFullWidthRow: false,
        isButtonStyled: true,
        isCompactButton: true,
        allowWrap: false,
        lineCount: 1,
        rect: { left: 20, top: 100, right: 140, bottom: 144, width: 120, height: 44 },
        styles: {},
        afterStyle: null,
        beforeStyle: null,
        hitCheck: { inViewport: true, owned: true, hitTag: '<button>' },
      },
      {
        label: 'Secondary CTA',
        tag: 'button',
        role: 'button',
        isInlineProseLink: false,
        isFullWidthRow: false,
        isButtonStyled: true,
        isCompactButton: true,
        allowWrap: false,
        lineCount: 1,
        rect: { left: 152, top: 100, right: 272, bottom: 144, width: 120, height: 44 },
        styles: {},
        afterStyle: null,
        beforeStyle: null,
        hitCheck: { inViewport: true, owned: true, hitTag: '<button>' },
      },
    ],
    textNodes: [
      {
        selector: 'h1',
        text: 'Welcome',
        fontSize: 24,
        fontWeight: 700,
        scrollWidth: 200,
        clientWidth: 200,
        overflowX: 'visible',
        allowTruncate: false,
        color: 'rgb(17, 24, 39)',
        bgChain: ['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)'],
        hasNonDeterministicBg: false,
      },
    ],
    leftAxis: [
      { selector: 'header', left: 20 },
      { selector: 'main', left: 28 },
    ],
    headerControls: 5,
  };
}

test('runtime-probes: clean snapshot passes and ignores unconfigured opt-in geometry even under --strict', () => {
  const res = evaluateRuntimeSnapshot(makeCleanSnapshot(360, 800), { strict: true, theme: 'light' });
  assert.equal(res.passed, true);
  assert.equal(res.metrics.horizontalOverflowPx, 0);
  assert.equal(res.metrics.touch24Pct, 100);
  assert.equal(res.metrics.touch44Pct, 100);
  assert.equal(res.metrics.occludedCount, 0);
  assert.equal(res.metrics.m3SpacingViolations, 0);
  assert.equal(res.metrics.leftAxisViolations, 0);
  assert.equal(res.metrics.headerDensityViolations, 0);
});

test('runtime-probes: opt-in leftAxisSelectors and headerMaxControls trigger only when explicitly configured', () => {
  const res = evaluateRuntimeSnapshot(makeCleanSnapshot(360, 800), {
    leftAxisSelectors: ['header', 'main'],
    leftAxisTolerancePx: 2,
    headerMaxControls: 2,
  });
  assert.equal(res.passed, false);
  assert.equal(res.metrics.leftAxisViolations, 1);
  assert.equal(res.metrics.headerDensityViolations, 1);
  const codes = new Set(res.issues.map((i) => i.code));
  assert.ok(codes.has('UX-RT-LEFT-AXIS'));
  assert.ok(codes.has('UX-RT-HEADER-DENSITY'));
});

test('runtime-probes: negative/false-positive tests for inline links, full-width rows, pseudo-element hit expansion, and gradients', () => {
  const snap = {
    viewport: { width: 360, height: 800, scrollWidth: 360, clientWidth: 360 },
    interactive: [
      {
        // Inline link in prose (< 24px height) must NOT fail WCAG 2.5.8
        label: 'learn more',
        tag: 'a',
        role: '',
        isInlineProseLink: true,
        isFullWidthRow: false,
        isButtonStyled: false,
        isCompactButton: false,
        lineCount: 1,
        rect: { left: 20, top: 40, right: 90, bottom: 58, width: 70, height: 18 },
        styles: {},
        hitCheck: { inViewport: true, owned: true, hitTag: '<a>' },
      },
      {
        // 24px visual icon button expanded to 44x44 via ::after pseudo-element (reusing physical-hit-test.mjs)
        label: 'Close',
        tag: 'button',
        role: 'button',
        isInlineProseLink: false,
        isFullWidthRow: false,
        isButtonStyled: true,
        isCompactButton: false,
        lineCount: 1,
        rect: { left: 300, top: 20, right: 324, bottom: 44, width: 24, height: 24 },
        styles: { borderTopWidth: '2px', borderBottomWidth: '2px', borderLeftWidth: '2px', borderRightWidth: '2px' },
        afterStyle: { content: '""', position: 'absolute', top: '-12px', bottom: '-12px', left: '-12px', right: '-12px' },
        hitCheck: { inViewport: true, owned: true, hitTag: '<button>' },
      },
      {
        // Full-width accordion/list rows stacked with 0px gap must NOT trigger M3 spacing violation
        label: 'Row 1',
        tag: 'button',
        role: 'button',
        isInlineProseLink: false,
        isFullWidthRow: true,
        isButtonStyled: true,
        isCompactButton: false,
        lineCount: 1,
        rect: { left: 0, top: 200, right: 360, bottom: 248, width: 360, height: 48 },
        styles: {},
        hitCheck: { inViewport: true, owned: true, hitTag: '<button>' },
      },
      {
        label: 'Row 2',
        tag: 'button',
        role: 'button',
        isInlineProseLink: false,
        isFullWidthRow: true,
        isButtonStyled: true,
        isCompactButton: false,
        lineCount: 1,
        rect: { left: 0, top: 248, right: 360, bottom: 296, width: 360, height: 48 },
        styles: {},
        hitCheck: { inViewport: true, owned: true, hitTag: '<button>' },
      },
    ],
    textNodes: [
      {
        // Gradient/backdrop-filter text must be marked unverifiable, NOT a false-positive failure
        selector: 'p',
        text: 'Hero subtitle over gradient',
        fontSize: 16,
        fontWeight: 400,
        scrollWidth: 200,
        clientWidth: 200,
        overflowX: 'visible',
        allowTruncate: false,
        color: 'rgb(148, 163, 184)',
        bgChain: ['rgba(0, 0, 0, 0)'],
        hasNonDeterministicBg: true,
      },
      {
        // Intentional truncation marked with data-allow-truncate must NOT fail
        selector: 'span',
        text: 'long-email@example.com',
        fontSize: 14,
        fontWeight: 400,
        scrollWidth: 240,
        clientWidth: 120,
        overflowX: 'hidden',
        allowTruncate: true,
        color: 'rgb(15, 23, 42)',
        bgChain: ['rgb(255, 255, 255)'],
        hasNonDeterministicBg: false,
      },
    ],
  };

  const res = evaluateRuntimeSnapshot(snap, { strict: true, theme: 'light' });
  assert.equal(res.passed, true);
  assert.equal(res.metrics.touch44Pct, 100);
  assert.equal(res.metrics.m3SpacingViolations, 0);
  assert.equal(res.metrics.clippedTextCount, 0);
  assert.equal(res.metrics.contrastFailCount, 0);
  assert.equal(res.metrics.contrastUnverifiableCount, 1);
});

test('runtime-probes: detects all universal violations including alpha-blended AA contrast in dark/light', () => {
  // Alpha-blending check: rgba(255,255,255,0.6) over black (#000) -> rgb(153,153,153)
  const effBg = resolveEffectiveBackground(['rgba(255, 255, 255, 0.6)'], { r: 0, g: 0, b: 0, a: 1 });
  assert.equal(effBg.r, 153);
  const lowRatio = contrastRatio(parseCssColor('rgb(180, 180, 180)'), effBg);
  assert.ok(lowRatio < 4.5);

  const broken = {
    viewport: { width: 360, height: 800, scrollWidth: 382, clientWidth: 360 },
    interactive: [
      {
        label: 'Tiny',
        tag: 'button',
        role: 'button',
        isInlineProseLink: false,
        isFullWidthRow: false,
        isButtonStyled: true,
        isCompactButton: true,
        lineCount: 2,
        rect: { left: 10, top: 10, right: 28, bottom: 28, width: 18, height: 18 },
        styles: {},
        hitCheck: { inViewport: true, owned: false, hitTag: '<div#fab>' },
      },
      {
        label: 'TooClose',
        tag: 'button',
        role: 'button',
        isInlineProseLink: false,
        isFullWidthRow: false,
        isButtonStyled: true,
        isCompactButton: true,
        lineCount: 1,
        rect: { left: 32, top: 10, right: 76, bottom: 54, width: 44, height: 44 },
        styles: {},
        hitCheck: { inViewport: true, owned: true, hitTag: '<button>' },
      },
    ],
    textNodes: [
      {
        selector: 'span',
        text: 'Clipped email...',
        fontSize: 10,
        fontWeight: 400,
        scrollWidth: 210,
        clientWidth: 120,
        overflowX: 'hidden',
        allowTruncate: false,
        color: 'rgb(180, 180, 180)',
        bgChain: ['rgba(255, 255, 255, 0.6)'],
        hasNonDeterministicBg: false,
      },
    ],
  };

  const res = evaluateRuntimeSnapshot(broken, { strict: false, theme: 'dark' });
  assert.equal(res.passed, false);
  const codes = new Set(res.issues.map((i) => i.code));
  assert.ok(codes.has('UX-RT-OVERFLOW'));
  assert.ok(codes.has('UX-RT-TOUCH-24'));
  assert.ok(codes.has('UX-RT-OCCLUSION'));
  assert.ok(codes.has('UX-RT-BUTTON-WRAP'));
  assert.ok(codes.has('UX-RT-M3-SPACING'));
  assert.ok(codes.has('UX-RT-TEXT-CLIP'));
  assert.ok(codes.has('UX-RT-SMALL-TEXT'));
  assert.ok(codes.has('UX-RT-CONTRAST'));
});

test('runtime-baseline: monotonic ratchet allows equal/improved and blocks regressions', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'play124-base-'));
  try {
    const baselinePath = path.join(tmpDir, 'ux-runtime-baseline.json');
    const initial = summarizeRuntimeResults([
      {
        key: '360x800:light:default',
        metrics: {
          horizontalOverflowPx: 0,
          touch24Pct: 100,
          touch44Pct: 90,
          occludedCount: 0,
          m3SpacingViolations: 0,
          clippedTextCount: 0,
          wrappedButtonCount: 0,
          smallTextMobilePct: 0,
          contrastPassPct: 100,
          contrastFailCount: 0,
          leftAxisViolations: 0,
          headerDensityViolations: 0,
        },
      },
    ]);

    const firstWrite = writeRuntimeBaseline(baselinePath, initial);
    assert.equal(firstWrite.written, true);
    const loaded = loadRuntimeBaseline(baselinePath);
    assert.equal(loaded.aggregate.touch44Pct, 90);

    // Improved metrics pass ratchet & update cleanly
    const improved = summarizeRuntimeResults([
      {
        key: '360x800:light:default',
        metrics: { ...initial.scenarios['360x800:light:default'], touch44Pct: 100 },
      },
    ]);
    const impDiff = compareRuntimeBaseline(improved, loaded);
    assert.equal(impDiff.passed, true);
    assert.equal(impDiff.improvements.length, 1);
    assert.equal(writeRuntimeBaseline(baselinePath, improved).written, true);

    // Regressed metrics fail ratchet & refuse baseline downgrade without --force
    const regressed = summarizeRuntimeResults([
      {
        key: '360x800:light:default',
        metrics: { ...initial.scenarios['360x800:light:default'], touch44Pct: 80, horizontalOverflowPx: 12 },
      },
    ]);
    const regDiff = compareRuntimeBaseline(regressed, loadRuntimeBaseline(baselinePath));
    assert.equal(regDiff.passed, false);
    assert.equal(regDiff.regressions.length, 2);
    const refused = writeRuntimeBaseline(baselinePath, regressed);
    assert.equal(refused.written, false);
    assert.equal(refused.reason, 'regression');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('cdp-client: RFC 6455 node:net fallback exchanges small and >70KB frames cleanly', async () => {
  const server = http.createServer();
  const sockets = new Set();
  server.on('upgrade', (req, socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    const key = req.headers['sec-websocket-key'];
    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n'
      + 'Upgrade: websocket\r\n'
      + 'Connection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    let buf = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        let len = buf[1] & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          offset = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          len = Number(buf.readBigUInt64BE(2));
          offset = 10;
        }
        if (buf.length < offset + 4 + len) return;
        const mask = buf.subarray(offset, offset + 4);
        const raw = buf.subarray(offset + 4, offset + 4 + len);
        buf = buf.subarray(offset + 4 + len);
        if (opcode === 0x8) { socket.end(); return; }
        const decoded = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i += 1) decoded[i] = raw[i] ^ mask[i & 3];
        // Echo back unmasked server frame
        let hdr;
        if (len < 126) {
          hdr = Buffer.from([0x81, len]);
        } else if (len < 65536) {
          hdr = Buffer.alloc(4);
          hdr[0] = 0x81;
          hdr[1] = 126;
          hdr.writeUInt16BE(len, 2);
        } else {
          hdr = Buffer.alloc(10);
          hdr[0] = 0x81;
          hdr[1] = 127;
          hdr.writeBigUInt64BE(BigInt(len), 2);
        }
        socket.write(Buffer.concat([hdr, decoded]));
      }
    });
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    const client = await createRfc6455Client(`ws://127.0.0.1:${port}/devtools/browser/test`, 5000);
    const received = [];
    const waitMsg = () => new Promise((resolve) => {
      const handler = (txt) => { received.push(txt); resolve(txt); };
      client.onMessage(handler);
    });

    const p1 = waitMsg();
    client.send(JSON.stringify({ id: 1, method: 'Browser.getVersion' }));
    const m1 = await p1;
    assert.equal(JSON.parse(m1).id, 1);

    // 70KB payload tests 64-bit extended payload length (len >= 65536)
    const big = 'A'.repeat(70000);
    const p2 = new Promise((resolve) => {
      client.onMessage((txt) => {
        if (txt.length === big.length) resolve(txt);
      });
    });
    client.send(big);
    const m2 = await p2;
    assert.equal(m2.length, 70000);
    client.close();
  } finally {
    for (const s of sockets) s.destroy();
    await new Promise((r) => server.close(r));
  }
});

test('cli-router & gate-qa: routes --url to runtime audit, keeps static default, and gate-qa opt-in only', () => {
  // 1. CLI routing: --url --help hits Runtime UX Audit
  const rtHelp = spawnSync(process.execPath, [PLAYBOOK_BIN, 'audit', '--url', 'http://localhost:3000', '--help'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(rtHelp.status, 0);
  assert.match(rtHelp.stdout, /Runtime UX Audit/);

  // 2. CLI arg validation: invalid --format rejected with exit 2
  assert.throws(() => parseRuntimeArgs(['--url', 'http://localhost:3000', '--format', 'xml']), /Invalid --format/);

  // 3. gate-qa opt-in check: absent .uxaudit.json -> no audit:runtime step
  const tmpNoCfg = fs.mkdtempSync(path.join(os.tmpdir(), 'play124-gate-nocfg-'));
  const tmpWithCfg = fs.mkdtempSync(path.join(os.tmpdir(), 'play124-gate-cfg-'));
  try {
    fs.writeFileSync(path.join(tmpNoCfg, 'package.json'), JSON.stringify({ name: 'demo', scripts: {} }));
    const stepsWithout = resolvePyramid(tmpNoCfg, { autonomous: true });
    assert.equal(stepsWithout.some((s) => s.id === 'audit:runtime'), false);

    fs.writeFileSync(path.join(tmpWithCfg, 'package.json'), JSON.stringify({ name: 'demo', scripts: {} }));
    fs.writeFileSync(
      path.join(tmpWithCfg, '.uxaudit.json'),
      JSON.stringify({ runtime: { url: 'http://127.0.0.1:4173' } }),
    );
    const stepsWith = resolvePyramid(tmpWithCfg, { autonomous: true });
    assert.equal(stepsWith.some((s) => s.id === 'audit:runtime'), true);
  } finally {
    fs.rmSync(tmpNoCfg, { recursive: true, force: true });
    fs.rmSync(tmpWithCfg, { recursive: true, force: true });
  }
});

test('E2E Chromium CDP: clean page passes with default 3-viewport matrix, screenshots, and RFC 6455 fallback', { skip: !DETECTED_BROWSER }, async () => {
  const cleanHtml = `<!doctype html>
  <html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; padding: 16px; font-family: sans-serif; background: #ffffff; color: #111827; }
      .actions { display: flex; gap: 12px; margin-top: 16px; }
      button { min-height: 44px; min-width: 88px; padding: 0 16px; font-size: 16px; white-space: nowrap; background: #1d4ed8; color: #ffffff; border: 0; border-radius: 6px; }
      p { font-size: 16px; line-height: 1.5; }
    </style>
  </head>
  <body>
    <main>
      <h1>Clean Runtime Page</h1>
      <p>Readable copy with valid contrast.</p>
      <div class="actions">
        <button type="button">Save</button>
        <button type="button">Cancel</button>
      </div>
    </main>
  </body>
  </html>`;

  const brokenHtml = `<!doctype html>
  <html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { margin: 0; padding: 16px; font-family: sans-serif; background: #ffffff; color: #111827; }
      .wide { width: 520px; height: 10px; background: #eee; }
      .tiny { width: 16px; height: 16px; padding: 0; font-size: 10px; }
      .clipped { width: 70px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 10px; color: #cbd5e1; }
      .occluded { position: relative; width: 44px; height: 44px; }
      .blocker { position: fixed; left: 0; top: 0; width: 360px; height: 300px; z-index: 50; background: rgba(0,0,0,0.05); }
    </style>
  </head>
  <body>
    <div class="wide"></div>
    <button class="tiny">X</button><button class="tiny">Y</button>
    <div class="clipped">very-long-email-address@example.com</div>
    <button class="occluded">Hidden</button>
    <div class="blocker"></div>
  </body>
  </html>`;

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url === '/broken' ? brokenHtml : cleanHtml);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'play124-e2e-'));

  try {
    // 1. Clean page via real CLI `playbook audit --url ... --screenshots ... --json`
    const shotDir = path.join(tmpDir, 'shots');
    const cleanRes = await runCliAsync(
      [PLAYBOOK_BIN, 'audit', '--url', `http://127.0.0.1:${port}/clean`, '--screenshots', shotDir, '--json', '--root', tmpDir],
      ROOT,
    );
    assert.equal(cleanRes.status, 0, `Expected exit 0, got ${cleanRes.status}: ${cleanRes.stdout} ${cleanRes.stderr}`);
    const cleanJson = JSON.parse(cleanRes.stdout);
    assert.equal(cleanJson.ok, true);
    assert.equal(cleanJson.scenarios.length, 3);
    assert.deepEqual(
      cleanJson.scenarios.map((s) => `${s.viewport.width}x${s.viewport.height}`),
      ['360x800', '375x812', '1280x800'],
    );
    assert.equal(cleanJson.screenshots.length, 3);
    for (const p of cleanJson.screenshots) assert.ok(fs.existsSync(p) && fs.statSync(p).size > 100);

    // 2. Broken page fails with exit 1 and detects real layout/touch/contrast/occlusion bugs
    const brokenRes = await runCliAsync(
      [PLAYBOOK_BIN, 'audit', '--url', `http://127.0.0.1:${port}/broken`, '--viewports', '360x800', '--json', '--root', tmpDir],
      ROOT,
    );
    assert.equal(brokenRes.status, 1);
    const brokenJson = JSON.parse(brokenRes.stdout);
    const brokenCodes = new Set(brokenJson.scenarios[0].issues.map((i) => i.code));
    assert.ok(brokenCodes.has('UX-RT-OVERFLOW'));
    assert.ok(brokenCodes.has('UX-RT-TOUCH-24'));
    assert.ok(brokenCodes.has('UX-RT-OCCLUSION'));
    assert.ok(brokenCodes.has('UX-RT-TEXT-CLIP'));
    assert.ok(brokenCodes.has('UX-RT-SMALL-TEXT'));
    assert.ok(brokenCodes.has('UX-RT-CONTRAST'));

    // 3. Direct programmatic run with forceFallback: true proves Node 18/20 RFC 6455 client works against real Chromium
    const fallbackRes = await runRuntimeAudit({
      root: tmpDir,
      url: `http://127.0.0.1:${port}/clean`,
      viewports: [{ name: '360x800', width: 360, height: 800, mobile: true }],
      forceFallback: true,
    });
    assert.equal(fallbackRes.ok, true);
    assert.equal(fallbackRes.scenarios[0].metrics.touch44Pct, 100);
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('E2E Chromium CDP: --cmd + --port server lifecycle starts, audits, and tears down cleanly', { skip: !DETECTED_BROWSER }, async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'play124-cmd-'));
  const serverFile = path.join(tmpDir, 'serve.mjs');
  // Reserve an ephemeral free port
  const probeSrv = http.createServer();
  await new Promise((r) => probeSrv.listen(0, '127.0.0.1', r));
  const freePort = probeSrv.address().port;
  await new Promise((r) => probeSrv.close(r));

  fs.writeFileSync(
    serverFile,
    `import http from 'node:http';
const s = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:16px;background:#fff;color:#111"><button style="min-width:48px;min-height:48px;background:#111;color:#fff;border:0">OK</button></body></html>');
});
s.listen(${freePort}, '127.0.0.1');
`,
  );

  try {
    const res = spawnSync(
      process.execPath,
      [
        PLAYBOOK_BIN, 'audit',
        '--cmd', `${process.execPath} ${serverFile}`,
        '--port', String(freePort),
        '--viewports', '360x800',
        '--json',
        '--root', tmpDir,
      ],
      { cwd: ROOT, encoding: 'utf8', timeout: 30000 },
    );
    assert.equal(res.status, 0, `Expected exit 0, got ${res.status}: ${res.stdout} ${res.stderr}`);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.ok, true);

    // Confirm server was torn down cleanly (port should refuse connections)
    const stillAlive = await new Promise((resolve) => {
      const req = http.get(`http://127.0.0.1:${freePort}/`, () => resolve(true));
      req.on('error', () => resolve(false));
    });
    assert.equal(stillAlive, false, 'Server started via --cmd must be stopped on exit');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
