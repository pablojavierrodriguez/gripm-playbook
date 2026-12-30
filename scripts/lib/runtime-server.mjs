/**
 * scripts/lib/runtime-server.mjs
 *
 * Manages an optional local dev/preview server lifecycle for runtime UX audits:
 * spawns --cmd, waits until http://127.0.0.1:<port> responds, and guarantees
 * process-tree teardown on exit or failure.
 */

import http from 'node:http';
import { spawn } from 'node:child_process';

function probeHttpOnce(url, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve({ ready: true, statusCode: res.statusCode || 200 });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ ready: false });
    });
    req.on('error', () => {
      resolve({ ready: false });
    });
  });
}

function killProcessTree(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) {
      resolve();
      return;
    }

    const sendSignal = (sig) => {
      try {
        if (process.platform !== 'win32' && child.pid) {
          process.kill(-child.pid, sig);
        } else {
          child.kill(sig);
        }
      } catch {
        try { child.kill(sig); } catch {}
      }
    };

    const done = () => {
      clearTimeout(killTimer);
      clearTimeout(hardTimer);
      resolve();
    };

    child.once('exit', done);
    sendSignal('SIGTERM');

    const killTimer = setTimeout(() => {
      if (child.exitCode === null) sendSignal('SIGKILL');
    }, 1500);
    killTimer.unref?.();

    const hardTimer = setTimeout(done, 3000);
    hardTimer.unref?.();
  });
}

/**
 * Starts a local server command and polls until the target port answers HTTP.
 */
export async function startTargetServer(options = {}) {
  const {
    cmd,
    port,
    host = '127.0.0.1',
    cwd = process.cwd(),
    readyTimeoutMs = 30000,
    pollIntervalMs = 200,
  } = options;

  if (!cmd || typeof cmd !== 'string') {
    throw new Error('startTargetServer requires a non-empty --cmd string.');
  }
  const numericPort = Number(port);
  if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
    throw new Error(`Invalid --port "${port}". Expected an integer between 1 and 65535.`);
  }

  const url = `http://${host}:${numericPort}/`;
  const child = spawn(cmd, {
    cwd,
    shell: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(numericPort) },
  });

  let logTail = '';
  const appendLog = (chunk) => {
    logTail = (logTail + chunk.toString('utf8')).slice(-2000);
  };
  child.stdout?.on('data', appendLog);
  child.stderr?.on('data', appendLog);

  let exited = false;
  let exitInfo = null;
  child.once('exit', (code, signal) => {
    exited = true;
    exitInfo = { code, signal };
  });

  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await killProcessTree(child);
  };

  const deadline = Date.now() + readyTimeoutMs;
  while (Date.now() < deadline) {
    if (exited) {
      await stop();
      const tail = logTail.trim().split('\n').slice(-4).join(' | ');
      throw new Error(
        `Server command exited before port ${numericPort} became ready (code=${exitInfo?.code}, signal=${exitInfo?.signal})${tail ? `: ${tail}` : ''}`,
      );
    }
    const probe = await probeHttpOnce(url, Math.min(1500, Math.max(250, deadline - Date.now())));
    if (probe.ready) {
      return { url, port: numericPort, pid: child.pid, stop };
    }
    await new Promise((r) => {
      const t = setTimeout(r, pollIntervalMs);
      t.unref?.();
    });
  }

  await stop();
  const tail = logTail.trim().split('\n').slice(-4).join(' | ');
  throw new Error(`Timed out after ${Math.round(readyTimeoutMs / 1000)}s waiting for server at ${url}${tail ? `: ${tail}` : ''}`);
}
