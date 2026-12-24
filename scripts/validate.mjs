import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let failed = false;
function ok(msg) {
  console.log(`[OK] ${msg}`);
}
function fail(msg) {
  failed = true;
  console.error(`[FAIL] ${msg}`);
}

// 1. Check launcher.mjs syntax
try {
  execFileSync(process.execPath, ['--check', path.join(rootDir, 'src', 'launcher.mjs')], {
    stdio: 'pipe',
  });
  ok('src/launcher.mjs syntax valid');
} catch (err) {
  fail(`src/launcher.mjs syntax error: ${err.stderr?.toString() || err.message}`);
}

// 2. Check config.example.json privacy-safe defaults
const exampleCfgPath = path.join(rootDir, 'config.example.json');
try {
  const cfg = JSON.parse(fs.readFileSync(exampleCfgPath, 'utf8'));
  if (cfg.appPath !== '') fail('config.example.json appPath must be empty string');
  else ok('config.example.json appPath is empty');
  if (cfg.captureUntranslated !== false) fail('config.example.json captureUntranslated must default to false');
  else ok('config.example.json captureUntranslated defaults to false');
} catch (err) {
  fail(`config.example.json invalid: ${err.message}`);
}

// 3. Validate all locale files & compiled inject bundle
const injectTpl = fs.readFileSync(path.join(rootDir, 'src', 'inject.js'), 'utf8');
const localesDir = path.join(rootDir, 'locales');
const localeFiles = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json'));
if (localeFiles.length === 0) fail('No locale files found in locales/');

for (const file of localeFiles) {
  const full = path.join(localesDir, file);
  try {
    const data = JSON.parse(fs.readFileSync(full, 'utf8'));
    if (!data || typeof data.exact !== 'object' || Array.isArray(data.exact) || data.exact === null) {
      fail(`${file}: exact must be a plain object`);
      continue;
    }
    if (!Array.isArray(data.patterns)) {
      fail(`${file}: patterns must be an array`);
      continue;
    }
    for (const [k, v] of Object.entries(data.exact)) {
      if (!k || typeof v !== 'string' || !v) {
        fail(`${file}: invalid exact entry ${JSON.stringify([k, v])}`);
      }
    }
    for (let i = 0; i < data.patterns.length; i++) {
      const p = data.patterns[i];
      if (!p || typeof p.pattern !== 'string' || typeof p.replace !== 'string') {
        fail(`${file}: invalid pattern entry at index ${i}`);
        continue;
      }
      new RegExp(p.pattern, p.flags || '');
    }
    const payload = { version: 'ci', captureUntranslated: false, exact: data.exact, patterns: data.patterns };
    const code = injectTpl.replace('__GH_COPILOT_ZH_TW_PAYLOAD__', () => JSON.stringify(payload));
    new vm.Script(code, { filename: `inject.${file}.bundle.js` });
    ok(`locales/${file}: exact=${Object.keys(data.exact).length}, patterns=${data.patterns.length}, bundle OK`);
  } catch (err) {
    fail(`locales/${file}: ${err.message}`);
  }
}

// 4. Dangerous JS sink check on src/inject.js and src/launcher.mjs
const dangerousSinks = [
  { re: /\binnerHTML\b/, name: 'innerHTML' },
  { re: /\bouterHTML\b/, name: 'outerHTML' },
  { re: /\bdocument\.write\b/, name: 'document.write' },
  { re: /\beval\s*\(/, name: 'eval(' },
  { re: /\bnew\s+Function\s*\(/, name: 'new Function(' },
];
for (const rel of ['src/inject.js', 'src/launcher.mjs']) {
  const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
  let clean = true;
  for (const s of dangerousSinks) {
    if (s.re.test(content)) {
      fail(`${rel}: contains forbidden sink ${s.name}`);
      clean = false;
    }
  }
  if (clean) ok(`${rel}: no dangerous JS sinks`);
}

// 5. Privacy & secret scan across tracked-candidate files
const secretPatterns = [
  { re: /ghp_[A-Za-z0-9]{20,}/, name: 'GitHub classic token' },
  { re: /github_pat_[A-Za-z0-9_]{20,}/, name: 'GitHub fine-grained token' },
  { re: /\bsk-[A-Za-z0-9]{20,}/, name: 'API secret key' },
  { re: /[A-Za-z]:\\Users\\(?!<|\\s|$|\*)[A-Za-z0-9._-]+/i, name: 'hardcoded Windows user path' },
  { re: /\/Users\/(?!<)[A-Za-z0-9._-]+\//, name: 'hardcoded macOS user path' },
];

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = walk(rootDir);
let privacyHits = 0;
for (const full of files) {
  const rel = path.relative(rootDir, full).replace(/\\/g, '/');
  if (rel === 'scripts/validate.mjs') continue;
  const content = fs.readFileSync(full, 'utf8');
  for (const sp of secretPatterns) {
    if (sp.re.test(content)) {
      fail(`${rel}: potential sensitive data (${sp.name})`);
      privacyHits++;
    }
  }
}
if (privacyHits === 0) ok(`Privacy & secret scan passed across ${files.length - 1} files`);

if (failed) {
  process.exit(1);
}
console.log('\nAll validation checks passed.');
