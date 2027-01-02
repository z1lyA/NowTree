# NowTree 更新日志

记录每个版本的关键改动、修复与已知限制。

---

## 1.8.0（2027-01-02）

本次为 **Dates 一级入口与独立倒数日（Countdowns）视图上线**：在侧栏新增统一时间维度入口 `Dates`（首期上线 `Countdowns` 分页，为 `1.9.0` 的 `Calendar` 分页预留原位槽位）；新增独立 `countdowns` 存储表，彻底隔离于 GTD 事务、历史与月度树统计；支持倒数/正数纪念日、公历重复（含闰日与月末夹紧）、自定义标签、置顶与空槽拖拽排序、单位点击切换、提前提醒接入 Windows 不抢焦点提醒窗口（仅「知道了」写回周期锚点键）以及向后兼容的备份导入导出。同时修复已完成事务跨天相对期限展示与跨栏拖拽原子更新问题。

### 新功能
- **Dates 一级入口与倒数日（Countdowns）核心视图（`src-tauri/src/countdowns.rs`、`src-tauri/src/db.rs`、`src-tauri/src/schema.sql`、`src/components/DatesView.tsx`、`src/components/CountdownsPanel.tsx`、`src/components/CountdownTagModal.tsx`、`src/store/useCountdownStore.ts`、`src/services/countdownService.ts`）**：
  - 侧栏新增英文标签 + 线性图标的 `Dates` 入口，顶部采用 `SegmentedControl` 分页并记忆上次停留分页（`src/utils/datesPrefs.ts`）。
  - 新增幂等建表的独立 `countdowns` 表（含 `sync_id` 预留字段），配套 `TauriCountdownRepository` / `MemoryCountdownRepository` 双实现；不经过 `Inbox`，不进入 `History`、`Forest` 或月度树活跃统计。
  - 按目标日期与今天对比自动判定**倒数**（「还有 X 天 / 就是今天 / 已过期 X 天」）或**正数纪念**（「已过 X 天」）；支持一次性 / 每月 / 每年公历重复，精确夹紧 `02-29` 闰日与 `31` 号月末并展示周期细进度条。
  - 支持点击卡片切换 `年·月·周·天` / `月·天` / `周·天` / `纯天数` 展示单位（`src/utils/countdownUnits.ts`）、置顶与同组空槽拖拽重排（`src/hooks/useCardDrag.ts`）。
  - 支持自定义分类标签（默认预设「生日 / 考试 / 纪念日 / 其他」，「其他」为受保护兜底项；删除标签自动迁往「其他」并支持撤销）。
  - 删除遵循 ADR-0001 直接物理删除，保留前端 5 秒撤销恢复（按原 `id` 与原始时间戳插回）。
  - 备份导出/导入支持可选 `countdowns` 字段，旧版不含该字段的备份导入时保留现有倒数日不误删。
- **倒数日提前提醒接入 Windows 提醒窗口（`src/services/countdownService.ts`、`src/services/reminderCards.ts`、`src/services/reminders.ts`、`src/hooks/useLifecycle.ts`、`src/reminder/ReminderApp.tsx`、`src/styles/reminder.css`、`src-tauri/src/reminder.rs`）**：
  - 支持配置提前提醒（不提醒 / 当天 / 提前 `1 / 3 / 7` 天 + 本地 `HH:mm` 时刻），触发窗口为 `[发生日 - 提前天数 @ HH:mm, 发生日 23:59:59]`，支持跨午夜与晚开机补弹；一次性过期目标不补弹。
  - 并入现有 `useReminderScheduler` 与 `useReminderScan` 调度链路，通过会话级已投递键与 Rust `overflow` 队列去重避免重复弹窗；重复倒数日跨入下一周期自动重武装。
  - 提醒窗口新增 `countdown` 专属卡片（跟随标签色，左侧数字/「今」徽章，不自动消失，不提供事务完成勾选或「稍后」），点击「知道了」仅写回本周期锚点键 `remind_last_key`，绝不写入事务表、归档或月度树。
  - 两端（Rust `update_in_conn` 与 `MemoryCountdownRepository`）统一校验提醒参数并在修改目标日/模式/重复/提前天数/时刻时自动重置 `remind_last_key`。

### 优化
- **倒数日表单与卡片视觉打磨（`src/components/CountdownFormModal.tsx`、`src/components/TimeWheel.tsx`、`src/components/CountdownsPanel.tsx`、`src/styles/index.css`）**：
  - 复用 `TimeWheel` 惯性鼓轮封装 `TimeOnlyPopover`（带 `09:00` / `12:00` / `20:00` 快捷预设，`Esc` 优先关闭弹层而不误关表单），保持与事务提醒完全一致的选时手感。
  - 表单「分类标签」从全宽下拉改为横向彩色圆点胶囊点选（`max-height: 102px; overflow-y: auto;` 兜底防撑爆弹窗），并收紧字段顺序与单行备注，将提醒提示与结果预览合并为一条（色值跟随选中标签）。
  - 倒数日主界面卡片（边框、悬停态、焦点环与非逾期主数字）统一跟随标签色，`is-today` 保留更强的强调微晕，`is-overdue` 保留警示红；启用提醒的卡片在脚部上方显示轻量铃铛微标。

### 修复
- **已完成事务相对期限固化与跨栏拖拽原子更新（`src/utils/txText.ts`、`src/store/useTxStore.ts`、`src/components/NextView.tsx`）**：
  - 已完成事务展示相对期限时固化到实际完成日锚点，避免跨天后文案漂移；跨栏拖拽排序改为原子乐观更新，减少闪跳。

### 工程
- 新增/扩展测试：`src/services/countdownService.test.ts`、`src/data/countdownRepo.test.ts`、`src/hooks/useCardDrag.test.ts`、`src/utils/countdownTags.test.ts`、`src/services/txMeta.test.ts`、`src/store/useTxStore.test.ts` 及 Rust `countdowns` / `db` / `commands` 单元测试。
- 更新 `GLOSSARY.md` 补充 `Dates`、`倒数日`、`硬时间日历`、`Notes`、`Vault`、`TreeS`、`同步墓碑` 领域术语（独立提交）。
- 版本号同步更新至 `1.8.0`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 四项自检：`npx tsc --noEmit`、`npm test`（`24/24` 文件，`272/272` 用例）、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml`（含 Rust `countdowns` 5 项单测）全部通过。

### 已知限制
- 倒数日暂不支持农历/阴历生日与法定节假日库。
- `Dates` 中的 `Calendar` 硬时间月历分页将于 `1.9.0` 原位接入。
- 若弹出倒数日提醒卡后未点「知道了」即退出应用，下次启动仍在触发窗口内时会再次提醒；总开关关闭时不推送且不写回锚点键。

---

## 1.7.2（2026-12-31）

本次为 **Next Actions 快捷推迟到明天、Project 已完成子事务自动收纳与父项优先级圆点显示**：在 `Next Actions` 悬停未逾期「今日」标签可一键推迟到明天（移回未分配并支持 5 秒撤销）；`Projects` 视图将已完成子事务默认收纳为末尾一行摘要并收口只读边界，同时补齐父项 `P2`–`P5` 语义优先级圆点；顺带修复月末 `tomorrow` 日期进位与逾期相对期限文案错误。零数据库迁移，兼容既有全部数据与业务流程。

### 新功能
- **Next Actions 悬停「推迟到明天」（`src/services/transactionService.ts`、`src/components/TxRow.tsx`、`src/components/NextView.tsx`、`src/styles/index.css`）**：
  - 仅在 `Next Actions` 视图中，非习惯、未完成、未处于多选/拖拽态且时间要求为未逾期「今日」的事务，悬停期限标签本体时原地变为「推迟到明天」按钮。
  - 原生 `next_action` 与 `show_in_next` 外来项统一处理：`deadline_type` 设为 `tomorrow` 并写入明天锚点日，`time_slot` 重置为 `none`，若在「最小启动」中则一并移出；保留 `show_in_next`、`reminder_time` 与列表/标题/侧栏计数可见性。
  - 弹出 5 秒「已推迟到明天 · 撤销」Toast，撤销时完整还原原 `deadline_type`、`deadline_date`（含空锚点清空）、`time_slot` 与「最小启动」清单状态。
- **Project 已完成子事务自动收纳（`src/services/transactionService.ts`、`src/components/ProjectListView.tsx`、`src/styles/index.css`）**：
  - 新增纯函数 `partitionProjectChildren`；展开任一 Project 且存在已完成子事务时，默认将其收纳到子列表末尾一行「已完成 N 项」（纯内存态，不写 `localStorage`、不改 `archived_at`、不合并历史记录），支持点击与 `Enter`/Space 展开/收起。
  - 固定渲染顺序：未完成子事务 → 行内添加输入框（激活时） → 「已完成 N 项」折叠行 → 展开后的已完成明细；拖拽未完成子项限定在待办区间并保持已完成项位于末尾。
  - 进度条（`doneKids/kids.length`）、历史记录、月度树统计与全部完成时的整项目自动归档保持不变。
- **Project 父项优先级圆点显示（`src/components/ProjectListView.tsx`、`src/styles/index.css`）**：
  - 针对无勾选框的 Project 父项，在折叠箭头与标题之间补上 `8px` 语义优先级圆点（`.proj-pri-dot`），复用 `--pri-2`～`--pri-5` 与 `--pri-*-soft`（`P1` 与已完成父项隐藏），悬停/聚焦父行提亮并泛淡光晕。

### 优化
- **已完成子事务只读边界收口（`src/components/ProjectListView.tsx`、`src/components/EditModal.tsx`、`src/styles/index.css`）**：
  - 已完成子项隐藏「加入 Next」按钮（`EditModal` 的 `showNextToggle` 同步增加 `tx.status !== "completed"` 兜底），禁用单击/`Enter` 打开编辑弹窗（保留备注展开只读查看与单条删除按钮），光标改为默认箭头并更新悬停提示。
  - 子排序下拉菜单移除已无意义的「按完成情况」选项（保留「按优先度 / 按时间」）。
  - 多选 `allProjectItems` 排除仍折叠隐藏的已完成子项，避免全选误操作；`filterMovable` 拦截已完成事务移至其他类别并提示跳过数量。

### 修复
- **月末 `tomorrow` 日期进位与逾期相对期限文案（`src/types/transaction.ts`、`src/utils/txText.ts`、`src/services/txMeta.ts`）**：
  - 修正 `DEADLINE_SPEC.tomorrow.label` 在月末（含跨年）直接 `getDate() + 1` 产生如 `12.32` 非法日期的问题，改为构造真实次日 `Date`。
  - `deadlineText` 对已逾期的相对期限改按真实截止锚点日显示 `已逾期（M.D）`，避免误显当前日期。
- **支持清空 `deadline_date`（`src-tauri/src/commands.rs`、`src/data/repository.ts`、`src/data/memoryRepo.ts`）**：
  - 为 `update_transaction` 补丁新增 `clear_deadline_date`，确保撤销「推迟到明天」时可完整还原原本无锚点日的旧数据。

### 工程
- 新增/扩展测试：`src/services/transactionService.test.ts`、`src/services/txMeta.test.ts`、`src/types/transaction.test.ts`、`src/data/memoryRepo.test.ts`。
- 更新 `GLOSSARY.md` 补充「推迟到明天」与「收纳」领域术语。
- 版本号同步更新至 `1.7.2`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 四项自检：`npx tsc --noEmit`、`npm test`（`20/20` 文件，`242/242` 用例）、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

### 已知限制
- `归档（Archive）` 工具栏入口继续保持隐藏（`showClean = false`）。
- `src/components/stats/ForestCard.tsx` 仍保留在仓库内（当前已由 `ForestModal` 承接）。

---

## 1.7.1（2026-12-29）

本次为 **全站毛玻璃弹窗升级、三类通知弹窗重构与弹窗截断/瞬移修复**：应用内弹窗与浮层统一收口为轻透毛玻璃（方案 A），修复 `.modal` 裁剪时间滚轮等浮层及嵌套模糊透字重影；右下角通知弹窗按场景拆分为三套定制布局（事务紧凑横幅 / 周回顾数字锚点卡 / 时段报刊简卡），修复默认高度闪烁与瞬移问题；每日摘要短句库扩充至 `60` 句，并在「时段分界线」弹窗补齐早时段预览入口。零数据库迁移，兼容既有全部数据与业务流程。

### 优化
- **应用内弹窗与浮层毛玻璃统一（`src/styles/index.css`）**：
  - 新增 `--bg-modal`（深 `0.66` / 浅 `0.76`）、`--bg-popover`、`--border-modal`、`--radius-modal: 18px`、`--glass-blur-modal` 与 `--glass-blur-overlay`（`blur(4px)`），遮罩更轻透以保留三点氛围光晕。
  - `.modal` 内原 `--bg-input` / `--bg-surface` 实心块（分类/优先级、提醒触发器、时间预设与滚轮、标签云、主题卡、按键帽、习惯天数/补勾、星期按钮、历史筛选开关、时段滑块轨道、更新进度条、`.child-add`）统一替换为 `--bg-row` / `--bg-dock` 微凹玻璃与胶囊圆角。
  - `.side-menu`、`.toast`、`.dropdown-menu`、`.time-popover`、`.parent-picker-pop` 视觉同步统一；清理已删弹窗 `.modal.tree-detail-modal` 死样式（保留 `StatsView` 复用的 `.td-*` 规则）。
- **三类右下角通知弹窗专属重构（`src/reminder/ReminderApp.tsx`、`src/styles/reminder.css`）**：
  - **事务提醒（`task`）**：极简紧凑横幅，底部新增 `10s` 倒计时细进度条（悬停自动暂停，切新卡重置）。
  - **每周回顾（`review`）**：`R1` 数字锚点卡（左侧琥珀待整理数量徽章 + 轻分隔底栏）；主按钮文案为 `去整理`（无箭头）；底栏 `关闭` / `知道了` 补齐描边与微底色（`--bg-row` + `--border`）。
  - **每日摘要 / 夜间休息（`daily` / `rest`）**：`M1` 时段报刊简卡，增强四时段氛围微晕与线性图标（早间暖金旭日 / 午间尤加利青日中 / 晚间暮蓝弯月微星 / 休息静夜微星弯月，移除 Emoji `🌙`）；任务清单上限改为 `3` 条，超出时在底栏左侧与操作按钮同行提示 `余下 N 条未展示`。
- **每日摘要短句库扩充（`src/data/quotes.ts`）**：
  - 从 `15` 句扩充至 `60` 句（保留原 15 句 + 新增 45 句），两个月不重复；文件体积约 `3.6 KB`，运行内存开销可忽略。
- **时段摘要预览入口（`src/components/SlotBoundsModal.tsx`、`src/services/reminders.ts`）**：
  - 在「时段分界线」弹窗底栏 `取消` 旁新增 `预览` 按钮（默认预览早时段）；无真实事务时填充 `5` 条示例项以便直观查看 `3` 条 + `余下 2 条未展示` 效果。

### 修复
- **弹窗内浮层截断与透字重影（`src/styles/index.css`）**：
  - 将 `.modal` 由 `overflow: hidden` 改为 `overflow: visible`，修复时间滚轮 `.time-popover`、过去时间气泡、父项目标签云与滑块气泡被弹窗边框裁切的问题。
  - 移除 `.time-popover` / `.parent-picker-pop` / `.dropdown-menu` 上的嵌套 `backdrop-filter`，提高 `--bg-popover` 不透明度（深 `0.94` / 浅 `0.96`），消除 WebView2 下嵌套模糊导致背后文字透出的重影。
- **提醒窗口空底闪烁与瞬移（`src-tauri/src/reminder.rs`、`src/reminder/ReminderApp.tsx`）**：
  - 新增 `Slot::needs_reveal`：新建/复用/补位窗口先保持隐藏，改由前端 `useLayoutEffect` 首帧上报 `fit_reminder_card` 真实高度、完成原子落位后再无焦点显示，消除默认高度空底与角落瞬移。
  - Windows 下改用单次原子 `SetWindowPos(..., SWP_NOZORDER | SWP_NOACTIVATE)` 同步更新尺寸与位置；`MIN_HEIGHT` 由 `60.0` 降至 `48.0`；`preview:daily` 不再顶掉正式每日摘要卡。

### 工程
- 清理 `src-tauri/src/reminder.rs` 中 Windows 下未使用的 `LogicalSize` / `PhysicalPosition` 导入警告。
- 版本号同步更新至 `1.7.1`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 四项自检：`npx tsc --noEmit`、`npm test`（`20/20` 文件，`233/233` 用例）、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

### 已知限制
- `归档（Archive）` 工具栏入口继续保持隐藏（`showClean = false`）。
- `src/components/stats/ForestCard.tsx` 仍保留在仓库内（当前已由 `ForestModal` 承接）。

---

## 1.7.0（2026-12-29）

本次为 **双岛毛玻璃视觉升级、博物志尤加利树与两页统计视图重构**：主窗口升级为无边框双岛毛玻璃外壳与沉浸顶栏；列表与弹窗全面引入圆环优先级、画布流玻璃质感与克制弹簧动效，并支持 `Ctrl+Z` / `Cmd+Z` 快捷撤销；左下角成长树升级为「博物志精绘尤加利树」与三时段克制氛围（早间蓝露 / 午间薄云 / 晚间弯月萤火），点击即打开「林子」画廊弹窗；`Stats` 重构为两页零滚动视图（`月度` / `总览`）。零数据库迁移，兼容既有全部数据与业务流程。

### 新功能
- **自定义无边框沉浸顶栏（`src/components/TitleBar.tsx`、`src/utils/titlebarClock.ts`、`src-tauri/tauri.conf.json`、`src-tauri/capabilities/default.json`）**：
  - 主窗口切换为无边框（`decorations: false`），顶栏左侧展示动态时段胶囊（早间 / 午间 / 晚间 / 休息）与日期，右侧提供 Win11 比例最小化 / 最大化还原 / 关闭按钮（关闭沿用既有确认流程），支持整分钟精准刷新与时段分界线同步。
- **博物志精绘尤加利树与三时段氛围（`src/components/EucalyptusTree.tsx`、`src/services/treeService.ts`、`src/hooks/useClockSlot.ts`、`docs/adr/0003-scene-aware-tree-ambient.md`）**：
  - 全新声明式 SVG 尤加利树，预留 `species` 物种扩展接口；按当前时段与完成状态驱动三时段克制氛围（早间叶尖蓝露 / 午间漂浮薄云 / 晚间弯月萤火），支持微幅摇曳与 `prefers-reduced-motion` 降级。
  - 完成普通事务、子任务或习惯打卡/今日补勾时，同步触发成长树与氛围脉冲反馈（跳过、撤销、往日补勾不误触发）。
- **「林子」画廊弹窗（`src/components/stats/ForestModal.tsx`）**：
  - 点击左下角成长树直接打开「林子」弹窗，横向展示历月尤加利树并带无柄箭头滚动，点击任意月份即可跳转至 `Stats` 的对应月度视图。
- **两页零滚动统计视图与月度报告服务（`src/components/StatsView.tsx`、`src/components/stats/*`、`src/services/monthReportService.ts`、`src/services/statsService.ts`）**：
  - **月度页**：`月度热力` 日历 + `时段节奏`（24h 柱状图、均线与早/午/晚/休占比）+ `星期节奏` + 底部月度摘要与 4 色分类构成（`Next` / `Project` / `Waiting` / `Someday` 区分配色，复用 `filterTreeRows` 防父子双计）。
  - **总览页**：`累计完成概况`、`累计灵感转化`、`积压清单`（`久置 Waiting` / `久置 Someday` 各最多 4 条）与 `年度热力`（独立大格年度热力，无数据月份带淡底色与图例）。
  - 两侧提供无柄翻页箭头与底部页码指示；常规切回 `Stats` 时默认回到当前月份。
- **`Ctrl+Z` / `Cmd+Z` 快捷撤销（`src/utils/globalKeys.ts`、`src/hooks/useToast.ts`）**：
  - 新增 `shouldTriggerUndoToast` 纯判定逻辑，在非文本输入、无弹窗时支持按键直接触发当前提示条的撤销动作（焦点停留在按钮或事务行上也可用）。

### 优化
- **双岛毛玻璃外壳、独立微卡与动效精修（`src/styles/index.css`、`src/styles/reminder.css`、`src/utils/motion.ts`）**：
  - 统一 AA 对比度深浅主题令牌与 `--tree-*` 植物配色变量；列表全面去套娃，采用独立微卡与圆环优先级样式。
  - 引入 `framer-motion` 共享弹簧原语（列表增删/排序、弹窗进出场、`SegmentedControl` 滑块、`BatchBar` 底部毛玻璃胶囊），拖拽浮层改用 `createPortal` 挂至 `body` 避免 `backdrop-filter` 包含块导致光标偏移。
  - 统一按钮与分段器居中基座，修正 Windows 中文字形下沉问题；`ThemeModal` 升级为双岛毛玻璃 + 尤加利青微缩预览 SVG（50/50 零锯齿裁切）；`Modal` 退场动画期间自动禁用点击与 `Esc` 防止重复触发。
  - 统计页与「林子」弹窗全量对齐 5 档 `--fs-*` 字号体系，统一四字并列卡片标题（`月度热力` / `时段节奏` / `星期节奏` / `积压清单` / `年度热力`）。

### 修复
- **统计视图月度/年度切换与状态残留修复**：
  - 修复 `.td-cal-card .month-grid` 误覆盖 `.month-grid.compact` 导致年视图单元格暴胀溢出的问题。
  - 修复常规导航切回 `Stats` 时未清理 `treeMonthRequest` 导致仍停留在旧月份的问题。
  - 修复 `monthReportService` 热力统计包含含未删子任务父 `Project` 导致与树计数不一致的问题。

### 工程
- 新增/扩展测试：`src/services/monthReportService.test.ts`、`src/services/treeService.test.ts`、`src/utils/titlebarClock.test.ts`、`src/utils/globalKeys.test.ts`、`src/services/statsService.test.ts`、`src/store/useTxStore.test.ts`。
- 版本号同步更新至 `1.7.0`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 四项自检：`npx tsc --noEmit`、`npm test`（`20/20` 文件，`233/233` 用例）、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

### 已知限制
- `归档（Archive）` 工具栏入口继续保持隐藏（`showClean = false`）。
- `src/components/stats/ForestCard.tsx` 仍保留在仓库内（当前已由 `ForestModal` 承接）。

---

## 1.6.1（2026-12-28）

本次为 **Inbox 记事本模式、父事务选择器升级与时间滚轮细节修复**：新增按需折叠 + 3 行可滚标签云 `ParentPicker`，统一替换编辑窗与「整理为正式事务」窗中的老式原生下拉框；`Inbox` 升级为扁平细分隔线记事本 + 行内直接输入与多行粘贴；并修复时间选择器快捷预设的基准时间问题。

### 优化
- **父事务选择器重构（`src/components/ParentPicker.tsx`、`src/components/EditModal.tsx`、`src/components/ConvertModal.tsx`、`src/components/common/Icon.tsx`）**：
  - 类型选到 `Project` 时默认折叠为单行 `作为独立项目 · 归入已有项目 ▾`，已归入态展示 `所属项目 [名称] · 更换 / 移出`，含子任务项目直接显示只读拦截提示。
  - 点击展开多列标签云浮层（限高 3 行 `max-height: 92px`，超出纵向滚动），候选超过 6 项时自动提供筛选框；`Esc` 仅收起浮层不误关外层弹窗。
  - 四态容器统一固定高度 `36px`，切换父项目时下方属性网格零抖动。
  - 同步替换 `EditModal` 与 `ConvertModal` 中的原生 `<select>`，消除 `1.6.0` 的原生下拉超长已知限制。
- **Inbox 记事本模式与行内录入（`src/components/GenericListView.tsx`、`src/styles/index.css`）**：
  - `Inbox` 视图采用单层 `--bg-surface` + 细分隔线扁平清单，底部常驻 `记一条灵感，回车添加，可粘贴多行…` 行内输入框（支持多行粘贴自动拆条）。
  - 移除 `Inbox` 顶栏重复的 `＋ 新建` 按钮；按全局 `Enter` 直接聚焦到行内输入框；空列表时同样直接展示输入框。

### 修复
- **时间选择器快捷预设基准修复（`src/components/TimeWheel.tsx`）**：
  - `+15分` / `+1小时` / `整点` 改为基于**表盘当前显示的时间**计算（支持连点累加与跨天进位）；仅当表盘时间早于当前实际时间或无效时兜底取 `Date.now()`。

### 工程
- 版本号同步更新至 `1.6.1`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 四项自检：`npx tsc --noEmit`、`npm test`（`18/18` 文件，`215/215` 用例）、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

### 已知限制
- `归档（Archive）` 工具栏入口继续保持隐藏（`showClean = false`）。

---

## 1.6.0（2026-12-27）

本次为 **全站 UI 统一收口与交互精修**：统一 5 档字号体系、共享 UI 原语与全站 19 个弹窗规范；升级主题微缩预览卡、紧凑双列编辑弹窗与转习惯开关、惯性鼓轮时间选择器、可拖拽 24h 时段分界线滑块，以及无闪烁实感空槽拖拽系统；同时回归独立微卡片事务条并优化 `Next Actions` 窄栏元信息防截断。零数据库迁移，兼容既有全部数据与业务流程。

### 优化
- **5 档字号与设计令牌统一（`src/styles/index.css`、`src/styles/reminder.css`）**：
  - 删除旧 7 档 `--text-*` 字号变量，全站统一收口为 `--fs-xs`（`12px`）/ `--fs-base`（`14px`）/ `--fs-lg`（`16px`）/ `--fs-2xl`（`22px`）/ `--fs-hero`（`32px`）。
  - 清理过渡期死样式（`.sub-panel`、`--bg-panel-tint`、`.empty`、`.shortcut-tip`、旧分段器、旧胶囊 `.focus-drop`、`.trash-list` / `.trash-meta`、重复 `.brand` 定义），全站残留 Emoji 替换为线性 SVG 图标集。
- **全站列表视图与事务条重做（`src/components/common/*`、`src/styles/index.css`）**：
  - 新增 `ViewHeader`、`IconButton`、`SegmentedControl`、`EmptyState`、`BatchBar`、`ConfirmModal` 与线性 SVG `Icon` 原语；统一 5 个列表视图与 `Habits` / `Stats` / `历史（History）` 外壳。
  - 采用无外框独立微卡片（单条 `--bg-surface` + `1px` 细边框、`8px` 间距），去掉 9% 整行彩底，仅 `p4/p5` 保留左侧 `2.5px` 低饱和细色条；未完成勾选框常驻占位并平时调淡，悬停/聚焦时提亮。
  - `Next Actions` 容器内增加 `10px 12px` 呼吸内边距与 `--bg-elevated` 微卡片分层，并保住右侧元信息（期限/提醒/来源）不被挤扁截断，仅对长标题省略号截断。
- **全站 19 弹窗收口与体验升级**：
  - 统一 Footer 左右分工（危险/重置靠左，取消 + 主按钮靠右），Footer 内 `.btn-ghost` 与 `.btn-danger-ghost` 改为真正无边框幽灵按钮。
  - `DeleteSubtreeModal` 与 `App` 内 3 处内联确认（清空数据、导入备份、关闭 NowTree）统一迁移至 `ConfirmModal`（禁点遮罩关闭，关闭确认支持 `Esc`/`×` 仅取消关闭）。
  - `TransactionForm` 优先级改为数字 `1–5` + 低饱和色点；提醒入口换用线性日历 SVG；`EditModal` 改为紧凑双列属性网格，并将「重复」改为开关（开启即切入习惯编辑态，自动隐藏无关字段）。
  - `TimeWheel` 重构为 3D 弧面惯性鼓轮，支持快滚渐进加速、慢滚精准 1 格、鼠标拖拽抛甩与 `+15分 / +1小时 / 整点` 快捷预设；过去时间提示改为外部悬浮气泡（平时零留白、零抖动）。
  - `ThemeModal` 升级为微缩应用窗口 SVG 预览卡（`<clipPath>` 精准 50/50 裁切「跟随系统」）。
  - `SettingsModal` 改为单层细分割线列表；`SlotBoundsModal` 升级为带底部 `00–24` 刻度与色块内时长的 24h 可拖拽分界线滑块（浅色手柄优化）；`WeeklyReviewModal` 与 `ReminderPersonalizationModal` 统一使用 `SegmentedControl` 与屏幕四角示意图；移除全部 7 处 `.shortcut-tip` 与 `DataModal` 旧词「回收站」。
  - 修复 `HabitDetailModal` 缺失的 `.modal-habit-*` 样式定义；`UpdateModal` 移除内联 margin 并对齐 Footer。
- **拖拽系统与防闪烁修复（`src/hooks/dragUtils.ts`、`src/hooks/useListDrag.ts`、`src/components/NextView.tsx`、`src/components/DragGhost.tsx`）**：
  - 采用紧凑无旋转高反差拖拽浮层卡片（显示标题与期限/「移动中」徽标），底部删除投递口悬停切换语义红 `--danger`。
  - 落点采用真实 `38px` 实感空槽让位（方案 C），通过 `unshiftRowRects` 扣除空槽偏移并归一化 `(上一行, bottom)` → `(下一行, top)`，彻底消除接缝微移闪烁。

### 工程
- 测试：在 `src/hooks/dragUtils.test.ts` 补充 `unshiftRowRects` 单测；全量测试提升至 `18/18` 文件，`215/215` 用例。
- 版本号同步更新至 `1.6.0`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 四项自检：`npx tsc --noEmit`、`npm test`、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

### 已知限制
- `ConvertModal` / `EditModal` 中的「父事务」下拉框仍使用原生 `<select>`，项目数量较多时展开高度由 Windows WebView2 控制。
- `归档（Archive）` 工具栏入口继续保持隐藏（`showClean = false`）。

---

## 1.5.1（2026-12-24）

本次为 **最小启动悬浮窗修复版本**：修复拖入最小启动的习惯在主窗口完成/跳过或跨零点后再次自动出现的残留问题，并同步修复一条既有测试的日期漂移问题。

### 修复
- **最小启动习惯与残留列表同步清理（`src/App.tsx`、`src/focus/FocusApp.tsx`、`src/store/useTxStore.ts`）**：
  - 主窗口完成或跳过事务/习惯（含 Project 子任务完成、整组自动归档、`updateTx` 迁出最后未完子任务触发原父归档，以及近 7 天补勾今日导致不再到期）时，同步调用 `removeFromFocusList` 移出最小启动。
  - `FocusApp` 刷新时直接移出已删、已完成或当日已不再到期的习惯 ID，排序时不再保留 `hiddenIds`，杜绝跨零点后习惯「自动复活」。
  - `App` 启动检测 `is_focus_window_open === false` 时兜底执行 `saveFocusIds([])`，清理上次直接退出主程序未收到关窗事件导致的残留列表。

### 工程
- 测试：修复 `src/store/useTxStore.test.ts` 中 `toggleHabitDay` 用例写死 `todayKey: "2026-12-23"` 导致跨日失败的日期漂移问题（改用 `vi.useFakeTimers()` 固定测试时钟）。
- 版本号同步更新至 `1.5.1`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 四项自检：`npx tsc --noEmit`、`npm test`（`16/16` 文件，`197/197` 用例）、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

### 已知限制
- 在主窗口完成任务或习惯后若点击 Toast「撤销」，事务会恢复回工作视图，但不会自动重新塞回最小启动窗口（避免误复活）。

---

## 1.5.0（2026-12-23）

本次为 **种树（月度尤加利树与林子）与日常体验精修**：左侧栏底部常驻一棵随完成自然生长的月度尤加利树，`Stats` 底部新增紧凑单行「林子」并重排为竖排今日时段（默认小窗免滚动一屏看全）；同时补齐跨零点自动更新、习惯周期累计与近 7 天补勾、拖拽「加入 Next」悬浮图标、新时段摘要卡自动顶替旧卡，以及主窗口启动定位优化。

### 新功能
- **侧栏月度尤加利树（`src/components/EucalyptusTree.tsx`、`src/services/treeService.ts`）**：
  - 零边框、零常驻文字、零数据库迁移，仅在悬停 `title` 提示 `YYYY-MM · N 天 · M 件`（今日有习惯打卡时补 `· 今日习惯 ✓`）。
  - 双驱动生长（详见 `ADR-0002`）：树高由当月活跃天数按 `FULLD = 24` 驱动并受日历进度 `cap`（月初保底 `0.06`）封顶；叶密度由完成件数按 `FULLI = 100` 驱动且严格挂载在已伸出茎顶与分枝节点上；树高 ≥ `0.65` 显现暖金小果簇；超过 `100` 件后持续抽出外围细嫩副枝并在根影旁落下最多 5 颗金果。
  - 零惩罚与习惯分工：不做枯萎/落叶/扣分；习惯不推进树体，仅在今日完成至少 1 次习惯时于树冠右上角点亮极简暖日剪影氛围层。
  - 即时微动效：完成一次性任务触发约 `460ms` 轻微弹性摇曳（满叶后仍反馈）；今日首次完成习惯时暖日 `300ms` 淡入，再打卡轻脉冲；撤销不触发正向动效，自动尊重 `prefers-reduced-motion: reduce`。
  - 统计口径排除习惯打卡与存在未删子任务的父 Project 行（防完结双计），进行中项目的已完成子任务立即计入；配色全部走深/浅主题 CSS 变量。
- **Stats「林子」卡片与点击跳转联动（`src/components/stats/ForestCard.tsx`）**：
  - 在 `Stats` 底部新增紧凑单行横向「林子」卡片（高度约 `108px`），按 `YYYY-MM` 倒序展示所有有完成记录的月份（含当月），复用 `96×72` 尤加利缩略树，下方仅显示 `YYYY-MM` 标签。
  - 往月按 `cap = 1` 渲染且隐藏暖日氛围层；不受 `Stats` 顶栏「包含习惯」开关影响，与侧栏口径完全一致。
  - 点击侧栏底部月度树直达 `Stats` 并平滑滚动到「林子」卡片；通过导航或快捷键 `7` 打开 `Stats` 时停留在顶部。
- **习惯周期累计与近 7 天补勾（`src/services/habitService.ts`、`src/components/HabitDetailModal.tsx`）**：
  - 取消严苛「漏一天清零」连击，改为按周期达标累计（零惩罚、漏掉周期不归零）：`daily` 按去重完成天数计（`天`），周型按达标自然周数计（`周`），月型按达标自然月数计（`月`）。
  - 习惯详情弹窗新增「近 7 天」可点击日期条，一键补勾往日/今日或取消打卡（零数据库迁移；补勾往日写历史不触发今日暖日，补勾/取消今日同步推进或回退 `next_due_date` 与暖日微动效）。
- **跨零点自动更新（`src/hooks/useLifecycle.ts`、`src/store/useTxStore.ts`）**：
  - 新增全局响应式 `todayKey` 与 `useDayRollover`：精确定时到次日 `00:00:00.05`，并监听窗口 `focus` / `visibilitychange` 应对电脑休眠过夜。
  - 跨天后自动更新侧栏树与暖日、`Stats` 今日格与林子、`Habits` 进度、`Next` 习惯显隐与角标，以及最小启动悬浮窗，并自动触发 `normalizeDeadlines` 与 `autoPromoteWaiting`。
- **拖拽「加入 Next」纯图标悬浮球（`src/components/NextDrop.tsx`）**：
  - 长按拖动 `Waiting` / `Someday` 或 Project 子任务时，底部投递区新增纯右箭头圆形悬浮球（仅做加入，不做移除；已在 Next 时提示「已在 Next 中」）。

### 优化
- **Stats 顶排重组与留白收紧（`src/components/StatsView.tsx`、`src/components/stats/HourStrip.tsx`、`src/styles/index.css`）**：
  - 「今日时段」改为竖排时间轴（左标 `休 / 6 / 13 / 18` 刻度，等高置于「完成热力」右侧），并轻度收紧卡片内边距与行距，使默认小窗免滚动一屏看全（年视图 `6×2` 迷你月完整保留）。
- **拖拽到悬浮按钮区暂停列表滚动（`src/hooks/dragUtils.ts`、`src/hooks/useListDrag.ts`、`src/components/NextView.tsx`）**：
  - 新增 `isInDropDockZone`（紧邻 `.drop-dock` 外扩 `16/12px` 小缓冲），拖入底部悬浮按钮区时暂停列表自动滚动，离开后立即恢复。
- **新时段摘要卡自动清理旧摘要卡（`src-tauri/src/reminder.rs`）**：
  - 新投递 `kind == "daily"`（早/午/晚及 0 点「晚安」`rest` 卡）时自动释放并隐藏旧的 `daily` 摘要卡（槽位可复用时原地无缝刷新），同时清理 `overflow` 与全屏 `deferred` 队列中的过期摘要卡；普通单条事务提醒与每周回顾不受影响。
- **默认小窗尺寸与无闪现启动定位（`src-tauri/tauri.conf.json`、`src-tauri/src/lib.rs`）**：
  - 主窗口默认尺寸由 `1120 × 800` 调整为 `1120 × 760`；默认 `visible: false`，在 `setup()` 中按当前/主显示器工作区（排除任务栏）垂直居中、水平约 `44%` 定位后再显示，消除先在默认位置闪现再跳动的现象。

### 工程
- 领域与文档：新增 `docs/adr/0002-dual-driver-tree-growth.md`、更新 `GLOSSARY.md`。
- 前端：`src/services/treeService.ts`、`src/services/treeService.test.ts`、`src/components/{EucalyptusTree,NextDrop}.tsx`、`src/components/stats/{ForestCard,HourStrip}.tsx`、`src/components/{StatsView,GenericListView,ProjectListView,HabitsView,HabitDetailModal,NextView}.tsx`、`src/focus/FocusApp.tsx`、`src/hooks/{dragUtils,useLifecycle,useListDrag}.ts`、`src/services/{habitService,habitService.test}.ts`、`src/store/{useTxStore,useTxStore.test}.ts`、`src/App.tsx`、`src/styles/index.css`。
- Rust：`src-tauri/src/reminder.rs`、`src-tauri/src/lib.rs`、`src-tauri/tauri.conf.json`。
- 版本号同步更新至 `1.5.0`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 测试：前端 `vitest` 16 个文件 197 项全绿；`tsc --noEmit`、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

### 已知限制
- 若系统开启 `125%` 等高分屏缩放，默认小窗逻辑高度不足时 `Stats` 仍通过 `.stats-scroll` 平滑滚动兜底。
- 习惯近 7 天补勾不触发往日暖日回溯，暖日仅反映本地「今日」习惯打卡状态。

---

## 1.4.0（2026-12-16）

本次为 **Stats 统计视图**：新增侧栏第 7 项 `Stats`（快捷键 `7`），包含今日时段热力、月/年热力日历、灵感转化与清理情况四块，并顺带修复最小启动窗口不随主题切换的问题。

### 新功能
- **Stats 统计视图（`src/components/StatsView.tsx`、`src/services/statsService.ts`）**：
  - **侧栏分组**：在 `Someday` 与 `Habits` 之间加入一条细分隔线（不加组标题），将「收集整理」与「回顾（Habits / Stats）」隔开；数字键 `7` 直达。
  - **包含习惯开关**：顶部复用 `nowtree_include_habits` 偏好（与历史弹窗同步联动，默认关闭），控制热力与已完成总数是否计入习惯打卡。
  - **今日时段热力（`HourStrip`）**：0 点至早时段起点合并为一格「休息格」，其后按小时一格，缝隙与刻度跟随「时段分界线」设置；按本地完成时间归类。
  - **月 / 年热力日历（`MonthGrid`、`HeatPopover`）**：周一为周起点，固定四档（1 / 2–3 / 4–6 / 7+）绿色；按实际完成日着色；无数据日期不画灰格（月视图仅淡化数字、年视图留空）；年视图为 6×2 迷你月历，点月份可切回对应月；悬停有数据格子弹出就地浮层（最多容纳 7 条，8 条起内部滚动；引入 Safe Triangle 安全走廊，向浮层滑入时冻结相邻格切换，横向扫格子零延迟跟随）。
  - **完成概况（`SummaryCard`）**：左列上方展示今日 / 本周 / 本月已完成总数（受「包含习惯」开关控制），与下方「灵感转化」纵向对齐右侧「清理」卡片；Stats 内部字号统一对齐 5 档阶梯（`13px` 起步）。
  - **灵感转化（`ConversionCard`）**：新增 `converted_at` 列（`SCHEMA_VERSION = 5`，不回填老数据）；展示本周 / 本月转出数、平均在 Inbox 停留天数、转化率，以及本月去向分布（Next / Project / Waiting / Someday）。
  - **清理情况（`CleanupCard`）**：展示已完成总数、最久未处理的 Inbox / Waiting / Someday（按 `created_time` 算天数与标题，无数据整行隐藏）。

### 修复
- **最小启动窗口跟随主题（`src/focus/main.tsx`）**：修正错读 `nowtree_theme` 键名（主窗口为 `nowtree.theme`）导致永远回退系统色的问题；改为复用 `applyStoredTheme()` / `refreshSystemTheme()`，并监听 `storage` 事件与低频复查，窗口开启时切换主题立即生效。
- **拖拽排序落点所见即所得（`src/hooks/dragUtils.ts`、`src/hooks/useListDrag.ts`、`src/components/NextView.tsx`）**：松手时直接消费当前展示的预览落点（不再重新采样覆写）；缝隙回退改按行上下边界区间距离判定（消除不等高行跳行），并在中线 ±4px 增加滞后容差。
- **备份导入外键顺序修复（`src-tauri/src/commands.rs`）**：`import_data` 事务内启用 `PRAGMA defer_foreign_keys = ON`，修复清空数据后重导备份时若存在子事务 `id` 小于父事务 `id` 触发 `FOREIGN KEY constraint failed` 的问题。
- **默认窗口尺寸（`src-tauri/tauri.conf.json`）**：主窗口默认宽高由 `1000 × 700` 调整为 `1120 × 800`，配合 6×2 年视图与紧凑卡片，Stats 页整屏显示无需滚动。

### 工程
- 数据层：`src-tauri/src/db.rs`（`SCHEMA_VERSION = 5` 新增 `converted_at` 列与迁移单测）、`src-tauri/src/schema.sql`、`src-tauri/src/models.rs`、`src-tauri/src/commands.rs`（含 `import_allows_child_id_before_parent_id_under_foreign_keys` 单测）、`src/types/transaction.ts`、`src/data/memoryRepo.ts`、`src/data/memoryRepo.test.ts`。
- 前端与视图：`src/services/statsService.ts`、`src/services/statsService.test.ts`、`src/components/StatsView.tsx`、`src/components/stats/{HourStrip,MonthGrid,HeatPopover,HeatPopover.test,SummaryCard,ConversionCard,CleanupCard}.tsx`、`src/components/navIcons.tsx`、`src/utils/historyPrefs.ts`、`src/components/{HistoryModal,ShortcutsModal,NextView}.tsx`、`src/hooks/{dragUtils,useListDrag}.ts`、`src/hooks/dragUtils.test.ts`、`src/App.tsx`、`src/styles/index.css`。
- 版本号同步更新至 `1.4.0`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 测试：前端 `vitest` 15 个文件 177 项全绿；Rust `cargo test` 7 项全绿；`tsc --noEmit`、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

---

## 1.3.4（2026-12-16）

本次为 **Project 子任务联动补丁**：修复将 Project 最后一个未完成子任务拖到另一 Project 或删除后，原 Project 仅剩已完成子任务却冻结不自动归档的问题。

### 修复
- **跨父移动 / 删除子任务后自动结算原 Project**：[useTxStore.ts](file:///h:/CodeProject/NowTree/src/store/useTxStore.ts) 在 `updateTx`（`parent_id` 变更或 `clear_parent`）与 `deleteTx` 完成后，检查原父 Project 剩余子任务；若数量 > 0 且全部为 `completed`，自动将原父与剩余已完成子任务整组标为完成并归档进历史（附「原项目已完成 · 撤销」5 秒条）。

### 工程
- 调整：`src/store/useTxStore.ts`、`src/store/useTxStore.test.ts`、`src/App.tsx`。
- 版本号同步更新至 `1.3.4`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 测试：前端 `vitest` 13 个文件 151 项全绿；`tsc --noEmit`、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

---

## 1.3.3（2026-12-15）

本次为 **1.2 设计语言延伸与 UI 精修版本**：收口 Next 顶栏为极简 ghost 图标簇并改为 `Ctrl+点击` 按需多选，统一左下角菜单为单色线性 SVG（恢复座右铭），放大最小启动窗字号并调整为关闭即清空。

### 优化
- **Next 顶栏极简图标簇 & 按需多选**：
  - 将「最小启动」按钮从侧栏顶部移入 Next 顶栏，与「排序」统一为 `30×30` 无边框 ghost 线性图标簇，仅保留 `＋ 新建` 为实心主按钮。
  - 移除 Next 顶栏「多选」按钮，改为 **`Ctrl + 点击`** 按需进入多选，底部浮出毛玻璃圆角操作胶囊（无勾选时禁用「移动到…」与「删除」，按 `Esc` 或点「取消」退出）。
- **左下角菜单去 Emoji & 齿轮触发器 & 座右铭回归**：将 `···` 触发器替换为 16×16 线性齿轮图标，菜单 6 项全部改用统一单色线性 SVG，并在底部恢复 `12px` 座右铭「种一棵树最好的时间是十年前，其次是现在」。
- **最小启动窗口字号与会话生命周期**：窗口标题放大至 `13px`、任务行与新增输入框放大至 `14px`；关闭最小启动窗口时自动清空本次临时清单。
- **侧栏「Habits」统一英文**：侧栏导航、视图标题与快捷键说明中「习惯」统一为 `Habits`，与其它五个视图命名对齐。

### 工程
- 调整：`src/App.tsx`、`src/components/{NextView,ListToolbar,HabitsView,ShortcutsModal}.tsx`、`src/focus/FocusApp.tsx`、`src/styles/index.css`。
- 版本号同步更新至 `1.3.3`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 测试：前端 `vitest` 13 个文件 150 项全绿；`tsc --noEmit`、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

---

## 1.3.2（2026-12-15）

本次为 **最小启动窗口增强版**：支持在最小启动悬浮窗内一键快速新增最高优先级今日任务，并支持窗口内长按拖拽排序。

### 新功能
- **最小启动窗口内快速新增**：标题栏右侧新增 `＋` 按钮，点击展开单行标题输入框，输入后按 `Enter` 直接创建最高优先级（`priority = 5`）、今日到期（`deadline_type = "today"`）的 `next_action` 任务并加入最小启动清单，同时广播通知主窗口同步刷新；按 `Esc` 收起。
- **最小启动窗口内部拖拽排序**：接入 `useListDrag` 与 `DragGhost`，长按任意行可拖动调整顺序（顺序持久化于 `localStorage` 的 `nowtree_focus_ids` 数组，无条数限制，不反向改写主库 `order_index` / `next_order_index`）。

### 工程
- 调整：`src/focus/FocusApp.tsx`、`src/styles/index.css`、`src/App.tsx`。
- 版本号同步更新至 `1.3.2`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 测试：前端 `vitest` 13 个文件 150 项全绿；`tsc --noEmit`、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

---

## 1.3.1（2026-12-14）

本次为 **1.3.0 体验收口与补丁版本**：增强 Next 三时段视觉区分度，修复习惯跨天自动隐身、详情重复跳过与删除习惯误删历史打卡的问题，并抬高底部 Toast 位置。

### 优化
- **Next 三时段视觉区分度（方案 A）**：早 / 午 / 晚时段（主展开区与底部缩略卡）新增日出 / 太阳 / 弯月线性图标与微色左竖线。
- **Toast 位置抬高**：`.toast` 从 `bottom: 28px` 抬高至 `bottom: 84px`，避开底部新建 FAB 与拖拽投递口。
- **习惯详情「跳过今日」防重复点击**：习惯今日已跳过或已完成时，按钮自动置灰禁用并显示「今日已跳过 / 今日已完成」。

### 修复
- **日历型习惯跨天自动隐身**：`isHabitDueToday` 对日历型习惯增加「今日命中规则指定日」校验，某指定日未做也未跳过时，次日自动从 Next 隐身直到下个指定日。
- **删除习惯保留历史打卡记录**：物理删除带 `repeat_rule` 的习惯本体前，自动解除其 `status='completed'` 打卡子记录的 `parent_id` 关联，历史记录完整保留在「历史」与未来 Stats 中。

### 工程
- 调整：`src/services/habitService.ts`、`src/services/habitService.test.ts`、`src/components/{NextView,HabitDetailModal}.tsx`、`src/data/memoryRepo.ts`、`src/store/useTxStore.test.ts`、`src-tauri/src/commands.rs`、`src/styles/index.css`、`src/App.tsx`。
- 版本号同步更新至 `1.3.1`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`）。
- 测试：前端 `vitest` 13 个文件 150 项全绿；`tsc --noEmit`、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

---

## 1.3.0（2026-12-13）

本次是**习惯与专注（Habits & Minimal Launch）版本**：在单表 `transactions` 上落地次数型与日历型双模式习惯系统、一刀切勾选完成即归档（带 5 秒撤销）、独立「最小启动」悬浮小窗，并修复 Next 拖拽覆盖 Project 子任务排序的问题。

### 新功能
- **习惯视图与双模式规则**：
  - 侧栏第 6 项新增「习惯」（快捷键 `6`，按 `Enter` 快速新建），列表采用「目标点」形态（目标 ≤7 次显示圆点、>7 次显示细条，只读无 hover/手型）+ 连续达标数字带单位（`天`/`周`/`月`）。
  - 支持**次数型**（每天、每周 N 次、每月 N 次）与**日历型**（每周固定星期几、每月固定几号），规则串存 `repeat_rule` 列，周期推进全部按本地日期与周一为起点惰性计算，不设全局零点定时器。
  - 新建/编辑小弹窗仅保留「名字 / 频率 / 时段」三项；详情弹窗展示连续达标、本周期进度、单行「最近完成：」最多 4 条及「删除 / 跳过今日 / 编辑」。
  - `EditModal` 新增「重复」行，除含子任务的 Project 外，其余活跃任务均可直接转为习惯。
- **「跳过今日」与 Next 保护**：
  - 全部习惯支持「跳过今日」（附 5 秒撤销）：次数型推到明天隐身且不减本周期目标（`daily` 跳过不断连击也不虚增天数）；日历型推到下一个指定日，周期全跳过保持连击不变、至少实际完成 1 次才 +1。
  - Next 视图关闭习惯的「编辑」按钮（替换为「跳过今日」），并拦截从 Next 拖拽或批量删除习惯，同时为外来事务/习惯拖到侧栏改分类补充 `showToast` 明确说明。
- **一刀切完成与 5 秒撤销**：顶层普通任务勾选完成直接归档移出工作视图，习惯勾选隐身到下次到期日并写入一条已归档打卡记录进历史（默认被「包含习惯」开关过滤）；均统一弹出「已完成 · 撤销」5 秒条；移除工具栏手动「归档已完成」按钮。Project 子任务作为唯一特例保留在项目内展示进度且禁用原地取消，全部子任务完成时整项目自动归档。
- **最小启动窗口**：侧栏顶部可打开独立的「最小启动」小窗（默认不置顶，标题栏提供置顶开关按钮，归入 Windows 任务栏同组），仅显示勾选框与缩略标题；仅当窗口打开时，拖拽任务底部中心对称出现「投入最小启动」圆形投递口，勾选完成与主库及撤销条同步。

### 修复
- **Next 子任务排序隔离**：新增 `next_order_index` 列与 `byNextOrder` 排序器，Next 拖拽只写 `next_order_index`，彻底解决覆盖 Project 视图子任务 `order_index` 的问题。
- **侧栏更多菜单裁切**：将 `.side-menu` 移出带毛玻璃与 `overflow-x: hidden` 的 `.sidebar`，修复菜单右侧边框被截断的问题。
- **Next 次选时段空白**：收起的次选时段无任务时保持纯空白，不再显示「拖入任务」占位文字。

### 工程
- 数据库迁移 `SCHEMA_VERSION = 4`：新增 `repeat_rule`、`next_due_date`、`repeat_skips`、`next_order_index` 四列，并将历史遗留 `category='habit'` 自动迁移为 `category='next_action' + repeat_rule='daily'`。
- 新增：`src/services/habitService.ts`、`src/services/habitService.test.ts`、`src/components/{HabitsView,HabitFormModal,HabitDetailModal,FocusDrop}.tsx`、`src/focus/{main,FocusApp}.tsx`、`focus.html`、`src/utils/focusList.ts`、`src-tauri/src/focus.rs`、`src-tauri/capabilities/focus.json`。
- 调整：`src-tauri/src/{schema.sql,db.rs,models.rs,commands.rs,lib.rs}`、`src/types/transaction.ts`、`src/data/{repository,memoryRepo}.ts`、`src/services/{historyService,dailyDigest}.ts`、`src/store/useTxStore.ts`、`src/hooks/useListDrag.ts`、`src/components/{NextView,GenericListView,ProjectListView,EditModal,TxRow,ShortcutsModal}.tsx`、`src/App.tsx`、`src/toast.ts`、`src/styles/index.css`、`vite.config.ts`。
- 版本号同步更新至 `1.3.0`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`）。
- 测试：前端 `vitest` 13 个文件 149 项全绿；`tsc --noEmit`、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

### 已知限制
- 次选时段（收起状态）仍仅作预览与拖入目标，需点击展开为主时段后再行内拖动排序。

---

## 1.2.0（2026-12-10）

本次是**语言（设计基座）版本**：建立全站 CSS Design Tokens（深色优先 + 浅色配套、尤加利绿主色、紧凑利落圆角与字号/间距阶梯），重构毛玻璃侧栏骨架，并以 **Next Actions** 作为唯一试点视图落地「主次聚焦（1 大 + 2 小）」布局；其余视图与 `TxRow` 结构收口留待 2.0.0 统一完成。

### 新功能
- **全站 Design Tokens 基座**：在 `src/styles/index.css` 建立完整变量体系（颜色 / 字号阶梯 / 间距阶梯 / 圆角阶梯 / 阴影 / 动效时长），深色优先（`#101113`）与浅色配套（`#F7F8FA`）独立调色，主色采用**尤加利 Eucalyptus**（深色 `#6B988C` / 浅色 `#4B776B`），仅由 `data-theme` 驱动。
- **毛玻璃侧栏骨架**：196px 宽 `backdrop-filter: blur(20px)` 侧栏，导航项统一线性图标 + 左侧 `2.5px` 强调色竖线选中态 + 等宽数字计数；底部收为单行版本号 + `···` 更多菜单（保留历史 / 快捷键 / 主题 / 数据管理 / 设置 / 检查更新，移除旧版格言）。
- **Next Actions 主次聚焦布局（1 大 + 2 小）**：砍掉顶部副标题与冗余提示，标题、计数、`归档 / 排序 / 多选` 与 `＋ 新建` 收进单行顶栏；左栏保留未分配时段（直接勾选、同栏排序、双向拖拽），右栏上方主展开时段占满剩余高度，下方并排另两个时段预览小卡（显示前 3 条，点击立即切换为主区，支持直接拖入）。

### 工程
- 调整：`src/styles/index.css`（全文件硬编码收口至 tokens）、`src/App.tsx`、`src/components/NextView.tsx`。
- 版本号同步更新至 `1.2.0`（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/App.tsx`、`src-tauri/Cargo.lock`）。
- 测试：前端 `vitest` 12 个文件 140 项全绿；`tsc --noEmit`、`npm run build`、`cargo build --manifest-path src-tauri/Cargo.toml` 全部通过。

### 已知限制
- 本版为设计基座里程碑（不单独发 Release）；`Inbox / Projects / Waiting / Someday` 布局与 `TxRow` 内部结构将在 2.0.0 全站收口时统一精修，`src/reminder/` 独立提醒窗样式本版未动。

---

## 1.1.11（2026-12-04）

本次是**留存版本**：从界面取消「回收站」，改为只读「历史」大弹窗与年表导出；「一键清理」升级为「归档」，完成记录不再丢失；所有删除改为物理删除 + 5 秒快照撤销条，并补齐 Project 子任务完成联动。

### 新功能
- **只读「历史」大弹窗**：取代 ☰ 菜单中的「回收站」，打开时不打断当前工作视图；展示全部已完成记录（含未归档），按天分组（最新在上，日标题「M 月 D 日 · N 件」），每条显示「HH:mm + 标题 + 类别名」（Project 子任务统一显示 `Project`）。
- **历史筛选与年表导出**：支持标题模糊搜索、最近 30 天 / 今年范围切换、「包含习惯」开关（默认关，持久化至 `localStorage`，与 1.4.0 统计共享设置），以及「导出年表」按钮（按月份分节生成 `- MM-DD · HH:mm · 标题` 的 Markdown 文件）。
- **「一键清理」改名为「归档」**：写入 `archived_at` 将已完成任务移出工作视图但完整留存于历史；撤销条文案更新为「已归档 N 项 · 撤销」。
- **Project 子任务完成即时联动与整项目归档**：勾完 Project 最后一个子任务时，父项目自动标为已完成；取消勾选任意子任务时，父项目退回进行中。Project 视图归档仅归档整体已完成的整个项目；Next 视图归档对已勾完的项目子任务仅移出 Next，不拆散原项目。

### 优化
- **删除改为物理删除 + 分级确认 + 5 秒快照撤销**：无子树单条任务（行内 / 编辑弹窗 / 拖到垃圾桶）一点即删并弹出 5 秒撤销条；带子树的 Project（单条或批量删除连带子任务时）弹一次确认「连同 N 个子任务一起删除？」后物理删除整棵子树 + 5 秒撤销条；其余批量删除直接删除 + 5 秒撤销条。撤销通过单事务按原 `id` 重新插回整棵子树（依赖 SQLite `AUTOINCREMENT` 不复用 id）。
- **弹窗点遮罩关闭分级统一**：无草稿/即时生效类弹窗（历史 / 快捷键 / 主题 / 数据管理 / 设置）统一支持点遮罩关闭；编辑/新增/整理/确认类弹窗继续禁止点遮罩关闭。
- **含子树 Project 离开 Project 拦截**：编辑改类别、拖到侧栏或批量移动时，若 Project 下仍有子任务则直接拦截提示，不再静默丢弃子任务。
- **每日摘要卡（早/午/晚）按钮改为「收到」**：点击仅关闭提醒卡片，不再自动拉起主窗口。
- **版本化迁移 v3（`SCHEMA_VERSION = 3`）**：`transactions` 新增 `archived_at` 列及 `completed_time` / `archived_at` 索引；升级时自动将老库中「已完成且软删」（原一键清理）抢救为已归档进入历史，未完成的旧回收站记录物理清理并顺手 `VACUUM` 回收空闲页。

### 工程
- 新增：`src/components/HistoryModal.tsx`、`src/components/DeleteSubtreeModal.tsx`、`src/services/historyService.ts`、`src/services/historyService.test.ts`、`src/utils/historyPrefs.ts`、`src/store/useTxStore.test.ts`。
- 移除：`src/components/TrashModal.tsx` 及后端废弃回收站命令（`list_deleted` / `restore_transaction` / `purge_transaction` / `empty_trash`）。
- 调整：`src-tauri/src/{schema.sql,db.rs,models.rs,commands.rs,lib.rs}`、`src/types/transaction.ts`、`src/data/{repository,tauriRepo,memoryRepo}.ts`、`src/services/transactionService.ts`、`src/store/useTxStore.ts`、`src/hooks/{useListActions,useShell}.ts`、`src/components/{common/Modal,ListToolbar,EditModal,GenericListView,NextView,ProjectListView}.tsx`、`src/App.tsx`、`src/styles/index.css`。
- 测试：前端 `vitest` 共 12 个文件 140 项全绿（新增 `useTxStore.test.ts` 6 项、`historyService.test.ts` 5 项，重构 `memoryRepo.test.ts` 与 `transactionService.test.ts`）；Rust `db.rs` 新增 v3 迁移与外键约束单测共 4 项全绿。
- 版本号同步更新至 `1.1.11`。

### 已知限制
- 物理删除超过 5 秒撤销窗口后无法从界面恢复（本地每日自动备份仍作为最终兜底）。
- 历史弹窗内「包含习惯」开关目前仅识别旧版残留 `category='habit'`，完整习惯记录将在 1.3.0 引入 `repeat_rule` 后接入。

---

## 1.1.10（2026-12-04）

本次是**地基加固版本**：补齐「每日自动备份 + 版本化迁移 + 本地日志与错误边界」，修掉取消完成不落库、具体日期语义漏洞、提醒滚轮加速度失控与回顾卡误自动收起等一批真实痛点，并为后续 1.3–1.5 扩展表结构做好准备。

### 新功能
- **每日数据库自动备份**：应用每次启动在写入前执行 `PRAGMA integrity_check`，校验通过后通过 `VACUUM INTO` 生成当天快照至 `%APPDATA%\com.nowtree.app\backups\nowtree-YYYY-MM-DD.sqlite`（当天已存在则跳过），默认保留最近 7 份。备份失败仅记日志，绝不阻断启动。
- **本地文件日志与前端错误边界**：新增极简文件日志至 `%APPDATA%\com.nowtree.app\logs\nowtree-YYYY-MM-DD.log`（保留 7 天，记录 `INFO / WARN / ERROR / PANIC` 并保留原 panic hook）；主窗口包裹 `ErrorBoundary` 兜底页（支持一键复制错误信息与重新加载），并转发 `window.error` / `unhandledrejection` 到本地日志；启动期打开/迁移数据库失败不再静默闪退。

### 优化
- **版本化数据库迁移管线**：使用 `PRAGMA user_version`（当前 `SCHEMA_VERSION = 2`）替代原有的 6 条 `let _ = ALTER TABLE ...`，通过 `ensure_column` 幂等补列；`v < 2` 清洗 `deadline_type='date'` 且日期为空的历史脏行。
- **JSON 导入全量校验与单事务**：`import_data` 导入前全量校验 `title`、`status`、`category`（放行历史 `habit`）、`deadline_type`、`time_slot`、`parent_id`（文件内或库内存在）、`id` 与 `sync_id` 唯一性（缺省自动补 UUID），任一行不合法即整份拒绝并给出前 5 条具体行号与原因；校验通过后在 `BEGIN IMMEDIATE ... COMMIT` 单事务内写入，失败自动回滚。
- **Next Actions 新增默认「今日」**：在 Next 视图点击新增时，时间要求默认选中「今日」；Inbox、Projects、Waiting、Someday 保持不变。
- **每周回顾卡与每日摘要卡常驻**：仅 `kind === "task"` 的任务提醒保持 10 秒自动收起，`review` 与 `daily` 卡片常驻等待用户处理。
- **事务提醒弹窗改为「收到」**：事务提醒弹窗按钮由「完成」改为「收到」，点击仅标记 `reminder_done = 1` 并清空 `reminder_time`，不再直接修改事务完成状态。

### 修复
- **重建提醒时间选择器（TimeWheel）**：替换 Chromium 原生 `datetime-local` 滚轮，改为「原生日期 + 自建双列时/分滚轮浮窗」（单项 32px、可见 5 项、按 `deltaMode` 分档步进、支持到头回绕、键盘 `↑/↓/PgUp/PgDn` 与点击跳转），消除加速度冲过头的问题；保留过去时间校验与清除按钮。
- **取消完成不清空 `completed_time`**：新增 `clear_completed` 布尔标志贯通 `commands.rs` / `repository.ts` / `tauriRepo.ts` / `memoryRepo.ts` / `useTxStore.ts`，取消勾选时显式将 `completed_time` 置 `NULL`。
- **「具体日期」语义漏洞**：`normalizeDeadline` 中空日期的 `date` 退回 `none`，选为明天时自动归一为 `tomorrow` 并保留锚点日期。
- **杂项清理**：`db.rs::init` 锁改为毒化容错；删除 `ShortcutsModal.tsx` 中已失效的 `6 → Habits` 提示；移除 `clock.ts` 未引用的 `TASK_SLOTS` 导出；补齐 `schema.sql` 注释中的 `tomorrow` / `next_week`。

### 工程
- 新增：`src-tauri/src/backup.rs`、`src-tauri/src/log.rs`、`src/components/ErrorBoundary.tsx`、`src/components/TimeWheel.tsx`、`Materials/plans/audit-1.1.10-codebase.md`（只读结构审计报告）。
- 调整：`src-tauri/src/db.rs`、`src-tauri/src/lib.rs`、`src-tauri/src/commands.rs`、`src-tauri/src/schema.sql`、`src/types/transaction.ts`、`src/data/{repository,tauriRepo,memoryRepo}.ts`、`src/store/useTxStore.ts`、`src/reminder/ReminderApp.tsx`、`src/components/{AddModal,ShortcutsModal,TransactionForm}.tsx`、`src/utils/clock.ts`、`src/main.tsx`、`src/styles/index.css`。
- 测试：前端 `vitest` 新增 4 项（`normalizeDeadline` 3 项 + `clear_completed` 1 项），共 140 项全绿；Rust `db.rs` 新增 2 项 `open_in_memory` 迁移单测。
- 版本号同步更新至 `1.1.10`。

### 已知限制
- **历史「已取消完成但残留 `completed_time`」的数据不做自动清洗**：无法区分用户本意，仅从本版起确保取消完成不再写入残留时间。
- 每日备份固定存于 `%APPDATA%\com.nowtree.app\backups\`，暂不支持自定义备份路径（如同步盘）。

---

## 1.1.9（2026-11-16）

本次是一次**提醒弹窗改版 + 视觉修复**：弹窗四周恒为纯黑的边、卡片圆角的黑角都修掉了，卡片圆角换成连续曲率的苹果风格 squircle，窗口圆角交给 DWM 系统圆角（抗锯齿）；同时把「一个窗口装多张卡」改造成 **一卡一窗口**、多窗口纵向排列。零数据库迁移，不动表结构。

### 修复
- **提醒弹窗四周的纯黑边**：卡片外原本留了 8px 透明内边距（1.1.5 起为阴影与滑入动画预留）。本机 WebView2 下，逐像素透明没有被 DWM 接到桌面——alpha=0 的像素被当成 `RGB(0,0,0)` 画出来，于是这圈留白恒为纯黑，换壁纸 / 换 Windows 桌面 / 换主题都不变。现在窗口整面铺 `--border`、内边距归零，**不留任何未绘制像素**，黑边从物理上消失；深浅主题自动跟随。
- **卡片圆角的黑角 → DWM 系统圆角**：窗口是矩形、卡片是圆角，四角原本会露出窗口底色形成小黑角。先试过 GDI `CreateRoundRectRgn` + `SetWindowRgn` 裁物理圆角，但 region 是二值裁剪、圆角边缘呈台阶状锯齿（实机确认）；改用 `DWMWA_WINDOW_CORNER_PREFERENCE = ROUND`，让 DWM 在合成层画圆角，有 GPU 抗锯齿、边缘平滑。这是窗口属性，建窗时设一次即可。代价：圆角半径由系统决定、不可调，且对无边框窗口是否生效需验收确认。
- **圆角改为连续曲率（squircle）**：卡片加 `corner-shape: squircle`（超椭圆 K=2，苹果风格），曲率一路平滑变化，不再是普通圆弧与直边交接处的曲率突变。`border-radius` 保留作尺寸来源与降级回退——不支持该属性的 WebView2 会忽略此行、退回普通圆弧，不会坏掉。
- **去掉阴影与位移**：卡片 `box-shadow` 去掉（不透明窗口下阴影会被窗口边界裁掉，留着无意义）；入场动画去掉 `translateY(8px)` 只留淡入——位移的首帧会在卡片顶部露出一条底。
- **关闭弹窗时一闪而过的灰色长条**：原先关掉卡片后要先缩到最小高度、贴回角落，隔一段时间才真正隐藏，中间窗口以一条矮条挂在那里（且无视拖拽位置）。现在关闭路径统一走 `close_reminder_card`：**先隐藏、再重排**，不再有"缩高→贴角落→隐藏"的中间态。

### 改版：多卡改为「一卡一窗口」
- **为什么**：原来的多卡是「一个窗口里塞多张卡 + CSS 画假堆叠边缘 + 悬浮展开 + 顶部计数条」。计数条本身没有背景，露出窗口底色形成灰色横条；假堆叠也只是视觉模拟。改成一卡一窗口后，每张卡是**真独立窗口**（可各自拖动、各自计时收起），窗口内那套假堆叠 / 悬浮展开 / 计数条全部删除。
- **排布**：Rust 按各卡上报的实际高度，把所有窗口**自上而下纵向排列、互不重叠**（间距 8px），整体贴「设置 → 弹窗个性化」里选的角落；卡片增删或高度变化都触发全局重排（`relayout()`）。
- **槽位池**：窗口标签 `reminder-0/1/2…`，最多 6 个；关闭只隐藏窗口（**隐藏复用**，不销毁 webview，下次直接显示）。超出上限的卡片进入排队，有槽位空出自动补位。
- **10 秒自动收起**：每个窗口各自计时（悬停暂停），先到的卡片先收——符合「独立弹窗」的预期。
- **修复「多张弹窗内容串成一样」的根因**：前端 `listen()` 不传 options 时，默认把监听目标注册成 `EventTarget::Any`（`@tauri-apps/api/event` 的实现），而 Tauri 投递 `emit_to(label)` 时是**拿监听器自己的 target 去匹配**（`*target == Any || filter(handler.target)`），`Any` 对任何投递都成立——于是每个提醒窗口都会收到本该发给别的窗口的卡片，后到的覆盖先到的，表现为「三个弹窗内容一模一样」。现在监听时显式带 `target: { kind: "WebviewWindow", label: 当前窗口 }`。**这也是为什么新建窗口（走 `take_reminder_card` 取件）时内容正确、复用窗口（走事件）时才串**。
- **预览不再覆盖正式提醒**：每周回顾设置里的「预览」原先直接投递 `review:<日期>` 的正式卡，与正在显示的正式回顾提醒**同一个 key**；一卡一窗口后槽位按 key 认领，于是点预览会当场把那张正式卡换成预览内容。现在预览改用独立 key `preview:review`（`weeklyReviewPreviewCard()`，只带关闭按钮、不写库），个人化预览仍是 `preview:test`。
- **新卡一律排在末尾**：原先按槽位序号排布，关闭中间某张后空出的槽会被后到的卡"填"上，看起来像先出现的卡被后来的顶替了。现在每个槽额外记录**到达序号**（`Slot::order`，单调递增发号），`relayout()` 按它排序——复用中间空槽时，新卡仍然排到最末。

### 工程
- 重写 `src-tauri/src/reminder.rs`：`ReminderState` 从单份 pending/ready 改为 **per-slot** 状态（`Vec<Slot>` + `overflow` 队列）；新增 `relayout()`（唯一排布入口，按各槽高度纵向排列）、`assign_cards()`（分槽 + 建窗 + 排布 + 推送，建窗刻意放在持锁之外避免与页面取件互锁）、`slot_label()` / `slot_index_of_label()`。`take_reminder_cards` / `fit_reminder_window` / `hide_reminder_window` 改为按调用窗口定位槽位的 `take_reminder_card` / `fit_reminder_card` / `close_reminder_card`（命令注入 `WebviewWindow` 参数）。
- `src-tauri/src/lib.rs`：命令注册同步为三个新命令。
- `src-tauri/capabilities/reminder.json`：`windows` 由 `["reminder"]` 改为 **`["reminder-*"]` 通配**——标签是动态的，不通配新窗口会没有 IPC 权限而白屏。
- `src/reminder/ReminderApp.tsx`：改为单卡渲染（`card` 单值而非数组），删除 `mergeCards` / 多卡队列 / 堆叠层 / `expanded` / `closeAll`；新增 `closeCard()` 统一关闭路径；高度上报改 `fit_reminder_card`。高度测量 effect 依赖改为 `card`——没有卡片时组件渲染 `null`、`.reminder-root` 不存在，原先 `[]` 依赖会导致窗口永远停在占位高度、卡片被裁。`listen("nowtree:reminder-push")` 补上 `target: { kind: "WebviewWindow", label }`，避免收到其它窗口的卡片。
- `src/services/reminders.ts`：新增 `weeklyReviewPreviewCard()`（独立 key `preview:review`）；`src/components/WeeklyReviewModal.tsx` 的「预览」改用它。
- `src/styles/reminder.css`：删除 `.rcard-stackbar*`、`.rcard-stackwrap`、`.rcard-layers`、`.rcard-layer`（堆叠与计数条已无对应 DOM）；`.reminder-root` 去掉 `gap`。
- `src-tauri/Cargo.toml`：windows crate 加 `Win32_Graphics_Dwm` feature（曾加的 `Win32_Graphics_Gdi` 因 region 锯齿已移除）。
- `src-tauri/src/reminder.rs` 的 `.transparent(true)` **刻意保留**：改成 `false` 会让 WebView2 默认底色回到白色、可能闪一帧白；CSS 铺满后保留它无害。

### 已知限制
- **内存**：每个提醒窗口各有一个 WebView2 渲染实例，同时弹 3–5 张卡时内存占用高于原来的单窗口方案（槽位池上限 6）。
- **首屏略慢**：批量来多张卡时要逐个建 webview，观感上是"一张张蹦出来"，不如单窗口一次性渲染平滑。
- **无「全部关闭」入口**：只能逐张关闭，或等各自的 10 秒自动收起。
- DWM 系统圆角半径由 Windows 决定、不可调，与卡片 squircle 曲率不一定重合；对无边框窗口是否生效、效果是否理想需用户实机验收。
- `corner-shape` 是较新的 CSS 特性（Chrome 139+ 支持）：本机 WebView2 157 可用，但旧版 Runtime 会退回普通圆弧。
- `reminderCards.ts` 的 `mergeCards` / `removeCard` 在多窗口方案下已不被窗口使用（仅保留给单测与潜在复用）。
- 根因定位到「透明像素未被合成」，但具体断在 WebView2 Runtime 版本、DWM 还是本机合成环境，未做版本差分，不影响本修复。

---

## 1.1.8（2026-11-12）

本次为 **1.1.7 的补漏与收口**，没有新功能：把「检查更新」里几处承诺没兑现、口径对不上的地方补齐，顺手把三份重复的环境判断与插件调用收进 service。**零数据库迁移**，不动表结构。

### 修复
- **检查更新失败时没有「打开发布页」入口**：1.1.7 的文案承诺「出错时始终能打开发布页」，实际只在弹窗里（即已发现新版本、安装失败时）才有；光检查就失败的话只闪一条 2 秒的 toast，什么也点不了。现在失败 toast 上直接挂「打开发布页」按钮（带动作的 toast 停留 5 秒）。这正好是最常见的失败形态——代理只对浏览器生效、软件连不上 GitHub。
- **发布说明显示行数三处口径不一致**：弹窗常量是「最多 8 行」，实现却在 8 行正文后**追加**一行省略号（实际渲染 9 行）；而 `make-latest-json.ps1` 又在生成清单时先截到 5 行 / 300 字，8 行永远走不到；文档里还写着「前 8 行」。现在统一为：**清单存完整总述**（只去掉 markdown 记号），**显示行数只由弹窗决定**——最多 8 行，被截断时最后一行是省略号。
- **证书错误被误译成「安装包签名校验没通过」**：错误分类里签名分支排在前面且正则包含 `verification`，于是代理 / 中间人导致的 `certificate verification failed` 会被说成「更新包被篡改，已拒绝安装」。现在证书 / TLS 单独成一类并排在签名之前，文案改为提示检查代理。
- **发版脚本报错指向不存在的环境变量**：`make-latest-json.ps1` 找不到 `.sig` 时提示设置 `TAURI_SIGNING_PRIVATE_KEY_PATH`，而 `build-release.bat` 实际注入的是 `TAURI_SIGNING_PRIVATE_KEY`（值直接是密钥内容）。照着错提示排查会走进死路，已改正。
- **进度条轨道写死颜色**：`.update-progress-bar` 用的是 `rgba(0, 0, 0, .18)`，深色主题下糊成一片灰；改用主题变量 `--bg-input`，深浅主题都跟着走。

### 工程
- 新增 `src/utils/isTauri.ts`：原先 `data/index.ts` 与 `services/reminders.ts`、`services/updateCheck.ts` 各抄了一份环境判据，现在只留一处。
- `src/utils/updateText.ts` 新增 `errorText()`：把 catch 到的 `unknown` 统一成可展示文本，检查更新与下载安装共用；`describeUpdateError()` 调整分类顺序并补测试。
- `src/services/updateCheck.ts`：新增 `AvailableUpdate`（插件句柄 + 展示信息，两者永远成对）、`installUpdate()`（把插件的 Started / Progress / Finished 归一成「进度 + 进入安装」两个回调，错误抛出前已翻成中文）；`CheckUpdateResult` 的 available 分支改为 `{ kind: "available"; available }`。
- `src/components/UpdateModal.tsx`：不再直接驱动插件，只保留阶段 / 进度 state 与展示；props 由 `update` + `info` 合并为单个 `available`。
- `src/hooks/useTheme.ts`：新增 `SystemTheme` 类型与 `asSystemTheme()` 守卫，缓存值与 Rust 返回值走同一道校验；首帧上色的原因说明收到 `applyStoredTheme()` 的文档注释里，`main.tsx` / `reminder/main.tsx` 只留一行。
- 版本号四处（`package.json` / `tauri.conf.json` / `Cargo.toml` / `App.tsx`）升至 `1.1.8`。
- 测试：`tsc --noEmit` 0 错；`vitest run` **136 项全部通过**（新增 4 项：截断总行数恰好等于上限、证书错误不误判为签名、正好等于上限时不动、`errorText` 两种入参）；`npm run build` 双入口通过。

### 已知限制
- **1.1.6 及更早的安装包收不到应用内更新**（与 1.1.7 相同）：那些版本没有内置公钥，需手动覆盖安装一次。
- **发版仍必须带 `latest.json` 附件**，缺了会报「找不到 latest.json」。
- 「检查更新」依赖 GitHub 可达；部分网络下需要给软件单独配代理。

---

## 1.1.7（2026-11-10）

本次为**一项新功能**：左下角菜单新增「检查更新」，走 Tauri 官方 `tauri-plugin-updater` 直连 GitHub Releases——比对版本、显示发布说明、下载安装包，**校验签名后**自动安装并在装完自动重启。附带把 `README.md` 按「普通使用者优先」整篇重排（补上原本完全缺失的用法说明与「快速上手」）。**零数据库迁移**。

### 新功能：检查更新（应用内升级）
- **入口**：左下角 ☰ 菜单 →「设置」下方新增「🔄 检查更新」。没发现新版本时只弹一条 toast「已是最新版本 v1.1.7」，不弹窗打扰；`checkingUpdate` 挡住重复点击。
- **发现新版本**：弹「发现新版本」卡片，写明 `旧版本 → 新版本`、发布日期与 Release 说明（最多 8 行），三个动作：「打开发布页」/「以后再说」/「下载并安装」。
- **安装**：下载过程显示进度条；下载完由 updater 校验签名，通过后交给 Windows 安装器（`installMode = passive`：小进度窗、无需交互）。安装器默认 `restartAfterInstall = true`，会先退出 NowTree、装完自动重启——因此**没有**引入 `tauri-plugin-process`，也不需要前端 `relaunch()`。
- **安全模型**：安装包必须由私钥签名，应用内只内置**公钥**（`tauri.conf.json` 的 `plugins.updater.pubkey`）；签名对不上一律拒绝安装，不存在「跳过校验」的开关。
- **失败兜底**：错误文案按原因分类（签名不符 / 超时 / 找不到 latest.json / 连不上），并始终提供「打开发布页」。原因是浏览器与 WebView2 可能走**不同代理**——「软件连不上、浏览器却能打开」是最常见的失败形态。
- **联网边界**：只在用户主动点「检查更新」时请求一次静态清单，不上传任何本地数据；不联网时软件其余功能完全不受影响。

### 优化：README 整篇重排（面向普通使用者）
- 开头改为「一句话定位 → 一句话用法 → 五个视图地图」，并补上原本完全缺失的「怎么用」四节：先记下来 / 整理成下一步 / 按早午晚推进 / 完成与回顾。
- 新增「快速上手」三步（装 / 记 / 排），下载直连 `/releases/latest`，不再写死版本号；原「快速开始」实际是「装 Rust 工具链」的开发者指南，已降级为「项目与源码」。
- 修掉过期事实：产物名写死 `1.1.3`、目录树根名 `NowTree开发/`、截图区的版本沿革说明；标题 emoji 全部去掉。

### 修复：「跟随系统」永远显示浅色（即使系统是深色）
- **现象**：主题选「跟随系统」时，Windows 明明是深色，NowTree 却启动成浅色；改系统主题也不跟。
- **根因**：`useTheme` 用 `window.matchMedia("(prefers-color-scheme: light)")` 判断系统色。实测在 Tauri 的 WebView2 窗口里，这个媒体查询**恒定返回 true**，与 Windows 的深色设置无关——所以「跟随系统」被锁死在浅色。已核对：`localStorage` 里的模式确实是 `system`，Windows 注册表 `AppsUseLightTheme = 0`（深色），两者都对，只有媒体查询在说谎。
- **修法**：新增 Rust 命令 `get_system_theme()`（`commands.rs`），直接读注册表 `HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize\AppsUseLightTheme`（0 = 深色），前端 `invoke` 拿结果自己写 `data-theme`，**不再经过 WebView2 的媒体查询**。浏览器预览没有 IPC 时才退回媒体查询。CSS 本来就没有任何 `prefers-color-scheme` 媒体查询，主题完全由 `data-theme` 驱动，所以这一处改动就够。
- **跟随变化**：注册表没有可订阅的变更事件，改为在 `system` 模式下每 20 秒复查一次（一次注册表读取，开销可忽略）；切到 `light` / `dark` 后定时器自动停掉。提醒窗口在重新显示时也会刷新一次系统色。

### 修复：启动时闪一下深色
- **问题**：`styles/index.css` 里 `:root` 的主题变量默认就是深色，浅色靠 `:root[data-theme="light"]` 覆盖；而 `useTheme` 原本在 `useEffect` 里才写 `data-theme`——那时首帧已经画完。系统设为**浅色**的用户每次启动会先闪一帧深色再变白，提醒窗口同理。
- **现在**：`src/main.tsx` 与 `src/reminder/main.tsx` 在 `render()` 之前各调用一次 `applyStoredTheme()`；它用「上次读到的系统色」做首帧上色（`nowtree.systemTheme` 缓存），随后再由 `refreshSystemTheme()` 异步纠正。这样既不会闪，也不会因为 IPC 是异步而画错颜色。
- **顺带确认**：默认值本来就已经是 `system`（`useTheme.ts` 的 `?? "system"`），新装用户无需任何设置即为跟随系统；**已手动选过深色 / 浅色的用户不受影响**（尊重既有选择，需要改回跟随系统请到「主题」里重选）。

### 工程
- 新增：`src/utils/updateText.ts`（发布说明截断 / 日期格式化 / 错误文案翻译）、`src/services/updateCheck.ts`（插件调用与错误翻译收口）、`src/components/UpdateModal.tsx`、`src/utils/updateText.test.ts`、`scripts/make-latest-json.ps1`（生成 updater 清单）。
- 修改：`src/App.tsx`（菜单项 / 状态 / 弹窗挂载 / 版本号）、`src/styles/index.css`（`.update-notes` / `.update-progress`）、`src-tauri/Cargo.toml`、`src-tauri/src/lib.rs`（注册 updater 插件 / 注册 `get_system_theme`）、`src-tauri/src/commands.rs`（`get_system_theme`）、`src-tauri/tauri.conf.json`（`createUpdaterArtifacts` / `endpoints` / `pubkey` / `installMode`）、`src-tauri/capabilities/default.json`（`updater:default`）、`scripts/build-release.bat`（注入签名私钥 + 构建后自动生成 latest.json）。
- 主题重构：`src/hooks/useTheme.ts`（系统色改由 `get_system_theme` 读取，加 `nowtree.systemTheme` 首帧缓存与 20 秒复查）、`src/main.tsx` 与 `src/reminder/main.tsx`（`render()` 前先上色）、`src/reminder/ReminderApp.tsx`（重新显示时异步刷新系统色）。
- 依赖：新增 `tauri-plugin-updater`（Rust）、`@tauri-apps/plugin-updater`、`@tauri-apps/plugin-opener`（前端）。
- **前端 Tauri 包改为精确版本**：`@tauri-apps/api@2.11.1` / `@tauri-apps/plugin-opener@2.5.4` / `@tauri-apps/plugin-updater@2.12.0`，与 Rust 侧 crate 的 minor 对齐。`tauri build` 会校验 npm 包与 crate 的 major/minor 是否一致，不一致直接拒绝构建；用 `^` 范围会被 `npm install` 顶到更高 minor 从而构建失败。
- 版本号四处（`package.json` / `tauri.conf.json` / `Cargo.toml` / `App.tsx`）升至 `1.1.7`。
- 测试：`tsc --noEmit` 0 错；`vitest run` 132 项全部通过（新增 12 项：发布说明截断 / 换行归一 / 日期格式化 / 错误文案分类优先级）。

### 已知限制
- **1.1.6 及更早的安装包收不到应用内更新**：那些版本没有内置公钥，只能手动下载 1.1.7 覆盖安装一次，之后才能走应用内升级。
- **签名私钥必须长期保管**：私钥存于 `Materials/updater/`（已 gitignore）。一旦丢失或更换，**已经装了 1.1.7+ 的用户就再也收不到更新**。
- **发版多一步**：除 `.exe` / `.msi` 外，必须把 `latest.json` 一并传为 Release 附件，否则检查更新会报「找不到 latest.json」。
- **国内网络**：`github.com` 在部分网络下不通，检查更新会失败（有「打开发布页」兜底）。
- `api.github.com` 未使用，更新清单直接走 `releases/latest/download/latest.json`，不受 REST API 的 60 次/小时限流影响。

---

## 1.1.6（2026-11-09）

本次为**三处交互优化**：① 四个列表视图（Next / Projects / Waiting / Someday）的「一键清理」不再二次确认，点一下直接清理，底部提示条显示清理数量并给 5 秒「撤销」；② 回收站「清空回收站」改成弹窗二次确认（不可恢复的操作不再让按钮自己变形）；③ 所有弹窗不再「点遮罩关闭」，避免误点空白丢掉已填写内容。**零数据库迁移**。

### 优化：一键清理 / 批量删除改为「点了就删 + 撤销条」
- **以前**：点「一键清理」只把已完成项选中并进入确认态（按钮变「确认清理？（N）」），再点一次才删；多选工具栏的「删除（N）」同样是两段式。
- **现在**：点「一键清理」立即清理当前全部已完成（Project 含已完成子事务，以及「子项全完成但父仍是 active」的壳），底部弹出「已清理 N 项」+「撤销」按钮，停留 5 秒；多选「删除（N）」同样一次点击即删，提示「已删除 N 项」。
- **撤销**：仍是软删进回收站，撤销 = 恢复（`restoreMany`）。因为软删会级联后代、恢复不会，删除前先用 `collectUndoIds` 记下「根 + 整棵子树」，撤销后父子一起回原位（Project 子事务不会变孤儿）。
- **其他**：清理音效保留；删除后自动清空多选、退出多选模式；「无已完成事务」时按钮仍禁用并给出提示。Inbox 本身没有清理入口，不受影响。

### 优化：清空回收站改为弹窗二次确认
- **以前**：点「清空回收站」按钮自身变成「确认清空？」，再点一次执行——按钮形态突变容易被忽略，而彻底删除不可恢复，误点代价高。
- **现在**：点「清空回收站」弹出独立确认框，写明「N 条事务将被永久删除，无法恢复」，需要点「确认清空」才执行。确认框打开时按 Esc 只关确认框，不会连带关掉回收站弹窗。清空成功后提示「已清空回收站（N 条）」；失败仍把后端真实报错显示在弹窗底部。

### 优化：所有弹窗不再点遮罩关闭
- **问题**：通用弹窗组件默认「点遮罩空白处即关闭」，编辑 / 新增 / 整理这类表单填到一半误点空白，已填内容全部丢失。
- **现在**：`common/Modal` 默认 `closeOnMask = false`——点遮罩不再关闭，关闭统一走「× / Esc / 弹窗内按钮」；需要放开的弹窗可显式传 `closeOnMask`。受影响的是全部 15 个弹窗：新增事务 / 灵感、编辑事务 / 灵感、整理为正式事务、添加子步骤（批量添加）、回收站（含新增的清空确认框）、数据管理、设置（含时段分界线 / 每周回顾 / 弹窗个性化三个子弹窗）、主题、快捷键、确认清空所有数据、确认导入备份、关闭 NowTree。
- **未改**：工具栏「排序 / 移动到」是下拉菜单（无已填内容），仍点外部关闭；Esc 关闭行为保持原样。

### 工程
- 修改：`src/services/transactionService.ts`（新增 `collectUndoIds`）、`src/hooks/useListActions.ts`（清理 / 批量删除直删 + 撤销条）、`src/hooks/useSelection.ts`（移除 `confirmBatch`）、`src/components/ListToolbar.tsx`（去掉确认态按钮）、`src/components/GenericListView.tsx`、`src/components/NextView.tsx`、`src/components/ProjectListView.tsx`（移除 `clearConfirm` / `confirmBatch` 与清理高亮）、`src/components/common/Modal.tsx`（`closeOnMask` 默认 false）、`src/components/TrashModal.tsx`（清空确认弹窗）、`src/hooks/useToast.ts`（带动作 toast 3s → 5s）。
- 版本号四处（`package.json` / `tauri.conf.json` / `Cargo.toml` / `App.tsx`）升至 `1.1.6`，`Cargo.lock` 随编译同步。
- 测试：`tsc --noEmit` 0 错；`vitest run` 120 项全部通过（新增 4 项：`collectUndoIds` 的整棵子树收集 / 重叠去重 / Inbox 无子项 / 空选择不制造空撤销）；`npm run build` 双入口通过。

### 已知限制
- 撤销窗口固定 5 秒，超时后仍可从「回收站」逐条恢复；连续两次清理时后一条提示会覆盖前一条，前一批只剩回收站可恢复。
- 回收站单条「彻底删除」仍即点即删（不在本次范围），如需二次确认可后续再加。

---

## 1.1.5（2026-11-03）

本次为**三项新功能 + 两处交互改进 + 一处修复**：① 提醒系统换成应用自绘的**右下角弹窗**（替代 Windows 系统通知，可自定义内容，支持「完成 / 稍后」且稍后时长可配）；② 原「今日」启动弹窗的全部内容（问候 / 日期 / 励志语 / 当前时段清单）**移入每日摘要卡**，启动与跨时段时在右下角推送，不再居中打断；③ 新增 **Inbox 每周回顾**提醒（默认周日，可在设置改到周一至周日）；④ 关闭窗口时**自动把主窗口提到最前并临时置顶**，确认框不会「弹在后台看不见」；⑤ **一键清理**的数字与删除范围改为实时；⑥ 清理本地临时目录 `Temp/`。**零数据库迁移**（复用 `reminder_time` / `reminder_done` 列，无新表新列）。

### 新功能：自定义右下角提醒弹窗（替代系统通知）
- **位置与形态**：到点后在屏幕**右下角**（主屏工作区、避开任务栏）弹出 380px 宽的无边框透明圆角卡片；`always_on_top` + `skip_taskbar`，**不抢焦点、不进任务栏、不遮挡不了的点**——它只是安静地贴在最上层，点它才激活。
- **三种卡片共用一套模型**（`kind` 区分）：`task`（事务提醒）/ `review`（每周回顾）/ `daily`（每日摘要）。**一条事务提醒独占一张卡，绝不把多条事务塞进一张卡**；多条同时到期时窗口纵向堆叠多张独立卡片（提醒带准确时间，堆叠本就少见）。
- **事务提醒卡**：标题 + 备注（最多两行）+ 三个动作——**完成**（直接勾掉该事务，`status=completed`、写 `completed_time`、清提醒）、**稍后**（默认推迟 5 分钟，时长可在「弹窗个性化」里改成 5 / 15 / 30 分钟；`reminder_done` 复位，到点再弹）、**关闭**（仅收卡，不再提醒）。
- **呈现与操作**：**强调色头部**（方案 C）：卡片头部整条主题色（事务=绿 / 回顾=琥珀 / 每日摘要=蓝）、标题白字且字号略大，**动作按钮（完成 / 去整理 / 开始今天）与次级按钮 hover 也跟随该强调色**；**10 秒无操作自动收起**（鼠标悬停暂停，收起即清空本次卡片）；**多卡默认折叠**为「最新 1 张 + N 条提醒」，卡片背后按剩余数量画出**有景深的堆叠**（每层更窄、更暗、带投影，最多 3 层），可展开全部 / 全部关闭；完成、稍后、关闭后数字与堆叠层数**实时同步**；卡片空白处按住可**拖动整个窗口**（悬停是普通光标、按住才进入抓取手势；只在本次显示有效，不记忆位置，新提醒仍回到设置里的角落）。
- **弹窗个性化**（设置新增入口）：① 是否允许弹窗通知；② 位置（屏幕四个角落，默认右下）；③ 宽度（340 / 380 / 420）；④ 是否显示每日摘要卡；⑤ 「稍后」时长（5 / 15 / 30，默认 5）。保存后下一次弹窗生效；置边距由 16px 调到 40px，整体更往角落内侧一点；「预览」会按当前草稿弹出一张「测试事务」实验卡（只有关闭，不写库）。
- **全屏不打扰**：前台检测到全屏应用（`SHQueryUserNotificationState`）时，卡片**先排队不弹出**；退出全屏后约 2 秒内再正常弹出，不抢焦点、不打断全屏。
- **与主窗口联动**：弹窗里的动作写完库会广播 `nowtree:data-changed`，主窗口自动 `loadActive / loadInbox`，列表里的勾选状态与铃铛图标立即同步；每周回顾的「去整理」会广播 `nowtree:open-view` 并把主窗口提到前台、切到 Inbox。
- **工程实现**：Rust 新增 `src-tauri/src/reminder.rs`（懒创建 / 复用窗口、`work_area()` 贴右下角、`fit_reminder_window` 按内容高度自适应、pending + ready 解决「建窗到页面挂载之间投递丢卡」竞态；显示 / 隐藏统一走 Win32 `ShowWindow(SW_SHOWNOACTIVATE / SW_HIDE)`，保证每次弹出都不抢焦点）；前端新增 `reminder.html` + `src/reminder/`（Vite 双入口）+ `src/services/reminders.ts` / `reminderCards.ts`；新增 capability `reminder.json`。**移除 `tauri-plugin-notification`**（Rust 依赖、npm 依赖、权限、请求通知权限的代码一并删除），彻底不再弹 Windows 系统通知。

### 新功能：每日摘要卡接管「今日」弹窗
- **内容**：原「今日」启动弹窗的问候（早上好 / 下午好 / 晚上好 / 晚安）、日期与星期、每日励志语、**当前时段的事务清单**，整体移入 `daily` 卡片；事务筛选口径与原弹窗逐字一致（未完成 + 分配到该时段 + Next 主线或「展示在 Next」）。
- **版式（1.1.5 定稿）**：强调色头部只放问候（去掉「今日」小标签），正文依次是「今天是 …」、励志语、「上午 / 下午 / 晚上的事务（N）」与事务列表；「开始今天」按钮不变；`休息` 时段头部为「晚安」+「夜深了，早点休息吧 🌙 明天再战。」。
- **触发**：启动（数据加载完成后）与**跨时段边界**时推送；时段由「设置 → 时段分界线」决定，改完立即生效。同一「本地日期 + 时段」每天只推一次（`nowtree_daily_digest_last` 去重）。
- **状态**：清单为空显示「暂无安排」；`休息` 时段显示「晚安 · 夜深了，早点休息吧 🌙 明天再战。」；卡片底部「开始今天」会把主窗口提到前台（深夜为「知道了」）。
- **投递保证**：每日摘要 / 每周回顾的「已推送」标记改为**卡片投递成功后才写**，投递失败下一轮自动重试；并在 1.1.5 首次启动时**一次性清理**早期构建遗留的「今天已推送」标记（否则当天会看不到卡）。
- **移除**：`StartupModal` 组件与 `.startup-*` 样式删除；不再有居中弹窗自动打断，也不再需要「跨边界重弹」的定时器。

### 新功能：Inbox 每周回顾提醒
- **大白话**：每周挑一天提醒你「Inbox 堆着了，该把灵感整理成事务了」。默认**每周日**、默认启用；「设置 → Inbox 每周回顾」里可改到**周一至周日任选**、可关闭、可「预览」立即弹一张。
- **触发条件**：开关开 + 今天是你选的星期 + 当天还没提醒过 + **Inbox 非空** + 本地时间 **09:00–22:00**（避免深夜打扰）；命中后先记录当天已提醒再推卡，一天最多一次。Inbox 为空不弹。
- **卡片**：标题「Inbox 每周回顾」+「还有 N 条灵感等着被整理成下一步」；动作「去整理」（打开主窗口并切到 Inbox）/「知道了」。
- **存储**：纯 localStorage（`nowtree_weekly_review`、`nowtree_weekly_review_last`），零 Rust / 数据库改动。

### 优化：关闭确认自动把窗口提到最前
- **场景**：主窗口压在一堆程序最下面（或最小化）时，从任务栏右键「关闭窗口」/ Alt+F4，过去只会弹一个「藏在后面」的确认框，还得先手动把窗口调出来才能点。
- **现在**：确认框真正要弹之前，先 `show + unminimize + set_always_on_top(true) + set_focus` 把主窗口拉到前台并**临时置顶**；Windows 前台锁拒绝抢焦点时，置顶仍能保证确认框可见、可点。
- **复位**：取消（Esc / 点遮罩 / ×）或选择「最小化到托盘 / 退出」后自动解除置顶；`minimize_to_tray` 内也会复位一次，避免主窗口长期压在最上层。托盘菜单「退出」仍立即退出，不弹确认（维持原行为）。

### 修复：一键清理的数量与删除范围改为实时
- **问题**：第一次点「一键清理」只是把当时的已完成项**快照**选中并进入确认态；确认态期间新勾选的事务不会被计入按钮数字，也不会被清理——数字与删除范围停在点按钮那一刻。
- **现在**：① 按钮数字与行高亮**实时**跟随当前已完成集合；② 二次确认时**重新计算**当前已完成项再删除，确认后新勾选的会删、确认前取消勾选的不会删；③ 全部取消勾选时按钮显示「确认清理（0）」并禁用，不会空删也不会播放清理音效。
- **顺带修正**：Project 视图的「一键清理」可用性判断以前漏了「子项全完成但父仍是 active 的壳」场景，现在统一按实时已完成集合判断。**范围**：Inbox / Next / Projects / Waiting / Someday 五个视图的清理入口规则一致；删除仍是软删（进回收站可恢复，Project 连同整棵子树）。

### 优化：提醒改为「到点精确弹出」
- **以前**：提醒靠前端每 30 秒扫描一次到期项，最多晚 30 秒才弹（旧版走 Windows 原生通知，只能接受这个粒度）。
- **现在**：主窗口根据 `active` 里最早的一条 `reminder_time` 算出精确时刻——① 前端 `setTimeout` 兜底；② 同时交给 Rust 后台定时（`schedule_reminder_fire`），到点 `emit nowtree:reminder-due` 让主窗口立即扫描并弹卡。正常情况下**到点约 1 秒内**弹出。
- **兜底与作废**：30 秒扫描保留（系统休眠 / 事件丢失时仍能触发）；提醒时间被修改 / 新增 / 删除时，旧定时器按代际号自动作废，不会乱弹。
- **全屏时**：到点先排队不弹，退出全屏后约 2 秒内补弹。

### 工程
- 新增：`src-tauri/src/reminder.rs`、`src-tauri/capabilities/reminder.json`、`reminder.html`、`src/reminder/{main.tsx,ReminderApp.tsx}`、`src/styles/reminder.css`、`src/services/{reminders.ts,reminderCards.ts,dailyDigest.ts}`（含单测）、`src/utils/{weeklyReview.ts,reminderPrefs.ts,reminderMarks.ts}`（前两者含单测）、`src/hooks/{useWeeklyReview.ts,useDailyDigest.ts}`、`src/components/{WeeklyReviewModal.tsx,ReminderPersonalizationModal.tsx}`。
- Rust：新增布局参数（四角 / 宽度 / 边距）、全屏检测（`windows` crate 的 `Win32_UI_Shell`）、全屏期间卡片排队 + 退出后补弹的监测线程、精确提醒定时器（`schedule_reminder_fire` → `nowtree:reminder-due`）、提醒窗口的 `allow-start-dragging` 权限；`show_reminder_cards` 为 async 命令（Windows 同步建窗会死锁）。
- 修改：`useListActions.ts`（实时 `completedIds` + 确认时重算）、`GenericListView / NextView / ProjectListView`（计数 / 高亮 / 禁用口径）、`SettingsModal.tsx`（每周回顾 / 弹窗个性化入口）、`App.tsx`（事件订阅、精确提醒监听、数据就绪、移除自动弹窗与通知权限）、`useLifecycle.ts`（`useReminderScheduler`）、`useShell.ts`（提窗 / 复位置顶）、`useTxStore.ts`（提醒改为推卡）、`lib.rs` / `commands.rs`（提窗、置顶复位、关闭确认、提醒窗口命令注册）、`vite.config.ts`（双入口）、`capabilities/default.json`（移除 notification）、`Cargo.toml` / `package.json`（移除 notification 插件）、`styles/index.css`（删 `startup-*`、加周选择器 / 角落选择器样式）。
- 删除：`src/components/StartupModal.tsx`、`src/services/notification.ts`、本地临时目录 `Temp/`（仅 1.1.4 验证日志，未跟踪）。
- 版本号四处（`package.json` / `tauri.conf.json` / `Cargo.toml` / `App.tsx`）升至 `1.1.5`；`Cargo.lock` 随依赖移除同步更新。
- 测试：`tsc --noEmit` 0 错；`vitest run` 116 项全部通过（本次新增 39 项：每周回顾 14 + 卡片队列 6 + 提醒投递 7 + 每日摘要 7 + 弹窗偏好 5）；`cargo build`（debug）通过。
- **已知限制**：提醒依赖程序运行（窗口最小化到托盘仍可提醒，被系统节流时最多延迟约 1 分钟）；彻底退出后不再提醒；弹窗位置 / 宽度可在「弹窗个性化」里调，**拖拽只对本次显示有效、不记忆位置**；全屏应用时提醒先排队，退出全屏后约 2 秒内补弹。

---

## 1.1.4（2026-10-30）

本次为**两处纯前端修复 + 一处新功能 + 一处交互优化**：① 截止日锚点被静默改写的回归 bug（设置了「明天 / 下周」的事务，若跨过锚点日仍未启动，再次打开 App 时其原定日会被改写成未来日，逾期信号被悄悄抹掉）；② 取消展示在 Next 后残留时段槽；③ 编辑弹窗把事务改为 Project 时可直接选择父事务；④ 编辑保存统一提示「修改已保存」。纯前端改动，零 Rust 改动、零数据库迁移。

### 修复：截止日锚点被静默改写成未来日（明天 / 下周）
- **问题（1.1.1 引入）**：启动归一时 `normalizeDeadlines` 先 `normalizeDeadline` 翻转类型，再经 `resolveDeadline` 重算——而 `resolveDeadline` 对 `tomorrow` / `next_week` **忽略已存锚点、永远按"今天+1 / 下周周日"重新解出未来日**。结果：
  - 若你 17 号设「明天（18）」、18 号没开 App、19 号才打开，归一会把它翻成 `today` 又立刻被 `resolveDeadline` 改写成「明天=20」，锚点从 18 跳成 20，逾期信号被抹掉（顺延一次、永远追不上）。
  - 翻转条件 `date === 今天` 过严：要求必须"当天打开"才翻，一旦跨天未启动就走重算路径，正是上面改写出错的入口。
- **现在**：① `normalizeDeadline` 的翻转条件由 `===` 放宽为 `<=`，**过期未启动也能翻成「今日 / 本周」**；翻转时**保留原定日**作为锚点（不再清空），供逾期判定与显示使用。② `normalizeDeadlines` 去掉 `resolveDeadline` 重算，**直接采用归一结果写库**，不再覆盖锚点。
- **不受影响**：`today / week / month` 本就稳定、不参与重算；已完成的「完成后时间要求显示今日」老逻辑（用户决定维持原样）完全未触碰。
- **直观效果**：17 设「明天(18)」、18 没开、19 开 → 翻成「今日」且锚点仍记为 `2026-xx-18`，`isDeadlineOverdue` 据此正确判为逾期并显徽标。

### 修复：取消展示在 Next 后残留时段槽
- **问题**：外来项（Waiting / Someday / Project 子项）在 Next 视图里被拖到某个时段（如「中午」）后，若点「取消展示」再于未来的某天重新「加入 Next」，会**直接落回原来的「中午」栏**，而非预期的「未分配时段」区。根因：`NextToggleButton`（三处共用的唯一开关）取消时只翻 `show_in_next`，没清 `time_slot`；而 `time_slot` 全代码仅 Next 视图写入、仅 Next 与启动弹窗（且仅对 `show_in_next` 项）读取，取消路径漏清就遗留了旧槽。
- **现在**：抽纯函数 `nextTogglePatch(willShow)` 收口规则（与 `buildCategoryPatch` 同处），**取消展示(`willShow=false`)时一并 `time_slot:"none"`**；加入展示时只翻旗子、不动时段。改一处覆盖三处共用开关，零其它路径误伤。
- **不受影响**：原生 Next Action 顶层项本就无此开关（永远在 Next），时段不受影响；改类别离开 Next（`buildCategoryPatch` / NextView）等既有清时段路径不变。
- **直观效果**：拖到「中午」→ 取消 → 再「加入 Next」→ 回到「未分配时段」区，下次由你重新分配。

### 新功能：编辑弹窗把事务改为 Project 时可选父事务
- **位置**：编辑弹窗「类型」分段按钮正下方（`TransactionForm` 的 `parentSelect` 插槽），仅当类型选中 `Project` 时出现，默认「无」。
- **交互**：默认「无」= 独立 Project；选某个现有 Project 则本事务保存后成为它的子事务，等价于「从其他类型一步挂进某个项目」（以前只能先进 Project 再加子项）。
- **落库**：与 Project 内「新增子事项」一致，写 `category="next_action" + parent_id=父id`（NowTree 的子事务本就不是 `category="project"`）。`show_in_next` 一律保留原值。
- **顺序与时段**：挂父后 `order_index` 追加到目标父末尾，不打乱既有子事务顺序；若该条挂父后不再出现在 Next，同步清空 `time_slot`（与上一节取消展示清时段同口径）。
- **父 Project 不进 Next**：任何类别改成「顶层 Project」（编辑弹窗改类型 / 拖到 Projects 导航 / 批量移动到 Project）都会一并清掉 `show_in_next` 与 `time_slot`——父 Project 不作为 Next 项，避免 Waiting / Someday 凭 `show_in_next` 透出的项改成 Project 后仍赖在 Next 里。规则收口在 `buildCategoryPatch`，编辑、拖拽、批量移动三个入口共用，类别未变时不产补丁（不会误清）。
- **护栏**：① 被编辑项自身若还有子事务，拒绝挂父并提示「先处理子事务」（否则其子事务会变成任何视图都不渲染的孤儿）；② 候选只列未完成的顶层 Project，且排除自身；③ 所选父已失效（被删 / 改类别 / 已完成）时拒绝保存。
- **注意**：从 Next 编辑一条顶层 Next Action 并挂到某 Project 后，它会因为「子事务不是顶层 next_action」而从 Next 消失——这是过滤规则的必然结果，`show_in_next` 未被改动。

### 优化：编辑保存统一提示「修改已保存」
- **规则**：编辑弹窗保存时逐字段比对（标题 / 备注 / 类型 / 优先级 / 时间要求 / 提醒 / 父事务），**只有确实改动过才弹**「修改已保存」；什么都没改直接保存则静默关闭。
- **不参与比对**：时段槽、排序索引、提醒已弹标记等派生字段——它们是改动的连带结果，不单独触发提示。
- **合并提示**：若同一次保存还触发了「父事务改类别释放子事务」，提示合并为「修改已保存，N 个子事务已移入回收站」（toast 单槽，分开发会互相覆盖）。

### 工程
- 修复点：`src/types/transaction.ts` 的 `normalizeDeadline`（翻转条件 + 锚点保留）；`src/store/useTxStore.ts` 的 `normalizeDeadlines`（去掉 `resolveDeadline` 重算，并移除该文件对 `resolveDeadline` 的不再使用导入）；新增 `src/services/transactionService.ts` 的 `nextTogglePatch`，并在 `src/components/NextToggleButton.tsx` 取消展示时调用（清 `time_slot`）。
- 新增点：`src/services/transactionService.ts` 的 `parentCandidates`（父事务候选过滤）/ `attachToParentPatch`（挂父补丁：落 `next_action` + `parent_id` + 末尾 `order_index` + 按需清时段槽）/ `txSnapshotOf` + `isSameSnapshot`（编辑改动检测）；`src/components/EditModal.tsx` 接入父事务下拉、挂父护栏与统一保存提示（零 `TransactionForm` 改动）。
- 修复点：`buildCategoryPatch` 补「改成顶层 Project → 清 `show_in_next` + `time_slot`」并用「类别未变返回空补丁」防误清；`EditModal`（编辑改类型）与 `useListActions.moveTo`（批量移动）改为复用该函数，与拖拽路径统一。
- 版本号四处（package.json / tauri.conf.json / Cargo.toml / App.tsx）升至 `1.1.4`。
- 测试：`tsc --noEmit` 0 错；`vitest run` 77 项全部通过（本次新增 18 项：父事务候选 2 项 + 挂父补丁 2 项 + 保存改动检测 12 项 + 改 Project 清 Next 2 项）。

---

## 1.1.3（2026-08-28）

两处一致性修复：父事务改类别时释放子事务（子事务不再凭空消失），编辑弹窗的「展示在 Next」开关按来源收口（只在 Next 视图打开时出现）；并新增**拖拽到垃圾桶快捷删除**。零 Rust 改动、零数据库迁移。

### 新功能：拖拽到垃圾桶快捷删除
- **交互**：长按任意事务进入拖拽后，应用底部正中会显形一个和「快速添加」同款圆形的**垃圾桶悬浮窗**（主题绿 `--accent`，垃圾桶 SVG 图标）；平时完全隐藏、不参与布局。把事务拖到垃圾桶上方松手即删除，五个视图（Inbox / Next / Projects / Waiting / Someday）通用。
- **与既有删除逻辑对齐**：拖拽删除复用各视图原本的删除函数，语义与行内「删除」完全一致——
  - **Inbox**：走硬删 `removeInbox`（数据直接消失），**不弹撤销**（与 Inbox 现有删除一致）。
  - **其余四类 / Project**：走软删 `deleteTx`，**整棵子树（父 + 所有后代）一并删除**，并弹「已删除 · 撤销」小条，几秒内点「撤销」即把整棵子树软恢复（因后端 `restore` 不级联后代，撤销时显式逐条恢复每个子树成员）。
  - **已完成事务**：系统本就禁止拖动，垃圾桶无从触发。
- **拖拽期细节**：拖拽进行中右下角 FAB 自动隐藏，避免遮挡垃圾桶；悬停垃圾桶上方时垃圾桶点亮外环作为落点反馈；松手在非垃圾桶处仍按原规则排序 / 改类别 / 改父。
- **实现**：新增全局 `TrashDrop` 组件（挂载于 App 顶层，仅 `dragActive` 时渲染），拖拽钩子（`useListDrag` 与 `NextView.startSlotDrag`）把垃圾桶 `[data-trash]` 设为**最高优先级落点**（早于跨类别 / 改父 / 排序）；新增 `store.dragActive / dragOnTrash / setDragUI` 控制显隐与高亮、`restoreMany(ids)` 供撤销恢复。全局 `toast` 扩展透传 `ToastAction`，任意视图可发带「撤销」按钮的提示。

### 修复：父事务改类别时释放子事务
- **问题**：含子事务的 Project 父项一旦类别被改走，子事务会**从所有视图凭空消失**——子事务只在 Project 视图渲染，父不再是 Project 后父子都不命中任何视图过滤，但数据仍在库里。
- **现在**：父离开 Project 时，整棵子树释放进回收站（软删，可恢复），并提示「已释放 N 个子事务进入回收站」；父项自身照常改类别并保留在列表。
- **入口一 · 编辑弹窗**：把父项的「类型」从 Project 改成其它类别并保存即触发。
- **入口二 · 拖拽改类别**：含子父事务**此前只能排序、无法跨类别拖拽**；现在可拖到 Next / Waiting / Someday 等类别，同样释放子树。仍禁止拖到 Inbox 与 Project。
- **入口三 · 批量移动**：含子父事务不再被「含子事务无法移动」拦截，随移动释放子树；若子事务本身也在选中集合里，它会**跟着一起改类别**而非被删。
- **回收站护栏**：Project 子事务若其父不在当前列表（已彻底删除 / 已不再是 Project），单独恢复会变成永远看不见的孤儿，现予拦截并提示先恢复父事务。

### 修复：编辑弹窗「展示在 Next」开关按来源收口
- **问题**：1.1.2 的开关显示条件写得过宽——Project 父项的编辑弹窗会误显示该开关；Waiting / Someday / Project 子项的编辑弹窗与列表行内开关重复。
- **现在**：规则收敛为一条——**只有从 Next 视图点「编辑」打开时，弹窗内才显示「展示在 Next」**。
- Next 视图里的外来项（Waiting / Someday / Project 子项）可在弹窗内即时翻转；Waiting / Someday / Project 视图继续由**行内开关**管理；Project 父项与原生 Next Action（顶层）在弹窗内均不显示。

### 工程
- 真相源下沉：`transactionService` 新增 `collectReleaseIds(parentId, excludeIds)` 与 `canRestoreChild(tx, active)`；store 新增 `releaseDescendants(parentId, excludeIds?)`（后端软删只向下级联，父不受影响），只做编排、不再自己写遍历算法。
- `EditModal` 新增 `fromNext?: boolean` 入参，仅 `NextView` 传 `true`。
- 版本号四处（package.json / tauri.conf.json / Cargo.toml / App.tsx）升至 `1.1.3`。
- 测试：`tsc --noEmit` 0 错；`vitest run` 54 项全部通过（本次新增 12 项：释放触发条件、排除集、恢复拦截；拖拽删除复用既有删除 / 恢复链路，未另增单测）。

---

## 1.1.2（2026-08-28）

本版本移除 Habits 体系，并将「展示在 Next」开关从 Next 行内移到编辑弹窗（与 Waiting / Someday 视图同款）。另新增「时段分界线」自定义。全部为零 Rust 改动、零数据库迁移。

### 新功能：时段分界线自定义（设置 → 时段分界线）
- 用户可在「设置」里点「时段分界线」，自定义 早 / 午 / 晚 各自的**起点小时**（仅小时粒度，无分钟）。
- 默认沿用原值：早 6 / 午 13 / 晚 18；休息段 = 00:00 至「早」起点，自动跟随 morningStart。
- 约束 `0 < 早 < 午 < 晚 ≤ 24`，非法组合会提示且禁止保存；可一键「恢复默认」。
- 改动写入 localStorage，**立即生效、无需重启**；启动弹窗的按时钟过滤随之更新。
- 纯前端配置（`src/utils/slotBounds.ts` + `clock.ts` 读取），零 Rust 改动、零数据库迁移，与任务 `time_slot` 标签互不干扰。

### 移除：Habits 视图及对应功能
- 移除侧边栏「Habits」入口、Habits 视图及全部 habit 相关逻辑（拖拽排序 / 软删除 / 时段分配 / 每日 6 点重置定时器 / 启动弹窗「习惯」小节 / 数字键 6 切换）。
- habit 纯前端概念（仅 `category='habit'` 文本值），后端零结构改动；本次移除即为纯代码删除，数据库表结构无需任何调整。
- 库里既有 `category='habit'` 记录**不自动清理**，由你手动决定：用 DB Browser 打开 `%APPDATA%\com.nowtree.app\nowtree.sqlite`，执行 `DELETE FROM transactions WHERE category = 'habit';` 即可彻底清除（不影响任何其它数据）。不删也无害——它们不命中任何视图过滤，不会显示、不会报错。

### 新功能：编辑弹窗内「展示在 Next」开关（与 Waiting / Someday 同款）
- Next 视图行内**不再**放置开关，改为在「编辑」弹窗内提供，与 Waiting / Someday 视图里的「在 Next ✓ / 加入 Next」按钮**同一组件、同款样式**。
- 编辑任意**凭 `show_in_next` 透出的外来项**（Waiting / Someday / Project 子项，非原生 Next Action 顶层、非 Inbox）时，弹窗内显示「展示在 Next」一行：点击即时翻转 `show_in_next`，无需保存即生效。
- 典型用法：Waiting 项因到期自动进了 Next，你想把日期推后、等下次再弹出来，现在可在 Next 里点「编辑」，于弹窗内「取消展示」+ 改日期；改日期时 Waiting 自动晋升标记会被重置（`wait_auto_next` 复位为 0），到新日期会再次自动进 Next。
- 原生 Next Action（顶层）恒在 Next，弹窗内不显示此开关；想重新展示已取消的项，回原视图重新加入 Next 即可。

### 工程
- 版本号四处（package.json / tauri.conf.json / Cargo.toml / App.tsx）升至 `1.1.2`。
- 测试：`tsc --noEmit` 0 错；`vitest run` 46 项全部通过。

---

## 1.1.1（2026-08-17）

本版本包含两项增强：新增「明天 / 下周」两个时间要求、习惯可选早/午/晚时段并在启动弹窗按时段展示。全部为零 Rust 改动、零数据库迁移，沿用既有 `deadline_type` / `time_slot` 自由文本列。

### 新功能：时间要求新增「明天 / 下周」
- 时间要求下拉新增两个相对类型：**明天**、**下周**，与「今日 / 本周 / 本月 / 具体日期」并列。
- 自动翻转（沿用 1.0.1 的「具体日期到期自动变今日」机制）：
  - 今天选「明天」→ 明天打开 app 时自动变成「今日」；
  - 本周选「下周」→ 跨过周日 24:00 打开时自动变成「本周」。
- 翻转在「启动加载」与「每日 0 点扫描」两处都会触发（与既有归一扫描同一次执行），覆盖"打开时"场景；锚点日照旧写入 `deadline_date`，逾期红标 / 按截止日排序 / Waiting 自动晋升全部自动适配。
- 标签展示：`下周` 以区间格式 `下周（x.x-x.x）` 呈现（与「本周（x.x-x.x）」同构），直观显示下周一至下周日。

### 新功能：习惯可选时段（复用 `time_slot`）
- 习惯列表每条事务的「编辑」按钮左侧新增 **早 / 午 / 晚** 三个按钮（样式与 Next 视图「加入 Next」一致），点击切换该习惯所属时段；点已选中的按钮再点一次即清回「无时段」。
- 时段直接复用既有 `time_slot` 字段（0.1.16 为 Next 三时段所加），**不新增任何列、不迁移数据库**。
- 启动弹窗按时段过滤时，若该时段有尚未完成的习惯，会在常规事务**下方**以「习惯」小节展示（样式同常规任务）；无习惯则维持原样。
- 转成 habit 时按时段清零（`time_slot` 置回 `none`），由你在 Habits 视图重新选择——习惯默认无时段。
- 启动弹窗「习惯」小节标题字号由 12px 微调至 13px，分区标题不再弱于其下方 14px 的事务正文。

### 工程
- 版本号四处（package.json / tauri.conf.json / Cargo.toml / App.tsx）升至 `1.1.1`。
- 测试：`tsc --noEmit` 0 错；`vitest run` 全部通过（新增「明天→今日」「下周→本周」归一与锚点用例）。

---

## 1.1.0（2026-08-09）

本版本新增 Habits 视图（主功能），将启动弹窗标题改为按时段问候，并修复关闭程序时弹窗层级被遮挡的问题。原计划的 1.0.4（按时钟过滤 / 跨边界重弹 / 每日励志语 / 导航天空格激活）一并纳入本版本。

### 新功能：Habits 视图
- 侧边栏新增「Habits」入口，与普通四类视图并列；habit 默认只在 Habits 视图显示，不进 Next，避免破坏 GTD 主线。
- 沿用现有 `Transaction` 单表，仅靠 `category='habit'` 区分，后端零新增结构；Habit ↔ 普通事务互转只需改 `category`（拖到其它视图即转成普通事务，反之拖进 Habits 即变成 habit）。
- 完成交互复用「打勾 + 置底灰显」；底层逻辑不同——habit 完成**次日 6 点自动复位**回未完成（启动补一次 + 每日 6:00 定时器，跨过 6:00 即把昨天完成的清零）。
- 视图内可拖拽排序（顺序存 `order_index`）；支持软删除进回收站（可恢复）；排除「一键清理」（habit 每天重置，无"已完成待清"语义）。
- 编辑 / 新增习惯隐藏优先级与时间要求（habits 聚焦「每天坚持」本身、不需要这些字段）；但**开放「一次性提醒」字段**（与全局一致，弹过即焚，故对 habit 只响一次）。转成 habit 时自动把 priority 清零为默认 1，消除「拖入项残留旧优先级 / 新建项=1」的数据不一致。每日 6 点重置时**顺带清掉跨天（昨天及更早）的 habit 提醒**，避免次日打开 app 补弹「昨天的习惯」——第二天是新的习惯周期；当天的迟到/未来提醒保留，仍可正常响一次。
- 侧边栏「Habits」支持数字键 `6` 快速切换（与 Inbox 1 / Next 2 / Project 3 / Waiting 4 / Someday 5 一致）。

### 新功能：启动弹窗按时钟过滤
- 按当前钟点映射时段：早 6:00–12:59 / 午 13:00–17:59 / 晚 18:00–23:59；深夜 0:00–5:59 显示「早点休息」提示、**不列任务**。
- 弹窗只展示**当前时段**的任务（不再平铺早/午/晚三栏）；未分配时段（time_slot = none）的任务不进入弹窗。
- 时段内任务按 `order_index` 排序，即你在列表里拖拽出来的顺序，清晰对齐你的安排。

### 新功能：跨边界自动重弹
- 在 6 / 13 / 18 / 24(=0) 点经过时，自动重新弹出弹窗并显示**对应时段**任务（与启动弹窗同一弹窗，非叠加）。
- 若弹窗保持打开跨过边界，内容会每分钟刷新、自动切到新时段。

### 新功能：每日励志语
- 弹窗顶部新增一句励志语，按「年内第几天」取模，**每天稳定一条**（同一天多次打开看到同一条），内置语录库、不联网。
- 想增删语录：编辑 `src/data/quotes.ts` 的 `QUOTES` 数组即可，无需改动其他代码。

### 优化：导航项支持空格键激活
- 用 Tab 将焦点移到侧边栏视图项后，按空格即可切换视图（与按钮行为一致），补全此前仅在按钮上生效、视图导航缺失的键盘激活。
- 回车键行为不变（仍触发全局「快速添加」）；焦点环等视觉样式保持不变。

### 优化：启动弹窗标题按时段问候
- 弹窗标题由固定的「今天」改为按当前时段显示问候语：早 6:00–12:59「早上好」/ 午 13:00–17:59「下午好」/ 晚 18:00–23:59「晚上好」/ 深夜 0:00–5:59「晚安」，与四个时段窗口一一对应。

### 优化：关闭确认弹窗始终置顶
- 点击 X 关闭程序时，先收起当前已打开的覆盖层（每日启动弹窗 / 设置 / 数据管理 / 回收站 / 快捷键 / 主题），再弹出「最小化到托盘还是退出」确认框，确保关闭确认框始终在最上层、不被其它弹窗遮挡。
- 同时收起数据管理弹窗内的应用内二级确认（清空数据确认 / 导入确认），避免极端场景下两个确认框叠在一起。
- 系统原生文件选择框（导出 / 导入时调用）由操作系统接管、应用层无法干预，且弹出时窗口已阻塞等待选择、本就点不到 X，故不在收起范围。
- 关闭确认展示期间拦截跨边界重弹定时器，不会重新弹出每日弹窗把确认框顶掉。

### 修复：Habits 相关
- **06:00 重置阈值算错（C1）**：`resetHabits` 原阈值恒为「今天 06:00」，导致凌晨（<6 点）打开 app 会把昨晚完成的 habit 提前清空。改为取「最近的 06:00 边界」——`now < 6 点` 时回退到昨天 06:00，确保 0-6 点仍显示已完成、到 6 点才重置。
- **转 habit 后残留进 Next（A1）**：把已被 1.0.2 自动晋升进 Next 的 waiting（show_in_next=1）拖进 Habits 时，原只改 category、show_in_next 残留，使其仍出现在 Next。转成 habit 时一并清空 show_in_next + time_slot + parent_id，符合「habit 不进 Next」。
- **已完成 habit 不重置（C2）**：completed_time 为空的已完成 habit（导入/历史数据）原不会被重置、卡在 completed；现 null 视为最旧、必命中重置。

### 工程
- 版本号四处（package.json / tauri.conf.json / Cargo.toml / App.tsx）升至 `1.1.0`。
- 新增 `src/utils/clock.ts`（钟点→时段映射）、`src/data/quotes.ts`（语录库）；`StartupModal` 重构为按时钟渲染。

---

## 1.0.3（2026-08-07）

本版本修复一项交互缺陷：在弹窗内（如编辑窗标题输入框）用鼠标拖选文本、拖到窗口外松手时，弹窗会被误关闭。

### 修复：拖选文本误触关闭弹窗
- **根因**：通用弹窗 `Modal` 的遮罩用 `onClick={onClose}` 关闭。在窗口内按下鼠标、拖到遮罩上松开，浏览器会把 `click` 派发到遮罩（mousedown 与 mouseup 的共同祖先）→ `onClose` 触发，弹窗关闭。
- **修法（纯前端，1 行级改动）**：遮罩改监听 `onMouseDown`，且仅当 `e.target === e.currentTarget`（即「直接按在遮罩本身」）时才关闭。从窗口内发起的拖选，其 mousedown 不在遮罩上，故不会误关；点击遮罩空白处关闭的行为保持不变。所有复用 `Modal` 的弹窗（新建 / 编辑 / 转换 / 整理 / 回收站等）一并受益。
- **范围**：不涉及数据库结构，无需迁移；重打包 exe 后生效。

### 新功能：一键清理提示音
- **行为**：各视图工具栏「一键清理」二次确认后真正删除已完成事务时，播放一段轻提示音。
- **实现**：新增 `src/utils/clearSound.ts`（`playClearSound()`），在 `useListActions.cleanCompleted()` 的删除分支调用；音效文件置于 `src/assets/audio/clear.wav`（首次打包前请放入该文件，文件名需一致）。
- **共用开关**：复用勾选音（`checkbox-pop.wav`）的全局音效开关（同一 localStorage key），设置里一个开关同时控制两个音效的开关；开关关闭时静默。
- **范围**：纯前端，不涉及数据库结构。

### 工程
- 版本号四处（package.json / tauri.conf.json / Cargo.toml / App.tsx）升至 `1.0.3`。

## 1.0.2（2026-08-03）

本版本修复一项"具体日期到期自动变今日"的触发缺陷，并对应升级版本号。

### 修复：具体日期到期自动变「今日」不触发（B 场景）
- **根因**：原逻辑在 app 挂载瞬间即扫描本地事务做 deadline 归一，但本地数据由 `loadActive()` 异步加载，挂载那一刻数据尚未到位 → 扫描为空、几乎永不生效；唯一能触发的"每日 0 点定时扫描"又要求 app 常开跨过午夜，正常早晨打开的用户感知为"功能消失"。
- **修法（方案 A，最小改动）**：① 删除挂载瞬间的立即扫描，仅保留「每日 0 点」定时扫描；② 在 `store.loadActive()` 把数据写入 `active` 之后补调一次 `normalizeDeadlines()`，使本地数据加载完成即刻归一。
- **效果**：早晨打开 app → 数据就绪 → 立即把"具体日期 = 今天"的任务转为「今日」；跨天仍由 0 点定时器兜底。行为与 1.0.1 的截止日锚点完全兼容，重复扫描幂等无害。

### 新功能：Waiting for 到期自动进 Next
- **行为**：Waiting for 中设了时间要求（截止日）的事务，当系统日期到达该时间要求那天（含逾期），自动翻 `show_in_next=1` 进入 Next Actions；到达后持续停留直到你手动处理或改类别/清截止日。
- **范围**：四种截止类型（具体日期 / 今日 / 本周 / 本月）全部认——它们的锚点日期都已在保存时写入 `deadline_date`（本周→周日、本月→月底、今日→当天），晋升判定统一比较 `deadline_date <= 今天`，不依赖类型分支，故四种都不会漏。
- **防骚扰（一次性）**：新增 `wait_auto_next` 标记列（默认 0），自动晋升后置 1；之后用户手动移出 Next 不再自动复加，规避每日 0 点扫描的死循环。
- **来源标签复用**：晋升项在 Next 中按现有逻辑显示"Waiting for"来源标签，无需新增 UI；不弹桌面提醒（避免累积爆弹）。
- **挂载点**：在 `normalizeDeadlines()` 之后同一次扫描执行（`loadActive` 写入后 + 每日 0 点），复用现有触发时机，无需新定时器。

### 优化：编辑逾期项不再"救活"过期时间要求
- **诉求**：打开一条已逾期的事务（如昨天选了「本日」），编辑窗里时间要求仍显示那个过期的「本日」，且保存时若只改了别的字段，截止日会被重算成"今天" → 逾期红标凭空消失，丢失"已过期"信号。
- **修法（纯前端）**：
  1. 编辑窗对**已逾期项**把时间要求选择器「伪装」显示为「无」，但内部 `deadlineType` 仍是真实值，**不触碰数据** → 列表中的逾期红标照常保留；用户一旦操作该栏即解除伪装、走真实逻辑。
  2. 新增 `deadlineInteracted` 标记：保存时若用户**没动过时间要求那栏**，直接原样回写原始 `deadline_type` / `deadline_date`，跳过 `resolveDeadline` 重算 → 打开看一眼改个备注也不会救活逾期。
  3. 「时间要求早于今天」的 toast 拦截同样以 `deadlineInteracted` 把关，只对用户**主动设置的过去日期**生效，不再误拦"只改备注"。
- **范围**：所有类别通用（新建场景无逾期项，伪装不触发，行为不变）；不升版本、不改数据库结构。

### 工程
- 版本号四处（package.json / tauri.conf.json / Cargo.toml / App.tsx）升至 `1.0.2`。

## 1.0.1（2026-08-02）

本版本聚焦"正确性修复 + 相对截止日逻辑回归 + 代码整理"，版本号保持 1.0.1。

### 正确性修复（5 项）
- **写操作不再静默失败（A1）**：`useTxStore` 的 `addInbox` / `removeInbox` / `convertInbox` / `addChild` / `createTx` 统一包 `try/catch` → `set({error})`，写入失败会在 UI 暴露而非吞掉。
- **提醒不再死循环重弹（A2）**：`checkReminders` 改为"先置 `reminder_done=1` 再发通知"，避免同一条到期提醒反复弹窗。
- **内存回退模式也能刷新（A3）**：`memoryRepo.update` / `convertFromInbox` 返回全新对象而非原地改同引用，浏览器（非 Tauri）回退模式列表也能正确重渲染。
- **拖拽排序不再只写一半索引（A4）**：`reorder` 由 `Promise.all` 改为顺序 `await` + `try/catch`，批量拖动后索引完整一致。
- **数据路径不再硬编码（C11）**：`App.tsx` 用 Tauri `appDataDir()` + `join()` 在运行时算真实 SQLite 路径，替换 `C:\Users\你\...` 占位符；非 Tauri 环境给出明确回退提示。

### 相对截止日锚定（修复"今日却默认逾期"）
把「今日 / 本周 / 本月」与「具体日期」统一抽象为"都解出一个确定的截止日（deadline_date）"：
- `today` → 当天日期；`week` → 那周周日；`month` → 那月最后一天；`date` → 所选日期。
- **锚点 = 你"修改时间要求那一刻"的日期**：重新选一次即刷新锚点，按"你承诺的那一周/那月"算逾期，符合直觉。旧任务（`deadline_date` 为空）仍按创建时刻算，零回归。
- 修复此前"昨日创建、今天设今日却直接标红逾期"的困惑；新增 5 个锚点行为单元测试（`vitest` 共 42 passed）。

### 代码整理（不改变功能）
- **B2+E 统一拖拽引擎**：把 NextView 与列表拖拽重复的"拖拽视觉接管（光标/禁选）+ 阈值判定"抽到 `dragUtils` 共享（`enterDragVisuals` / `exitDragVisuals` / `isBeyondThreshold`）；落点业务编排与 NextView 的三个时间槽表等独有逻辑一行未动，规避拖拽回归。
- **C9 拆分 App.tsx 上帝组件**：新建 `useShell` hook，把窗口关闭拦截、开机自启、勾选音、导入导出、重置确认、快捷键监听等外壳副作用整体收口，App.tsx 由 ~533 行瘦到 ~290 行；grep 确认 App 内已无直接 `invoke(` 调用。

### 工程
- 版本号四处（package.json / tauri.conf.json / Cargo.toml / App.tsx）保持 `1.0.1`。
- 测试：`tsc --noEmit` 0 错；`vitest run` 42 passed（原 37 + 新增 5 个截止日锚点用例）。

### 已知限制（与 1.0.0 一致）
- 提醒依赖 NowTree 正在运行（托盘态进程存活仍会提醒；彻底退出后不提醒）。
- 安装包产物：`build-release.bat` 同时输出可直接双击的 `NowTree.exe`、WiX `.msi`（`NowTree_1.0.1_x64_en-US.msi`）与 NSIS `setup.exe`（`NowTree_1.0.1_x64-setup.exe`）。

---

## 1.0.0（2026-07-25）

首个稳定版。在 0.2.0 打磨基础上，针对回归清单修复若干体验问题，并准备发布。

### 交互修复（来自 1.0 前回归）
- **导航焦点残留**：鼠标选视图后按数字键切换，原视图不再残留白/绿焦点框（数字切换时主动失焦）。
- **跨栏拖拽自动滚动**：从「未分配时段」拖入右侧「早/午/晚」展开时段时，右栏自身会滚动并高亮边缘行（滚动容器改为取光标所在列表）。
- **回收站恢复 SQL**：修正 `restore_transaction` 的递归 CTE，恢复任意节点只向上拉回「自身 + 所有祖先」，不再误引用不存在的列；恢复子事务会连带把父项目一起拉回，绝不产生孤儿。
- **回收站选择性恢复**：恢复父项目时不再自动拉回其子孙，子孙继续留在回收站，由你自行逐个恢复。
- **回收站标签**：带父的子事务在回收站统一显示为「Project 子事务」，不再误显为独立「Next Action」。
- **Inbox 删除确认态**：点「删除」弹出二次确认后，若转去点「编辑 / 整理 / 新增 / 加入 Next / 批量转换 / 进入多选」等其它入口，确认态自动取消（点别处即取消）。

### 数据 / 工程
- **导出导入增强**：导出 JSON 增加顶层 `exported_at` 字段（真实备份时间，与每条记录分离）；默认文件名带日期 `nowtree-backup-YYYY-MM-DD.json`；导入改为两步（选文件 → 显示备份日期与条数确认 → 真正导入）；导入/导出完成后数据管理窗口自动关闭；成功提示改为「成功导入 N 条事务」。
- 版本号四处（package.json / tauri.conf.json / Cargo.toml / App.tsx）升至 1.0.0。

### 已知限制（与 0.2.0 一致）
- 提醒依赖 NowTree 正在运行（托盘态进程存活仍会提醒；彻底退出后不提醒）。
- 安装包产物：`build-release.bat` 同时输出可直接双击的 `NowTree.exe`、WiX `.msi`（`NowTree_1.0.0_x64_en-US.msi`）与 NSIS `setup.exe`（`NowTree_1.0.0_x64-setup.exe`，需本机已安装 WiX v3 与 NSIS）。

---

## 0.2.0（2026-07-23）

### UI / 交互打磨（0.1.20 之后的体验修复汇总）
- **弹窗统一居中**：所有弹窗（回收站 / 快捷键 / 主题 / 数据管理 / 编辑 / 新增 / 整理）由顶部对齐改为垂直居中，并用 `margin:auto` 保护——弹窗超高时自动贴顶、可完整滚动，避免顶部被裁切。
- **正文字号收敛**：正文 5 档（11/11.5/12/13/14）收敛为 3 档（12/14/16），层级更克制统一（原映射已存档，可回退）。
- **菜单栏弹窗化**：「主题」「数据管理」改为独立弹窗（主题卡片三选、数据备份与恢复）；保留开机自启动与版本 / motto 不动。
- **快捷键说明文案**：1–5 加"视图"二字；删去"灵感收集"标注；Esc 改为"关闭当前窗口"、Enter 改为"快速新增 / 快速保存"；删去"长按拖拽"条。

### 行为修复
- **回收站空态**：回收站为空时，「清空回收站」按钮禁用（变灰 + 禁止光标 + 悬停提示"回收站为空，无需清空"），不再弹确认。
- **一键清理空态**：「一键清理」按钮在"无已完成事务"时复用同一禁用方案（变灰 + 禁止光标 + 提示"没有已完成的事务，无需清理"）。
- **灵感（Inbox）编辑**：修复备注清空不生效（Rust 端加 `clear_note` 标志，与 `clear_reminder` 同范式）；编辑窗标题区分"编辑灵感 / 编辑事务"。
- **Next 中展示项的类型模块**：Project 子项 / Waiting / Someday 凭 `show_in_next` 透出 Next 时，编辑窗统一隐藏「类型」模块（归属由"来源"徽标说明），不再误改类别导致错乱。
- **编辑 / 新增弹窗回车冲突**：弹窗内回车不再穿透到全局 FAB 快捷键（弹窗容器 `stopPropagation`），且保存按钮显式支持回车保存；保存后焦点回落到按钮时的默认点击被拦截，杜绝"回车连锁弹新增"。

### 数据层（Rust / SQLite）
- 父事务删除 / 恢复 / 彻底删除 / 清空回收站：统一递归级联整棵子树（向下后代 + 向上祖先），修复旧 SQL 因行继续符吞空格导致的 `1UNION` 解析报错。
- `update_transaction` 支持 `clear_note` 标志，解决 JSON patch 下无法区分"清空"与"未传"的可空字段坑。

### 工程
- 版本号 0.1.20 → 0.2.0（源码四处 + Cargo / npm 锁文件同步；`target/`、`dist/` 为构建产物，重编自动更新）。

---

## 0.1.20（2026-07-22）

### 工程化收尾（地基加固，无功能变化）
- **sync_id（UUID）+ deleted_at 全链路**：每条事务现在有稳定全局唯一 ID 与软删时间戳，为将来手机端收集 / 云同步铺路（现在加最便宜，将来再改要迁移老数据更痛）。
- **service 层抽取**：类别迁移规则、`canNext`、来源文案等纯业务逻辑从各视图收口到 `src/services/transactionService.ts`，UI 只调不写规则。
- **共享 dragUtils 底层原语**：拖拽的「长按阈值 / 可滚动祖先 / 最近行回退 / 自动滚动」抽成 `src/hooks/dragUtils.ts`，`useListDrag` 与 `NextView` 共用，消除复制粘贴式重复（两套编排各自保留，行为不变）。
- **vitest 单元测试**：新增 26 个用例（类型 / 业务规则 / 拖拽几何），`npm run test` 全绿，防回归。
- **Rust 后端标题校验**：`create_transaction` / `update_transaction` 拒绝空标题（去空格后）与超长（>200 字符），前端之外再加一道门禁。

### 修复
- **Inbox 标题前空白占位符**：非多选模式下 `tx-gutter` 不再渲染，灵感标题前不再留 18px 空白。

## 0.1.19（2026-07-21）

### 修复（拖拽规则对齐用户逻辑）
- **Next 中外来项拖到类别导航不再高亮**：凭 `show_in_next` 展示在 Next 的 waiting/someday/project 项，拖动时左侧类别导航不再显示可投放高亮（实际也无法改类别，避免误导）；它们仍可排序、分配时段。
- **Someday / Waiting 改类别保持 Next 展示**：0.1.18 误把 `show_in_next`、`time_slot` 一并清零，现已改为「仅改 category」，留在 Next 的展示状态（位置）完全保留。
- **Project 子事务改类别保持 Next 展示**：同上修正——子事务跨类别拖动后不再清 `show_in_next` / `time_slot`，「加入 Next」的展示状态保持不变。
- **Project 父项可正常排序**：修复「全部子事务完成」的父项因 `disabled: parentDone` 被整行禁拖、连排序都做不了的隐藏 bug；现仅真正 `status=completed` 的父项禁拖（与「父拖动排序」规则一致）。

### 新增（已完成长按提示 + 自动滚动回归）
- **已完成事务长按提示**：在任意列表长按已完成项不再「毫无反应」，而是弹出轻量 toast「已完成事务无法拖拽」（复用 App 底部 toast 通道，新建 `src/toast.ts` 全局事件）。
- **自动滚动补回所有视图**：0.1.18 重写 `useListDrag` 时丢了边缘自动滚动，现重新接入（拖到列表上下边缘 ±3px/帧自动滚，并把落点标到露出的首/末行），Inbox / Waiting / Someday / Project 均与 Next 一致。

### 已知歧义（按保守默认处理，待用户确认）
- 无子父 Project 改类别仍会清 `show_in_next`（离开 Project 即退出 Next 展示）；若想要「保持 Next 展示」再说。
- Next 里原生 `next_action` 但带子事务的项，跨类别改类仍被禁止（防破坏层级），视为边缘情况，未改。

---

## 0.1.18（2026-07-21）

### 新增（deadline 自动归一）
- **启动/跨天自动把「具体日期=今天」改为「今日」**：应用启动时扫描所有 `deadline_type=date` 且日期为当天的事务，自动归一为 `today` 并清空具体日期；同时每天 0 点再次扫描，无需手动改。

### 修复（拖拽落点精确高亮）
- **空白缝隙/列表边缘始终有落点高亮**：改写 `useListDrag` 与 `NextView` 的命中检测，光标落在两条事务之间的缝隙或列表边缘时，自动吸附到最近行，并在该行上半/下半显示绿线，不再「跳到最底部」。
- **全视图拖拽手感对齐 Next**：Inbox / Waiting / Someday / Project 全部加上与 NextView 同款的拖拽浮层（气泡）、220ms 长按阈值、10px 取消阈值、光标上半/下半插入方向。

### 修复（跨类别拖拽规则与 bug）
- **已完成事务不可拖动**：任何列表中 `status=completed` 的事务长按不再进入拖拽状态，避免把已完成事项拖到 Project 后仍保持完成态。
- **无子父 Project 可改类别**：Project 视图中没有子事务的父项目，现在可以长按拖到左侧导航栏改类别；含子父项目仍只能排序。
- **Inbox 导航项不高亮**：从四类视图（Next/Project/Waiting/Someday）拖动时，左侧 Inbox 导航项不再显示可拖入高亮，直观表明禁止互转。
- **修复从时段拖到 Project 后未分配时段出现重复项**：`NextView` 的 `pointerup` 早先在某些分支里提前 `return` 导致 `cleanup` 未执行，拖动状态残留；已重构为统一收尾，并补清 `show_in_next=0`，消除跨类别后的残留显示。
- **离开 Next 时强制清空 show_in_next**：所有跨类别改类操作（Next/Project/Waiting/Someday 互转）统一把 `show_in_next` 置 0、`time_slot` 置 `none`、并脱离父项目。

---

## 0.1.17（2026-07-21）

### 新增（跨类别拖拽——重分类）
- **拖到左侧导航栏即改类别**：Waiting / Someday / Project 三个视图现已支持「长按事务 → 拖到左侧导航项」直接改类别（沿用 Next 视图已有的跨类别拖拽）。悬停导航项时该项高亮（accent 描边 + 加粗）。
- **Inbox ↔ 四类禁止互转**：拖到 Inbox 导航项一律无操作（inbox 是收集桶，不能与正式类别互相转换）。
- **含子父项不可改类别**：Project 视图里带子事务的父项只能列表内拖动排序，不能拖去改类别、也不能改父（避免破坏层级）。

### 新增（Project 改父）
- **子事务拖到父行即改父**：Project 视图里把子事务拖到某个父事务行上，即成为该父的子事务（落点父行高亮 accent 内填充）；含子父项与自身不可作为改父目标。子事务仍可在同级间拖动排序。

### 规则细化（Next 上下文）
- **显示在 Next 的外来项不能从 Next 改类别**：project 子事务 / waiting / someday 中「加入 Next」展示在 Next 的事务，在 Next 视图里只能排时段/排序，拖到导航栏改类别一律无效（只能在它们自己所属的 Project / Waiting / Someday 视图里改类别）。
- **离开 Next 上下文重置 time_slot**：在任意视图把事务拖去其它类别时，一并清空 `time_slot`（时段是 Next 概念），并解除 `parent_id`。

---

## 0.1.16（2026-07-20）

### 新增（数据模型）
- **`time_slot` 字段**：SQLite 新增 `time_slot TEXT NOT NULL DEFAULT 'none'`（向后兼容迁移），贯通 Rust 结构体 / 命令 / TS 类型 / 导入导出。取值 `none | morning | noon | evening`，用于把 Next 事务分配到一天的三个时段。

### 新增（Projects 视图）
- **子事务可收起**：每个父事务下的子事务列表**默认收起**，点击父标题旁箭头或父行可切换展开 / 收起；收起后只显示父事务与完成度，列表更清爽。
- **「加子步骤」改为「批量添加子事项」**：点击后弹出子事务编辑窗，提交一个即清空表单、原地弹出下一个，连续生成多个子事项；点取消 / × / Esc / 遮罩即结束批量。参考 Inbox「批量转换」的连续弹窗模式。
- **子事务编辑去掉类型选项**：Project 子事务的编辑弹窗不再出现「选择类型」分段（子事务类型恒为 next_action，原选项无意义）。
- **子列表布局修复**：原父行右侧被「子排序 / 编辑 / 加子步骤」三按钮占满，子事务过多时右侧留白。改为**父项上方工具栏（排序 + 编辑 + 批量添加 + 完成度）换行排列**，子事务列表拉满整行宽度、不再右侧留空。

### 新增（备注交互）
- **所有备注默认一行收起**：Inbox / Next / Waiting / Someday / Project（父与子）共五处列表的备注均改为默认单行截断（最多两行），点击在「一行 ↔ 完整」间切换；**点击其它地方由全局监听自动收起**，一次只展开一条。

### 新增（日期检测）
- **「具体日期」= 今天自动归一**：在编辑 / 新增 / 整理 / 加子事项四种弹窗中，若「时间要求」选了「具体日期」且所选日期正好是今天，保存时**自动改为「今日」并清空具体日期**，统一按 today 处理（避免「今天」被当成未来某天），即时落库。

### 新增（Next Actions 分栏）
- **左右分栏**：Next 视图改为左半 + 右半各占一半。左栏是**未分配时段的 Next 事务**（原 Next 子页面语义）；右栏分出**早时段 / 午时段 / 晚时段**三个子栏。长按左栏事务拖入右栏某时段即分配（持久化到 `time_slot`，拖回左栏则取消分配），据此规划一天三个时段要完成的任务。

### 新增（启动弹窗）
- **每次启动弹「今天」**：软件启动时自动弹出，显示今天日期（年/月/日 + 星期），并按 `time_slot` 分别列出已分配到早 / 午 / 晚 三个时段的未完成任务。关闭后进入主界面（开发刷新也会弹）。

---

## 0.1.15（2026-07-20）

### 发布说明
- **固化 0.1.14 开发期全部修复**：0.1.14 期间已完成并验证通过的功能与修复——子事务/无子父事务移动 root-cause 修复（`clear_parent` 标志）、清空回收站 `FOREIGN KEY constraint failed` 安全网（先提拔活子项为顶层再删父）、SQLite 写锁 `PRAGMA busy_timeout`、Mutex 毒化容错、父事务含子禁止移动、各类别「按完成情况」排序、Project 父事项改「按完成度」排序、TrashModal 真实报错暴露——在本版本正式定版，版本号由 0.1.14 升至 0.1.15。**无新增功能，仅做版本固化与变更记录归档**。完整改动清单见下方 0.1.14 章节。

## 0.1.14（2026-07-20）

### 新增
- **父事务含子事务禁止移动**：Project 视图多选模式下，若选中的父事务带有子事务，点击「移动到…」时不再执行移动，并在工具条内提示「含子事务无法移动」（约 2.5 秒后自动消失）。避免把父项移走后子事务成为孤儿、破坏层级。
  - 细化：仅跳过「含子事务的父事务」，其余选中项（**子事务、无子父事务**）照常移动到其他类别；若整批都不可移动则只提示不改动。
- **各类别排序新增「按完成情况」**：Next / Project / Waiting / Someday 四类列表的排序下拉，与 Project 子事务排序一致，新增「按完成情况」——未完成项前置、已完成项后置（同状态回退原顺序）。
  - 细化（Project 父事项排序）：原本按 `status` 排序无效（父项完成态由子事务派生、库内不一定是 completed，导致"没反应"）。改为按**完成度**排序——有子事务则取"已完成子事务占比(0~1)"，无子事务取自身是否完成；**完成度低的排在前**。

### 修复
- **子事务 / 无子父事务移动失效（根因修复）**：`moveTo` 逻辑此前已正确（仅跳过含子父事务、其余照常移动），但前端传 `parent_id: null` 想让子事务脱离父事务时，Rust 端 `PatchInput.parent_id: Option<i64>` 的 `if let Some(v)=patch.parent_id` 把 `null` 当 `None`（"不修改"）直接跳过，子事务的 `parent_id` 永远清不掉——移动后既不在目标类显示、又仍挂在 Project 下，看起来"没移动"。
  - ⚠️ 中间误判：曾把 `parent_id` 改成 `Option<Option<i64>>`，以为 `null`→`Some(None)`→置空。但 **JSON 下 `Option<Option<i64>>` 的 `null` 只会落到最外层 `None`，`Some(None)` 不可达**，该方案对清空无效。
  - ✅ 正解：新增独立布尔标志 `clear_parent: Option<bool>`（Rust `PatchInput` 加字段；handler 中 `if let Some(true)=patch.clear_parent { add!("parent_id", Option::<i64>::None) } else if let Some(v)=patch.parent_id { add!(...) }`）。前端 `moveTo`（ProjectListView 与 CategoryListView）改为 `updateTx(id, { category: target, clear_parent: true })`。`update`/`updateTx` 的类型签名也放开 `clear_parent?: boolean`。重编译后子事务与无子父事务均可正常脱离 Project 并出现在目标类别。
- **SQLite 写锁（清空回收站等偶发失败的根因）**：dev 与 release `NowTree.exe` 共享同一 `nowtree.sqlite`（同 identifier）。rusqlite 默认无 busy 超时，双开并发写会立刻抛 `database is locked`，导致清空回收站 / 移动 / 软删偶尔"点了没反应"。已在 `src-tauri/src/db.rs` 的 `Db::new` 打开连接后执行 `PRAGMA busy_timeout = 3000;`，并发写改为等待而非立即报错，覆盖全部写路径。
- **Mutex 毒化导致全部 DB 命令连锁失败**：所有 Tauri 命令原用 `state.0.lock().unwrap()`。一旦任一命令在持锁期间 panic（如某条特殊数据触发 `row.get().unwrap()` 越界），`Mutex` 即被毒化，之后含 `empty_trash` 在内的所有命令都会 panic 失败——这正是"清空/移动偶发不行"的典型表现。已将全部 12 处 `lock().unwrap()` 改为 `lock().unwrap_or_else(|e| e.into_inner())`（毒化后自动接管内部连接，不中断后续命令）。
- **清空回收站 `FOREIGN KEY constraint failed`（已修复，根因）**：Tauri 进程的连接里**外键约束是开启的**（Python 直连那条独立连接默认关闭，故此前没复现）。回收站里有父事务 `test`（`deleted=1`）仍带着**活着的子事务**（子项 `parent_id` 指向它），删除父项时触发外键冲突。此前"孤儿清理"只处理了"父已不存在的子项"，漏掉了"父仍在表内（仅 `deleted=1`）却带活子项"这一真场景。修复：`empty_trash` 在删 `deleted=1` **之前**，先把所有"引用即将被删父事务"的活子项 `parent_id` 置 NULL（提升为顶层），再删除父项——既解除外键引用、又保留活子项不丢失；`purge_transaction`（单条彻底删除父事务）同样先解除子项引用再删。
- **清空回收站暴露真实报错**：`TrashModal` 的清空/恢复/彻底删除动作包了 `try/catch`，**失败时把后端真实报错用红字显示在弹窗底部**（如仍失败可据此定位，不再静默"没反应"）。
- ⚠️ 操作提示：清空回收站务必**只开一个 NowTree 窗口**（dev 与 release exe 指向同一 DB，双开会争锁——已有 busy_timeout 兜底等待，但仍建议单开以确保所见即所得）。

## 0.1.13（2026-07-20）

### 修正（UI 细节）
- **左下角菜单自动关闭**：点击菜单外部区域（非菜单按钮）时，菜单自动收起。
- **Project 父事务选择框只在多选时显示**：有子事务的父事务在正常模式下左侧不再显示控件（像 Inbox 一样），仅在进入多选模式后显示 radio 选择框；且**有子事务时标题直接左对齐**，不再空出一道占位空白。**无子事务的父项仍保留手动复选框**（可单独标记完成）。
- **子事务排序选项简化**：下拉选项去掉“子·”前缀，改为「按优先度」「按时间」「按完成情况」，其中「按完成情况」将未完成子事务前置。
- **列表工具栏新增「一键清理」**：Category 列表与 Project 列表工具栏新增「一键清理」按钮；首次点击自动选中所有已完成事务并变为「确认清理？（N）」（**不再打开多选工具栏**），左侧同时出现「取消」按钮可退出确认态；再次点击批量删除。Project 视图会同时选中已完成的子事务。
- **Inbox 转换新增「父事务」方向**：转换弹窗选「Project」类型时，类型下方多出「父事务」下拉（默认「无（作为独立 Project）」，其余为现有 Project 父事务）。选中某父事务后，这条灵感会**转成该 Project 的子事务**，从而支持「灵感 → 子事务」这一新去向。
- **全套应用图标更新**：任务栏、桌面、窗口标题栏图标统一换成新的 terraria 风格树图标（多尺寸 16–256，重新生成 icon.ico）。

### 改进（Inbox 转换与批量）
- **恢复「标题预填」**：Inbox 灵感整理为正式事务时，转换弹窗**自动预填原记录的标题**（仅标题，不预填备注），少打几个字；备注仍需自行决定。
- **新增「批量转换」**：Inbox 工具栏新增与「多选」并列的「批量转换」按钮。点击后按当前顺序**依次弹出每条灵感的整理弹窗**；某一灵感转换成功即自动弹出下一条，并实时显示「转换中 n/总数」。在任一弹窗**退出（取消 / 点 × / 按 Esc / 点遮罩）则立即中断**，不再继续弹出后续灵感。

### 改进（快捷键与弹窗）
- **Esc 关闭弹窗**：编辑、新增、整理、快捷键、回收站等所有弹窗现在支持按 **Esc** 关闭（批量转换中 Esc 即中断批量）。
- **新增「快捷键」说明**：左下角菜单新增「⌨ 快捷键」项，弹窗列出当前全部快捷键（1-5 切换视图、Enter 快速新增、Esc 关闭、长按拖拽排序等）。

### 改进（数据迁移）
- **数据导出 / 导入**：左下角菜单新增「⬆ 数据导出」「⬇ 数据导入」。导出经系统文件选择器把全部事务（含回收站）存为 JSON 备份；导入读取 JSON 并 upsert（同 id 覆盖、新 id 插入），**保留父子关系**，便于换机迁移。操作结果以浮层提示。

### 改进（Projects 视图）
- **父事务子排序**：每个父事务现在可单独对其**子事务**排序（「子·按优先度」「子·按时间」），不影响其它项目，也不影响父事务之间的排序。
- **父事务完成态由子事务派生**：有子事务的父项**去掉手动复选框**（避免与派生完成冲突），其完成态改为由子事务完成度决定——**全部子事务完成则父项标记完成**（划线虚化并显示删除按钮）；无子事务的空项目仍保留手动复选框。

### 改进（开机自启动）
- **开机自启动开关**：左下角菜单新增「开机自启动」开关，勾选即把 NowTree 加入系统开机启动，取消即移除。进入应用时自动读取当前状态显示「开 / 关」。

---

## 0.1.12（2026-07-19）

### 改进（多选与工具栏交互）
- **多选可点整行选中**：进入多选后，不再必须点行首的圆点，**点击整行任意位置即可选中/取消**该条；行首圆点仍保留作状态显示。鼠标悬停整行显示手型光标与高亮边框。
- **工具栏高度固定，列表不再下移**：此前进入多选、批量功能条（batch-bar）展开后比未展开时更高，导致工具栏变高、下方列表被往下挤。现将工具栏高度按「多选展开态」预留固定值，无论是否展开列表位置都保持不动。

### 改进（悬浮加号）
- **去掉「Enter」快捷键小气泡**：鼠标移到右下角 ＋ 时不再弹出「Enter」小提示；悬停久一点仍由系统原生提示显示按钮说明文字（保留后者）。

---

## 0.1.11（2026-07-19）

### 改进（列表工具栏与多选交互）
- **多选选中框改为圆形**：进入多选后行首出现的选中控件由方形勾选框改为**圆形选中**（Radio 风格，选中时圆环内一个实心圆点），与「完成」用的方形勾选框在视觉上明确区分，不再混淆。
- **批量功能分组框**：进入多选后新出现的「全选 / 取消 / 移动到… / 删除」被一个虚线边框框成一组，与「排序 / 多选」主按钮分离，工具栏不再显得凌乱。
- **排序与多选按钮等宽**：两个主按钮统一最小宽度，不再一长一短。
- **Inbox 去掉排序按钮**：灵感没有时间要求与优先度，排序无意义，故 Inbox 视图不再显示排序（仍可长按手动拖拽）。

### 改进（排序规则）
- **「按时间」改为按时间要求的最晚截止时刻排序**：本周取周日、本月取月底、今日取当天、具体日期取当天，统一按当日 23:59:59 比较，**最靠近现在的排在前面**；无时间要求的排到最后。排完仍可手动拖拽微调（一次性整理，不锁定模式）。

### 改进（左下角菜单）
- **菜单悬浮置顶**：左下角「☰ 菜单」改为 fixed 悬浮，浮在左右两栏之上、始终完整可见；不再被侧栏滚动裁剪、也不会在侧栏撑出横向滚动条。侧栏补 `overflow-x: hidden`。
- 修复「跟随系统」按钮文字换行（菜单可自适应内容宽度）。

### 其他
- 分类「Waiting」显示名统一改为 **「Waiting for」**（导航、标题、移动目标）。

---

## 0.1.10（2026-07-19）

### 新增（列表多选 + 批量 + 排序工具栏）
- **多选模式**：每个视图（Inbox / Next / Waiting / Someday / Project）新增「多选」按钮进入选择态；行首出现勾选框，可逐项勾选 / 「全选」/「取消」。
- **批量删除**：多选态下「删除（N）」按钮，对所选全部软删除（进回收站）。
- **批量移动（四大类互转）**：Next / Waiting / Someday / Project 多选态下出现「移动到…」下拉，可把所选事务在 next_action / project / waiting / somedy 之间互转（移动时清除 parent_id 脱离原项目树）。**Inbox 只有删除、不提供移动**（灵感不能直接批量转正式事务，需走「整理」）。
- **列表排序工具栏**：每个视图顶部新增排序下拉——「手动排序」（默认，按拖拽 order_index）/「按优先度」（高优先在前）/「按时间」（新在前）。非手动排序时自动禁用长按拖拽，避免冲突。

### 新增（回收站 + 左下角下拉 + 主题）
- **回收站**：Rust 新增 `list_deleted` / `restore_transaction` / `purge_transaction` / `empty_trash` 四个命令（已注册）。界面左下角「☰ 菜单」→「回收站」打开弹窗，列出已软删除事务，可「恢复」回原列表、或「彻底删除」从库物理移除（释放磁盘空间，不可恢复）；「清空回收站」一键彻底清空。
- **左下角下拉框**：替换原版本文字，点开含三项——回收站、主题（深色 / 浅色 / 跟随系统，写入 localStorage 持久化，跟随系统用 `prefers-color-scheme` 实时监听）、版本信息（v0.1.10 · 本地 SQLite）。
- **主题切换**：`:root[data-theme="light"]` 新增浅色变量；默认「跟随系统」。

### 修复（Inbox 编辑）
- **灵感（Inbox 条目）现在可编辑**：新增「编辑」入口，打开 EditModal 的 `inbox` 模式——仅改标题与备注，不改类别与状态（避免把灵感误转成正式事务）；删除走 `removeInbox`。

### 已知限制
- 批量移动到 Project 会使其成为顶层项目（脱离原父项目），若原是子事务则会离开原项目树；属预期简化行为。
- 回收站「彻底删除 / 清空」为物理删除，不可恢复，操作前请确认。

---

## 0.1.9（2026-07-19）

### 优化（交互手感 + 布局）
- **拖拽改为「长按整条」**：去掉每行左端的「⠿」手柄，直接**长按整条（约 220ms）**即可拖动排序，观感更干净。长按未触发前若移动超过阈值（视为滚动/选择文字）会自动取消；在勾选框、按钮、输入框、下拉等交互元素上按下不会误触发拖动；Project 子事务拖动通过 `stopPropagation` 避免冒泡到父项目。进入拖动后光标切 `grabbing`，落点仍以顶部高亮线提示。
- **右侧新增自适应「子界面」容器**：大标题与副标题固定在内容区顶部，其下方新增一个 `.sub-panel` 卡片容器，**自适应占满**剩余高度，事务/灵感列表装在其中，**滚动条收进该子界面内部**（内容区本身不再整体滚动）。Inbox / Next / Waiting / Someday / Project 五个视图统一改造。

### 已知限制
- 拖动顶层项目时若悬停在其他项目的子事务区域，落点命中可能落到子事务行（顶层与子事务共用同一命中标记，沿用 0.1.8 行为），一般不影响最终排序结果。

---

## 0.1.8（2026-07-19）

### 优化（快捷键 + 拖拽重写）
- **拖拽重写为 Pointer Events 手拖**：0.1.7 的 HTML5 原生 `draggable` 在 Tauri WebView2 里触发"禁止"光标、无法拖起。改为基于 `pointerdown/move/up` 的指针拖拽（新增 `src/hooks/useListDrag.ts`），不再依赖浏览器原生 DnD，从根上消除"禁止"手势，跨端表现一致。每行左端新增拖拽手柄「⠿」（仅手柄可拖），落点以顶部高亮线提示。Inbox / Next / Waiting / Someday / Project（项目顶层 + 子事务）全覆盖；排序仍写入 `order_index` 持久化，刷新保持。
- **快捷键 1-5 切换视图**：`1`=Inbox、`2`=Next、`3`=Project、`4`=Waiting、`5`=Someday；在输入框/下拉/弹窗内输入时不触发（避免误切）。
- **回车打开加号（新增）**：非输入态且无可关闭弹窗时按 `Enter`，向当前视图派发 `nowtree:quick-add` 事件，自动弹出对应类别的新增弹窗；各视图监听该事件打开 FAB 弹窗。
- **FAB 悬停显示快捷键**：右下角加号按钮旁新增 `Enter` 提示气泡，鼠标移上去即显示（新增 `src/components/Fab.tsx` 封装按钮 + 提示）。
- **注意**：全局快捷键在 `src/App.tsx` 注册；若焦点在侧边栏 `a` 链接上按回车会同时取消锚点跳转并触发新增，属预期。

### 修复
- 0.1.7 拖拽在 WebView 内"按住即禁止"的问题（原生 DnD 不兼容），由指针事件方案彻底解决。

---

## 0.1.7（2026-07-19）

### 优化
- **Inbox 输入框下线，统一用加号**：移除 Inbox 顶部「灵感输入栏」（标题+备注+记录按钮），改为点击右下角悬浮 ＋ 直接新增记录，与其它界面交互一致。
- **列表项支持手动拖拽排序**：Inbox / Next / Waiting / Someday / Project（含项目顶层与子事务）的每条事务均可拖动重排，松手即按新顺序持久化（写入 `order_index` 到本地 SQLite）；未手动排过的项按创建时间兜底排序。拖动时该项半透明、光标变 grabbing 提示。

### 已知限制
- 拖拽排序为「单视图内」重排：在某视图拖动的顺序只影响该视图展示，不同视图（如 Inbox 与 Next）各自维护自己的顺序，互不串扰。

### 新增
- **跳过 Inbox 直接新增**：每个界面右下角新增圆形悬浮加号按钮（FAB），点击即在当前界面直接新增对应类别的事务。
  - 弹窗标题写明「新增 XX 事务」（如「新增 Next Action 事务」「新增 Project 事务」「新增 Inbox 记录」），**不再出现类别选择板块**，类别由当前界面固定决定。
  - Inbox 悬浮新增仅含标题 + 备注；其它类别含优先级 / 时间要求 / 提醒，字段与编辑弹窗一致。

### 优化
- **Project 事务健康度**：项目下新增子事务后，父事务节点展示一条「事务健康度 x/y 完成」进度条（y = 子事务总数，x = 已完成数），完成越多进度条越长，醒目直观。
- **Inbox 整理弹窗改版**：整理为正式事务时，**不再自动预填原记录的标题与备注**（输入框留空，原记录以只读文字「原记录：…」展示供参照）；并将「类型」区块移到「备注」上方（类型在上、备注在下）。

### 已知限制
- 提醒日期选择器里的「今天」按钮属于系统（Chromium/Edge）原生控件，无法通过应用层 CSS/JS 移除；如需彻底去掉需后续替换为自定义日历组件。

### 优化
- **字段顺序调整**：编辑 / Inbox 整理 / Project 加子步骤弹窗中，「时间要求」区块移到「提醒」上方，符合"先定 Deadline、再设提醒"的填写习惯。
- **Next 来源显示简化**：来自 Project 子步骤的事务在 Next 列表中统一显示「来源：project」，不再带具体项目名称；Waiting / Someday 来源仍显示为「来源：Waiting」「来源：Someday」。

### 说明
- **关于提醒日期选择器里的「今天」按钮**：该按钮是 Chromium/Edge 原生日期选择器内部的控件，并非 NowTree 自身 UI，目前无法通过 CSS/JS 移除。若希望完全自定义，需要后续替换为手写日历组件。

### 已知限制
- 提醒弹窗依赖 NowTree 正在运行（App 内 30 秒轮询），关闭程序后到期提醒不会触发，重新打开才会补弹。
- 首次运行会请求系统通知权限，需点击「允许」。

---

## 0.1.4（2026-07-19）

### 优化
- **图标替换为压缩包中的圆润像素树**：从 `temp/terraria_tree_v2_pack.zip` 提取 32×32 源图，最近邻放大生成 128×128、256×256（@2x）与 `icon.ico`。
- **优先级默认 1，去掉「无」选项**：编辑/整理弹窗中的优先级选择只保留 1-5 色块，默认 1，选中态用对应颜色边框/底色高亮，不再使用主题色。
- **DDL 过期警示**：时间要求设置后（今日/本周/本月/具体日期），若当前时间超过该 DDL 截止时间（如本周日 24:00），原时间标签变为 `⚠ 注意：未完成`。
- **Project 子步骤创建弹窗**：点击「加子步骤」打开完整弹窗，支持标题、备注、优先级、提醒、时间要求，与编辑弹窗字段一致。
- **Next 视图显示子事务来源**：来自 Project 子事务的项显示 `来源：xxx项目`；来自 Waiting/Someday 的项显示 `来源：Waiting` / `来源：Someday`。
- **提醒选择器自动关闭**：选择时间后调用 `blur()`，让原生选择器自动关闭。
- **具体日期选择器更简洁**：选择「具体日期」后仅显示所选日期和「清除」按钮；未选时不再显示「选择日期」占位文字；清除后类别复位为「无」。

### 修复
- **修复提醒日历图标偶发点不动**：改为真实 📅 按钮 + 用户手势内直接 `showPicker()`，避免透明覆盖层状态不稳的问题。
- **修复具体日期清除后再选无反应**：清除时同时把 deadline_type 复位为 none，使再次选择「具体日期」能触发 onChange。
- **精简输入标签**：标题、备注占位提示只保留「标题」「备注」二字，无括号及额外说明。

### 已知限制
- 提醒弹窗依赖 NowTree 正在运行（App 内 30 秒轮询），关闭程序后到期提醒不会触发，重新打开才会补弹。
- 首次运行会请求系统通知权限，需点击「允许」。

---

## 0.1.3（2026-07-19）

### 修复
- **时间要求「具体日期」不再出现日历图标**：选择具体日期后只显示所选日期与「清除」按钮，不常驻日历按钮；点击日期文本可再次打开选择器。
- **修复「具体日期」清除后再选无反应**：原清除只清日期、没动类别，`<select>` 值仍是「具体日期」，再选同一项不触发 `onChange`。现在清除时把类别复位为「无」，再次选「具体日期」即可正常弹出选择器。
- **修复提醒日历图标点击偶发无响应**：原实现用透明 `datetime-local` 叠在图标上靠"原生点击"，清除后元素状态不稳，需移开或等待才响应。改为真实 📅 按钮 + 在用户手势内调用 `showPicker()`，每次点击都稳定弹出。
- **输入标签精简**：标题、备注的提示从「标题重填」「备注 Ctrl+Enter 换行，Enter 保存」改为仅「标题」「备注」（键盘行为不变：标题 Enter 保存，备注 Ctrl/Shift+Enter 换行、Enter 保存）。

### 已知限制
- 提醒弹窗依赖 NowTree 正在运行（App 内 30 秒轮询），关闭程序后到期提醒不会触发，重新打开才会补弹。
- 首次运行会请求系统通知权限，需点击「允许」。

---

## 0.1.2（2026-07-19）

### 修复
- **修复整理转换后事务重复的 bug**：`loadActive` 已加载全部未删除事务（含 Inbox），`convertInbox` 不再重复追加，而是原地替换/追加，避免同一 `id` 在列表中出现两次。
- **修复完成勾选后"孪生事务"同步变完成的 bug**：由上述重复项导致，修复后勾选、取消、删除均按唯一 `id` 生效。
- **修复同标题事务勾选互相影响**：同一 ID 的重复渲染导致勾选状态看起来联动，随重复项修复一并解决。
- **修复时间要求下拉显示重复括号**：例如「本周（本周（7.13-7.19））」改为「本周（7.13-7.19）」，具体日期直接显示为 `2026-07-31`。
- **修复具体日期选择换行**：选择「具体日期」后，日期选择器、已选日期、清除按钮一行展示。
- **Inbox 整理弹窗增加提醒字段**：与编辑弹窗一致，可在整理阶段就设置提醒时间（后端 `convert_inbox` 同步支持）。
- **修复备注键盘方向**：此前实现反了（Ctrl+Enter 保存、Enter 换行），改为 Ctrl/Shift+Enter 换行、普通 Enter 保存。

---

## 0.1.1（2026-07-19）

### 优化
- **优先级只上色、不写数字**：去掉 `P1..P5` 文本，改为整行左侧色条 + 淡底色（5=红最急 → 1=蓝最低，默认无不上色）。
- **完成 = 与「编辑」并列的勾选框，且不消失**：每条事务（含 Project 子事务）勾选后加删除线 + 半透明虚化，保留在原处；再点取消恢复。Project 子事务与全局 Next 因同一条记录自动同步。
- **Wait / Someday 也支持「加入 Next」**：Waiting、Someday 列表项可切换到全局 Next。
- **编辑窗回车保存**：标题 Enter 保存；备注 Ctrl/Shift+Enter 换行、Enter 保存。
- **提醒到点桌面弹窗**：编辑弹窗增加「提醒」时间选择，依赖 App 运行（30 秒轮询）触发系统通知。
- **右侧内容区独立滚动**：左侧边栏固定，仅右侧内容滚动，所有页面统一。
- **重绘圆润像素树图标**：椭圆/圆形树冠，格子更精细。
- **版本号策略**：保持 0.1.x 开发期迭代，稳定后再升 1.0.0。

---

## 0.1.0（2026-07-19）

NowTree 第一阶段 MVP：个人 GTD 事务管理系统（React + TypeScript + Tauri/Rust + SQLite）。

### 功能
- **Inbox 快速收集**：输入标题/备注，一键丢入 Inbox，稍后整理。
- **整理转换**：Inbox 中的想法可转为 Next Action / Project / Waiting / Someday 四类正式事务，原地改写不重复建记录。
- **四类视图**：Next Action、Waiting、Someday 列表，Project 专用树状视图。
- **Project 树与子事务**：Project 下可拆分子事务，子事务可手动「加入 Next」进入全局 Next 列表。
- **统一编辑弹窗**：编辑标题、备注、类型、时间要求、优先级、提醒，支持软删除。
- **完成态**：勾选完成，事务保留在列表中，加删除线与虚化效果，不消失。
- **完成后快捷删除**：已完成事务显示「删除」按钮，二次确认后软删除归档。
- **优先级可视化**：1-5 优先级映射为整行左侧色条 + 淡底色。
- **时间要求**：无 / 今日 / 本周 / 本月 / 具体日期，选项带具体日期提示。
- **本地持久化**：SQLite 存储，Rust/Tauri 后端，数据关闭后重开仍在。
- **启动脚本**：提供 `run-dev.bat`（开发调试）与 `build-release.bat`（发布打包），自动配置非标准 MSVC/SDK 环境变量。

### 已知限制
- 需要本机安装 Rust、MSVC 构建工具、Windows SDK、WebView2 才能编译运行。
- 打包正式安装包（`.msi`/`.exe` 安装器）需额外安装 WiX 或 NSIS；默认仅输出可直接双击的 `NowTree.exe`。
