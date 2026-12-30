/**
 * scripts/lib/cdp-client.mjs
 *
 * Zero-dependency Chrome DevTools Protocol (CDP) client for Node >= 18.
 * Uses native globalThis.WebSocket when available (Node 22+) and falls back
 * to a minimal RFC 6455 client over node:net for Node 18/20.
 */

import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

function fileExists(p) {
  if (!p) return false;
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

function findPlaywrightChromium() {
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : null,
  ].filter(Boolean);

  for (const root of roots) {
    let entries;
    try {
      entries = fs.readdirSync(root).filter((n) => n.startsWith('chromium')).sort().reverse();
    } catch {
      continue;
    }
    for (const dir of entries) {
      const base = path.join(root, dir);
      const candidates = [
        path.join(base, 'chrome-linux64', 'chrome'),
        path.join(base, 'chrome-linux', 'chrome'),
        path.join(base, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
        path.join(base, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
        path.join(base, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        path.join(base, 'chrome-win64', 'chrome.exe'),
        path.join(base, 'chrome-win', 'chrome.exe'),
      ];
      for (const candidate of candidates) {
        if (fileExists(candidate)) return candidate;
      }
    }
  }
  return null;
}

export function discoverBrowser(explicitPath = null) {
  const direct = [explicitPath, process.env.PLAYBOOK_BROWSER, process.env.CHROME_PATH].filter(Boolean);
  for (const candidate of direct) {
    if (fileExists(candidate)) return candidate;
  }

  const osCandidates = process.platform === 'darwin'
    ? [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    ]
    : process.platform === 'win32'
      ? [
        path.join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      ]
      : [
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/snap/bin/chromium',
        '/usr/bin/microsoft-edge',
        '/usr/bin/brave-browser',
      ];

  for (const candidate of osCandidates) {
    if (fileExists(candidate)) return candidate;
  }

  return findPlaywrightChromium();
}

function encodeClientFrame(payloadBuf, opcode = 0x1) {
  const maskKey = crypto.randomBytes(4);
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(6);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | len;
    maskKey.copy(header, 2);
  } else if (len < 65536) {
    header = Buffer.alloc(8);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
    maskKey.copy(header, 4);
  } else {
    header = Buffer.alloc(14);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
    maskKey.copy(header, 10);
  }
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i += 1) {
    masked[i] = payloadBuf[i] ^ maskKey[i & 3];
  }
  return Buffer.concat([header, masked]);
}

/**
 * Minimal zero-deps RFC 6455 WebSocket client over node:net (Node 18/20 fallback).
 */
export function createRfc6455Client(wsUrl, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(wsUrl);
    const host = parsed.hostname || '127.0.0.1';
    const port = Number(parsed.port) || 80;
    const reqPath = `${parsed.pathname || '/'}${parsed.search || ''}`;
    const key = crypto.randomBytes(16).toString('base64');
    const expectedAccept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');

    const socket = net.createConnection({ host, port });
    let handshakeDone = false;
    let buffer = Buffer.alloc(0);
    let fragChunks = [];
    const messageHandlers = new Set();
    const closeHandlers = new Set();
    let closed = false;

    const timer = setTimeout(() => {
      if (!handshakeDone) {
        socket.destroy();
        reject(new Error(`CDP WebSocket handshake timed out after ${timeoutMs}ms`));
      }
    }, timeoutMs);
    timer.unref?.();

    function notifyClose() {
      if (closed) return;
      closed = true;
      for (const fn of closeHandlers) fn();
    }

    function drainFrames() {
      while (buffer.length >= 2) {
        const b0 = buffer[0];
        const b1 = buffer[1];
        const fin = (b0 & 0x80) !== 0;
        const opcode = b0 & 0x0f;
        const isMasked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;

        if (payloadLen === 126) {
          if (buffer.length < 4) return;
          payloadLen = buffer.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (buffer.length < 10) return;
          payloadLen = Number(buffer.readBigUInt64BE(2));
          offset = 10;
        }

        const maskBytes = isMasked ? 4 : 0;
        if (buffer.length < offset + maskBytes + payloadLen) return;

        let payload = buffer.subarray(offset + maskBytes, offset + maskBytes + payloadLen);
        if (isMasked) {
          const mask = buffer.subarray(offset, offset + 4);
          const unmasked = Buffer.allocUnsafe(payloadLen);
          for (let i = 0; i < payloadLen; i += 1) unmasked[i] = payload[i] ^ mask[i & 3];
          payload = unmasked;
        }
        buffer = buffer.subarray(offset + maskBytes + payloadLen);

        if (opcode === 0x8) {
          socket.end();
          notifyClose();
          return;
        }
        if (opcode === 0x9) {
          socket.write(encodeClientFrame(payload, 0xA));
          continue;
        }
        if (opcode === 0xA) continue;
        if (opcode === 0x1 || opcode === 0x2 || opcode === 0x0) {
          fragChunks.push(Buffer.from(payload));
          if (fin) {
            const text = Buffer.concat(fragChunks).toString('utf8');
            fragChunks = [];
            for (const fn of messageHandlers) fn(text);
          }
        }
      }
    }

    socket.on('connect', () => {
      const req = [
        `GET ${reqPath} HTTP/1.1`,
        `Host: ${host}:${port}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${key}`,
        'Sec-WebSocket-Version: 13',
        '',
        '',
      ].join('\r\n');
      socket.write(req);
    });

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (!handshakeDone) {
        const headerEnd = buffer.indexOf('\r\n\r\n');
        if (headerEnd === -1) return;
        const headerText = buffer.subarray(0, headerEnd).toString('utf8');
        buffer = buffer.subarray(headerEnd + 4);
        if (!/^HTTP\/1\.1 101\b/i.test(headerText) || !headerText.includes(expectedAccept)) {
          clearTimeout(timer);
          socket.destroy();
          reject(new Error('CDP WebSocket upgrade failed'));
          return;
        }
        handshakeDone = true;
        clearTimeout(timer);
        resolve({
          send(text) { if (!closed) socket.write(encodeClientFrame(Buffer.from(String(text), 'utf8'), 0x1)); },
          onMessage(fn) { messageHandlers.add(fn); },
          onClose(fn) { closeHandlers.add(fn); },
          close() {
            if (closed) return;
            try { socket.write(encodeClientFrame(Buffer.alloc(0), 0x8)); } catch {}
            socket.end();
            socket.destroy();
            notifyClose();
          },
        });
      }
      if (handshakeDone && buffer.length > 0) drainFrames();
    });

    socket.on('error', (err) => {
      clearTimeout(timer);
      if (!handshakeDone) reject(err);
      notifyClose();
    });

    socket.on('close', () => {
      clearTimeout(timer);
      notifyClose();
    });
  });
}

export async function connectCdpSocket(wsUrl, options = {}) {
  const timeoutMs = options.timeoutMs ?? 15000;
  if (!options.forceFallback && typeof globalThis.WebSocket === 'function') {
    return new Promise((resolve, reject) => {
      const ws = new globalThis.WebSocket(wsUrl);
      const messageHandlers = new Set();
      const closeHandlers = new Set();
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch {}
          reject(new Error(`CDP WebSocket open timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);
      timer.unref?.();

      ws.addEventListener('open', () => {
        settled = true;
        clearTimeout(timer);
        resolve({
          send(text) { if (ws.readyState === 1) ws.send(text); },
          onMessage(fn) { messageHandlers.add(fn); },
          onClose(fn) { closeHandlers.add(fn); },
          close() { try { ws.close(); } catch {} },
        });
      });

      ws.addEventListener('message', (ev) => {
        const data = typeof ev.data === 'string' ? ev.data : String(ev.data);
        for (const fn of messageHandlers) fn(data);
      });
      ws.addEventListener('close', () => { for (const fn of closeHandlers) fn(); });
      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        if (!settled) { settled = true; reject(new Error(err?.message || 'CDP WebSocket connection error')); }
      });
    });
  }

  return createRfc6455Client(wsUrl, timeoutMs);
}

function waitForBrowserWsUrl(child, timeoutMs) {
  return new Promise((resolve, reject) => {
    let stderrBuf = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Timed out waiting for headless browser DevTools URL (${timeoutMs}ms)`));
      }
    }, timeoutMs);
    timer.unref?.();

    const onData = (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve(match[1]);
      }
    };

    child.stderr?.on('data', onData);
    child.once('exit', (code, signal) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        const tail = stderrBuf.trim().split('\n').slice(-4).join(' | ');
        reject(new Error(`Browser exited before DevTools was ready (code=${code}, signal=${signal})${tail ? `: ${tail}` : ''}`));
      }
    });
    child.once('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

export async function launchBrowserSession(options = {}) {
  const browserPath = discoverBrowser(options.browserPath);
  if (!browserPath) {
    const err = new Error('No Chrome/Chromium browser found. Install Chromium or pass --browser <path>.');
    err.code = 'NO_BROWSER';
    throw err;
  }

  const timeoutMs = options.timeoutMs ?? 20000;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playbook-ux-runtime-'));
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--disable-default-apps',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];

  const child = spawn(browserPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let socket = null;
  let closed = false;
  let nextId = 1;
  const pending = new Map();
  const eventWaiters = [];

  async function close() {
    if (closed) return;
    closed = true;
    for (const [, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error('CDP session closed'));
    }
    pending.clear();
    try {
      socket?.send(JSON.stringify({ id: nextId++, method: 'Browser.close', params: {} }));
    } catch {}
    try { socket?.close(); } catch {}

    if (child.exitCode === null && !child.killed) {
      try { child.kill('SIGTERM'); } catch {}
      await new Promise((r) => {
        const t = setTimeout(() => {
          try { child.kill('SIGKILL'); } catch {}
          r();
        }, 1200);
        t.unref?.();
        child.once('exit', () => { clearTimeout(t); r(); });
      });
    }
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  try {
    const wsUrl = await waitForBrowserWsUrl(child, timeoutMs);
    socket = await connectCdpSocket(wsUrl, { timeoutMs, forceFallback: options.forceFallback });

    socket.onMessage((raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (msg.id && pending.has(msg.id)) {
        const entry = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message || 'error'}`));
        else entry.resolve(msg.result || {});
        return;
      }
      if (msg.method) {
        for (let i = eventWaiters.length - 1; i >= 0; i -= 1) {
          const waiter = eventWaiters[i];
          if (waiter.method === msg.method && (!waiter.sessionId || waiter.sessionId === msg.sessionId)) {
            eventWaiters.splice(i, 1);
            clearTimeout(waiter.timer);
            waiter.resolve(msg.params || {});
          }
        }
      }
    });

    socket.onClose(() => {
      for (const [, entry] of pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('CDP socket closed unexpectedly'));
      }
      pending.clear();
    });

    const sendRaw = (method, params = {}, sessionId = null, cmdTimeoutMs = timeoutMs) => new Promise((resolve, reject) => {
      const id = nextId++;
      const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP command timed out: ${method}`));
      }, cmdTimeoutMs);
      timer.unref?.();
      pending.set(id, { resolve, reject, timer, method });
      socket.send(JSON.stringify(payload));
    });

    const { targetId } = await sendRaw('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await sendRaw('Target.attachToTarget', { targetId, flatten: true });
    await sendRaw('Page.enable', {}, sessionId);
    await sendRaw('Runtime.enable', {}, sessionId);

    return {
      browserPath,
      sessionId,
      send(method, params = {}, cmdTimeoutMs = timeoutMs) {
        return sendRaw(method, params, sessionId, cmdTimeoutMs);
      },
      waitForEvent(method, waitTimeoutMs = timeoutMs) {
        return new Promise((resolve, reject) => {
          const waiter = { method, sessionId, resolve, reject, timer: null };
          waiter.timer = setTimeout(() => {
            const idx = eventWaiters.indexOf(waiter);
            if (idx !== -1) eventWaiters.splice(idx, 1);
            reject(new Error(`Timed out waiting for CDP event: ${method}`));
          }, waitTimeoutMs);
          waiter.timer.unref?.();
          eventWaiters.push(waiter);
        });
      },
      close,
    };
  } catch (err) {
    await close();
    throw err;
  }
}
