# AGENTS.md — NowTree 项目协作手册

> 用途：给 AI agent 的项目背景、用户协作习惯与发版流程速查。
> 本文件随仓库入库（2026-12-03 起，`.gitignore` 不再忽略）。因为会出现在每次 diff 里，所以第 0 节的原则更要守住：**只写长期稳定的事实**。
> 最后更新：2026-12-16 ｜ 当前版本：1.4.0

---

## 0. 维护原则（重要）

- 只写**长期稳定**的事实与习惯。**不要**记录每次版本的界面/交互细节——那些属于 `CHANGELOG.md`、Release 文案和代码本身。
- 每次发版只更新三处：
  1. 本文件顶部的「当前版本」；
  2. 第 5 节版本历史表（加一行、删最旧一行，保持最近 5 个）；
  3. 第 6 节「下一个方向」（有变化才改）。
- 只有**新增 / 删除核心模块**（例如新增一个视图）时，才在第 1 节「核心模块速览」增删一行。
- 本文件是给 AI 的上下文，不是用户文档；用户文档在 `README.md`，架构说明在 `docs/ARCHITECTURE.md`。

---

## 1. 项目背景

**NowTree** 是一个 local-first 的个人 GTD 事务管理桌面应用：先无脑收集到 Inbox，再整理成可执行的下一步，最后完成与回顾。

- **技术栈**：Tauri v2（Rust）+ React 18 + TypeScript + Vite + Zustand + SQLite（rusqlite）。
- **仓库**：`git@github.com:z1lyA/NowTree.git`，主分支 `main`。
- **平台**：目前只面向 Windows（WebView2、无边框/透明提醒窗口等实现都按 Windows 处理）。
- **数据**：SQLite 存于 `%APPDATA%\com.nowtree.app\nowtree.sqlite`；dev 与 release 使用同一 `identifier`，因此**共用同一份数据库**，不要同时运行两者（`busy_timeout=3000` 只是缓解）。
- **核心数据模型**：单表 `transactions`，通过字段区分状态与归属：
  - `status`：`inbox` / `active` / `completed`
  - `category`：`next_action` / `project` / `waiting` / `someday`（Inbox 阶段可为空）
  - `parent_id`：Project → 子事务的树；子事务存为 `next_action` + 父 id
  - `deadline_type` / `deadline_date`：none / today / tomorrow / week / next_week / month / date
  - `reminder_time` / `reminder_done`：一次性提醒
  - `deleted` / `deleted_at`：软删除（回收站）
  - `order_index` / `time_slot` / `show_in_next` / `priority` / `sync_id` / `wait_auto_next`
- **数据访问抽象**：`src/data/repository.ts` 定义 `TransactionRepository`；`TauriTransactionRepository`（真机）与 `MemoryTransactionRepository`（浏览器 / 测试）两个实现，`isTauri()` 决定用哪个。新增数据能力先想清楚是否要同时补内存实现与测试。

### 目录地图

```
src/
  components/   视图与弹窗（InboxView / NextView / ProjectListView / 各类 Modal）
  reminder/     右下角提醒窗口的 React 入口（reminder.html 加载）
  hooks/        交互原语与生命周期（useListDrag / useSelection / useLifecycle / useWeeklyReview / useDailyDigest）
  store/        Zustand 全局状态（useTxStore）
  services/     纯业务逻辑（transactionService / reminders / reminderCards / dailyDigest）
  data/         数据访问层（Repository 抽象 + Tauri / Memory 实现）
  types/        Transaction 类型与业务常量（分类、deadline、排序器）
  utils/        纯工具（slotBounds / clock / weeklyReview / reminderPrefs / reminderMarks / 音效）
  styles/       全局样式（深浅主题变量）与提醒窗口样式
src-tauri/
  src/commands.rs  数据 / 托盘 / 窗口相关 Tauri 命令
  src/reminder.rs  右下角提醒窗口：创建、定位、卡片投递、全屏排队、精确调度
  src/db.rs        SQLite 连接、建表与 ALTER 迁移
  src/lib.rs       应用入口、托盘、插件注册、命令注册
  src/schema.sql   建表 DDL
docs/              架构说明（ARCHITECTURE.md）与截图
scripts/           run-dev.bat / build-release.bat / build_tauri.bat / regression_db.py
Materials/         本地资料（dev-notes、release_notes、图标源等，已 gitignore）
```

### 核心模块速览（只在增删模块时改动）

- **Inbox**：快速收集与批量整理转换。
- **Next Actions**：按早 / 午 / 晚时段规划；启动 / 跨时段推送每日摘要卡。
- **Projects**：树状项目与子事务，可「加入 Next」。
- **Waiting for / Someday**：等待他人 / 将来也许。
- **习惯（Habits）**：次数型与日历型双模式重复习惯，目标点列表 + 连续达标惰性计算，在 Next 中执行、隐身与跳过今日。
- **统计（Stats）**：今日时段热力（休息合并格 + 逐小时）、月/年热力日历（含就地明细浮层）、灵感转化（`converted_at` 滞留与转化率）与清理情况（最久 Inbox / Waiting / Someday）；聚合全部在前端完成。
- **最小启动窗口**：独立悬浮多条清单小窗（可切换置顶），脱离 Next 时段专注当下事务。
- **历史**：只读完成记录弹窗，按天分组、标题搜索、最近 30 天 / 今年切换、包含习惯开关与导出 Markdown 年表。
- **设置**：开机自启动、勾选提示音、时段分界线、Inbox 每周回顾、弹窗个性化（位置 / 宽度 / 稍后时长 / 通知开关）。
- **提醒弹窗**：右下角自定义卡片，支持事务提醒 / 每周回顾 / 每日摘要；实现见 `src/reminder` 与 `src-tauri/src/reminder.rs`。
- **检查更新**：菜单内一键比对 GitHub 上的最新版本，签名校验通过后应用内下载安装；实现见 `src/services/updateCheck.ts` 与 `src-tauri/src/lib.rs` 的 updater 插件注册。

---

## 2. 用户的工作习惯（重点）

### 2.1 开发与交付流程

1. **先讨论方案**：涉及新功能、UI/交互变更时，先给出方案 / 取舍 / 风险，必要时做 HTML mockup + 截图让用户选；用户确认后再动手。
2. **实现**：改动聚焦、不顺手做无关重构。
3. **自检**（见 2.7）。
4. **用户验收**：由用户自己运行 `scripts/run-dev.bat` 做手工验收；**不要主动启动 dev server**。交付时要附「怎么验收」清单。
5. **用户验收通过后，主动提醒用户运行 `scripts/build-release.bat`** 生成安装包（需要本机 MSVC / Windows SDK / WiX v3 / NSIS，耗时数分钟）。
6. **只有用户明确说「已验收 / 可以提交」之后**，才执行 commit / push / Release；**绝不提前提交**。

### 2.2 版本号（4 处必须同步）

| 文件 | 位置 | 示例 |
|---|---|---|
| `package.json` | `"version"` | `"1.1.5"` |
| `src-tauri/tauri.conf.json` | `"version"` | `"1.1.5"` |
| `src-tauri/Cargo.toml` | `version =` | `1.1.5` |
| `src/App.tsx` | 侧边栏 `v1.1.5 · 本地 SQLite` | `v1.1.5` |

`src-tauri/Cargo.lock` 中 `nowtree` 的版本会随 `cargo build` 自动更新，记得一起提交。

> 版本档位（PATCH / MINOR / MAJOR 怎么选）**暂不设固定规则**，由用户按每次改动自行决定。

### 2.3 CHANGELOG

- 在 `CHANGELOG.md` 顶部新增 `## X.Y.Z（YYYY-MM-DD）`（日期用本地日期）。
- 结构照历史条目：**总述** → `### 新功能` / `### 优化` / `### 修复` / `### 工程` → **已知限制**。
- 把「改了什么、为什么、影响面」写清楚；工程段写文件清单与测试数。
- 不要只写一句「修复若干问题」。

### 2.4 Release 文案（每次新版本必须生成）

- 位置：`Materials/release_notes/RELEASE_NOTES_vX.Y.Z.md`（`Materials/` 已 gitignore，不进仓库）。
- 结构照 1.1.x：标题 `# NowTree X.Y.Z`、本次总述、按功能分节（用户视角，不堆代码术语）、工程、安装说明。
- Release 标题格式：`NowTree X.Y.Z`。

### 2.5 Commit message

**格式：`<type>[-<scope>]: <一句话>`**（2026-11-07 起启用，旧的"只写版本号"规则作废）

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

- **scope 可选**，用连字符接在 type 后面：`feat-user:` `fix-db:` `docs-api:` `perf-cache:`
- 冒号后写一句中文，说清"改了什么"：`feat-reminder: 自定义提醒弹窗与每日摘要卡`
- **版本号不写进提交信息**——版本只体现在 git tag 与 Release 标题上。
- 一次提交只做一件事；混了多种改动就拆开提交。

### 2.6 发布流程

1. 用户验收通过，且 `scripts/build-release.bat` 已跑完（产出 `src-tauri/target/release/NowTree.exe`、`bundle/nsis/NowTree_X.Y.Z_x64-setup.exe`、`bundle/msi/NowTree_X.Y.Z_x64_en-US.msi`，以及 1.1.7 起自动生成的 `bundle/latest.json`）。
2. `git add -A && git commit -m "feat: <一句话>"`，推送 `main`。
3. 打标签并推送：`git tag vX.Y.Z` → `git push origin vX.Y.Z`。
4. 创建 GitHub Release（**1.1.7 起必须带 `latest.json` 附件**，否则应用内检查更新 404）：
   ```
   gh release create vX.Y.Z --title "NowTree X.Y.Z" \
     --notes-file "Materials/release_notes/RELEASE_NOTES_vX.Y.Z.md" \
     "src-tauri/target/release/bundle/nsis/NowTree_X.Y.Z_x64-setup.exe" \
     "src-tauri/target/release/bundle/msi/NowTree_X.Y.Z_x64_en-US.msi" \
     "src-tauri/target/release/bundle/latest.json"
   ```
5. 核对：Release 为 Latest、非 Draft / Pre-release，**三个附件**都在；`latest.json` 里的 `version` 与 tag 一致、`url` 指向的附件名与实际一致。

### 2.7 自检命令

```bash
npx tsc --noEmit
npm test                      # vitest，必须全绿
npm run build                 # tsc + vite build（双入口）
cargo build --manifest-path src-tauri/Cargo.toml   # debug 编译
```

- Rust 编译需要 MSVC / Windows SDK 环境变量，`scripts/run-dev.bat` 里有现成的一组（本机路径）。
- 新增逻辑优先补单元测试，测试数写进 CHANGELOG「工程」段。
- 不要为了让自检通过而删除测试或跳过检查。

### 2.8 文档同步

- `README.md`：功能特性、已知限制、目录结构、菜单/设置说明。
- `docs/ARCHITECTURE.md`：架构、数据模型、提醒流程、capabilities 等。
- 涉及用户可见行为变化时同步更新；纯内部重构可只写 CHANGELOG。

### 2.9 禁止事项

- 不 force push、不做破坏性 git 操作（`reset --hard`、`clean -fd` 等）。
- 不擅自修改用户数据、不擅自删除文件（清理前先确认）。
- 不擅自改产品设计；有取舍先讨论。
- 未验收不提交、不发布。

---

## 3. 代码与工程约定

- **分层**：`store` 只做薄状态与编排；业务规则放 `services`；数据访问放 `data`；交互原语放 `hooks`；组件不直接写业务规则。
- **注释**：中文，解释「为什么」而不是复述「做了什么」；复杂决策写清楚背景与取舍。
- **文案**：界面文案中文、简洁口语化；错误提示要能指导用户下一步。
- **测试**：vitest，node 环境，文件匹配 `src/**/*.test.ts`；纯逻辑抽到 service / utils 再测；新增功能补测试。
- **数据改动**：优先**零数据库迁移**；配置类偏好走 `localStorage`（参考 `utils/slotBounds.ts`、`utils/weeklyReview.ts`、`utils/reminderPrefs.ts` 的模式）。确需加列时在 `db.rs` 用 `ALTER TABLE` 容错补齐，并同步 `schema.sql`。
- **Tauri 命令**：
  - 运行时创建窗口的命令**必须是 `async`**（Windows 下在同步命令里建 WebView2 会死锁，整个应用卡死）。
  - 新窗口要在 `src-tauri/capabilities/` 里单独开对应 capability。
  - 前端参数默认按 **camelCase** 传（Rust 侧 `snake_case` 参数自动对应），命令要在 `lib.rs` 的 `generate_handler!` 里注册。
- **提醒窗口**：显示 / 隐藏走 Win32 控制（不抢焦点）；改动前先读 `src-tauri/src/reminder.rs` 顶部注释。
- **样式**：颜色统一用 `src/styles/index.css` 的主题变量，不要写死颜色；深/浅主题都要看一眼。
- **弹窗遮罩关闭（`closeOnMask`）**：按「有无未保存草稿/确认风险」分级统一——浏览或即时生效类弹窗（历史 / 快捷键 / 主题 / 数据管理 / 设置）统一开启 `closeOnMask`（有嵌套子弹窗时随子弹窗关闭）；表单录入、编辑、整理与所有危险/二次确认弹窗统一禁止点遮罩关闭（保持默认 `false`）。后续新增弹窗遵守此标准。

---

## 4. 常见坑 / 排障

- **Windows 同步命令建窗死锁**：表现是整个界面冻住（停在加载中、点不动、关闭确认框点不掉）。建窗命令必须 `async`。
- **tao `show()` 会抢焦点**：提醒窗口统一用 Win32 `ShowWindow(SW_SHOWNOACTIVATE / SW_HIDE)` 控制显隐，不要改用 `win.show()/hide()`。
- **dev 与 release 的 localStorage 不共享**：dev 的 origin 是 `http://localhost:1420`，release 是 Tauri 自有 origin；偏好/去重标记在两边是独立的。
- **仓库忽略项**：`Materials/`、`RELEASE_NOTES*.md`、`dist/`、`node_modules/`、`src-tauri/target/`、`src-tauri/gen/` 都不入库。（`Temp/` 在 1.1.5 已清理，`.gitignore` 里没有对应规则；要放临时日志请直接用已被忽略的 `*.log`，别新建会被 `git status` 看到的目录。）
- **更新签名私钥（1.1.7 起）**：`Materials/updater/nowtree-updater.key`（gitignore、未加密）。**丢了或换了，已装 1.1.7+ 的用户就永久失去更新能力**。务必在仓库外单独备份；不要擅自重新生成。
- **`build-release.bat` 跑到最后会问一次 `Password:`**：Tauri 在交互式终端里签名时固定提示，与本密钥有没有密码无关——**密钥没密码，直接按回车**即可继续。非交互（管道/CI）时会自动打印 `Signing without password.` 跳过。卡在这一步的表现是「构建看起来跑完了（安装包已生成）但一直没有 `.sig`、也不结束」。
- **Tauri 前端包必须与 Rust crate 的 minor 对齐（1.1.7 踩过）**：`tauri build` 会校验 npm 包 vs crate 的 major/minor（`tauri` ↔ `@tauri-apps/api`、`tauri-plugin-x` ↔ `@tauri-apps/plugin-x`），不一致直接报 `Found version mismatched Tauri packages` 并拒绝构建。所以这三个包在 `package.json` 里用**精确版本**（不用 `^`），否则一次 `npm install` 就会把它们顶到新 minor 而构建失败。升级时两边一起升。
- **PowerShell 脚本必须存成「UTF-8 带 BOM」**：PS 5.1 读无 BOM 的 .ps1 会按 GBK 解码，中文注释里的字符会吃掉引号，报 `The string is missing the terminator`。`scripts/make-latest-json.ps1` 已带 BOM；新写 .ps1 记得同上（`[IO.File]::WriteAllText($p,$t,(New-Object Text.UTF8Encoding($true)))`）。注意与 `.json` 相反——JSON 绝不能带 BOM。
- **别信 WebView2 的 `prefers-color-scheme`（1.1.7 实测）**：Tauri 窗口里 `matchMedia("(prefers-color-scheme: light)")` 恒定返回 true，与 Windows 深色设置无关，「跟随系统」会永远浅色。系统色一律走 `invoke("get_system_theme")`（Rust 读注册表 `AppsUseLightTheme`）。主题只由 `data-theme` 驱动，不要在 CSS 里加 `prefers-color-scheme` 媒体查询。
- **`tauri.conf.json` 不能带 BOM**：PowerShell 5.1 的 `Set-Content -Encoding utf8` 会写 BOM，Tauri 解析报 `expected value at line 1 column 1`。改配置后确认首字节是 `7B`（`{`），必要时用 `[IO.File]::WriteAllText($p,$t,(New-Object Text.UTF8Encoding($false)))` 重写。
- **网络**：本机 SSH 到 GitHub 偶尔 DNS 解析失败；push / tag 可改用 HTTPS + 本地代理。`gh` 个别 TLS/HTTP2 问题可加 `GODEBUG=http2client=0`。
- **GitHub CLI**：`gh` 已登录；Release 附件传 `setup.exe` + `.msi`，**1.1.7 起还必须加 `latest.json`**（否则客户端检查更新会 404）。
- **诊断入口**：dev 窗口的 devtools console、`localStorage` 里的 `nowtree_*` 键、`run-dev.bat` 控制台日志。
- **端口 1420** 被占用通常是有旧的 dev 进程没退干净，先清理再启动。

---

## 5. 版本历史速览（每条一句话，滚动保留最近 5 个）

| 版本 | 日期 | 一句话 |
|---|---|---|
| 1.4.0 | 2026-12-16 | 新增 Stats 统计视图（时段/月年热力、灵感转化与清理情况）并修复最小启动窗口主题同步 |
| 1.3.4 | 2026-12-16 | 修复跨父拖出或删除最后未完成子任务后原 Project 冻结不自动归档 |
| 1.3.3 | 2026-12-15 | Next 顶栏 ghost 图标簇与 Ctrl+点击按需多选、齿轮线性菜单+座右铭、最小启动放大字号与关闭清空 |
| 1.3.2 | 2026-12-15 | 最小启动窗口内快速新增（最高优先级+今日）与内部拖拽排序 |
| 1.3.1 | 2026-12-14 | 三时段图标与微色左线区分、Toast 抬高、日历型跨天自动隐身、详情防重跳与删习惯保留历史 |

> 维护：每发一版在顶部加一行，超过 5 行删最旧一行。

---

## 6. 下一个方向（讨论未立项，变化时更新本节）

- **逾期 delay 视图**：只读聚合视图（导航红点），不把事务「移过去」，避免与 Next / Project 归属冲突。
- **周一弹窗周报**：周一首次打开弹出周报（上周新增/完成、各分类数、坚持的习惯与连续时长）。
- **弹窗拖拽记忆开关**：默认关；打开后拖拽位置覆盖四角设置，并做越界纠偏。
- **OS 级定时提醒**：程序彻底退出后仍能提醒（Windows 计划任务 / 常驻服务）。
- **AI 回顾**：本地拼 prompt 调外部模型，注意隐私与成本。

> 维护：方向变化时改这里；不要把已完成的小改动堆进来。

---

## 7. 给 AI agent 的协作提示

- 开工先读本文件 + `docs/ARCHITECTURE.md`，确认当前版本与工作区状态（`git status` / `git log`）。
- 用户偏好**先讨论**：方案、取舍、风险说清楚再动手；UI 变更先给 mockup 或示意图。
- 小步聚焦：一个任务一个范围，不顺手重构无关代码；顺手修复要单独说明。
- 交付时附**验收清单**：改了什么、怎么验、风险/限制、下一步建议。
- 只有用户明确说「已验收 / 可以提交」才 commit / push / Release。
- 提交前检查 `git status`，确认没有把 `dist/`、`target/`、`Materials/`、临时文件带进去。
- 沟通语言：中文。

---

## Agent skills

### Issue 跟踪

工作草稿存放于 `.scratch/` 下的本地 Markdown 文件（版本规划与变更历史记录在 `Materials/plans/*.md` 与 `CHANGELOG.md`）。详见 `docs/agents/issue-tracker.md`。

### 领域文档

单上下文结构（仓库根目录 `GLOSSARY.md` + `docs/adr/`）。详见 `docs/agents/domain.md`。
