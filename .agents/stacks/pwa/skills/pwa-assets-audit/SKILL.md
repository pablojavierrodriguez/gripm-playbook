---
name: pwa-assets-audit
description: Audits and validates Progressive Web App (PWA) consistency across manifest.webmanifest, app icons, maskable assets, service workers, and install prompts. Use when creating or modifying PWA manifests, icons, service workers, or mobile install config.
---

# PWA Assets & Manifest Audit

This skill audits and validates that Progressive Web App (PWA) resources are properly declared, exist on disk, and satisfy Android WebAPK and Android 12+ splash-screen requirements.

## Validation Script

Run the manifest and HTML entrypoint validator:

```bash
node .agents/stacks/pwa/skills/pwa-assets-audit/scripts/validate-manifest.mjs
```

## Non-Negotiable PWA Standards

1. **Invariant Manifest URL & Explicit `"id"`:**
   - Never append cache-busting query strings (`?v=hash`, `?t=...`) to `<link rel="manifest" href="/manifest.webmanifest">` in `index.html` or `public/index.html`.
   - Always declare an explicit, stable `"id": "/"` (without `?` or `#`) in `manifest.webmanifest` so Android WebAPK updates preserve app identity instead of failing or duplicating installs.
2. **Uniform Maskable Icon Scale Factor:**
   - Keep a single uniform scale factor across all `maskable` icon sizes (e.g. `192x192`, `512x512`) with all key artwork centered inside the 80% circular safe zone (inner 40% radius). Inconsistent padding across sizes causes visible zoom jumps on adaptive launchers.
3. **Android 12+ Splash Screen Background:**
   - Declare `"background_color"` (and `"theme_color"`) when `display` is `standalone`, `fullscreen`, or `minimal-ui`.
   - Ensure `maskable` icon PNGs use an opaque, solid background matching `background_color` (no transparent edges) so Android 12+ splash screens render cleanly without halo artifacts.
4. **Mandatory Visual Circular-Mask Inspection:**
   - Before committing any icon or manifest change, inspect the rendered PNGs under a circular mask in Chrome DevTools (`Application -> Manifest -> Show only the minimum safe area for maskable icons`) to confirm zero clipping or background mismatch.

## Audit Checklist

1. Verify `public/manifest.webmanifest` (or `manifest.webmanifest`) is valid JSON with `name`, `short_name`, `start_url`, `display`, `id`, `background_color`, and `theme_color`.
2. Verify `<link rel="manifest">` in `index.html` and `public/index.html` uses an invariant URL with zero query parameters.
3. Verify every icon `src` exists on disk and separate `any` and `maskable` icons are provided with consistent safe-zone scaling.
4. Validate `start_url` and `scope` against the router configuration and visually inspect `maskable` icons in DevTools.
