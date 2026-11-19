#!/usr/bin/env node

/**
 * scripts/validate-commit-msg.mjs
 *
 * Mechanical validator for Git commit messages (PLAY-047 / DEV-339 / DEV-345).
 * Enforces Conventional Commits syntax, mandatory English language rules, and Anti-Em-Dash policy.
 *
 * Usage:
 *   node scripts/validate-commit-msg.mjs <commit_msg_file>
 *   node scripts/validate-commit-msg.mjs --message "feat(gate): add validation"
 *   node scripts/validate-commit-msg.mjs --message "feat: agrega validacion" --lang es
 *
 * Exit codes: 0 valid · 1 rejected · 2 fatal usage error
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDirectEntrypoint } from './lib/cli-router.mjs';
import { c } from './lib/terminal.mjs';
import { readLock } from './lib/sync-classifier.mjs';
import {
  VALID_TIERS,
  VALID_COMMIT_LANGUAGES,
  normalizeTier,
  normalizeCommitLanguage,
} from './lib/tier-templates.mjs';

const __filename = fileURLToPath(import.meta.url);

export const CONVENTIONAL_COMMIT_REGEX =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert|release)(?:\([a-zA-Z0-9_.\-\/#]+\))?!?: (.+)$/;

export const IGNORED_PREFIXES = [
  /^Merge (?:branch|pull request|remote-tracking branch|tag)\b/i,
  /^(?:v?\d+\.\d+\.\d+|Release v?\d+\.\d+\.\d+)/,
  /^Revert "[^"]+"/,
  /^(?:fixup|squash)! /,
];

export const SPANISH_PATTERNS = [
  /\b(agrega|agregado|agregar|agrego|agregó|anade|anadido|anadir|añade|añadido|añadir|añado|añadió|crea|crear|creado|creo|creó|corrige|corregido|corregir|corrijo|corrigió|arregla|arreglar|arreglado|arreglo|arregló)\b/i,
  /\b(elimina|eliminar|eliminado|elimino|eliminó|borra|borrar|borrado|borro|borró|actualiza|actualizar|actualizado|actualizo|actualizó|cambia|cambiar|cambiado|cambio|cambió)\b/i,
  /\b(modifica|modificar|modificado|modifico|modificó|resuelve|resolver|resuelto|resuelvo|resolvió|implementa|implementar|implementado|implemento|implementó|unifica|unificar|unificado)\b/i,
  /\b(mejora|mejorar|mejorado|refactoriza|refactorizar|refactorizado|configura|configurar|configurado|limpia|limpiar|limpiado|ajuste|ajustes|ajusta|ajustar|ajustado)\b/i,
  /\b(sincroniza|sincronizar|sincronizado|renombra|renombrar|renombrado|desacopla|desacoplar|desacoplado)\b/i,
  /\b(soporte|saneamiento|validacion|validaciones|documentacion|pruebas|reemplaza|reemplazar|reemplazado|guardar)\b/i,
  /\b(para|con|del|los|las|una|unos|unas|por|hacia|desde|sobre|nuevo|nueva|nuevos|nuevas|tambien|también|tarea|tareas|segun|según)\b/i,
  /[áéíóúÁÉÍÓÚñÑ¿¡]/,
];

export const EM_DASH_REGEX = /[\u2013\u2014]/;

function inferRepoRoot(explicitRoot = null, filePath = null) {
  if (explicitRoot) return path.resolve(explicitRoot);
  if (filePath) {
    const resolved = path.resolve(filePath);
    const parts = resolved.split(path.sep);
    const gitIdx = parts.lastIndexOf('.git');
    if (gitIdx > 0) {
      return parts.slice(0, gitIdx).join(path.sep) || path.parse(resolved).root;
    }
  }
  return process.cwd();
}

function readConfigPolicy(repoRoot) {
  const cfgPath = path.join(repoRoot, '.gripm', 'config.json');
  if (!fs.existsSync(cfgPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  } catch {
    return null;
  }
}

export function resolveCommitPolicy({ root = null, filePath = null, lang = null, commitLang = null, tier = null } = {}) {
  const repoRoot = inferRepoRoot(root, filePath);
  const cfg = readConfigPolicy(repoRoot);
  const lock = readLock(repoRoot);

  const resolvedTier = normalizeTier(tier || cfg?.tier || lock?.tier || 'standard');
  const rawLang = commitLang || lang || cfg?.commitLanguage || cfg?.language || lock?.commitLanguage || 'en';
  const commitLanguage = normalizeCommitLanguage(rawLang, resolvedTier, 'en');

  return { root: repoRoot, tier: resolvedTier, commitLanguage };
}

export function validateCommitMessage(rawMessage, options = {}) {
  const errors = [];
  const warnings = [];
  let effectiveTier = normalizeTier(options.tier, 'standard');
  let effectiveCommitLang = options.commitLanguage ?? options.lang ?? options.language ?? null;

  if ((options.root || options.cwd) && !effectiveCommitLang) {
    const policy = resolveCommitPolicy({
      root: options.root || options.cwd,
      tier: options.tier,
      commitLang: effectiveCommitLang,
    });
    effectiveTier = policy.tier;
    effectiveCommitLang = policy.commitLanguage;
  }

  effectiveCommitLang = normalizeCommitLanguage(effectiveCommitLang || 'en', effectiveTier, 'en');

  if (typeof rawMessage !== 'string' || !rawMessage.trim()) {
    errors.push('Commit message cannot be empty.');
    return { valid: false, errors, warnings, reason: 'Commit message cannot be empty.', tier: effectiveTier, commitLanguage: effectiveCommitLang };
  }

  // Extract first non-comment line as header
  const lines = rawMessage
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  if (!lines.length) {
    errors.push('Commit message contains only comments or whitespace.');
    return { valid: false, errors, warnings, reason: 'Commit message contains only comments or whitespace.', tier: effectiveTier, commitLanguage: effectiveCommitLang };
  }

  const header = lines[0];

  // Pass through automated git operations
  for (const pattern of IGNORED_PREFIXES) {
    if (pattern.test(header)) {
      return { valid: true, errors: [], warnings: [], reason: undefined, header, tier: effectiveTier, commitLanguage: effectiveCommitLang };
    }
  }

  // Anti-Em-Dash / Anti-AI check
  if (EM_DASH_REGEX.test(header)) {
    errors.push(
      'Anti-Em-Dash violation: em-dash (—) and en-dash (–) are prohibited in commit messages. Use standard hyphen (-) with spaces.',
    );
  }

  const match = header.match(CONVENTIONAL_COMMIT_REGEX);
  if (!match) {
    errors.push(
      `Header "${header}" does not follow Conventional Commits format: <type>(<scope>): <subject> or <type>: <subject>.\n` +
        `    Allowed types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert, release.`,
    );
  } else {
    const [, , subject] = match;
    const trimmedSubject = subject.trim();

    if (!trimmedSubject) {
      errors.push('Commit subject cannot be empty.');
    }
  }

  // Enforce imperative English when commitLanguage resolves to 'en' (always in strict tier)
  if (effectiveCommitLang === 'en') {
    for (const pattern of SPANISH_PATTERNS) {
      const spMatch = header.match(pattern);
      if (spMatch) {
        errors.push(
          `Commit header must be 100% in imperative English. Detected Spanish term/pattern: "${spMatch[0]}".\n` +
            `    Methodological obligation: Translate titles and descriptions from Spanish tickets to English before committing.`,
        );
        break;
      }
    }
  }

  const reason = errors.length > 0 ? errors.join('; ') : undefined;

  return {
    valid: errors.length === 0,
    errors,
    reason,
    warnings,
    header,
    tier: effectiveTier,
    commitLanguage: effectiveCommitLang,
    type: match ? match[1] : undefined,
    subject: match ? match[2].trim() : undefined,
  };
}

export function runCli(argv = process.argv.slice(2)) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(`
  ${c.bold('gripm · Commit Message Validator (PLAY-047 / DEV-339 / PLAY-078)')}

  Enforces Conventional Commits syntax, Anti-Em-Dash policy, and tier/language commit rules.

  ${c.bold('Usage:')}
    node scripts/validate-commit-msg.mjs <commit_msg_file> [options]
    node scripts/validate-commit-msg.mjs --message "<message>" [options]

  ${c.bold('Options:')}
    --message, -m <text>        Commit message text
    --lang, --commit-lang <c>   Language policy: en | es | bilingual | any
    --tier <tier>               Governance tier: lite | standard | strict
    --repo, --cwd, --root <dir> Repository directory to read .gripm/config.json or lockfile

  ${c.bold('Examples:')}
    node scripts/validate-commit-msg.mjs .git/COMMIT_EDITMSG
    node scripts/validate-commit-msg.mjs --message "feat(gate): add anti-slop check"
    node scripts/validate-commit-msg.mjs --message "feat: agrega validacion" --lang es
`);
    process.exit(0);
  }

  let raw = null;
  let filePath = null;
  let lang = null;
  let tier = null;
  let root = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--message' || arg === '-m') {
      raw = argv[++i] ?? '';
    } else if (arg === '--lang' || arg === '--commit-lang') {
      const val = (argv[++i] || '').toLowerCase();
      if (!VALID_COMMIT_LANGUAGES.includes(val)) {
        console.error(`\n  ${c.red('✖')} Unknown commit language "${val}". Available: ${VALID_COMMIT_LANGUAGES.join(', ')}\n`);
        process.exit(2);
      }
      lang = val;
    } else if (arg === '--tier') {
      const val = (argv[++i] || '').toLowerCase();
      if (!VALID_TIERS.includes(val)) {
        console.error(`\n  ${c.red('✖')} Unknown tier "${val}". Available: ${VALID_TIERS.join(', ')}\n`);
        process.exit(2);
      }
      tier = val;
    } else if (arg === '--repo' || arg === '--cwd' || arg === '--root') {
      root = path.resolve(argv[++i]);
    } else if (!arg.startsWith('--') && !filePath) {
      filePath = path.resolve(arg);
    }
  }

  if (raw === null && filePath) {
    if (!fs.existsSync(filePath)) {
      console.error(`\n  ${c.red('✖')} File not found: ${filePath}\n`);
      process.exit(2);
    }
    raw = fs.readFileSync(filePath, 'utf8');
  } else if (raw === null) {
    console.error(`\n  ${c.red('✖')} Missing commit message or file path. Run with --help for usage.\n`);
    process.exit(2);
  }

  const policy = resolveCommitPolicy({ root, filePath, lang, tier });
  const result = validateCommitMessage(raw, policy);

  if (!result.valid) {
    console.error(`\n  ${c.red('✖ INVALID COMMIT MESSAGE (Commit message rejected):')}`);
    for (const err of result.errors) {
      console.error(`    ${c.red('•')} ${err}`);
    }
    console.error('');
    process.exit(1);
  }

  process.exit(0);
}

if (isDirectEntrypoint(process.argv[1], __filename)) {
  runCli();
}
