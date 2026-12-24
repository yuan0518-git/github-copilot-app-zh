# 安全規範與威脅模型（Security Policy）

本專案致力於提供**透明、最小權限、零侵入**的執行期介面翻譯方案。使用前請詳細閱讀以下安全設計與已知風險邊界。

---

## 1. 已知安全權衡（Threat Model）

為了在不修改官方 `github.exe` 數位簽章的前提下翻譯介面，本啟動器透過環境變數 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 啟用 Chromium / WebView2 的 **DevTools Protocol (CDP)**。

這項機制的安全邊界如下：

- **緩解措施**：
  - 監聽位址強制限制於本機回環介面（`--remote-debugging-address=127.0.0.1`），**不對區域網路或網際網路開放**。
  - 使用作業系統動態分配的隨機臨時連接埠，不佔用固定埠號。
  - 設定 `--remote-allow-origins=http://127.0.0.1:<port>`，阻擋跨來源網頁直接存取 CDP WebSocket。
  - 啟動器僅會連線至符合 `http(s)://tauri.localhost` 且 WebSocket URL 符合 `ws://127.0.0.1:<port>/` 的主頁面目標。
  - GitHub Copilot 關閉後，除錯埠與啟動器程序立即結束。
- **殘餘風險**：
  - 在您**透過繁中捷徑開啟 GitHub Copilot 期間**，**同一台電腦上以相同（或更高）權限執行的其他本機程式**，理論上仍可連線至該本機 `127.0.0.1` 除錯埠與該 WebView2 視窗互動。
  - **建議**：如果您在處理高度敏感的工作環境、或擔心本機其他未受信任程式存取除錯埠，請直接使用官方原本的 `GitHub Copilot` 捷徑啟動。

---

## 2. 本專案的安全設計原則

1. **禁止修改官方檔案**：不修補 `github.exe`、不覆寫 Copilot CLI、不更改官方捷徑。
2. **支援數位簽章驗證**：可透過 `-RequireSignature` / `--require-signature` 強制檢查 `github.exe` 是否具備由 `GitHub, Inc.` 簽發且狀態為 `Valid` 的 Authenticode 憑證。
3. **純本地運作、零遠端程式碼**：
   - 不包含任何遙測（Telemetry）、分析回報或自動更新下載。
   - 不使用 `eval()`、`new Function()`、`innerHTML`、`outerHTML`、`document.write()`。
   - 所有翻譯僅寫入 `TextNode.nodeValue` 以及安全的文字屬性（`placeholder`、`aria-label`、`title`、`alt`）。
4. **防止命令注入與路徑穿越**：
   - `launcher.mjs` 呼叫 PowerShell 顯示對話框或檢查簽章時，所有動態字串均透過環境變數傳遞，不直接拼接進命令字串。
   - `--locale` / `-Locale` 參數經過嚴格正規表示式驗證，並檢查解析後的檔案必須位於 `locales/` 目錄之內。
5. **預設保護隱私**：
   - `captureUntranslated` 預設為 **`false`**，避免在使用者不知情下將畫面文字寫入磁碟。
   - `inject.js` 跳過程式碼區塊、終端機、編輯器、輸入框與對話正文容器。
   - 若使用者自行開啟 `--capture`，輸出檔 `untranslated-report.json` 仍**可能**包含本機程式名稱、帳號名稱或非標準字串，**切勿直接公開上傳**。
6. **零外部套件供應鏈風險**：
   - 僅依賴 Node.js 22+ 內建 API（`node:fs`、`node:path`、`node:net`、`node:child_process`、全域 `fetch` 與 `WebSocket`）。

---

## 3. 使用前自我稽核建議

如果您是從 GitHub 取得本專案，建議先執行以下檢查再安裝：

```powershell
# 檢查語法、JSON 結構、禁用函式與潛在敏感資訊
node .\scripts\validate.mjs

# 模擬安裝（不會對系統做任何變更）
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -WhatIf

# 乾跑啟動器（不啟動 GitHub Copilot）
node .\src\launcher.mjs --dry-run --require-signature
```

請務必留意：
- **絕對不要**將本機生成的 `config.json`、`launcher.log`、`untranslated-report.json` 或 `start-hidden.vbs` 提交到公開版本庫。
- 若您發現任何宣稱來自本專案的 `.exe` 或大型打包 `.cmd` 安裝檔，請勿直接執行——本專案僅發布純文字原始碼。

---

## 4. 安全漏洞回報

若您發現本專案存在安全性問題（例如命令注入、路徑穿越、非預期網路存取或隱私外洩風險），請透過 GitHub 的 **Security Advisories（私密漏洞回報）** 功能回報，或聯繫維護者，**請勿在公開 Issue 中揭露可被濫用的細節**。
