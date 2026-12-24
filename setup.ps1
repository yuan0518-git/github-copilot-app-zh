<#
.SYNOPSIS
  GitHub Copilot 桌面版繁體中文非侵入式啟動器安裝工具（Windows）。

.DESCRIPTION
  此腳本不會修改官方 GitHub Copilot 執行檔、安裝目錄或原有捷徑。
  它會將純文字啟動腳本與語系檔複製到 %LOCALAPPDATA%\GitHubCopilotZhTW，
  並建立獨立的「GitHub Copilot (繁體中文)」捷徑。

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
  powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -WhatIf
  powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -Uninstall
  powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -Status
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [switch]$Uninstall,
  [switch]$Status,
  [string]$AppPath = "",
  [string]$Locale = "zh-TW",
  [bool]$DesktopShortcut = $true,
  [bool]$StartMenuShortcut = $true,
  [switch]$CaptureUntranslated,
  [switch]$RequireSignature,
  [switch]$Quiet
)

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$InstallDir = Join-Path $env:LOCALAPPDATA 'GitHubCopilotZhTW'
$ShortcutName = 'GitHub Copilot (繁體中文).lnk'
$DesktopLnk = Join-Path ([Environment]::GetFolderPath('Desktop')) $ShortcutName
$StartMenuLnk = Join-Path ([Environment]::GetFolderPath('Programs')) $ShortcutName

function Write-Info([string]$Message) {
  if (-not $Quiet) { Write-Host $Message }
}

function Find-NodeExe {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $cmd) {
    throw '找不到 Node.js。請先安裝 Node.js 22 以上版本（https://nodejs.org/）。'
  }
  $verRaw = (& $cmd.Source -p "process.versions.node").Trim()
  $major = [int](($verRaw -split '\.')[0])
  if ($major -lt 22) {
    throw "需要 Node.js 22 以上版本（內建 fetch 與 WebSocket）。目前版本：$verRaw"
  }
  return @{ Path = $cmd.Source; Version = $verRaw }
}

function Find-GithubExe([string]$ExplicitPath) {
  $candidates = @()
  if ($ExplicitPath) { $candidates += $ExplicitPath }
  $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\GitHub Copilot\github.exe')

  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c -PathType Leaf)) {
      return (Resolve-Path -LiteralPath $c).Path
    }
  }

  $regPaths = @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
  )
  $entry = Get-ItemProperty $regPaths -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -like 'GitHub Copilot*' } |
    Select-Object -First 1
  if ($entry -and $entry.InstallLocation) {
    $loc = $entry.InstallLocation.Trim('"')
    $exe = Join-Path $loc 'github.exe'
    if (Test-Path -LiteralPath $exe -PathType Leaf) {
      return (Resolve-Path -LiteralPath $exe).Path
    }
  }
  return ''
}

function Show-Status {
  Write-Host '=== GitHub Copilot (繁體中文) 安裝狀態 ==='
  Write-Host ("安裝目錄：{0} ({1})" -f $InstallDir, $(if (Test-Path $InstallDir) { '已安裝' } else { '未安裝' }))
  Write-Host ("桌面捷徑：{0} ({1})" -f $DesktopLnk, $(if (Test-Path $DesktopLnk) { '存在' } else { '無' }))
  Write-Host ("開始選單：{0} ({1})" -f $StartMenuLnk, $(if (Test-Path $StartMenuLnk) { '存在' } else { '無' }))

  $exe = Find-GithubExe $AppPath
  if ($exe) {
    $sig = Get-AuthenticodeSignature -LiteralPath $exe
    Write-Host ("官方程式：{0} (簽章：{1})" -f $exe, $sig.Status)
  } else {
    Write-Host '官方程式：未偵測到'
  }

  $cfg = Join-Path $InstallDir 'config.json'
  if (Test-Path $cfg) {
    Write-Host '目前設定：'
    Get-Content -LiteralPath $cfg -Raw | Write-Host
  }
}

function Invoke-Uninstall {
  Write-Info '正在移除 GitHub Copilot (繁體中文) 啟動器...'
  foreach ($lnk in @($DesktopLnk, $StartMenuLnk)) {
    if (Test-Path -LiteralPath $lnk) {
      if ($PSCmdlet.ShouldProcess($lnk, '移除捷徑')) {
        Remove-Item -LiteralPath $lnk -Force
        Write-Info "已移除捷徑：$lnk"
      }
    }
  }
  if (Test-Path -LiteralPath $InstallDir) {
    if ($PSCmdlet.ShouldProcess($InstallDir, '移除安裝目錄')) {
      Remove-Item -LiteralPath $InstallDir -Recurse -Force
      Write-Info "已移除目錄：$InstallDir"
    }
  }
  Write-Info '解除安裝完成。官方 GitHub Copilot 應用程式與原有捷徑完全未被修改。'
}

if ($Status) {
  Show-Status
  exit 0
}

if ($Uninstall) {
  Invoke-Uninstall
  exit 0
}

# Validate locale code to prevent path traversal
if ($Locale -notmatch '^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$') {
  throw "無效的語系代碼：$Locale"
}
$LocaleFile = Join-Path $ScriptDir "locales\$Locale.json"
if (-not (Test-Path -LiteralPath $LocaleFile -PathType Leaf)) {
  throw "找不到語系檔：$LocaleFile"
}

$nodeInfo = Find-NodeExe
Write-Info ("Node.js：{0} ({1})" -f $nodeInfo.Version, $nodeInfo.Path)

$githubExe = Find-GithubExe $AppPath
if (-not $githubExe) {
  throw '找不到 GitHub Copilot 執行檔（github.exe）。請先安裝官方應用，或使用 -AppPath 指定路徑。'
}
$sig = Get-AuthenticodeSignature -LiteralPath $githubExe
Write-Info ("官方程式：{0}（簽章：{1}）" -f $githubExe, $sig.Status)

if ($RequireSignature -and $sig.Status -ne 'Valid') {
  throw "已中止安裝：官方執行檔簽章狀態為 $($sig.Status)，非 Valid。"
}

# Syntax check launcher before installing
& $nodeInfo.Path --check (Join-Path $ScriptDir 'src\launcher.mjs')
if ($LASTEXITCODE -ne 0) {
  throw 'src\launcher.mjs 語法檢查失敗。'
}

# Prepare install directory
if ($PSCmdlet.ShouldProcess($InstallDir, '建立目錄並複製純文字啟動腳本與語系檔')) {
  New-Item -ItemType Directory -Force -Path (Join-Path $InstallDir 'src'), (Join-Path $InstallDir 'locales') | Out-Null
  Copy-Item -LiteralPath (Join-Path $ScriptDir 'src\launcher.mjs') -Destination (Join-Path $InstallDir 'src\launcher.mjs') -Force
  Copy-Item -LiteralPath (Join-Path $ScriptDir 'src\inject.js') -Destination (Join-Path $InstallDir 'src\inject.js') -Force
  Copy-Item -LiteralPath (Join-Path $ScriptDir 'config.example.json') -Destination (Join-Path $InstallDir 'config.example.json') -Force
  Copy-Item -LiteralPath $LocaleFile -Destination (Join-Path $InstallDir "locales\$Locale.json") -Force
  if (Test-Path -LiteralPath (Join-Path $ScriptDir 'LICENSE')) {
    Copy-Item -LiteralPath (Join-Path $ScriptDir 'LICENSE') -Destination (Join-Path $InstallDir 'LICENSE') -Force
  }

  # Write safe config.json
  $cfgObj = [ordered]@{
    appPath = $githubExe
    locale = $Locale
    captureUntranslated = [bool]$CaptureUntranslated
    requireSignature = [bool]$RequireSignature
    heartbeatMs = 2500
    auditIntervalMs = 10000
  }
  $cfgJson = $cfgObj | ConvertTo-Json -Depth 4
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText((Join-Path $InstallDir 'config.json'), $cfgJson + "`n", $utf8NoBom)

  # Render start-hidden.vbs with escaped Node.js path (UTF-16LE/ASCII safe)
  $tmpl = Get-Content -LiteralPath (Join-Path $ScriptDir 'src\start-hidden.vbs.tmpl') -Raw -Encoding UTF8
  $escapedNode = $nodeInfo.Path.Replace('"', '""')
  $vbsContent = $tmpl.Replace('__NODE_EXE__', $escapedNode)
  [System.IO.File]::WriteAllText((Join-Path $InstallDir 'start-hidden.vbs'), $vbsContent, [System.Text.Encoding]::Unicode)
  Write-Info "已安裝啟動器至：$InstallDir"
}

# Create independent shortcuts (original GitHub Copilot.lnk is never touched)
$iconFile = Join-Path (Split-Path -Parent $githubExe) 'icons\icon.ico'
$iconLocation = if (Test-Path -LiteralPath $iconFile) { "$iconFile,0" } else { "$githubExe,0" }
$shell = New-Object -ComObject WScript.Shell
$vbsPath = Join-Path $InstallDir 'start-hidden.vbs'

$targets = @()
if ($DesktopShortcut) { $targets += $DesktopLnk }
if ($StartMenuShortcut) { $targets += $StartMenuLnk }

foreach ($lnkPath in $targets) {
  if ($PSCmdlet.ShouldProcess($lnkPath, '建立獨立捷徑（不修改官方原捷徑）')) {
    $lnk = $shell.CreateShortcut($lnkPath)
    $lnk.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
    $lnk.Arguments = "//B //Nologo `"$vbsPath`""
    $lnk.WorkingDirectory = $InstallDir
    $lnk.IconLocation = $iconLocation
    $lnk.Description = '啟動 GitHub Copilot（繁體中文介面，非侵入式執行期翻譯）'
    $lnk.Save()
    Write-Info "已建立捷徑：$lnkPath"
  }
}

Write-Info ''
Write-Info '安裝完成！請雙擊桌面「GitHub Copilot (繁體中文)」啟動。'
Write-Info '原有的「GitHub Copilot」原版捷徑與官方程式均未被修改。'
