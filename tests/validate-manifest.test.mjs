import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { validateManifest } from '../.agents/stacks/pwa/skills/pwa-assets-audit/scripts/validate-manifest.mjs';

function createTempDir(prefix = 'pwa-manifest-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('PWA Manifest Validator (PLAY-042)', () => {
  test('fails when no manifest is found in project', () => {
    const dir = createTempDir();
    const result = validateManifest({ root: dir });
    assert.equal(result.passed, false);
    assert.match(result.errors[0], /No PWA manifest found/);
  });

  test('fails on invalid JSON syntax', () => {
    const dir = createTempDir();
    fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'public', 'manifest.webmanifest'), '{ invalid json ');
    const result = validateManifest({ root: dir });
    assert.equal(result.passed, false);
    assert.match(result.errors[0], /not valid JSON/);
  });

  test('fails on missing required fields', () => {
    const dir = createTempDir();
    fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'public', 'manifest.webmanifest'),
      JSON.stringify({ short_name: 'App' }),
    );
    const result = validateManifest({ root: dir });
    assert.equal(result.passed, false);
    assert.ok(result.errors.some((e) => e.includes('"name"')));
    assert.ok(result.errors.some((e) => e.includes('"start_url"')));
    assert.ok(result.errors.some((e) => e.includes('"display"')));
    assert.ok(result.errors.some((e) => e.includes('"icons"')));
  });

  test('validates referenced icons existence on disk', () => {
    const dir = createTempDir();
    fs.mkdirSync(path.join(dir, 'public', 'icons'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'public', 'icons', 'icon-192.png'), 'fake-png');

    fs.writeFileSync(
      path.join(dir, 'public', 'manifest.webmanifest'),
      JSON.stringify({
        name: 'My PWA App',
        short_name: 'App',
        start_url: '/',
        display: 'standalone',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: '/icons/icon-missing.png', sizes: '512x512', type: 'image/png' },
        ],
      }),
    );
    const result = validateManifest({ root: dir });
    assert.equal(result.passed, false);
    assert.ok(result.errors.some((e) => e.includes('icon-missing.png')));
  });

  test('passes on fully valid PWA manifest with existing icons', () => {
    const dir = createTempDir();
    fs.mkdirSync(path.join(dir, 'public', 'icons'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'public', 'icons', 'icon-192.png'), 'fake-png');
    fs.writeFileSync(path.join(dir, 'public', 'icons', 'icon-512.png'), 'fake-png');

    fs.writeFileSync(
      path.join(dir, 'public', 'manifest.webmanifest'),
      JSON.stringify({
        id: '/',
        name: 'My PWA App',
        short_name: 'App',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#0f172a',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      }),
    );
    const result = validateManifest({ root: dir });
    assert.equal(result.passed, true);
    assert.equal(result.errors.length, 0);
    assert.equal(result.warnings.length, 0);
  });

  test('warns when manifest id is missing and errors when id contains ? or #', () => {
    const dir = createTempDir();
    fs.mkdirSync(path.join(dir, 'public', 'icons'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'public', 'icons', 'icon-192.png'), 'fake-png');

    const baseManifest = {
      name: 'My PWA App',
      short_name: 'App',
      start_url: '/',
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#0f172a',
      icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' }],
    };

    fs.writeFileSync(path.join(dir, 'public', 'manifest.webmanifest'), JSON.stringify(baseManifest));
    const missingId = validateManifest({ root: dir });
    assert.equal(missingId.passed, true);
    assert.ok(missingId.warnings.some((w) => w.includes('"id"')));

    fs.writeFileSync(
      path.join(dir, 'public', 'manifest.webmanifest'),
      JSON.stringify({ ...baseManifest, id: '/?v=1' }),
    );
    const queryId = validateManifest({ root: dir });
    assert.equal(queryId.passed, false);
    assert.ok(queryId.errors.some((e) => e.includes('"id"')));

    fs.writeFileSync(
      path.join(dir, 'public', 'manifest.webmanifest'),
      JSON.stringify({ ...baseManifest, id: '/#app' }),
    );
    const hashId = validateManifest({ root: dir });
    assert.equal(hashId.passed, false);
    assert.ok(hashId.errors.some((e) => e.includes('"id"')));
  });

  test('requires background_color on standalone/fullscreen/minimal-ui and warns on missing theme_color', () => {
    const dir = createTempDir();
    fs.mkdirSync(path.join(dir, 'public', 'icons'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'public', 'icons', 'icon-192.png'), 'fake-png');

    fs.writeFileSync(
      path.join(dir, 'public', 'manifest.webmanifest'),
      JSON.stringify({
        id: '/',
        name: 'My PWA App',
        short_name: 'App',
        start_url: '/',
        display: 'standalone',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' }],
      }),
    );
    const standaloneMissingBg = validateManifest({ root: dir });
    assert.equal(standaloneMissingBg.passed, false);
    assert.ok(standaloneMissingBg.errors.some((e) => e.includes('background_color')));
    assert.ok(standaloneMissingBg.warnings.some((w) => w.includes('theme_color')));

    fs.writeFileSync(
      path.join(dir, 'public', 'manifest.webmanifest'),
      JSON.stringify({
        id: '/',
        name: 'My PWA App',
        short_name: 'App',
        start_url: '/',
        display: 'browser',
        theme_color: '#0f172a',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' }],
      }),
    );
    const browserDisplay = validateManifest({ root: dir });
    assert.equal(browserDisplay.passed, true);
  });

  test('rejects cache-busting query params in HTML <link rel="manifest"> and allows invariant URLs', () => {
    const dir = createTempDir();
    fs.mkdirSync(path.join(dir, 'public', 'icons'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'public', 'icons', 'icon-192.png'), 'fake-png');
    fs.writeFileSync(
      path.join(dir, 'public', 'manifest.webmanifest'),
      JSON.stringify({
        id: '/',
        name: 'My PWA App',
        short_name: 'App',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#0f172a',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' }],
      }),
    );

    fs.writeFileSync(
      path.join(dir, 'index.html'),
      '<!doctype html><html><head><link rel="manifest" href="/manifest.webmanifest?v=abc123"></head></html>',
    );
    const bustedRoot = validateManifest({ root: dir });
    assert.equal(bustedRoot.passed, false);
    assert.ok(bustedRoot.errors.some((e) => e.includes('index.html') && e.includes('non-invariant')));

    fs.writeFileSync(
      path.join(dir, 'index.html'),
      '<!doctype html><html><head><link href="/manifest.webmanifest" rel="manifest"></head></html>',
    );
    fs.writeFileSync(
      path.join(dir, 'public', 'index.html'),
      '<!doctype html><html><head><link rel="manifest" href="/manifest.webmanifest?t=999"></head></html>',
    );
    const bustedPublic = validateManifest({ root: dir });
    assert.equal(bustedPublic.passed, false);
    assert.ok(bustedPublic.errors.some((e) => e.includes('public/index.html') && e.includes('non-invariant')));

    fs.writeFileSync(
      path.join(dir, 'public', 'index.html'),
      '<!doctype html><html><head><link rel="manifest" href="/manifest.webmanifest"></head></html>',
    );
    const clean = validateManifest({ root: dir });
    assert.equal(clean.passed, true);
  });

  test('warns when no maskable icon is declared', () => {
    const dir = createTempDir();
    fs.mkdirSync(path.join(dir, 'public', 'icons'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'public', 'icons', 'icon-192.png'), 'fake-png');
    fs.writeFileSync(
      path.join(dir, 'public', 'manifest.webmanifest'),
      JSON.stringify({
        id: '/',
        name: 'My PWA App',
        short_name: 'App',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#0f172a',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }],
      }),
    );
    const result = validateManifest({ root: dir });
    assert.equal(result.passed, true);
    assert.ok(result.warnings.some((w) => w.includes('maskable')));
  });
});
