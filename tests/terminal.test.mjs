/**
 * tests/terminal.test.mjs
 *
 * Regression tests for interactive stdin prompt handling in scripts/lib/terminal.mjs (PLAY-109).
 * Verifies that readLine() pauses process.stdin after resolving so Node's event loop
 * drains cleanly even while stdin remains open (matching a real TTY), and that
 * sequential or buffered multi-line answers are never dropped.
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TERMINAL_URL = pathToFileURL(path.join(ROOT, 'scripts', 'lib', 'terminal.mjs')).href;
const SYNC_SCRIPT = path.join(ROOT, 'scripts', 'sync-playbook.mjs');

/**
 * Spawns a child Node process with stdin kept open (simulating a live TTY where
 * EOF is never sent) and fails with a timeout error if the event loop hangs.
 */
function runInteractiveScript(code, inputs, { timeoutMs = 4000, stepDelayMs = 40 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
      cwd: ROOT,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, NO_COLOR: '1' },
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`Child process hung for ${timeoutMs}ms (unpaused stdin handle).\nstdout:\n${stdout}\nstderr:\n${stderr}`));
    }, timeoutMs);

    child.on('exit', (exitCode, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ exitCode, signal, stdout, stderr });
    });

    // Feed answers without closing child.stdin so an unpaused stdin handle will keep the child alive.
    let delay = stepDelayMs;
    for (const chunk of inputs) {
      setTimeout(() => {
        if (!settled && !child.stdin.destroyed) {
          child.stdin.write(chunk);
        }
      }, delay);
      delay += stepDelayMs;
    }
  });
}

describe('terminal.mjs interactive prompt lifecycle (PLAY-109)', () => {
  test('process exits cleanly after promptConfirm without closing stdin (no event-loop hang)', async () => {
    const script = `
      Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
      const { promptConfirm } = await import(${JSON.stringify(TERMINAL_URL)});
      const ok = await promptConfirm('Overwrite file?', false);
      console.log('RESULT:' + JSON.stringify({ ok }));
    `;

    const res = await runInteractiveScript(script, ['y\n']);
    assert.equal(res.exitCode, 0, `expected exit 0, got ${res.exitCode}\nstderr: ${res.stderr}`);
    assert.match(res.stdout, /RESULT:\{"ok":true\}/);
  });

  test('sequential interactive prompts (promptConfirm, promptText, promptSelect) read all answers and exit cleanly', async () => {
    const script = `
      Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
      const { promptConfirm, promptText, promptSelect } = await import(${JSON.stringify(TERMINAL_URL)});
      const a = await promptConfirm('Continue?', false);
      const b = await promptText('Project name', 'demo');
      const c = await promptSelect('Mode', [
        { value: 'fast', label: 'Fast' },
        { value: 'full', label: 'Full' },
      ], 'fast');
      console.log('RESULT:' + JSON.stringify({ a, b, c }));
    `;

    const res = await runInteractiveScript(script, ['y\n', 'acme-app\n', '2\n']);
    assert.equal(res.exitCode, 0, `expected exit 0, got ${res.exitCode}\nstderr: ${res.stderr}`);
    assert.match(res.stdout, /RESULT:\{"a":true,"b":"acme-app","c":"full"\}/);
  });

  test('buffered multi-line chunk across consecutive prompts does not drop lines or hang', async () => {
    const script = `
      Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
      const { promptConfirm, promptText, promptSelect } = await import(${JSON.stringify(TERMINAL_URL)});
      const a = await promptConfirm('First?', false);
      const b = await promptText('Second', 'default');
      const c = await promptSelect('Third', [
        { value: 'one', label: 'One' },
        { value: 'two', label: 'Two' },
      ], 'one');
      console.log('RESULT:' + JSON.stringify({ a, b, c }));
    `;

    const res = await runInteractiveScript(script, ['y\nhello-world\n2\n']);
    assert.equal(res.exitCode, 0, `expected exit 0, got ${res.exitCode}\nstderr: ${res.stderr}`);
    assert.match(res.stdout, /RESULT:\{"a":true,"b":"hello-world","c":"two"\}/);
  });

  test('sync-playbook.mjs exits cleanly immediately after interactive overwrite prompt', async () => {
    const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gripm-sync-src-'));
    const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gripm-sync-tty-'));
    try {
      const manifest = {
        version: '3.1.0',
        core: ['.agents/STATE_MACHINE.md'],
      };
      fs.writeFileSync(path.join(srcDir, '.playbook-manifest.json'), JSON.stringify(manifest), 'utf8');
      fs.mkdirSync(path.join(srcDir, '.agents'), { recursive: true });
      fs.writeFileSync(path.join(srcDir, '.agents', 'STATE_MACHINE.md'), '# State Machine v1\n', 'utf8');

      // Initial sync into targetDir
      const { runPlaybookSync } = await import(pathToFileURL(SYNC_SCRIPT).href);
      await runPlaybookSync(targetDir, { source: srcDir, yes: true, quiet: true });

      // Update upstream file while keeping local file managed so interactive sync prompts before overwriting.
      fs.writeFileSync(path.join(srcDir, '.agents', 'STATE_MACHINE.md'), '# State Machine v2\n', 'utf8');

      const syncRunner = `
        Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
        process.chdir(${JSON.stringify(targetDir)});
        process.argv = [process.execPath, ${JSON.stringify(SYNC_SCRIPT)}, '--source', ${JSON.stringify(srcDir)}];
        await import(${JSON.stringify(pathToFileURL(SYNC_SCRIPT).href)});
      `;

      // Answer "n" -> keeps local file (exitCode 1) and must exit immediately after Summary.
      const resNo = await runInteractiveScript(syncRunner, ['n\n'], { timeoutMs: 4000, stepDelayMs: 120 });
      assert.equal(resNo.exitCode, 1, `expected exit 1 (skipped by user), got ${resNo.exitCode}\nstdout:\n${resNo.stdout}\nstderr:\n${resNo.stderr}`);
      assert.match(resNo.stdout, /Overwrite locally modified \.agents\/STATE_MACHINE\.md\?/);
      assert.match(resNo.stdout, /Summary/);
    } finally {
      fs.rmSync(srcDir, { recursive: true, force: true });
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
  });
});
