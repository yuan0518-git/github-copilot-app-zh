import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(rootDir, 'config.json');
const exampleConfigPath = path.join(rootDir, 'config.example.json');
const localesDir = path.join(rootDir, 'locales');
const injectTemplatePath = path.join(__dirname, 'inject.js');
const logPath = path.join(rootDir, 'launcher.log');
const reportPath = path.join(rootDir, 'untranslated-report.json');

const LOCALE_RE = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/;

function parseArgs(argv) {
  const opts = {
    appPath: '',
    locale: '',
    capture: false,
    requireSignature: false,
    forceRestart: false,
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--capture') opts.capture = true;
    else if (a === '--require-signature') opts.requireSignature = true;
    else if (a === '--force-restart') opts.forceRestart = true;
    else if (a === '--app-path' && i + 1 < argv.length) opts.appPath = argv[++i];
    else if (a === '--locale' && i + 1 < argv.length) opts.locale = argv[++i];
    else throw new Error(`不支援的參數：${a}（可使用 --help 查看說明）`);
  }
  return opts;
}

function printHelp() {
  process.stdout.write(
    [
      'GitHub Copilot App 繁體中文非侵入式啟動器',
      '',
      '用法：node src/launcher.mjs [選項]',
      '',
      '選項：',
      '  --app-path <路徑>      手動指定 github.exe 路徑',
      '  --locale <代碼>        指定語系檔代碼（預設 zh-TW，對應 locales/<代碼>.json）',
      '  --capture              啟用本機未翻譯 UI 字串紀錄（寫入 untranslated-report.json）',
      '  --require-signature    強制驗證 github.exe 具備有效的 Authenticode 數位簽章',
      '  --force-restart        若已在執行中，直接重啟而不顯示詢問視窗',
      '  --dry-run              僅檢查環境、簽章、語系檔與注入腳本，不啟動應用程式',
      '  -h, --help             顯示此說明',
      '',
    ].join('\n')
  );
}

function loadConfig() {
  const base = fs.existsSync(exampleConfigPath)
    ? JSON.parse(fs.readFileSync(exampleConfigPath, 'utf8'))
    : {};
  const user = fs.existsSync(configPath)
    ? JSON.parse(fs.readFileSync(configPath, 'utf8'))
    : {};
  return {
    appPath: '',
    locale: 'zh-TW',
    captureUntranslated: false,
    requireSignature: false,
    heartbeatMs: 2500,
    auditIntervalMs: 10000,
    ...base,
    ...user,
  };
}

function log(msg) {
  if (process.argv.includes('--dry-run')) return;
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    fs.appendFileSync(logPath, line, 'utf8');
  } catch {
    // ignore log failures
  }
}

function resetLog() {
  try {
    fs.writeFileSync(
      logPath,
      `[${new Date().toISOString()}] Launcher started (pid=${process.pid}, node=${process.version})\n`,
      'utf8'
    );
  } catch {
    // ignore
  }
}

function ensureRuntime() {
  if (typeof globalThis.fetch !== 'function' || typeof globalThis.WebSocket !== 'function') {
    throw new Error(`需要 Node.js 22 以上版本（內建 fetch 與 WebSocket）。目前版本：${process.version}`);
  }
}

function runPowerShell(script, extraEnv = {}) {
  return execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-STA', '-Command', script],
    {
      encoding: 'utf8',
      windowsHide: true,
      env: { ...process.env, ...extraEnv },
    }
  );
}

function showMessageBox(text, title, buttons = 'OK', icon = 'Error', defaultBtn = 'Button1') {
  try {
    const out = runPowerShell(
      [
        'Add-Type -AssemblyName System.Windows.Forms',
        `$b = [System.Windows.Forms.MessageBoxButtons]::${buttons}`,
        `$i = [System.Windows.Forms.MessageBoxIcon]::${icon}`,
        `$d = [System.Windows.Forms.MessageBoxDefaultButton]::${defaultBtn}`,
        '$r = [System.Windows.Forms.MessageBox]::Show($env:GH_ZH_MSG, $env:GH_ZH_TITLE, $b, $i, $d)',
        'Write-Output $r',
      ].join('; '),
      { GH_ZH_MSG: text, GH_ZH_TITLE: title }
    );
    return out.trim();
  } catch {
    return '';
  }
}

function detectGithubPath(configuredPath) {
  const candidates = [];
  if (configuredPath) candidates.push(configuredPath);

  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'GitHub Copilot', 'github.exe'));
  }

  for (const c of candidates) {
    if (c && fs.existsSync(c)) return path.resolve(c);
  }

  try {
    const out = runPowerShell(
      [
        "$paths = @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')",
        "$item = Get-ItemProperty $paths -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'GitHub Copilot*' } | Select-Object -First 1",
        "if ($item -and $item.InstallLocation) { $loc = $item.InstallLocation.Trim('\"'); Join-Path $loc 'github.exe' }",
      ].join('; ')
    ).trim();
    if (out && fs.existsSync(out)) return path.resolve(out);
  } catch {
    // ignore registry lookup errors
  }

  return '';
}

function checkSignature(exePath) {
  try {
    const out = runPowerShell(
      [
        '$sig = Get-AuthenticodeSignature -LiteralPath $env:GH_ZH_EXE',
        '$subj = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { "" }',
        'Write-Output ("$($sig.Status)|$subj")',
      ].join('; '),
      { GH_ZH_EXE: exePath }
    ).trim();
    const sep = out.indexOf('|');
    const status = sep >= 0 ? out.slice(0, sep) : out;
    const subject = sep >= 0 ? out.slice(sep + 1) : '';
    const isGitHub = /CN="?GitHub,\s*Inc\."?/i.test(subject);
    return { status, subject, valid: status === 'Valid', isGitHub };
  } catch (err) {
    return { status: 'Unknown', subject: '', valid: false, isGitHub: false, error: err.message };
  }
}

function resolveLocaleFile(localeCode) {
  if (!LOCALE_RE.test(localeCode)) {
    throw new Error(`無效的語系代碼：${localeCode}`);
  }
  const candidate = path.resolve(localesDir, `${localeCode}.json`);
  const rel = path.relative(localesDir, candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`語系檔路徑超出允許範圍：${localeCode}`);
  }
  if (!fs.existsSync(candidate)) {
    throw new Error(`找不到語系檔：${candidate}`);
  }
  return candidate;
}

function buildInjectScript(localeFile, captureUntranslated) {
  const dict = JSON.parse(fs.readFileSync(localeFile, 'utf8'));
  const template = fs.readFileSync(injectTemplatePath, 'utf8');
  const payload = {
    version: `${Date.now()}`,
    captureUntranslated: Boolean(captureUntranslated),
    exact: dict.exact || {},
    patterns: Array.isArray(dict.patterns) ? dict.patterns : [],
  };
  return {
    script: template.replace('__GH_COPILOT_ZH_TW_PAYLOAD__', () => JSON.stringify(payload)),
    exactCount: Object.keys(payload.exact).length,
    patternCount: payload.patterns.length,
  };
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      server.close(() => resolve(addr.port));
    });
  });
}

function isGithubRunning() {
  try {
    const out = runPowerShell(
      'if (Get-Process -Name github -ErrorAction SilentlyContinue) { "YES" } else { "NO" }'
    );
    return out.trim() === 'YES';
  } catch {
    return false;
  }
}

async function waitForExit(maxMs = 5000) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    if (!isGithubRunning()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return !isGithubRunning();
}

async function stopRunningGithubGracefully() {
  try {
    runPowerShell(
      'Get-Process -Name github -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.CloseMainWindow() }'
    );
  } catch {
    // ignore
  }
  if (await waitForExit(4500)) return true;

  try {
    runPowerShell(
      'Get-Process -Name github -ErrorAction SilentlyContinue | Stop-Process -Force'
    );
  } catch {
    // ignore
  }
  return waitForExit(5000);
}

function cdpRequest(wsUrl, method, params = {}, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const id = 1;
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { ws.close(); } catch {}
        reject(new Error(`CDP timeout for ${method}`));
      }
    }, timeoutMs);

    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ id, method, params }));
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.id === id) {
          settled = true;
          clearTimeout(timer);
          try { ws.close(); } catch {}
          if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else resolve(msg.result);
        }
      } catch (err) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try { ws.close(); } catch {}
          reject(err);
        }
      }
    });

    ws.addEventListener('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`WebSocket error for ${method}: ${err?.message || 'unknown'}`));
      }
    });
  });
}

async function cdpInject(wsUrl, script) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let settled = false;
    const pending = new Set([1, 2]);

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { ws.close(); } catch {}
        reject(new Error('CDP inject timeout'));
      }
    }, 6000);

    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({
        id: 1,
        method: 'Page.addScriptToEvaluateOnNewDocument',
        params: { source: script },
      }));
      ws.send(JSON.stringify({
        id: 2,
        method: 'Runtime.evaluate',
        params: { expression: script, awaitPromise: false, returnByValue: false },
      }));
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (pending.has(msg.id)) {
          pending.delete(msg.id);
          if (pending.size === 0 && !settled) {
            settled = true;
            clearTimeout(timer);
            try { ws.close(); } catch {}
            resolve();
          }
        }
      } catch {
        // ignore event parse errors
      }
    });

    ws.addEventListener('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`WebSocket inject error: ${err?.message || 'unknown'}`));
      }
    });
  });
}

async function findMainTarget(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(2000),
  });
  if (!res.ok) return null;
  const targets = await res.json();
  return (
    targets.find(
      (t) =>
        t.type === 'page' &&
        typeof t.url === 'string' &&
        (t.url.startsWith('http://tauri.localhost') || t.url.startsWith('https://tauri.localhost')) &&
        typeof t.webSocketDebuggerUrl === 'string' &&
        /^ws:\/\/127\.0\.0\.1:\d+\//.test(t.webSocketDebuggerUrl)
    ) || null
  );
}

async function isInjected(wsUrl) {
  try {
    const result = await cdpRequest(wsUrl, 'Runtime.evaluate', {
      expression: 'Boolean(window.__GH_COPILOT_ZH_TW__ && window.__GH_COPILOT_ZH_TW__.active)',
      returnByValue: true,
    });
    return Boolean(result?.result?.value);
  } catch {
    return false;
  }
}

async function dumpUntranslated(wsUrl) {
  try {
    const result = await cdpRequest(wsUrl, 'Runtime.evaluate', {
      expression: 'window.__GH_COPILOT_ZH_TW__ ? window.__GH_COPILOT_ZH_TW__.dump() : null',
      returnByValue: true,
    });
    const data = result?.result?.value;
    if (data && Array.isArray(data.items) && data.items.length > 0) {
      fs.writeFileSync(
        reportPath,
        JSON.stringify(
          {
            updatedAt: new Date().toISOString(),
            url: data.url,
            count: data.items.length,
            items: data.items,
          },
          null,
          2
        ) + '\n',
        'utf8'
      );
    }
  } catch (err) {
    log(`Audit dump failed: ${err.message}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  ensureRuntime();
  if (!args.dryRun) resetLog();

  const config = loadConfig();
  const localeCode = args.locale || config.locale || 'zh-TW';
  const captureUntranslated = args.capture || Boolean(config.captureUntranslated);
  const requireSignature = args.requireSignature || Boolean(config.requireSignature);

  const appPath = detectGithubPath(args.appPath || config.appPath);
  if (!appPath) {
    const msg = '找不到 GitHub Copilot 執行檔（github.exe）。請先安裝官方 GitHub Copilot 桌面版，或使用 --app-path 指定路徑。';
    log(msg);
    if (!args.dryRun) showMessageBox(msg, 'GitHub Copilot (繁體中文)', 'OK', 'Error');
    process.exit(1);
  }

  const sig = checkSignature(appPath);
  log(`Target executable: ${appPath} (signature=${sig.status}, github=${sig.isGitHub})`);
  if (requireSignature && (!sig.valid || !sig.isGitHub)) {
    const msg = `已中止啟動：${appPath} 的數位簽章驗證未通過（狀態：${sig.status}）。`;
    log(msg);
    if (!args.dryRun) showMessageBox(msg, 'GitHub Copilot (繁體中文)', 'OK', 'Error');
    process.exit(1);
  }

  const localeFile = resolveLocaleFile(localeCode);
  const { script: injectScript, exactCount, patternCount } = buildInjectScript(
    localeFile,
    captureUntranslated
  );
  log(`Loaded locale=${localeCode} (exact=${exactCount}, patterns=${patternCount}, capture=${captureUntranslated}, bytes=${injectScript.length})`);

  if (args.dryRun) {
    const port = await getFreePort();
    process.stdout.write(
      `DRY_RUN_OK locale=${localeCode} exact=${exactCount} patterns=${patternCount} capture=${captureUntranslated} signature=${sig.status} githubSigned=${sig.isGitHub} port=${port}\n`
    );
    return;
  }

  if (isGithubRunning()) {
    log('github.exe is already running.');
    let shouldRestart = args.forceRestart;
    if (!shouldRestart) {
      const answer = showMessageBox(
        'GitHub Copilot 目前已在執行中。\n\n若要套用繁體中文介面，需要重新啟動 GitHub Copilot（請確認目前沒有進行中的任務）。\n\n是否現在關閉並以繁體中文重新啟動？',
        'GitHub Copilot (繁體中文)',
        'YesNo',
        'Question',
        'Button2'
      );
      shouldRestart = answer === 'Yes';
    }
    if (!shouldRestart) {
      log('User cancelled restart.');
      return;
    }
    log('Stopping running github.exe (graceful first)...');
    const exited = await stopRunningGithubGracefully();
    if (!exited) {
      const msg = '無法結束目前執行中的 GitHub Copilot，請先從系統匣完全退出後再試。';
      log(msg);
      showMessageBox(msg, 'GitHub Copilot (繁體中文)', 'OK', 'Error');
      process.exit(1);
    }
  }

  const port = await getFreePort();
  const existingArgs = process.env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS || '';
  const debugArgs = `--remote-debugging-port=${port} --remote-debugging-address=127.0.0.1 --remote-allow-origins=http://127.0.0.1:${port}`;
  const combinedArgs = existingArgs.trim() ? `${existingArgs.trim()} ${debugArgs}` : debugArgs;

  const env = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: combinedArgs };
  if (!env.NO_PROXY && !env.no_proxy) {
    env.NO_PROXY = 'localhost,127.0.0.1,::1,tauri.localhost';
  }

  log(`Spawning github.exe with loopback-only CDP port=${port}`);
  const child = spawn(appPath, [], {
    cwd: path.dirname(appPath),
    env,
    detached: false,
    stdio: 'ignore',
    windowsHide: false,
  });

  let appExited = false;
  child.on('exit', (code, signal) => {
    log(`github.exe exited (code=${code}, signal=${signal})`);
    appExited = true;
  });
  child.on('error', (err) => {
    log(`Failed to spawn github.exe: ${err.message}`);
    showMessageBox(`啟動 GitHub Copilot 失敗：\n${err.message}`, 'GitHub Copilot (繁體中文)', 'OK', 'Error');
    appExited = true;
  });

  let lastTargetId = null;
  let injected = false;
  let nextAuditAt = Date.now() + (config.auditIntervalMs || 10000);
  const heartbeatMs = Math.max(1000, config.heartbeatMs || 2500);
  let cdpWarnLogged = false;
  const startMs = Date.now();

  while (!appExited) {
    await new Promise((r) => setTimeout(r, injected ? heartbeatMs : 400));
    if (appExited) break;

    try {
      const target = await findMainTarget(port);
      if (target) {
        if (!injected || target.id !== lastTargetId || !(await isInjected(target.webSocketDebuggerUrl))) {
          await cdpInject(target.webSocketDebuggerUrl, injectScript);
          lastTargetId = target.id;
          injected = true;
          log(`Injected ${localeCode} script into ${target.url} (target=${target.id})`);
        } else if (captureUntranslated && Date.now() >= nextAuditAt) {
          await dumpUntranslated(target.webSocketDebuggerUrl);
          nextAuditAt = Date.now() + (config.auditIntervalMs || 10000);
        }
      } else if (!cdpWarnLogged && Date.now() - startMs > 15000) {
        cdpWarnLogged = true;
        log('Warning: No tauri.localhost WebView target discovered after 15s.');
      }
    } catch (err) {
      if (injected) injected = false;
      if (!cdpWarnLogged && Date.now() - startMs > 15000) {
        cdpWarnLogged = true;
        log(`Warning: CDP unreachable after 15s: ${err.message}`);
      }
    }
  }

  log('Launcher exiting.');
}

main().catch((err) => {
  log(`Fatal error: ${err.stack || err.message}`);
  try {
    showMessageBox(`啟動器發生錯誤：\n${err.message}`, 'GitHub Copilot (繁體中文)', 'OK', 'Error');
  } catch {
    // ignore
  }
  process.exit(1);
});
