use serde::{Deserialize, Serialize};

// Rust 侧 Transaction 结构体，与前端 src/types/transaction.ts 字段一一对应
// 数据库列顺序固定，commands.rs 的 row_to_tx 依赖该顺序
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Transaction {
    pub id: i64,
    pub title: String,
    pub note: Option<String>,
    pub category: Option<String>,
    pub status: String,
    pub deadline_type: String,
    pub deadline_date: Option<String>,
    pub priority: Option<i64>,
    pub created_time: String,
    pub completed_time: Option<String>,
    pub updated_time: Option<String>,
    pub parent_id: Option<i64>,
    pub show_in_next: i64,
    pub deleted: i64,
    pub order_index: Option<i64>,
    pub reminder_time: Option<String>,
    pub reminder_done: i64,
    pub time_slot: String,
    pub sync_id: Option<String>,   // 0.1.19：稳定全局唯一 ID（UUID），为将来多端同步铺路
    pub deleted_at: Option<String>, // 0.1.19：软删除时间戳（ISO8601），deleted=1 时记录何时删
    pub wait_auto_next: i64, // 1.0.2：waiting 到期自动进 Next 后标记，避免重复触发
    pub archived_at: Option<String>, // 1.1.11：归档时间戳（ISO8601），非空则不出现在工作视图
    pub repeat_rule: Option<String>, // 1.3.0：习惯重复规则串
    pub next_due_date: Option<String>, // 1.3.0：习惯下次到期本地日期 YYYY-MM-DD
    pub repeat_skips: Option<String>, // 1.3.0：习惯跳过日期列表（JSON 数组）
    pub next_order_index: Option<i64>, // 1.3.0：Next 视图独立排序序号
    pub converted_at: Option<String>, // 1.4.0：从 Inbox 转成正式事务的时间（ISO8601）；老数据与直接新建的为 None
}

// 1.8.0：独立于 transactions 的倒数日实体，与前端 src/types/countdown.ts 字段一一对应
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Countdown {
    pub id: i64,
    pub sync_id: Option<String>,
    pub title: String,
    pub note: Option<String>,
    pub target_date: String,
    pub mode: String,
    pub repeat_type: String,
    pub category: String,
    pub pinned: i64,
    pub order_index: Option<i64>,
    pub remind_days_before: Option<i64>,
    pub remind_time: Option<String>,
    pub remind_last_key: Option<String>,
    pub created_time: String,
    pub updated_time: Option<String>,
}
