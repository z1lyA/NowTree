# AGENTS.md — NowTree 项目协作手册

> 本文件只放每次会话都必须遵守的硬铁律、核心工程约定与按需读取指针。沟通语言：**中文**。

## 1. 项目定位与硬红线

- **NowTree**：local-first 的个人 GTD 事务管理桌面应用（收集 → 整理 → 执行与回顾）。
- **Windows only**：WebView2、无边框透明提醒窗口等实现均按 Windows 处理。
- **共用 SQLite 禁双开**：dev 与 release 使用同一 `identifier`，共用 `%APPDATA%\com.nowtree.app\nowtree.sqlite`，禁止同时运行两者。
- **规范优先级**：本文件及仓库内约定优先级**高于** skill 默认行为（例如 `/implement` 等技能结束时**不自动 commit**）。

## 2. 开发与交付流程

1. **先讨论再动手**：涉及新功能或 UI/交互变更时，先说清方案、取舍与风险（UI 变更先给 mockup 或示意图），用户确认后再改代码。
2. **小步聚焦**：一次只做当前范围，不顺手重构无关代码；顺手修复要单独说明。
3. **自检四项**（全绿后方可交付；Rust 编译需 MSVC / Windows SDK 环境变量，`scripts/run-dev.bat` 内有现成路径；禁删测试或跳过检查）：
   ```bash
   npx tsc --noEmit
   npm test
   npm run build
   cargo build --manifest-path src-tauri/Cargo.toml
   ```
4. **用户验收**：交付时附验收清单（改了什么、怎么验、风险/限制、下一步建议），由用户自跑 `scripts/run-dev.bat` 验收；**不要主动启动 dev server**。
5. **发版流程**：用户验收通过并明确说「可以发版 / 发 X.Y.Z」后，由 Agent 先按 `docs/agents/release.md` 同步 4 处版本号 → 写 `CHANGELOG.md` 与 Release 文案 → 跑四项自检，再由**用户本地运行 `scripts/build-release.bat`**（需交互输入私钥密码签名并生成 `latest.json`）；完成后 Agent 核对 `latest.json`、提交、`push main`、打 tag 并创建 GitHub Release（仅说「可以提交」不发版时，只执行提交）。
6. **提交红线**：**只有用户明确说「已验收 / 可以提交」后**才执行 commit / push / Release；禁止 force push、破坏性 git 操作、擅自删文件或修改用户数据。
7. **提交格式**：`<type>[-<scope>]: <一句话>`（不写版本号，一次提交只做一件事；完整 type 表见 `docs/agents/release.md`）。提交前先查 `git status`。

## 3. 代码与工程约定

- **分层**：`store` 只做薄状态与编排；业务规则放 `services`；数据访问放 `data`；交互原语放 `hooks`；组件不直接写业务规则。
- **数据访问**：新增数据能力时同步考虑 `TauriTransactionRepository` 与 `MemoryTransactionRepository` 双实现及测试。
- **数据改动**：优先零数据库迁移，配置偏好走 `localStorage`；确需加列时在 `src-tauri/src/db.rs` 用 `ALTER TABLE` 容错补齐并同步 `schema.sql`。
- **注释与文案**：注释用中文解释「为什么」；界面文案简洁口语化，错误提示能指导用户下一步。
- **测试**：vitest（node 环境），匹配 `src/**/*.test.ts`；纯逻辑抽到 `services` / `utils` 后补单测。
- **Tauri 命令**：运行时建窗命令必须是 `async`；新窗口须在 `src-tauri/capabilities/` 单开 capability；前端参数按 `camelCase` 传入，并在 `lib.rs` 的 `generate_handler!` 注册。
- **提醒窗口**：显隐走 Win32 控制（不抢焦点），改动前先读 `src-tauri/src/reminder.rs` 顶部注释。
- **样式**：颜色统一用 `src/styles/index.css` 主题变量，深/浅主题都要检查；主题只由 `data-theme` 驱动。
- **弹窗遮罩关闭（`closeOnMask`）**：浏览或即时生效类弹窗开启；表单录入、编辑、整理与危险/二次确认弹窗禁止点遮罩关闭（默认 `false`）。

## 4. 上下文指针（按触发条件按需读取）

| 文档 | 何时读取 |
|---|---|
| `docs/agents/release.md` | 改版本号、写 `CHANGELOG.md` / Release 文案、查 commit type 表、执行 `build-release.bat` 与 `gh release` 发版 |
| `docs/agents/gotchas.md` | 改 Tauri 窗口/提醒/主题、写 `.ps1` / `.json`、升级 Tauri 依赖、处理 `latest.json`/签名提示、排查端口 1420 或 GitHub 网络问题 |
| `docs/ARCHITECTURE.md` | 需要了解整体架构、数据模型、提醒流程或 capabilities 设计 |
| `GLOSSARY.md` 与 `docs/adr/`（规则见 `docs/agents/domain.md`） | 探索代码、命名领域概念，或方案可能触及既有架构决策时 |
| `docs/agents/issue-tracker.md` | 使用技能创建或读取 `.scratch/` 下的本地工作项或 spec 时 |
