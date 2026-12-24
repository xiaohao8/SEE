# SEE 快照完整性说明

本文说明评委如何核对页面数据在冻结后没有被篡改。

## 1. 快照是什么

执行：

```powershell
node scripts/snapshot-freeze.mjs
```

脚本会在 `dist/snapshots/` 下创建一个带 UTC 时间戳的只读约定目录：

```text
dist/snapshots/snapshot-YYYYMMDD-HHmm/
├── config/site.json
├── public/data/*.json
├── SNAPSHOT.json
└── SHA256SUMS
```

快照当前采用目录包格式，不依赖 zip 库或第三方依赖。目录名带时间戳；如果同名目录已经存在，脚本拒绝覆盖并返回非 0。这样一次已经冻结的快照不会被下一次运行静默替换。

快照包含配置文件和 `public/data/` 下所有 JSON 文件，包括站点快照、关系数据、变化报告、巡检历史、预览数据、纠错记录以及资料卡 JSON。脚本会在复制前检查每个 JSON 都是合法 JSON。

## 2. 评委怎么核对

进入具体快照目录后执行：

```powershell
node scripts/snapshot-freeze.mjs --verify dist/snapshots/snapshot-YYYYMMDD-HHmm
```

核验脚本会：

1. 读取 `SHA256SUMS`；
2. 对清单中的每个文件重新计算 SHA-256；
3. 检查文件是否缺失、内容是否变化；
4. 检查是否有未列入清单的额外文件；
5. 检查清单中的路径是否安全；
6. 任一项不通过时以非 0 退出并打印具体文件和期望/实际哈希。

通过时会输出：

```text
快照完整性通过：N 个文件 · .../dist/snapshots/snapshot-YYYYMMDD-HHmm
```

其中 `N` 包含源 JSON 文件和 `SNAPSHOT.json`，不把 `SHA256SUMS` 自己列入待校验文件。`SHA256SUMS` 是校验入口；如果清单本身被替换，评委需要使用可信来源重新取得该清单或比较快照目录的整体交付指纹。

## 3. `SNAPSHOT.json` 记录什么

`SNAPSHOT.json` 是机器可读的快照说明，记录：

- `generatedAt`：冻结时间，ISO 8601 UTC；
- `timestamp`：目录名使用的 `YYYYMMDD-HHmm` 时间戳；
- `sourceFiles`：纳入快照的源文件相对路径；
- `fileCount`：源文件数量；
- `totalBytes`：源文件总字节数；
- `checksumAlgorithm`：固定为 `SHA-256`；
- `immutablePolicy`：目标目录不覆盖，使用前先核对清单。

页面数据仍然是公开论坛信息的时间快照。SHA-256 能证明“拿到的文件和冻结时的文件是否一致”，不能证明外部论坛内容永远存在，也不能把公开页面字段自动升级为作者确认的事实。

## 4. 评委现场推荐流程

```powershell
# 1. 在项目根目录生成冻结快照
node scripts/snapshot-freeze.mjs

# 2. 记录命令输出中的 snapshotDir
# 3. 对该目录复核清单
node scripts/snapshot-freeze.mjs --verify <snapshotDir>

# 4. 打开页面或独立单文件，比较页面显示的快照时间和 SNAPSHOT.json.generatedAt
```

如果希望在复现测试时固定时间，可以传入：

```powershell
node scripts/snapshot-freeze.mjs --at 2026-12-24T10:40:00Z
```

注意：同一分钟的目录名只能成功创建一次；第二次运行会拒绝覆盖。需要重新冻结时，等待下一分钟或传入不同的 `--at` 时间。

## 5. 口径边界

- 快照完整性 ≠ 作品内容准确性。
- 文件未被篡改 ≠ 外部论坛页面永远可访问。
- `indexed` 仍然只是公开收录；收录不等于授权、推荐或背书。
- 文本相似关系仍然只是算法候选；相似不等于合作。
- 原帖巡检成功只说明当时可达；可达不等于标题、摘要或功能描述已经独立核实。
