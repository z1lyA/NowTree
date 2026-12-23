# 发版与提交手册

> 按需加载：改版本号、写 `CHANGELOG.md` / Release 文案、查 commit type、执行打包或 `gh release` 发版时读取。

## 1. 版本号（4 处必须同步）

| 文件 | 位置 | 示例 |
|---|---|---|
| `package.json` | `"version"` | `"1.4.0"` |
| `src-tauri/tauri.conf.json` | `"version"` | `"1.4.0"` |
| `src-tauri/Cargo.toml` | `version =` | `1.4.0` |
| `src/App.tsx` | 侧边栏 `v1.4.0 · 本地 SQLite` | `v1.4.0` |

`src-tauri/Cargo.lock` 中 `nowtree` 的版本会随 `cargo build` 自动更新，记得一起提交。

版本档位（PATCH / MINOR / MAJOR）**暂不设固定规则**，由用户按每次改动自行决定。

## 2. CHANGELOG

- 在 `CHANGELOG.md` 顶部新增 `## X.Y.Z（YYYY-MM-DD）`（日期用本地日期）。
- 结构照历史条目：**总述** → `### 新功能` / `### 优化` / `### 修复` / `### 工程` → **已知限制**。
- 写清「改了什么、为什么、影响面」；工程段写文件清单与测试数。

## 3. Release 文案（每次新版本必须生成）

- 位置：`Materials/release_notes/RELEASE_NOTES_vX.Y.Z.md`（`Materials/` 已 gitignore，不进仓库）。
- 结构：标题 `# NowTree X.Y.Z`、本次总述、按功能分节（用户视角，不堆代码术语）、工程、安装说明。
- Release 标题格式：`NowTree X.Y.Z`。

## 4. Commit message

格式：**`<type>[-<scope>]: <一句话>`**（版本号不写进提交信息，只体现在 git tag 与 Release 标题上；一次提交只做一件事）。

| type | 用途 |
|---|---|
| `feat` | 新增功能模块或核心功能点 |
| `fix` | 修复功能 Bug |
| `docs` | 文档变更（需求文档、接口文档等） |
| `style` | 代码格式调整（不影响功能逻辑） |
| `refactor` | 代码重构（不新增功能、不修复 Bug） |
| `perf` | 性能优化 |
| `test` | 测试相关（新增测试用例、完善测试代码） |
| `build` | 构建流程或外部依赖变更 |
| `ci` | 持续集成配置变更 |
| `chore` | 辅助工具或构建流程变更 |
| `revert` | 代码回退 |

- `scope` 可选，用连字符接在 type 后：`feat-reminder:` `fix-db:` `docs-api:` `perf-cache:`
- 冒号后写一句中文，说清「改了什么」：`feat-reminder: 自定义提醒弹窗与每日摘要卡`

## 5. 发布流程

当用户验收通过并明确批准发版 `X.Y.Z` 后，由 Agent 严格按以下顺序一站式执行（**禁止在未升版本号前运行 `build-release.bat`**，防止误覆写旧版本安装包）：

1. 同步 4 处版本号至 `X.Y.Z`（见 §1），并更新 `CHANGELOG.md`（§2）与 `Materials/release_notes/RELEASE_NOTES_vX.Y.Z.md`（§3）。
2. 跑完四项自检（`tsc --noEmit`、`npm test`、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml`，同时自动更新 `Cargo.lock`）。
3. 由**用户本地运行 `scripts\build-release.bat`**（签名私钥加密，会交互提示输入密码；Agent 不得代跑以免卡死在密码提示，也禁止索要或写入私钥密码）。脚本会自动签名并调用 `make-latest-json.ps1`，产出 `NowTree.exe`、`bundle/nsis/NowTree_X.Y.Z_x64-setup.exe`（及 `.sig`）、`bundle/msi/NowTree_X.Y.Z_x64_en-US.msi`（及 `.sig`）与 `bundle/latest.json`。
4. 核对 `bundle/latest.json` 中的 `version` 与 `X.Y.Z` 一致、附件 URL 文件名与实际产出文件完全一致。
5. 提交前检查 `git status`（勿带入 `dist/`、`target/`、`Materials/`、临时文件），然后 commit 并推送 `main`。
6. 打标签并推送：`git tag vX.Y.Z` → `git push origin vX.Y.Z`。
7. 创建 GitHub Release（**必须带 `latest.json` 附件**，否则应用内检查更新 404）：
   ```powershell
   gh release create vX.Y.Z --title "NowTree X.Y.Z" `
     --notes-file "Materials/release_notes/RELEASE_NOTES_vX.Y.Z.md" `
     "src-tauri/target/release/bundle/nsis/NowTree_X.Y.Z_x64-setup.exe" `
     "src-tauri/target/release/bundle/msi/NowTree_X.Y.Z_x64_en-US.msi" `
     "src-tauri/target/release/bundle/latest.json"
   ```
8. 核对：Release 为 Latest、非 Draft / Pre-release，三个附件齐全且版本一致。

## 6. 文档同步

- `README.md`：功能特性、已知限制、目录结构、菜单/设置说明。
- `docs/ARCHITECTURE.md`：架构、数据模型、提醒流程、capabilities 等。
- 涉及用户可见行为变化时同步更新；纯内部重构可只写 `CHANGELOG.md`。
