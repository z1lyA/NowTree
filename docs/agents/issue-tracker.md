# Issue 跟踪：本地 Markdown

本仓库的技能工作项与规格说明以 Markdown 文件形式存放在 `.scratch/` 下。
（注：版本路线图与当前施工计划记录在 `Materials/plans/*.md`，已发布版本的历史记录在 `CHANGELOG.md`。）

## 约定

- 每个功能一个目录：`.scratch/<feature-slug>/`
- 规格文档为 `.scratch/<feature-slug>/spec.md`
- 实施任务按「每个工作项一个文件」存放在 `.scratch/<feature-slug>/issues/<NN>-<slug>.md`，编号从 `01` 开始，不要合并成单个总表文件
- 流转状态记录在每个任务文件顶部附近的 `Status:` 行
- 讨论与补充记录追加到文件末尾的 `## Comments` 标题下

## 当技能要求「发布到 issue tracker（publish to the issue tracker）」时

在 `.scratch/<feature-slug>/` 下新建对应文件（若目录不存在则创建）。

## 当技能要求「读取对应工作项（fetch the relevant ticket）」时

读取所引用路径的文件；通常用户会直接给出文件路径或编号。
