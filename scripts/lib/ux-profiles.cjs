'use strict';

const fs = require('fs');
const path = require('path');

const VALID_PROFILES = Object.freeze(['web-core', 'mobile-shell', 'editorial-hygiene']);

const MOBILE_STACK_DEPS = Object.freeze([
  '@capacitor/core',
  '@capacitor/ios',
  '@capacitor/android',
  'capacitor',
  'react-native',
  'expo',
  '@ionic/react',
  '@ionic/vue',
  '@ionic/angular',
]);

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function normalizeProfiles(rawValue, sourceLabel = 'profile') {
  const items = Array.isArray(rawValue) ? rawValue : [rawValue];
  const tokens = [];

  for (const item of items) {
    if (typeof item !== 'string') {
      return {
        profiles: null,
        error: `Invalid ${sourceLabel} value (${typeof item}). Allowed: ${VALID_PROFILES.join(', ')}, all.`,
      };
    }
    for (const part of item.split(',')) {
      const trimmed = part.trim();
      if (trimmed) tokens.push(trimmed);
    }
  }

  if (tokens.length === 0) {
    return {
      profiles: null,
      error: `Empty ${sourceLabel} value. Allowed: ${VALID_PROFILES.join(', ')}, all.`,
    };
  }

  if (tokens.includes('all')) {
    const unknown = tokens.filter((t) => t !== 'all' && !VALID_PROFILES.includes(t));
    if (unknown.length > 0) {
      return {
        profiles: null,
        error: `Unknown ${sourceLabel} "${unknown.join(', ')}". Allowed: ${VALID_PROFILES.join(', ')}, all.`,
      };
    }
    return { profiles: [...VALID_PROFILES], error: null };
  }

  const unknown = tokens.filter((t) => !VALID_PROFILES.includes(t));
  if (unknown.length > 0) {
    return {
      profiles: null,
      error: `Unknown ${sourceLabel} "${unknown.join(', ')}". Allowed: ${VALID_PROFILES.join(', ')}, all.`,
    };
  }

  return { profiles: [...new Set(tokens)], error: null };
}

function hasMobileStack(root, deps = null) {
  if (deps instanceof Set) {
    for (const mobileDep of MOBILE_STACK_DEPS) {
      if (deps.has(mobileDep)) return true;
    }
  }

  if (!root) return false;

  const pkg = readJsonSafe(path.join(root, 'package.json'));
  if (pkg) {
    const pkgDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    for (const mobileDep of MOBILE_STACK_DEPS) {
      if (Object.prototype.hasOwnProperty.call(pkgDeps, mobileDep)) return true;
    }
  }

  const lockCandidates = [
    path.join(root, '.gripm', 'playbook-lock.json'),
    path.join(root, '.playbook-lock.json'),
  ];
  for (const lockPath of lockCandidates) {
    const lock = readJsonSafe(lockPath);
    if (lock && Array.isArray(lock.stacks) && lock.stacks.includes('mobile')) {
      return true;
    }
  }

  const isPlaybookRepo = pkg && pkg.name === '@gripm/playbook';
  if (!isPlaybookRepo) {
    const mobileStackMarker = path.join(root, '.agents', 'stacks', 'mobile', 'STACK.md');
    if (fs.existsSync(mobileStackMarker)) return true;
  }

  return false;
}

function resolveProfiles({
  cliProfiles = null,
  config = {},
  strict = false,
  explicitRules = [],
  root = process.cwd(),
  deps = null,
} = {}) {
  const hasCli = Array.isArray(cliProfiles) ? cliProfiles.length > 0 : Boolean(cliProfiles);
  if (hasCli) {
    return normalizeProfiles(cliProfiles, '--profile');
  }

  if (config && (config.profiles !== undefined || config.profile !== undefined)) {
    const cfgRaw = config.profiles !== undefined ? config.profiles : config.profile;
    return normalizeProfiles(cfgRaw, 'config.profiles');
  }

  if (Array.isArray(explicitRules) && explicitRules.length > 0) {
    return { profiles: [...VALID_PROFILES], error: null };
  }

  if (strict || (config && config.preset === 'strict')) {
    return { profiles: [...VALID_PROFILES], error: null };
  }

  const active = ['web-core'];
  if (hasMobileStack(root, deps)) {
    active.push('mobile-shell');
  }
  return { profiles: active, error: null };
}

function filterRulesByProfiles(rules, activeProfiles) {
  const activeSet = new Set(activeProfiles || VALID_PROFILES);
  return rules.filter((rule) => !rule.profile || activeSet.has(rule.profile));
}

function fatal(message) {
  const isJson =
    process.argv.includes('--json')
    || process.argv.includes('--format=json')
    || (process.argv.includes('--format') && process.argv[process.argv.indexOf('--format') + 1] === 'json');
  if (isJson) {
    console.log(JSON.stringify({ error: message, findings: [] }, null, 2));
  } else {
    console.error(`\n  \x1b[31m✖\x1b[0m audit-ux: ${message}\n`);
  }
  process.exit(2);
}

function parseArgs(argv) {
  const opts = {
    src: null, config: null, preset: null, strict: false,
    canonicalOnly: false, only: null, format: 'human',
    listRules: false, rules: [], profiles: [], quiet: false, help: false, updateBaseline: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--root':
      case '--cwd':
        i += 1;
        break;
      case '--src': opts.src = argv[++i]; break;
      case '--config': opts.config = argv[++i]; break;
      case '--preset': opts.preset = argv[++i]; break;
      case '--strict': opts.strict = true; break;
      case '--canonical-only': opts.canonicalOnly = true; break;
      case '--only': opts.only = argv[++i]; break;
      case '--format': opts.format = argv[++i]; break;
      case '--json': opts.format = 'json'; break;
      case '--list-rules': opts.listRules = true; break;
      case '--rule': opts.rules.push(argv[++i]); break;
      case '--profile': {
        const val = argv[++i];
        if (!val || val.startsWith('--')) fatal('--profile requires a value (web-core, mobile-shell, editorial-hygiene, or all).');
        opts.profiles.push(val);
        break;
      }
      case '--quiet': opts.quiet = true; break;
      case '--update-baseline': opts.updateBaseline = true; break;
      case '--ratchet': opts.ratchet = true; break;
      case '--check': opts.check = true; break;
      case '--help':
      case '-h': opts.help = true; break;
      default:
        if (arg.startsWith('--format=')) {
          opts.format = arg.slice('--format='.length);
          break;
        }
        if (arg.startsWith('--root=') || arg.startsWith('--cwd=')) {
          break;
        }
        if (arg.startsWith('--profile=')) {
          const val = arg.slice('--profile='.length);
          if (!val) fatal('--profile= requires a value (web-core, mobile-shell, editorial-hygiene, or all).');
          opts.profiles.push(val);
          break;
        }
        if (arg.startsWith('--')) fatal(`Unknown option: ${arg}`);
    }
  }

  if (opts.profiles.length > 0) {
    const { profiles, error } = normalizeProfiles(opts.profiles, '--profile');
    if (error) fatal(error);
    opts.profiles = profiles;
  }

  if (!['human', 'json'].includes(opts.format)) {
    fatal(`Unknown --format "${opts.format}". Expected "human" or "json".`);
  }

  if (opts.preset && !['pragmatic', 'strict'].includes(opts.preset)) {
    fatal(`Unknown --preset "${opts.preset}". Expected "pragmatic" or "strict".`);
  }

  if (opts.only && !['canonical', 'local'].includes(opts.only)) {
    fatal(`Unknown --only "${opts.only}". Expected "canonical" or "local".`);
  }

  return opts;
}

function printRuleCatalog(catalog, activeProfiles = null) {
  const rulesToPrint = activeProfiles ? filterRulesByProfiles(catalog.rules, activeProfiles) : catalog.rules;
  const local = rulesToPrint.filter((r) => r.origin === 'local').length;
  console.log('');
  console.log(
    `Rule catalog v${catalog.version} - ${rulesToPrint.length} signatures`
    + (local ? ` (${rulesToPrint.length - local} canonical, ${local} local)` : ''),
  );
  if (activeProfiles) console.log(`Active profile(s): ${activeProfiles.join(', ')}`);
  if (catalog.localPath) console.log(`Local catalog: ${path.basename(catalog.localPath)}`);
  console.log('');
  for (const rule of rulesToPrint) {
    const gated = rule.requires && rule.requires.deps
      ? ` [requires: ${rule.requires.deps.join(' | ')}]`
      : ' [stack agnostic]';
    const profileTag = `[${rule.profile || 'local'}]`.padEnd(19);
    console.log(`${rule.severity.padEnd(7)} ${rule.id}  ${profileTag} ${rule.title}${gated}`);
  }
  console.log('');
}

module.exports = {
  VALID_PROFILES,
  MOBILE_STACK_DEPS,
  normalizeProfiles,
  hasMobileStack,
  resolveProfiles,
  filterRulesByProfiles,
  fatal,
  parseArgs,
  printRuleCatalog,
};
