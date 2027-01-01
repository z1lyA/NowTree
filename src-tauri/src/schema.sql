CREATE TABLE IF NOT EXISTS transactions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  title           TEXT    NOT NULL,
  note            TEXT,
  category        TEXT,                       -- next_action|project|waiting|someday|NULL(Inbox)
  status          TEXT    NOT NULL DEFAULT 'inbox',   -- inbox|active|completed
  deadline_type   TEXT    NOT NULL DEFAULT 'none',   -- none|today|tomorrow|week|next_week|month|date
  deadline_date   TEXT,                        -- 仅 date 时填 YYYY-MM-DD
  priority        INTEGER,                     -- 1..5，可空
  created_time    TEXT    NOT NULL,           -- ISO 8601
  completed_time  TEXT,
  updated_time    TEXT,
  parent_id       INTEGER,                     -- -> transactions(id)
  show_in_next    INTEGER NOT NULL DEFAULT 0, -- 0/1
  deleted         INTEGER NOT NULL DEFAULT 0, -- 软删除
  order_index     INTEGER,
  reminder_time   TEXT,                        -- ISO 本地时间（datetime-local），到点弹窗
  reminder_done   INTEGER NOT NULL DEFAULT 0, -- 0/1，是否已弹过（避免重复）
  time_slot       TEXT NOT NULL DEFAULT 'none', -- none|morning|noon|evening（Next 三时段分配，0.1.16）
  sync_id         TEXT,                        -- 0.1.19：稳定全局唯一 ID（UUID），为将来多端同步铺路
  deleted_at      TEXT,                        -- 0.1.19：软删除时间戳（ISO8601），deleted=1 时记录何时删
  wait_auto_next   INTEGER NOT NULL DEFAULT 0,  -- 0/1，waiting 到期自动进 Next 后标记，避免每日扫描重复触发（1.0.2）
  archived_at      TEXT,                        -- 1.1.11：归档时间戳（ISO8601），非空表示已移出工作视图、仅留存于历史
  repeat_rule      TEXT,                        -- 1.3.0：习惯重复规则串（daily / weekly_count:N / ...）
  next_due_date    TEXT,                        -- 1.3.0：习惯下次应在 Next 出现的本地日期 YYYY-MM-DD
  repeat_skips     TEXT,                        -- 1.3.0：日历型习惯跳过记录（JSON 数组 YYYY-MM-DD）
  next_order_index INTEGER,                     -- 1.3.0：Next 视图独立排序序号（与 Project 子任务 order_index 隔离）
  converted_at     TEXT,                        -- 1.4.0：Inbox 转成正式事务的时间（ISO8601）；老数据与直接新建的为 NULL，不回填
  FOREIGN KEY (parent_id) REFERENCES transactions(id)
);

CREATE INDEX IF NOT EXISTS idx_tx_status         ON transactions(status);
CREATE INDEX IF NOT EXISTS idx_tx_category       ON transactions(category);
CREATE INDEX IF NOT EXISTS idx_tx_parent         ON transactions(parent_id);
CREATE INDEX IF NOT EXISTS idx_tx_status_cat     ON transactions(status, category);
CREATE INDEX IF NOT EXISTS idx_tx_deleted        ON transactions(deleted);
CREATE INDEX IF NOT EXISTS idx_tx_completed_time ON transactions(completed_time);
CREATE INDEX IF NOT EXISTS idx_tx_archived_at    ON transactions(archived_at);

-- 1.8.0：Dates -> Countdowns 独立实体表（与 GTD transactions 彻底正交，不参与 Inbox / History / 树生长统计）
CREATE TABLE IF NOT EXISTS countdowns (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  sync_id            TEXT,                                      -- 稳定全局唯一 ID（UUID），预留多端同步
  title              TEXT    NOT NULL,
  note               TEXT,
  target_date        TEXT    NOT NULL,                          -- 公历日期 YYYY-MM-DD
  mode               TEXT    NOT NULL DEFAULT 'countdown',      -- countdown|countup
  repeat_type        TEXT    NOT NULL DEFAULT 'none',           -- none|monthly|yearly
  category           TEXT    NOT NULL DEFAULT 'other',          -- 分类标签 id（默认 birthday|exam|anniversary|other，支持用户自定义）
  pinned             INTEGER NOT NULL DEFAULT 0,                -- 0/1
  order_index        INTEGER,                                   -- 同组手动拖拽排序序号
  remind_days_before INTEGER,                                   -- 02 预留：提前提醒天数（0/1/3/7，NULL 不提醒）
  remind_time        TEXT,                                      -- 02 预留：提醒本地时刻 HH:mm
  remind_last_key    TEXT,                                      -- 02 预留：已触发周期锚点键 YYYY-MM-DD
  created_time       TEXT    NOT NULL,                          -- ISO 8601
  updated_time       TEXT                                       -- ISO 8601
);

CREATE INDEX IF NOT EXISTS idx_countdowns_pinned_order ON countdowns(pinned DESC, order_index ASC, id ASC);
