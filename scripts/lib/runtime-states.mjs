/**
 * scripts/lib/runtime-states.mjs
 *
 * Declarative interactive states for `playbook audit --url/--cmd` (PLAY-125).
 * Configured optionally under `.uxaudit.json` -> `"runtime".states`.
 * Bounded to 4 safe DOM actions: click, focus, waitForSelector, waitMs.
 */

export const ALLOWED_ACTION_TYPES = ['click', 'focus', 'waitForSelector', 'waitMs'];
export const DEFAULT_ACTION_TIMEOUT_MS = 5000;
export const MAX_WAIT_MS = 15000;

function sanitizeStateName(raw) {
  const name = String(raw || '').trim();
  if (!name) throw new Error('Each runtime state must define a non-empty "name".');
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) {
    throw new Error(`Invalid runtime state name "${name}". Use only letters, digits, ".", "_", or "-".`);
  }
  return name;
}

function normalizeAction(raw, stateName, idx) {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Runtime state "${stateName}" action #${idx + 1} must be an object.`);
  }
  const type = String(raw.type || '').trim();
  if (!ALLOWED_ACTION_TYPES.includes(type)) {
    throw new Error(
      `Runtime state "${stateName}" action #${idx + 1} has unsupported type "${type}". Allowed: ${ALLOWED_ACTION_TYPES.join(', ')}.`,
    );
  }

  if (type === 'waitMs') {
    const ms = Number(raw.ms);
    if (!Number.isFinite(ms) || ms < 0 || ms > MAX_WAIT_MS) {
      throw new Error(`Runtime state "${stateName}" action #${idx + 1} (waitMs) requires "ms" between 0 and ${MAX_WAIT_MS}.`);
    }
    return { type, ms: Math.round(ms) };
  }

  const selector = typeof raw.selector === 'string' ? raw.selector.trim() : '';
  if (!selector) {
    throw new Error(`Runtime state "${stateName}" action #${idx + 1} (${type}) requires a non-empty "selector".`);
  }
  const timeoutMs = raw.timeoutMs === undefined ? DEFAULT_ACTION_TIMEOUT_MS : Number(raw.timeoutMs);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 60000) {
    throw new Error(`Runtime state "${stateName}" action #${idx + 1} (${type}) has invalid "timeoutMs".`);
  }

  const normalized = { type, selector, timeoutMs: Math.round(timeoutMs) };
  if (type === 'waitForSelector') {
    normalized.visible = raw.visible !== false;
  }
  return normalized;
}

function normalizeScopeList(raw, fieldName, stateName) {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw)) {
    throw new Error(`Runtime state "${stateName}" field "${fieldName}" must be an array of strings.`);
  }
  const cleaned = raw.map((v) => String(v || '').trim()).filter(Boolean);
  return cleaned.length ? cleaned : null;
}

export function normalizeRuntimeStates(rawStates) {
  if (rawStates === undefined || rawStates === null) return [];
  if (!Array.isArray(rawStates)) {
    throw new Error('".uxaudit.json" runtime.states must be an array.');
  }

  const seenNames = new Set();
  return rawStates.map((raw, i) => {
    if (!raw || typeof raw !== 'object') {
      throw new Error(`Runtime state at index ${i} must be an object.`);
    }
    const name = sanitizeStateName(raw.name);
    if (seenNames.has(name)) {
      throw new Error(`Duplicate runtime state name "${name}". State names must be unique.`);
    }
    seenNames.add(name);

    if (!Array.isArray(raw.actions) || raw.actions.length === 0) {
      throw new Error(`Runtime state "${name}" must define a non-empty "actions" array.`);
    }
    const actions = raw.actions.map((a, idx) => normalizeAction(a, name, idx));

    return {
      name,
      actions,
      viewports: normalizeScopeList(raw.viewports, 'viewports', name),
      themes: normalizeScopeList(raw.themes, 'themes', name)?.map((t) => t.toLowerCase()) || null,
      locales: normalizeScopeList(raw.locales, 'locales', name),
    };
  });
}

export function stateAppliesToContext(state, { viewport, theme, locale }) {
  if (state.themes && !state.themes.includes(String(theme || '').toLowerCase())) {
    return false;
  }
  if (state.locales && !state.locales.includes(String(locale || ''))) {
    return false;
  }
  if (state.viewports) {
    const dim = `${viewport.width}x${viewport.height}`;
    const vpName = String(viewport.name || '');
    const matched = state.viewports.some((token) => {
      const lower = token.toLowerCase();
      if (lower === 'mobile') return Boolean(viewport.mobile);
      if (lower === 'desktop') return !viewport.mobile;
      return token === dim || token === vpName;
    });
    if (!matched) return false;
  }
  return true;
}

function buildActionExpression(action) {
  const payload = JSON.stringify(action);
  return `(() => new Promise((resolve) => {
    const act = ${payload};
    if (act.type === 'waitMs') {
      setTimeout(() => resolve({ ok: true }), act.ms);
      return;
    }

    const isVisible = (el) => {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    const deadline = Date.now() + act.timeoutMs;
    const poll = () => {
      let el = null;
      try {
        el = document.querySelector(act.selector);
      } catch (err) {
        resolve({ ok: false, reason: 'Invalid CSS selector "' + act.selector + '": ' + err.message });
        return;
      }

      if (el) {
        if (act.type === 'waitForSelector') {
          if (!act.visible || isVisible(el)) {
            resolve({ ok: true });
            return;
          }
        } else if (act.type === 'click') {
          if (typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ block: 'center', inline: 'center' });
          }
          if (typeof el.click === 'function') {
            el.click();
          } else {
            el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          }
          resolve({ ok: true });
          return;
        } else if (act.type === 'focus') {
          if (typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ block: 'center', inline: 'center' });
          }
          if (typeof el.focus === 'function') el.focus();
          resolve({ ok: true });
          return;
        }
      }

      if (Date.now() >= deadline) {
        const msg = act.type === 'waitForSelector' && el && act.visible
          ? 'Selector "' + act.selector + '" exists in DOM but remained hidden after ' + act.timeoutMs + 'ms'
          : 'Selector "' + act.selector + '" not found after ' + act.timeoutMs + 'ms';
        resolve({ ok: false, reason: msg });
        return;
      }
      setTimeout(poll, 40);
    };
    poll();
  }))()`;
}

export async function executeStateActions(browser, state, { timeoutMs = 30000 } = {}) {
  for (let i = 0; i < state.actions.length; i += 1) {
    const action = state.actions[i];
    const stepTimeout = Math.max(timeoutMs, (action.timeoutMs || action.ms || 0) + 5000);
    const res = await browser.send('Runtime.evaluate', {
      expression: buildActionExpression(action),
      awaitPromise: true,
      returnByValue: true,
    }, stepTimeout);

    if (res.exceptionDetails) {
      return {
        ok: false,
        actionIndex: i,
        actionType: action.type,
        selector: action.selector || null,
        reason: res.exceptionDetails.text || 'Unexpected browser exception during state action',
      };
    }

    const outcome = res.result?.value;
    if (!outcome || !outcome.ok) {
      return {
        ok: false,
        actionIndex: i,
        actionType: action.type,
        selector: action.selector || null,
        reason: outcome?.reason || `Action "${action.type}" failed`,
      };
    }
  }

  await browser.send('Runtime.evaluate', {
    expression: 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))))',
    awaitPromise: true,
    returnByValue: true,
  }, timeoutMs);

  return { ok: true };
}

export function buildStateFailureEvaluation(state, failure) {
  const stepNum = (failure.actionIndex ?? 0) + 1;
  return {
    passed: false,
    metrics: null,
    issues: [{
      rule: 'UX-RT-STATE-ACTION',
      severity: 'ERROR',
      message: `State "${state.name}" failed at action #${stepNum} (${failure.actionType}): ${failure.reason}`,
    }],
  };
}
