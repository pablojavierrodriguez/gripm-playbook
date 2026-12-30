/**
 * scripts/lib/runtime-probes.mjs
 *
 * Runtime UX invariant probes & pure evaluators.
 * Reuses physical-hit-test.mjs geometry for touch targets and elementFromPoint
 * occlusion, plus M3 spacing, WCAG reflow/clipping/contrast, and opt-in layout checks.
 */

import { computeEffectiveHitBox, evaluatePhysicalClickability } from './physical-hit-test.mjs';

export function parseCssColor(value) {
  if (!value || typeof value !== 'string') return null;
  const raw = value.trim().toLowerCase();
  if (raw === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  const hex = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1];
    const [r, g, b] = h.length === 3
      ? [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)]
      : [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    return { r, g, b, a: 1 };
  }

  const rgba = raw.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (!rgba) return null;
  let alpha = 1;
  if (rgba[4] !== undefined) {
    alpha = rgba[4].endsWith('%') ? parseFloat(rgba[4]) / 100 : parseFloat(rgba[4]);
  }
  return {
    r: Math.max(0, Math.min(255, Math.round(parseFloat(rgba[1])))),
    g: Math.max(0, Math.min(255, Math.round(parseFloat(rgba[2])))),
    b: Math.max(0, Math.min(255, Math.round(parseFloat(rgba[3])))),
    a: Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1,
  };
}

export function compositeRgba(fg, bg) {
  const a = fg.a + bg.a * (1 - fg.a);
  if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: Math.round((fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a),
    g: Math.round((fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a),
    b: Math.round((fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a),
    a,
  };
}

export function resolveEffectiveBackground(bgChain = [], baseFallback = { r: 255, g: 255, b: 255, a: 1 }) {
  let acc = { ...baseFallback, a: 1 };
  // bgChain is ordered nearest-element -> root; composite from root downward.
  for (let i = bgChain.length - 1; i >= 0; i -= 1) {
    const parsed = typeof bgChain[i] === 'string' ? parseCssColor(bgChain[i]) : bgChain[i];
    if (parsed && parsed.a > 0) {
      acc = compositeRgba(parsed, acc);
    }
  }
  return acc;
}

function channelLuminance(c8) {
  const s = c8 / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function contrastRatio(fg, bg) {
  const effFg = fg.a < 1 ? compositeRgba(fg, bg) : fg;
  const l1 = 0.2126 * channelLuminance(effFg.r) + 0.7152 * channelLuminance(effFg.g) + 0.0722 * channelLuminance(effFg.b);
  const l2 = 0.2126 * channelLuminance(bg.r) + 0.7152 * channelLuminance(bg.g) + 0.0722 * channelLuminance(bg.b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

function pairGapPx(a, b) {
  const horizOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const vertOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (vertOverlap > 4 && horizOverlap <= 0) return Math.max(b.left - a.right, a.left - b.right);
  if (horizOverlap > 4 && vertOverlap <= 0) return Math.max(b.top - a.bottom, a.top - b.bottom);
  if (horizOverlap > 0 && vertOverlap > 0) return 0;
  return Infinity;
}

/**
 * Pure evaluator for a collected DOM snapshot. Safe in pure Node unit tests.
 */
export function evaluateRuntimeSnapshot(snapshot, options = {}) {
  const viewport = snapshot?.viewport || { width: 375, height: 812, scrollWidth: 375, clientWidth: 375 };
  const expectedWidth = typeof options.expectedWidth === 'number' ? options.expectedWidth : viewport.width;
  const isMobile = typeof options.mobile === 'boolean' ? options.mobile : expectedWidth <= 480;
  const strict = Boolean(options.strict);
  const theme = options.theme || 'light';
  const baseCanvas = theme === 'dark'
    ? { r: 0, g: 0, b: 0, a: 1 }
    : { r: 255, g: 255, b: 255, a: 1 };

  const issues = [];
  const interactive = Array.isArray(snapshot?.interactive) ? snapshot.interactive : [];
  const textNodes = Array.isArray(snapshot?.textNodes) ? snapshot.textNodes : [];

  // 1. Horizontal overflow (WCAG 1.4.10)
  const layoutWidth = Math.min(viewport.clientWidth || expectedWidth, expectedWidth);
  const horizontalOverflowPx = Math.max(0, Math.round((viewport.scrollWidth || 0) - layoutWidth));
  if (horizontalOverflowPx > 1) {
    issues.push({
      code: 'UX-RT-OVERFLOW',
      severity: 'ERROR',
      message: `Page overflows horizontally by ${horizontalOverflowPx}px at ${expectedWidth}px width.`,
      hint: 'Check wide elements or missing min-w-0/overflow-x constraints on narrow viewports.',
    });
  }

  // 2. Touch targets (>= 24px WCAG 2.2 SC 2.5.8, >= 44px Apple HIG) & elementFromPoint occlusion
  let evaluatedTargets = 0;
  let pass24 = 0;
  let pass44 = 0;
  let touch44BelowCount = 0;
  let occludedCount = 0;
  let wrappedButtonCount = 0;
  const m3Candidates = [];

  for (const item of interactive) {
    const effBox = computeEffectiveHitBox(item.rect, item.styles || {}, item.afterStyle || null, item.beforeStyle || null);
    const label = item.label || `<${item.tag || 'control'}>`;

    if (!item.isInlineProseLink) {
      evaluatedTargets += 1;
      const meets24 = effBox.width >= 24 && effBox.height >= 24;
      const meets44 = effBox.width >= 44 && effBox.height >= 44;
      if (meets24) pass24 += 1;
      else {
        issues.push({
          code: 'UX-RT-TOUCH-24',
          severity: 'ERROR',
          element: label,
          message: `Tap target "${label}" is ${Math.round(effBox.width)}x${Math.round(effBox.height)}px (minimum 24x24px).`,
          hint: 'Increase padding or min-h/min-w so interactive controls are at least 24x24px (44x44px recommended on mobile).',
        });
      }
      if (meets44) pass44 += 1;
      else {
        touch44BelowCount += 1;
        if (isMobile) {
          issues.push({
            code: 'UX-RT-TOUCH-44',
            severity: strict ? 'ERROR' : 'WARNING',
            element: label,
            message: `Mobile tap target "${label}" is ${Math.round(effBox.width)}x${Math.round(effBox.height)}px (recommended 44x44px).`,
            hint: 'Use min-h-[44px] min-w-[44px] or pseudo-element hit expansion on mobile controls.',
          });
        }
      }

      if (!item.isFullWidthRow && (item.tag === 'button' || item.role === 'button' || item.isButtonStyled)) {
        m3Candidates.push({ label, box: effBox });
      }
    }

    if (item.hitCheck && item.hitCheck.inViewport) {
      const clickCheck = evaluatePhysicalClickability({
        rect: item.rect,
        styles: item.styles || {},
        afterStyle: item.afterStyle || null,
        beforeStyle: item.beforeStyle || null,
        viewport: { width: viewport.width, height: viewport.height },
        minTarget: 0,
        isHitOwned: item.hitCheck.owned,
        hitDescription: item.hitCheck.hitTag,
      });
      if (!item.hitCheck.owned) {
        occludedCount += 1;
        issues.push({
          code: 'UX-RT-OCCLUSION',
          severity: 'ERROR',
          element: label,
          message: `Control "${label}" is covered by ${item.hitCheck.hitTag || 'another element'} at (${clickCheck.center.x}, ${clickCheck.center.y}).`,
          hint: 'Check sticky headers, FABs, or z-index overlays overlapping interactive controls.',
        });
      }
    }

    if (item.isCompactButton && !item.allowWrap && (item.lineCount || 1) >= 2) {
      wrappedButtonCount += 1;
      issues.push({
        code: 'UX-RT-BUTTON-WRAP',
        severity: 'ERROR',
        element: label,
        message: `Compact button "${label}" wraps onto ${item.lineCount} lines.`,
        hint: 'Shorten the label for this locale, add whitespace-nowrap, or give the button more horizontal space.',
      });
    }
  }

  // 3. Material Design 3 adjacent button spacing (< 8dp)
  let m3SpacingViolations = 0;
  for (let i = 0; i < m3Candidates.length; i += 1) {
    for (let j = i + 1; j < m3Candidates.length; j += 1) {
      const gap = pairGapPx(m3Candidates[i].box, m3Candidates[j].box);
      if (gap < 8) {
        m3SpacingViolations += 1;
        issues.push({
          code: 'UX-RT-M3-SPACING',
          severity: 'ERROR',
          message: `Buttons "${m3Candidates[i].label}" and "${m3Candidates[j].label}" are only ${Math.round(gap)}px apart (minimum 8px).`,
          hint: 'Add at least 8px (gap-2) between adjacent buttons to prevent accidental taps.',
        });
      }
    }
  }

  // 4. Clipped text, mobile < 12px typography, and alpha-blended WCAG 2.1 AA contrast
  let clippedTextCount = 0;
  let smallTextCount = 0;
  let contrastChecked = 0;
  let contrastPass = 0;
  let contrastFailCount = 0;
  let contrastUnverifiableCount = 0;

  for (const node of textNodes) {
    const label = node.text || node.selector || 'text';
    if (!node.allowTruncate && (node.overflowX === 'hidden' || node.overflowX === 'clip') && (node.scrollWidth > node.clientWidth + 2)) {
      clippedTextCount += 1;
      issues.push({
        code: 'UX-RT-TEXT-CLIP',
        severity: 'ERROR',
        element: label,
        message: `Text "${label}" is clipped horizontally (${node.scrollWidth}px inside ${node.clientWidth}px).`,
        hint: 'Allow wrapping, shorten locale copy, or mark intentional ellipsis with data-allow-truncate.',
      });
    }

    if (isMobile && typeof node.fontSize === 'number' && node.fontSize > 0 && node.fontSize < 12) {
      smallTextCount += 1;
      issues.push({
        code: 'UX-RT-SMALL-TEXT',
        severity: 'ERROR',
        element: label,
        message: `Mobile text "${label}" is ${node.fontSize}px (minimum 12px).`,
        hint: 'Increase mobile font size to at least 12px for legibility.',
      });
    }

    if (node.hasNonDeterministicBg) {
      contrastUnverifiableCount += 1;
    } else if (node.color) {
      const fg = parseCssColor(node.color);
      if (fg && fg.a > 0) {
        const bg = resolveEffectiveBackground(node.bgChain || [], baseCanvas);
        const ratio = contrastRatio(fg, bg);
        const isLarge = (node.fontSize >= 24) || (node.fontSize >= 18.66 && (node.fontWeight || 400) >= 700);
        const required = isLarge ? 3.0 : 4.5;
        contrastChecked += 1;
        if (ratio >= required) {
          contrastPass += 1;
        } else {
          contrastFailCount += 1;
          issues.push({
            code: 'UX-RT-CONTRAST',
            severity: 'ERROR',
            element: label,
            message: `Text "${label}" has ${ratio}:1 contrast (WCAG AA requires ${required}:1).`,
            hint: 'Increase text/background contrast or surface opacity for this theme.',
          });
        }
      }
    }
  }

  // 5. Opt-in opinionated layout checks (ONLY when configured in .uxaudit.json -> runtime)
  let leftAxisViolations = 0;
  if (Array.isArray(options.leftAxisSelectors) && options.leftAxisSelectors.length >= 2) {
    const tolerance = typeof options.leftAxisTolerancePx === 'number' ? options.leftAxisTolerancePx : 2;
    const found = (snapshot?.leftAxis || []).filter((entry) => typeof entry.left === 'number');
    if (found.length >= 2) {
      const baseLeft = found[0].left;
      for (let i = 1; i < found.length; i += 1) {
        const delta = Math.abs(found[i].left - baseLeft);
        if (delta > tolerance) {
          leftAxisViolations += 1;
          issues.push({
            code: 'UX-RT-LEFT-AXIS',
            severity: 'ERROR',
            message: `Left edge of "${found[i].selector}" (${Math.round(found[i].left)}px) is misaligned with "${found[0].selector}" (${Math.round(baseLeft)}px) by ${Math.round(delta)}px.`,
            hint: 'Align horizontal container padding across header and page sections.',
          });
        }
      }
    }
  }

  let headerDensityViolations = 0;
  if (typeof options.headerMaxControls === 'number' && isMobile && typeof snapshot?.headerControls === 'number') {
    if (snapshot.headerControls > options.headerMaxControls) {
      headerDensityViolations += 1;
      issues.push({
        code: 'UX-RT-HEADER-DENSITY',
        severity: 'ERROR',
        message: `Mobile header has ${snapshot.headerControls} controls (configured maximum: ${options.headerMaxControls}).`,
        hint: 'Collapse secondary header actions into a menu on mobile instead of shrinking buttons.',
      });
    }
  }

  const touch24Pct = evaluatedTargets === 0 ? 100 : Math.round((pass24 / evaluatedTargets) * 1000) / 10;
  const touch44Pct = evaluatedTargets === 0 ? 100 : Math.round((pass44 / evaluatedTargets) * 1000) / 10;
  const smallTextMobilePct = (!isMobile || textNodes.length === 0) ? 0 : Math.round((smallTextCount / textNodes.length) * 1000) / 10;
  const contrastPassPct = contrastChecked === 0 ? 100 : Math.round((contrastPass / contrastChecked) * 1000) / 10;

  const metrics = {
    horizontalOverflowPx, touch24Pct, touch44Pct, touch44BelowCount, occludedCount,
    m3SpacingViolations, clippedTextCount, wrappedButtonCount, smallTextMobilePct,
    contrastPassPct, contrastFailCount, contrastUnverifiableCount,
    leftAxisViolations, headerDensityViolations,
  };
  return { passed: issues.every((i) => i.severity !== 'ERROR'), metrics, issues };
}

/**
 * Generates a self-contained browser expression that collects DOM geometry & styles.
 */
export function buildDomSnapshotExpression(options = {}) {
  const cfg = JSON.stringify({
    leftAxisSelectors: Array.isArray(options.leftAxisSelectors) ? options.leftAxisSelectors : [],
    headerSelector: typeof options.headerSelector === 'string' ? options.headerSelector : 'header',
    checkHeaderDensity: typeof options.headerMaxControls === 'number',
  });

  return `(() => {
    const cfg = ${cfg};
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pickStyle = (s) => (s ? {
      content: s.content, position: s.position, pointerEvents: s.pointerEvents,
      borderLeftWidth: s.borderLeftWidth, borderRightWidth: s.borderRightWidth,
      borderTopWidth: s.borderTopWidth, borderBottomWidth: s.borderBottomWidth,
      top: s.top, right: s.right, bottom: s.bottom, left: s.left, width: s.width, height: s.height,
    } : null);

    const isVisible = (el, cs) => {
      if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0.5 && r.height > 0.5;
    };

    const getLabel = (el) => {
      const aria = el.getAttribute('aria-label') || el.getAttribute('title');
      const txt = (el.innerText || el.textContent || '').trim().replace(/\\s+/g, ' ');
      const raw = aria || txt || el.id || el.tagName.toLowerCase();
      return raw.slice(0, 48);
    };

    const interactiveSel = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])';
    const interactive = [];
    for (const el of document.querySelectorAll(interactiveSel)) {
      const cs = window.getComputedStyle(el);
      if (!isVisible(el, cs)) continue;
      const r = el.getBoundingClientRect();
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute('role') || '';
      const isInlineProseLink = tag === 'a' && cs.display === 'inline' && Boolean(el.closest('p, li, dd, blockquote, article'));
      const isFullWidthRow = r.width >= vw * 0.85 || Boolean(el.closest('[role="listitem"], [role="menuitem"], [role="option"], summary, details'));
      const isButtonStyled = tag === 'button' || role === 'button' || (tag === 'a' && cs.display !== 'inline' && (parseFloat(cs.paddingLeft) >= 8 || cs.backgroundColor !== 'rgba(0, 0, 0, 0)'));
      const txt = (el.innerText || '').trim();
      const isCompactButton = isButtonStyled && !isFullWidthRow && r.width < vw * 0.75 && txt.length > 0 && txt.length <= 40;

      let lineCount = 1;
      if (isCompactButton) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const tops = new Set();
        for (const cr of range.getClientRects()) {
          if (cr.width > 1 && cr.height > 1) tops.add(Math.round(cr.top / 4));
        }
        lineCount = Math.max(1, tops.size);
      }

      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const inViewport = cx >= 0 && cx <= vw && cy >= 0 && cy <= vh;
      let hitCheck = { inViewport, owned: true, hitTag: null };
      if (inViewport) {
        const hit = document.elementFromPoint(cx, cy);
        const owned = Boolean(hit && (hit === el || el.contains(hit) || hit.contains(el)));
        hitCheck = {
          inViewport: true,
          owned,
          hitTag: hit ? '<' + hit.tagName.toLowerCase() + (hit.id ? '#' + hit.id : '') + '>' : null,
        };
      }

      interactive.push({
        label: getLabel(el), tag, role, isInlineProseLink, isFullWidthRow, isButtonStyled, isCompactButton,
        allowWrap: el.hasAttribute('data-allow-wrap'), lineCount,
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
        styles: pickStyle(cs),
        afterStyle: pickStyle(window.getComputedStyle(el, '::after')),
        beforeStyle: pickStyle(window.getComputedStyle(el, '::before')),
        hitCheck,
      });
    }

    const textNodes = [];
    const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'META', 'LINK', 'HEAD']);
    for (const el of document.querySelectorAll('body *')) {
      if (skipTags.has(el.tagName)) continue;
      let hasDirectText = false;
      for (const child of el.childNodes) {
        if (child.nodeType === 3 && child.nodeValue && child.nodeValue.trim().length > 0) {
          hasDirectText = true;
          break;
        }
      }
      if (!hasDirectText) continue;
      const cs = window.getComputedStyle(el);
      if (!isVisible(el, cs)) continue;
      if (cs.clip === 'rect(0px, 0px, 0px, 0px)' || (el.offsetWidth <= 1 && el.offsetHeight <= 1)) continue;

      const bgChain = [];
      let hasNonDeterministicBg = false;
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const ccs = window.getComputedStyle(cur);
        if (ccs.backgroundImage && ccs.backgroundImage !== 'none') hasNonDeterministicBg = true;
        if ((ccs.backdropFilter && ccs.backdropFilter !== 'none') || (ccs.webkitBackdropFilter && ccs.webkitBackdropFilter !== 'none')) {
          hasNonDeterministicBg = true;
        }
        if (ccs.mixBlendMode && ccs.mixBlendMode !== 'normal') hasNonDeterministicBg = true;
        bgChain.push(ccs.backgroundColor);
        cur = cur.parentElement;
      }

      textNodes.push({
        selector: el.tagName.toLowerCase() + (el.id ? '#' + el.id : ''),
        text: (el.innerText || el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 60),
        fontSize: parseFloat(cs.fontSize) || 16,
        fontWeight: parseInt(cs.fontWeight, 10) || 400,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        overflowX: cs.overflowX,
        textOverflow: cs.textOverflow,
        allowTruncate: el.hasAttribute('data-allow-truncate'),
        color: cs.color,
        bgChain,
        hasNonDeterministicBg,
      });
    }

    const leftAxis = [];
    for (const sel of cfg.leftAxisSelectors) {
      const target = document.querySelector(sel);
      if (target) {
        const r = target.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) leftAxis.push({ selector: sel, left: r.left });
      }
    }

    let headerControls = null;
    if (cfg.checkHeaderDensity) {
      const header = document.querySelector(cfg.headerSelector);
      if (header) {
        let count = 0;
        for (const el of header.querySelectorAll(interactiveSel)) {
          if (isVisible(el, window.getComputedStyle(el))) count += 1;
        }
        headerControls = count;
      }
    }

    return {
      viewport: {
        width: vw,
        height: vh,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      },
      interactive,
      textNodes,
      leftAxis,
      headerControls,
    };
  })()`;
}
