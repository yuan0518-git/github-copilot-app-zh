# GitHub Copilot App 繁體中文啟動器（非侵入式）

> Windows 版 **GitHub Copilot 桌面應用程式**（Tauri + WebView2）的**非官方、非侵入式、純文字可稽核**繁體中文執行期翻譯啟動器。

目前官方 GitHub Copilot 桌面應用程式尚未內建多國語言介面（上游追蹤於 `github/app` Issue #4396）。本專案提供一個**不修改 `github.exe`、不破壞數位簽章、零第三方相依套件**的輕量啟動器，讓您在執行期即時將介面翻譯為繁體中文（`zh-TW`）。

---

## 核心特色與安全承諾

- **零侵入**：絕不修改 `github.exe`、Copilot CLI 或任何官方安裝檔案，官方 Authenticode 數位簽章保持 `Valid`。
- **純文字可稽核**：無預編譯 `.exe`、無不透明封裝檔、無 `npm install` 依賴套件；全部程式碼僅數百行純文字，任何人都能在 2 分鐘內完整檢視。
- **不覆蓋原版捷徑**：安裝後會新增獨立的 `GitHub Copilot (繁體中文)` 捷徑，原本的 `GitHub Copilot` 捷徑完全保留。
- **僅限本機回環連線**：WebView2 除錯埠強制綁定 `127.0.0.1`、隨機臨時埠，並限定 `--remote-allow-origins=http://127.0.0.1:<port>`；僅注入 `tauri.localhost` 主頁面。
- **零遠端連線與隱私優先**：字典完全讀取本機 `locales/*.json`，不會下載遠端腳本；未翻譯紀錄（`captureUntranslated`）**預設關閉**。
- **內容保護**：僅替換 UI 文字節點與 `placeholder`、`aria-label`、`title`、`alt`；自動略過程式碼區塊、終端機、編輯器、輸入框與對話訊息正文。
- **隨開隨關**：關閉 GitHub Copilot 後，啟動器程序會隨之自動結束，不留背景常駐服務。

完整的安全邊界與威脅模型請務必閱讀 [SECURITY.md](SECURITY.md)。

---

## 系統需求

- **Windows 10 / 11**（x64）
- **GitHub Copilot 桌面版**（已於 `1.8.0` 驗證）
- **Node.js 22 以上版本**（使用內建 `fetch` 與 `WebSocket`，免裝任何套件）

---

## 快速安裝

1. 下載或 clone 本專案：
   ```powershell
   git clone https://github.com/<your-username>/github-copilot-app-zh-tw.git
   cd github-copilot-app-zh-tw
   ```
2. （選用）先執行驗證與模擬安裝，確認不會誤動系統：
   ```powershell
   node .\scripts\validate.mjs
   powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -WhatIf
   ```
3. 正式安裝：
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
   ```
4. 雙擊桌面或開始功能表的 **`GitHub Copilot (繁體中文)`** 捷徑即可啟動！
   - 若 GitHub Copilot 已在執行中，會先跳出詢問視窗，確認後才會先嘗試正常關閉再重啟。

---

## 進階安裝選項（`setup.ps1`）

| 參數 | 說明 | 預設值 |
|---|---|---|
| `-WhatIf` | 模擬執行，只顯示將進行的動作，不寫入任何檔案 | 關閉 |
| `-Status` | 檢視安裝狀態、捷徑位置、官方程式數位簽章與目前設定 | 關閉 |
| `-Uninstall` | 移除繁中捷徑與 `%LOCALAPPDATA%\GitHubCopilotZhTW` | 關閉 |
| `-AppPath <路徑>` | 手動指定 `github.exe` 位置（未指定時會自動偵測） | 自動偵測 |
| `-Locale <代碼>` | 指定語系檔代碼（對應 `locales/<代碼>.json`） | `zh-TW` |
| `-DesktopShortcut $false` | 不建立桌面捷徑 | `$true` |
| `-StartMenuShortcut $false` | 不建立開始功能表捷徑 | `$true` |
| `-RequireSignature` | 強制要求 `github.exe` 具備有效的官方數位簽章才安裝/啟動 | 關閉 |
| `-CaptureUntranslated` | 開啟本機未翻譯 UI 字串紀錄（詳見下方隱私說明） | **關閉** |

範例：
```powershell
# 安裝並強制驗證官方數位簽章
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -RequireSignature

# 查看狀態
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -Status

# 解除安裝
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -Uninstall
```

---

## 啟動器命令列參數（`src/launcher.mjs`）

您也可以不經過捷徑，直接從終端機執行：

```powershell
node .\src\launcher.mjs --help
node .\src\launcher.mjs --dry-run
node .\src\launcher.mjs --require-signature
node .\src\launcher.mjs --locale zh-TW --app-path "C:\path\to\github.exe"
node .\src\launcher.mjs --capture   # 僅在協助補齊翻譯時使用
```

| 參數 | 說明 |
|---|---|
| `--app-path <路徑>` | 手動指定 `github.exe` 路徑 |
| `--locale <代碼>` | 指定語系代碼（僅接受安全字元並防止路徑穿越） |
| `--capture` | 啟用本機 `untranslated-report.json` 輸出 |
| `--require-signature` | 啟動前驗證 `github.exe` 為 GitHub, Inc. 的有效數位簽章 |
| `--force-restart` | 若程式執行中，不詢問直接重啟 |
| `--dry-run` | 僅檢查環境、簽章、語系檔與注入腳本，不啟動程式 |

---

## 運作原理

```text
GitHub Copilot (繁體中文).lnk
  └─ wscript.exe //B //Nologo start-hidden.vbs
       └─ node.exe src/launcher.mjs
            1. 偵測官方 github.exe（可選驗證 Authenticode 簽章）
            2. 隨機分配 127.0.0.1 臨時連接埠
            3. 以 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS 啟動官方 github.exe
            4. 僅透過本機 CDP 連線至 http(s)://tauri.localhost 主頁面
            5. 透過 Page.addScriptToEvaluateOnNewDocument + Runtime.evaluate 注入 inject.js
            6. MutationObserver 即時翻譯新增或更新的 UI 節點
            7. github.exe 結束時，啟動器自動退出
```

---

## 專案結構

```text
.
├─ .github/workflows/validate.yml   CI 自動驗證（語法、JSON、正規表示式、隱私掃描）
├─ locales/
│  └─ zh-TW.json                    繁體中文詞庫與動態格式規則
├─ scripts/
│  └─ validate.mjs                  本機與 CI 共用的安全與完整性檢查腳本
├─ src/
│  ├─ inject.js                     頁面端安全翻譯腳本
│  ├─ launcher.mjs                  Node.js 執行期啟動器
│  └─ start-hidden.vbs.tmpl         無黑窗啟動範本（安裝時動態填入 Node.js 路徑）
├─ config.example.json              預設安全設定範本（captureUntranslated: false）
├─ setup.ps1                        Windows 安裝／狀態／模擬／解除安裝工具
├─ CONTRIBUTING.md                  安全貢獻翻譯指南
├─ SECURITY.md                      安全規範與威脅模型
└─ LICENSE                          MIT 授權條款
```

---

## 常見問題

### 1. 啟動後沒有變中文？
請確認已先完全退出舊的 `github.exe`（包含系統匣圖示），再雙擊 **`GitHub Copilot (繁體中文)`** 捷徑。可查看紀錄檔：
```text
%LOCALAPPDATA%\GitHubCopilotZhTW\launcher.log
```

### 2. 官方更新 GitHub Copilot 後出現新英文怎麼辦？
本啟動器不會因為官方更新而損壞程式。若想協助補齊新詞條，可暫時執行：
```powershell
node "$env:LOCALAPPDATA\GitHubCopilotZhTW\src\launcher.mjs" --capture
```
瀏覽新頁面後，未翻譯字串會輸出至 `%LOCALAPPDATA%\GitHubCopilotZhTW\untranslated-report.json`。**提交 Issue 或 PR 前請務必手動移除任何個人帳號、專案名稱或本機路徑！** 詳見 [CONTRIBUTING.md](CONTRIBUTING.md)。

### 3. 解除安裝會刪掉我的 GitHub Copilot 嗎？
不會。`setup.ps1 -Uninstall` 只會刪除繁中捷徑與 `%LOCALAPPDATA%\GitHubCopilotZhTW`。

### 4. 如何新增其他語言（例如 `zh-CN`、`ja-JP`）？
只要在 `locales/` 新增對應的 JSON 檔（格式同 `locales/zh-TW.json`），執行 `node .\scripts\validate.mjs` 通過驗證後，安裝時加上 `-Locale <代碼>` 即可使用。

---

## 免責聲明

本專案為社群非官方工具，與 **GitHub, Inc.** 或 **Microsoft Corporation** 無任何隸屬、背書或授權關係。軟體依 [MIT License](LICENSE) 以「現況」提供，使用者請自行評估並承擔使用風險。
