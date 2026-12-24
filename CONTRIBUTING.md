# 貢獻指南（Contributing）

感謝您協助改善 GitHub Copilot 桌面版繁體中文介面！

## 翻譯原則

- 使用自然、貼近臺灣習慣的**繁體中文**用語（例如：`儲存庫`、`拉取請求`、`工作階段`、`外掛程式`、`設定`、`核准`、`代理`）。
- **不要翻譯**模型名稱（如 GPT、Claude、Gemini）、程式語言/框架名稱、斜線指令名稱（如 `/plan`、`CRON`）、帳號名稱或檔案路徑。
- 專業技術欄位可保留中英對照，例如：`最大提示詞令牌數（Max prompt tokens）`。
- 字典中的 key 請統一使用一般 ASCII `...` 與直引號 `'`（`inject.js` 會自動正規化 Unicode `…` 與彎引號 `’`）。

## 隱私注意事項（非常重要）

若您使用 `--capture` 產生了 `untranslated-report.json`：

- **禁止**直接將整份 `untranslated-report.json` 或 `launcher.log` 貼到 Issue 或 PR。
- 該檔案可能含有您的：
  - GitHub 帳號名稱
  - 本機儲存庫或專案名稱
  - 「電腦操作」中的已允許應用程式名稱與完整路徑
  - 方案名稱或使用量資訊
- 請**逐筆挑選**確實屬於 GitHub Copilot 官方 UI 的英文文案，再手動加入 `locales/zh-TW.json`。

## 提交前檢查

提交 PR 前請先執行本機驗證腳本，確保所有檢查皆為 `[OK]`：

```powershell
node .\scripts\validate.mjs
```

檢查內容包含：
1. `src/launcher.mjs` 語法檢查
2. `config.example.json` 安全預設值檢查
3. `locales/*.json` 結構、正規表示式與注入腳本編譯檢查
4. 禁用危險 DOM / JS 寫法檢查（`innerHTML`、`eval`、`new Function` 等）
5. 基本敏感資訊與寫死路徑掃描
