# 存储格式与兼容性

## Windows

| 来源 | 数据 | 备份 |
| --- | --- | --- |
| 安装版和解压版 | `%LOCALAPPDATA%\MySpaceCommunity\data` | `%LOCALAPPDATA%\MySpaceCommunity\backups` |
| 从源码启动 | `community-data/` | `community-backups/` |
| 自动化测试 | 项目内独立临时目录 | 同一测试的独立备份目录 |

正式空间为 `main.sqlite`，演示空间为 `demo.sqlite`。各有独立快照目录。安装版和解压版共用数据，移动程序文件不会迁移数据库。源码服务可用 `MYSPACE_COMMUNITY_DATA` 与 `MYSPACE_COMMUNITY_BACKUPS` 覆盖默认目录。SQLite 与快照均含明文资料，复制前请保护好文件。

`server/store.ts` 使用 SQLite WAL 和事务，校验元数据、空间名与修订号。当前 `PRAGMA user_version=2`。

- 版本 1 定义 `meta`（空间、修订、偏好、计时器等）、`records`（稳定 UUID、类型和 JSON 文档）及 `attachments`（关联记录的附件）。单个附件上限 25 MB。
- 版本 2 增加 `revisions` 保存单条记录的历史。打开旧通用库时先创建快照再迁移。支持恢复通用版第 1、2 版快照，拒绝更高版本和不同空间。
- 偏好必须带 `edition: "community"`。没有对应标识的数据库和快照不接受跨版本导入。首次启动正式空间无记录，演示空间填入虚构记录。导航显隐保存在 `prefs.nav`，隐藏模块不删除记录。

## Android

原生 `pocket.sqlite` 的数据库版本为 1。`docs(slot, part, bytes)` 按 128 KiB 分块保存 UTF-8 JSON。`slot=0` 为当前文档，`slot=1` 为最近一次检查点。`metadata.revision` 用于排除过时写入。整个文档上限 24 MiB，最多 30,000 条记录。手机不保存电脑附件，导出的 JSON 尚无手机端直接导回功能。

`src/mobile.ts` 校验手机文档的偏好、记录、计时器、同步基线及未同步记录 ID。配对与合并使用 `myspace-community-sync/1`，不同协议的二维码应在联网前拒绝。AI 服务密钥不在记录数据库或同步载荷中。

## 变更约定

以 `shared/model.ts` 为记录契约。引用使用稳定 ID，金额用整数分，日期按本地日历处理，未知日期留空，岗位资格默认待确认。更改数据格式时请同时更新两端校验、版本迁移、备份恢复测试及本文档。不要直接覆盖正在打开的数据库。
