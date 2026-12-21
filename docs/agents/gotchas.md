# 常见坑与排障

> 按需加载：改 Tauri 窗口/提醒/主题、写 `.ps1` / `.json`、升级 Tauri 依赖、处理签名与 `latest.json`、或排查 dev/网络问题时读取。

## Windows / WebView2 / 提醒窗口

- **同步命令建窗死锁**：Windows 下在同步 Tauri 命令里创建 WebView2 会死锁（界面冻住、关闭确认框点不掉）。运行时建窗命令必须是 `async`。
- **tao `show()` 会抢焦点**：提醒窗口统一用 Win32 `ShowWindow(SW_SHOWNOACTIVATE / SW_HIDE)` 控制显隐，改动前先读 `src-tauri/src/reminder.rs` 顶部注释。
- **别信 WebView2 的 `prefers-color-scheme`**：Tauri 窗口里 `matchMedia("(prefers-color-scheme: light)")` 恒定返回 `true`，与 Windows 深色设置无关。系统色一律走 `invoke("get_system_theme")`（Rust 读注册表 `AppsUseLightTheme`）；主题只由 `data-theme` 驱动，禁止在 CSS 里加 `prefers-color-scheme` 媒体查询。
- **dev 与 release 的 `localStorage` 不共享**：dev 的 origin 是 `http://localhost:1420`，release 是 Tauri 自有 origin；偏好/去重标记在两边相互独立。

## 构建、签名与依赖

- **更新签名私钥（1.1.7 起）**：`Materials/updater/nowtree-updater.key`（gitignore、未加密）。**丢失或更换后，已装 1.1.7+ 的用户将永久失去更新能力**；务必在仓库外单独备份，禁止重新生成。
- **`build-release.bat` 末尾提示 `Password:`**：Tauri 在交互式终端签名时的固定提示，本密钥无密码，**直接按回车**继续。非交互（管道/CI）会自动跳过。卡住的表现是安装包已生成但迟迟没有 `.sig`。
- **Tauri 前端包与 Rust crate 的 minor 必须对齐**：`tauri build` 会校验 `tauri` ↔ `@tauri-apps/api`、`tauri-plugin-x` ↔ `@tauri-apps/plugin-x` 的 major/minor，不一致直接报 `Found version mismatched Tauri packages`。这三个包在 `package.json` 里用**精确版本**（不用 `^`），升级时两边一起升。
- **PowerShell 脚本必须存成「UTF-8 带 BOM」**：PS 5.1 读无 BOM 的 `.ps1` 会按 GBK 解码，中文注释可能吃掉引号报 `The string is missing the terminator`（写入用 `[IO.File]::WriteAllText($p,$t,(New-Object Text.UTF8Encoding($true)))`）。
- **`tauri.conf.json` 与其他 JSON 绝不能带 BOM**：PS 5.1 的 `Set-Content -Encoding utf8` 会写 BOM，导致 Tauri 报 `expected value at line 1 column 1`。改后确认首字节是 `7B`（`{`），必要时用 `UTF8Encoding($false)` 重写。

## 仓库、网络与诊断

- **仓库忽略项**：`Materials/`、`RELEASE_NOTES*.md`、`dist/`、`node_modules/`、`src-tauri/target/`、`src-tauri/gen/` 已忽略。临时日志用 `*.log`（已忽略），避免新建未忽略的临时目录。
- **网络**：本机 SSH 到 GitHub 偶尔 DNS 解析失败，push / tag 可改用 HTTPS + 本地代理；`gh` 遇 TLS/HTTP2 问题可加 `GODEBUG=http2client=0`。
- **GitHub CLI**：`gh` 已登录；Release 除 `setup.exe` 与 `.msi` 外**必须**上传 `latest.json`，否则应用内检查更新 404。
- **诊断入口**：dev 窗口 devtools console、`localStorage` 的 `nowtree_*` 键、`run-dev.bat` 控制台日志。
- **端口 1420 被占用**：通常是有旧 dev 进程未退干净，先清理再启动。
