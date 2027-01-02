# NowTree 领域术语表

NowTree 是一个本地优先的个人 GTD 桌面应用：先无脑收集到 Inbox，再整理为可执行的事务，最后完成与回顾。

## 核心状态与视图

**status**:
事务的生命周期状态，取值为 `inbox`（未整理）、`active`（已整理待办）、`completed`（已完成），与 `category` 正交。
_Avoid_: state, stage

**category**:
已整理事务的 GTD 归属分类，取值为 `next_action`、`project`、`waiting`、`someday`（Inbox 阶段为 `null`），与 `status` 正交。
_Avoid_: type, kind, folder

**Inbox**:
无脑收集箱，存放尚未整理、无分类压力的想法（`status='inbox'`），不可直接勾选完成，必须先整理转化为其他类型的事务。
_Avoid_: 收件箱, 草稿箱

**Next Actions**:
当前可执行行动视图，展示 `next_action` 及勾选了 `show_in_next` 的项目子事务，并按早 / 午 / 晚 / 未分配四个时段组织，其中未分配是一等公民、可直接勾选完成。
_Avoid_: Today, 待办列表

**历史（History）**:
只读归档视图（已取代「回收站」），展示所有 `status='completed'` 的记录（包括刚完成尚未归档的记录）；历史页内不可编辑或取消完成，只能查看或物理删除。
_Avoid_: 回收站, Trash, 已完成列表

**回收站（已废弃）**:
旧版用于暂存软删除与待清理完成记录的混合抽屉，已在 1.1.11 被「物理删除 + 历史」彻底取代，不得在新功能中复用或恢复。

## 事务属性与关系

**time_slot**:
事务在 Next Actions 中的时段归属，取值为 `morning`（早）、`noon`（午）、`evening`（晚）或 `none`（未分配）。
_Avoid_: period, slot_type

**deadline_type / deadline_date**:
时间要求类型与锚点日期，其中 `deadline_date` 存锚点日期（`YYYY-MM-DD`），用于在跨天时将相对语义（如 `tomorrow`、`next_week`）翻转为当前语义（`today`、`week`）。
_Avoid_: due_date, expire_at

**parent_id**:
指向所属父 Project 事务 `id` 的外键，用于构成 Project → 子事务的树状结构（子事务本身存为 `category='next_action'`）。
_Avoid_: project_id, group_id

**show_in_next**:
控制隶属于 Project 的子事务是否在 Next Actions 视图中同步显示的布尔标记。
_Avoid_: pin_to_next, featured

**reminder_time / reminder_done**:
一次性桌面弹窗提醒的本地触发时间（`YYYY-MM-DDTHH:mm`）与是否已触发标记。
_Avoid_: alarm_at, notified

**order_index**:
同一视图或分组内的手动拖拽排序序号。
_Avoid_: sort_order, weight

**wait_auto_next**:
标记 `waiting` 事务是否在到期后已自动转入 Next Actions，防止每日扫描重复触发。
_Avoid_: auto_promoted

**deleted / deleted_at（已废弃）**:
旧版软删除标记与时间戳，已在 1.1.11 删除机制改为物理删除后废弃。

**archived_at**:
记录事务从工作视图中归档收起的时间戳；它只决定是否出现在工作视图，不影响历史记录与统计口径。

**repeat_rule**:
习惯 / 重复事务的周期规则，分为次数型（每周期任意 N 次）与日历型（固定星期几或每月几号）。
_Avoid_: recurrence, cron

**converted_at**:
事务从 Inbox 首次整理转化为可执行状态（`active`）的时间戳，用于衡量灵感转化耗时。

## 动作与统计度量

**归档（Archive）**:
将工作视图中已完成事务的 `archived_at` 设为当前时间以收起界面（原「一键清理」），归档记录永不删除。
_Avoid_: 一键清理, 清理已完成, 移入回收站

**跳过（Skip）**:
放弃本周期内的某一次习惯执行（次数型使本周期目标 −1，日历型跳过该次），不扣分、不写负记录。
_Avoid_: 漏做, 失败, miss

**推迟到明天（Defer to tomorrow）**:
在 **Next Actions** 中对未逾期的「今日」事务执行的一键改期动作：将 `deadline_type` 改为 `tomorrow`（锚点日写入明天）并把 `time_slot` 重置回 `none`，保留 `show_in_next`、`reminder_time` 与列表可见性。
_Avoid_: 跳过, 移出 Next, 延期归档

**收纳（Collapse）**:
Project 视图对已完成子事务执行的纯界面分组折叠：底层每条记录完整保留，仅在界面上收起为一行摘要并计入项目进度，不改变 **历史（History）** 或 **归档（Archive）** 状态。
_Avoid_: 归档, 合并已完成, 清理已完成

**达标**:
习惯在当前周期内的实际完成次数达到调整后（扣除跳过后）的目标次数，且实际完成至少 1 次（若跳过后目标降为 0 次则视为「轮空」）。

**连续达标（Streak）**:
习惯连续达标的周期数，只在某周期结束时「未达标」才清零中断；跳过或全周期轮空不断连续，但轮空周期不使连续数 +1。
_Avoid_: 打卡天数, 连续完成

**活跃天数**:
当月内至少有一条完成记录的**不同本地日期**数（去重计数，每天最多贡献 1 天）。
_Avoid_: 打卡天数, 在线天数

**cap**:
当月树高生长的日历进度上限，等于 `今天号数 / 本月天数`（月初保留最小可见高度以呈现嫩芽；回看往月时固定为 `1`，不受今天号数限制）。

**show（树高比例）**:
月度树的高度展示比例（取值 `0–1`），由当月活跃天数除以满树天数并受 `cap` 封顶决定；达到开花阈值（`0.65`）起进入开花结果阶段。
_Avoid_: 进度条百分比

**林子（Forest）**:
按自然月（`YYYY-MM`）从历史完成记录实时派生的往月与当月缩略树集合视图；它只是一种只读回看视图，不是对事务或树的「归档」操作（**归档**专指事务的 `archived_at` 动作）。
_Avoid_: 归档林子, 树归档

**氛围层（Ambient Layer）**:
当今天且处于**当前时钟时段**（按 `slotBounds` 分界线）内至少完成 1 条事务（普通事务或习惯均可）时，在侧栏当月树旁点亮的轻量场景元素（1.7.0 修订：早间初日+浅蓝圆点晨露 / 午间暖日+极简薄云 / 晚间与休息弯月+暖金萤火；详见 ADR-0003）；未做时仅隐藏，不扣减树体、不写负状态，也不推进树高/叶密/花果。往月林子不显示氛围层。
_Avoid_: 习惯进度条, 惩罚状态

**满树天数 / 满叶件数（FULLD / FULLI）**:
将当月活跃天数与完成件数分别归一化到 `0–1` 的两个可调基准参数（1.5.0 按实测数据初定 `FULLD = 24`、`FULLI = 100`）。

## 规划与生态扩展

**Dates**:
侧栏统一的时间维度一级入口，以分页方式聚合 **倒数日（Countdown）** 与 **硬时间日历（Calendar）**，避免与 `Waiting for` 语义混杂或使侧栏项数膨胀。
_Avoid_: 日程表, 日历抽屉

**倒数日（Countdown）**:
独立于 GTD 事务表的重要日期实体（如生日、考试、纪念日），支持倒数与正数计日、公历重复与提前提醒；它不经过 **Inbox**，不进入 **历史（History）**，也不参与月度树或活跃天数统计。
_Avoid_: 纪念日任务, 日历事务

**硬时间日历（Calendar）**:
位于 **Dates** 内的未来与当月规划视图，遵循 GTD「硬时间景观」原则：只投影具备明确锚点日期的事务（及可选叠加 **倒数日（Countdown）** 与日历型习惯），不强迫无具体日期的 **Next Actions** 落入日历。
_Avoid_: 待办热力图, 完成日历

**Notes**:
基于本地普通 Markdown 文件夹的仿幕布大纲视图，文档以标准无序缩进列表直接落盘、无条数限制且与 GTD 事务库解耦；未来可独立抽离为 **TreeS** 生态中的第二款应用。
_Avoid_: 云文档, 富文本笔记本

**Vault**:
用户在本地磁盘指定（或默认生成）的普通文件夹，作为 **Notes** 所有 Markdown 文档与子目录的唯一真实存储位置，确保任何第三方编辑器均可直接读写。
_Avoid_: 云空间, 笔记数据库

**TreeS**:
以「树」为统一命名灵感与视觉脉络的本地优先效率软件生态母品牌；**NowTree** 是生态起点，**Notes** 未来若独立拆分为第二款桌面应用，占位代号为 **FoldTree**（避开已存在的同名工具 `MarkTree`）。
_Avoid_: MarkTree, 全家桶云套件

**同步墓碑（Sync Tombstone）**:
仅在多端同步传输层存在的轻量删除信令（记录被删实体的全局标识与删除时间，不含业务正文、不提供恢复入口），用于在保持业务层物理删除语义与只读 **历史（History）** 不变的前提下，向离线端传播删除操作。
_Avoid_: 回收站, 软删除
