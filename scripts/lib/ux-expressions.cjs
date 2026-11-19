'use strict';

/**
 * scripts/lib/ux-expressions.cjs
 *
 * JSX expression evaluation and regex-matching helpers for the UX static code auditor.
 */

/** Stands in for a label expression that survived `stripExpressions`. */
const EXPRESSION_LABEL = 'label';

const MEMBER_EXPR_RE = /^[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*$/;
const LABEL_SEMANTIC_RE = /(label|title|text|name|caption|heading|message|placeholder|summary|subtitle)/i;
const REGEX_CACHE = new Map();

function compileRegex(pattern) {
  if (pattern instanceof RegExp) {
    return pattern.global || pattern.sticky
      ? new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''))
      : pattern;
  }
  if (typeof pattern !== 'string' || !pattern) return null;
  if (REGEX_CACHE.has(pattern)) return REGEX_CACHE.get(pattern);
  try {
    const compiled = new RegExp(pattern);
    REGEX_CACHE.set(pattern, compiled);
    return compiled;
  } catch {
    REGEX_CACHE.set(pattern, null);
    return null;
  }
}

function anyRegexIn(target, patterns) {
  if (!Array.isArray(patterns) || !patterns.length) return false;
  return patterns.some((pattern) => {
    const regex = compileRegex(pattern);
    return regex ? regex.test(target) : false;
  });
}

/**
 * Removes `{...}` expression containers, respecting nesting and quotes.
 *
 * A JSX expression renders whatever it evaluates to, not its own source, so the
 * source cannot be read as visible text - with one exception, `keep`. An
 * expression sitting in the CHILD LIST that is itself a label does render text:
 * `{t('header.newItem')}` is the whole reason an internationalized control used
 * to be indistinguishable from an icon-only one.
 */
function stripExpressions(source, keep = () => false) {
  let result = '';
  let i = 0;

  while (i < source.length) {
    if (source[i] === '{') {
      const exprStart = i;
      let depth = 0;
      let inQuote = null;

      while (i < source.length) {
        const ch = source[i];

        if (inQuote) {
          if (ch === '\\') {
            i += 2;
            continue;
          }
          if (ch === inQuote) inQuote = null;
          i += 1;
          continue;
        }

        if (ch === '"' || ch === "'" || ch === '`') {
          inQuote = ch;
          i += 1;
          continue;
        }

        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            break;
          }
        }
        i += 1;
      }

      const inner = source.slice(exprStart + 1, i - 1);
      if (keep(inner)) {
        result += EXPRESSION_LABEL;
      }
      continue;
    }

    result += source[i];
    i += 1;
  }

  return result;
}

function unwrapOuterParens(expr) {
  let current = expr.trim();
  while (current.startsWith('(') && current.endsWith(')')) {
    let depth = 0;
    let inQuote = null;
    let closesAtEnd = false;
    for (let i = 0; i < current.length; i += 1) {
      const ch = current[i];
      if (inQuote) {
        if (ch === '\\') {
          i += 1;
          continue;
        }
        if (ch === inQuote) inQuote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inQuote = ch;
        continue;
      }
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) {
          closesAtEnd = i === current.length - 1;
          break;
        }
      }
    }
    if (!closesAtEnd) break;
    current = current.slice(1, -1).trim();
  }
  return current;
}

function findTopLevelOperators(expr) {
  let depth = 0;
  let inQuote = null;
  let ternaryQuestion = -1;
  let ternaryColon = -1;
  let lastFallbackAt = -1;
  let ternaryDepth = 0;

  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];

    if (inQuote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === inQuote) inQuote = null;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      inQuote = ch;
      continue;
    }

    if (ch === '(' || ch === '[' || ch === '{') {
      depth += 1;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      if (depth > 0) depth -= 1;
      continue;
    }

    if (depth !== 0) continue;

    if (ch === '?' && expr[i + 1] === '.') {
      i += 1;
      continue;
    }
    if ((ch === '?' && expr[i + 1] === '?') || (ch === '|' && expr[i + 1] === '|')) {
      if (ternaryDepth === 0) lastFallbackAt = i;
      i += 1;
      continue;
    }
    if (ch === '?') {
      if (ternaryQuestion === -1) ternaryQuestion = i;
      ternaryDepth += 1;
      continue;
    }
    if (ch === ':' && ternaryDepth > 0) {
      ternaryDepth -= 1;
      if (ternaryDepth === 0 && ternaryColon === -1) {
        ternaryColon = i;
      }
    }
  }

  return { ternaryQuestion, ternaryColon, lastFallbackAt };
}

/**
 * Tests whether an expression sitting directly in the child list renders a label.
 *
 * Translation helpers, string literals, label-semantic member expressions,
 * nullish/logical fallbacks and ternary expressions whose branches are labels
 * all produce visible text.
 */
function isTextExpression(inner) {
  const trimmed = unwrapOuterParens(inner);
  if (!trimmed) return false;

  // Translation helpers: `t('key')`, `i18n.t('key')`, `formatMessage({ id: 'x' })`.
  if (/\b(?:t|formatMessage|msg)\s*\(/.test(trimmed)) return true;

  // Non-empty string or template literal: `{'Submit'}`, `` {`${label}`} ``.
  const quoteMatch = trimmed.match(/^(['"`])(.*)\1$/s);
  if (quoteMatch) {
    return quoteMatch[2].trim().length > 0;
  }

  // Identifier or dotted/optional-chaining member expression with label semantics.
  if (MEMBER_EXPR_RE.test(trimmed)) {
    const segments = trimmed.split(/\??\./);
    const terminal = segments[segments.length - 1];
    if (LABEL_SEMANTIC_RE.test(terminal)) return true;
  }

  const { ternaryQuestion, ternaryColon, lastFallbackAt } = findTopLevelOperators(trimmed);

  // Ternary where either branch could be a label: `{loading ? 'Saving...' : 'Save'}`.
  if (ternaryQuestion !== -1 && ternaryColon > ternaryQuestion) {
    const left = trimmed.slice(ternaryQuestion + 1, ternaryColon).trim();
    const right = trimmed.slice(ternaryColon + 1).trim();
    if (isTextExpression(left) || isTextExpression(right)) return true;
  }

  // Nullish / logical fallback (`a ?? b`, `a || b`) where the fallback branch renders text.
  if (lastFallbackAt !== -1) {
    const fallback = trimmed.slice(lastFallbackAt + 2).trim();
    if (isTextExpression(fallback)) return true;
  }

  return false;
}

module.exports = {
  EXPRESSION_LABEL,
  stripExpressions,
  unwrapOuterParens,
  findTopLevelOperators,
  isTextExpression,
  compileRegex,
  anyRegexIn,
};
