# SEE 投稿材料收尾与提交包清单（PACK_FINAL）

> 任务来源：`docs/tasks/pack-final.md`（核三份指定文案数字统一 100/100/0、对照入口、体验地址与 GitHub；生成 dist 独立包与投稿包清单，列齐可提交项与缺项）。
> 本次核验与生成时间：**2026-12-24 19:52:47.004+08:00**（UTC+8）；补充线上与门禁复测完成于 2026-12-24 19:55:58.191+08:00。
> 体验地址：**https://37ric3wm347dgeuvcxc.traesite.cn/**（实测 HTTP 200）
> GitHub 仓库：**https://github.com/xiaohao8/SEE**（实测 HTTP 200）

## 结论速览（先看这段）

1. **三份指定文案口径已统一**：`docs/SUBMISSION_READY.md`、`docs/ONE_PAGER.md`、`docs/DEMO_SCRIPT_V2.md` 均已统一为 **100 件公开作品 / 巡检 100/100 / 已核实互链 0（100 / 100/100 / 0）**、对照**可选 2 站（第 3 站选不上）**、体验地址与 GitHub 裸仓库链接齐全；旧离线包体积（约 953 KiB）已全部替换为 **986,650 B（约 964 KiB）**。
2. **dist 独立包与投稿 ZIP 已重新生成并互相同步**：`dist/see-standalone.html`（986,650 B）由当前 `public/`（聚合哈希 `d1c7505a7ee9…`）构建；`submit/see-submission.zip`（7,392,092 B，15 个成员）内的 dist 与 `SUBMISSION_READY.md` 均与磁盘最新版逐字节一致。版本自检、数据契约、档案体检、`npm test`（**292/292**）与 Python ZIP 完整性校验全部通过。
3. **线上已与本地当前版本对齐（写入前复测）**：并行部署线已将线上 `index.html` 与 `app.js` 更新至与本地一致的哈希；本报告撰写前用真实浏览器复测线上首页，首屏 `100 / 100/100 / 0`、对照面板可见、勾选 1/2 → 2/2（5 行表）→ 拒选第 3 站，`console.error`、CDP `Log` 红错与页面异常**均为 0**（此前旧版线上的 2 条论坛 CORS Log 已消除）。
4. **现在还不能闭眼直接交 ZIP——有 3 项硬缺项**：
   - **ZIP 内嵌的 7 张截图仍是 59 站 / 3 站对照旧画面**（与 100/100/0、2 站口径正面冲突）；
   - **Session ID 与作者/联系方式占位未填**（必须本人填真实值，本任务不编造）；
   - **演示视频文件为 0 个**（全仓无 `.mp4/.mov/.webm` 等视频，如赛事要求 1–5 分钟演示视频需本人录制）。
   此外，ZIP 内部分非本次指定核对的辅助 `SUBMISSION_*.md` 仍有旧数字（801 KiB、276/276 测试、对照 13 行、「2–3 站对照」等），详见 §6。完整行动顺序见 §8。

---

## 0. 执行边界与本次文件变动

### 0.1 边界声明
- **未执行部署、未新建站点**：线上后续变化来自并行 `deploy-now` 任务线；本任务只读核验了线上页面与哈希。
- **未修改 `public/` 业务源码与数据**：`public/` 最新一次写入仍是 2026-12-24 19:45:09.911+08:00（并行 UI 线 `#compare-panel` 可见性修复），本任务全程未触碰 `public/`。
- **未重拍或篡改截图、未伪造 Session ID / 联系方式、未现场提交真实 GitHub issue**。
- 并行任务文件 `docs/DEPLOY_SITE.md`、`docs/JUDGE_FINAL2.md` 截至本报告生成时**尚未落盘**，不在本清单内冒充已完成项。

### 0.2 本次实际写入/更新的文件（共 7 个）

| 文件 | 操作 | 当前字节数 | 当前修改时间（UTC+8） | SHA-256 | 说明 |
|---|---|---:|---|---|---|
| `docs/SUBMISSION_READY.md` | 最小收尾修改 | 16,840 | 2026-12-24 19:50:54.983+08:00 | `aae38c8a971624d5b243ad5191bddcc82ebed6b31d70fa77a1d89c2d6d71ae8a` | 见 §1.2 逐组明细 |
| `docs/ONE_PAGER.md` | 最小收尾修改 | 6,006 | 2026-12-24 19:50:56.026+08:00 | `ac3249f46fda300f658e8ec90a577cb7adbef603470c80fc4fab9a47c559eb21` | 见 §1.2 逐组明细 |
| `docs/DEMO_SCRIPT_V2.md` | 最小收尾修改 | 8,644 | 2026-12-24 19:50:57.772+08:00 | `fe97e578d6093920b57fa60b3a67d5fe579df2b0890399d1a9df3e335797785e` | 见 §1.2 逐组明细 |
| `dist/see-standalone.html` | `npm run standalone` 重新生成 | 986,650 | 2026-12-24 19:49:04.989+08:00 | `b179969a77fef22c2c9b636fc03242399154c534d67444ac2478f273e0063d3d` | 独立离线单文件（§3） |
| `submit/see-submission.zip` | `npm run submission:pack` 重新生成 | 7,392,092 | 2026-12-24 19:51:06.671+08:00 | `b15e2b3a28f2f4a193503c11490c0729b067844bd44bdd3d20c3cc5fff9f18d9` | 投稿 ZIP（15 成员，§4） |
| `docs/PACK_MANIFEST.md` | `npm run submission:pack` 自动重生成 | 2,429 | 2026-12-24 19:51:06.680+08:00 | `cff91acdc358934aa7dc20b8fc08622226da271c4f2fe708d0610319bb5de6a7` | 官方脚本输出的 ZIP 成员清单 |
| `docs/PACK_FINAL.md` | 新建（本文件） | 本文件 | 生成于 2026-12-24 19:55:58.191+08:00 | 自引用不列哈希 | 投稿包总清单与可提交/缺项表 |

> 注：本次只改了上述 3 份文案的正文收尾，未动其他文档；全部改动逐组列于 §1.2（共 6 组，含 4 处新增行/段落与多处原位文本替换），无遗漏。

---

## 1. 三份指定文案核查结果

### 1.1 核查总表（当前磁盘最新文本实测）

| 核查维度 | `docs/SUBMISSION_READY.md` | `docs/ONE_PAGER.md` | `docs/DEMO_SCRIPT_V2.md` |
|---|---|---|---|
| 核心数字 100 / 100/100 / 0 | ✅ 首屏与口径段均为 100 件公开作品、巡检 100/100、已核实互链 0 | ✅ 文首口径声明与正文一致 | ✅ 首屏口播与演示步骤一致 |
| 对照入口与上限 | ✅ 写明「两站对照」可选 2 站、第 3 站不选中；「不讲 3 站对照」 | ✅ 写明标题「两站对照 · 选择 2 站」、上限 2 站 | ✅ 段 4 按 1/2 → 2/2 → 拒第 3 站走台 |
| 体验地址 | ✅ `https://37ric3wm347dgeuvcxc.traesite.cn/`（第 69 行等） | ✅ `https://37ric3wm347dgeuvcxc.traesite.cn/` | ✅ `https://37ric3wm347dgeuvcxc.traesite.cn/` |
| GitHub 裸仓库链接 | ✅ `https://github.com/xiaohao8/SEE`（第 70 行新增） | ✅ `https://github.com/xiaohao8/SEE`（第 23 行新增） | ✅ `https://github.com/xiaohao8/SEE`（第 7 行新增、第 49 行补充） |
| 离线包体积描述 | ✅ 986,650 B（约 964 KiB），第 65、71 行 | ✅ 986,650 B（约 964 KiB），第 36 行 | ✅ 986,650 B（约 964 KiB），第 6 行 |
| 旧体积「953」残留 | 0 处 | 0 处 | 0 处 |
| 盲盒操作可复现性 | ✅ 未写违规连点 | ✅ 未写违规连点 | ✅ 第 34 行已改为每次等摇盒落定（约 0.7 秒，建议间隔 ≥1 秒） |
| 仍保留的诚实占位 | 第 73 行 Session ID 占位（见缺项 P0-1） | 无身份占位 | 无身份占位 |

> 关于「3 站对照 / 三站对照」：三份文档中命中该词的句子全部是**红线提醒的否定句**（如「不讲 3 站对照」「不要讲『三站对照』」），用于提醒演讲者不要讲错，不是数字口径回退，故保留。

### 1.2 本次 6 组最小收尾明细

| # | 文件与当前行号 | 修改类型 | 修改前（问题） | 修改后（已落盘） |
|---:|---|---|---|---|
| 1 | `SUBMISSION_READY.md` 第 65 行 | 原位替换 | 离线包体积写旧值「约 953 KiB」，且正文描述容易让人以为页面有「离线快照」可见标签 | 改为 986,650 B（约 964 KiB）、「内联读取内置快照」，并写明 `file://` 实测首屏 100 / 100/100 / 0、盲盒与点岛抽屉可用 |
| 2 | `SUBMISSION_READY.md` 第 69–71 行（第 70 行新增，第 71 行更新） | 新增 1 行 + 原位替换 1 行 | 只有体验地址与旧体积（约 953 KiB），缺 GitHub 仓库裸链接 | 第 69 行保留体验地址；**第 70 行新增 GitHub 裸仓库地址**（注明 HTTP 200 及 `work.yml`/`update.yml` issue 模板）；第 71 行体积改为 986,650 B 并写明 `file://` 实测 |
| 3 | `ONE_PAGER.md` 第 23 行（新增）与第 36 行 | 新增 1 行 + 原位替换 1 行 | 缺 GitHub 裸仓库链接；离线体积为旧「约 953 KiB」且描述过时 | 第 23 行新增 GitHub 仓库链接与 HTTP 200 说明；第 36 行改为 986,650 B（约 964 KiB）及 `file://` 实测结论 |
| 4 | `DEMO_SCRIPT_V2.md` 第 6 行（原位替换）与第 7 行（新增） | 原位替换 + 新增 1 行 | 离线兜底写旧体积「约 953 KiB」；头部无 GitHub 仓库链接 | 第 6 行改为 986,650 B（约 964 KiB）；第 7 行新增 GitHub 裸仓库地址 |
| 5 | `DEMO_SCRIPT_V2.md` 第 34 行 | 原位替换 | 写「连点 3 次『开一盒』」——实测代码有 700ms 摇盒动画锁，快速连点会被吞点击 | 改为「点 3 次『开一盒』，每次等摇盒落定（约 0.7 秒）后再点下一次」，进度依次 `本轮 1 / 100` → `2 / 100` → `3 / 100`，并提示切勿快速连点 |
| 6 | `DEMO_SCRIPT_V2.md` 第 49 行 | 原位替换 | 反馈段只写「更新作品 / 联系维护者 ↗」链接指向 issue 模板，未给裸仓库地址 | 补出 GitHub 仓库裸链接 `https://github.com/xiaohao8/SEE`，并保留「审核入库流程待复验、不现场代提交 issue」的诚实口径 |

（上表 6 行即本次三份文案的全部收尾改动；修正后的准确行号可直接在当前文件中检索复核。）

---

## 2. 三端真实浏览器实测结果（本地 / 线上 / 离线 `file://`）

以下均为 Playwright（Chromium）真实交互结果，不使用页面源码推断；对照勾选采用每次实时解析的 locator（避免面板重绘后点击游离旧 DOM 造成假失败）。

| 测试项 | 本地当前 `public/`（静态服务） | 线上 `https://37ric3wm347dgeuvcxc.traesite.cn/`（本次写入前复测） | 新 dist 离线 `file://` |
|---|---|---|---|
| 首屏三数字（总数 / 巡检 / 已核实互链） | `100` / `100/100` / `0` | `100` / `100/100` / `0`（`#hero-total`/`#hero-pages`/`#hero-connected`） | `100` / `100/100` / `0` |
| 第三格标签口径 | 「已核实互链（尚未核验）」 | 「已核实互链（尚未核验）」 | 「已核实互链（尚未核验）」 |
| 对照面板可见性 | `#compare-panel.hidden === false`，可见 | `#compare-panel.hidden === false`，可见 | `#compare-panel.hidden === false`，可见 |
| 候选复选框数量 | 100 | 100 | 100 |
| 勾选第 1 站 | `已选 1 / 2 站` | `已选 1 / 2 站` | `已选 1 / 2 站` |
| 勾选第 2 站 | `已选 2 / 2 站`，表格 5 行（表头 + 4 个共有维度行） | `已选 2 / 2 站`，表格 5 行 | `已选 2 / 2 站`，表格 5 行 |
| 继续勾选第 3 站 | 被拒，仍 `已选 2 / 2 站`、checked=2 | 被拒，仍 `已选 2 / 2 站` | 被拒，仍 `已选 2 / 2 站` |
| 盲盒连续抽 3 次 | 正常推进 | 正常 | 间隔 1.2s 点击实测：`本轮 1 / 100 → 本轮 2 / 100 → 本轮 3 / 100` |
| 盲盒「重开一轮」 | 正常归零 | 正常 | `本轮 0 / 100` |
| 地图点星与抽屉 | 100 节点、点星开抽屉正常 | 正常 | `nodeCount = 100`、`drawerOpen = true` |
| GitHub 状态提示 | 在线索引状态正常 | 「已从 GitHub 发现 0 件作品」（诚实计数） | 「GitHub 索引暂不可用，继续显示最近作品」（离线诚实降级，不伪造） |
| `console.error` / CDP `Log` 红错 / 页面异常 | 0 / 0 / 0（`fix-console` 已生效） | **0 / 0 / 0**（复测前旧版曾有 2 条论坛 CORS Log，线上更新后已归零） | `pageErrors` 为空数组，网络失败 0 |

**线上哈希一致性（本次撰写前只读拉取）**：
- 线上 `index.html`：17,858 B，SHA-256 `c408c09833fbbb5bd878c36afcd23675d50c0189efc7b33515387e646003d1e3`，与本地 `public/index.html` 完全一致；不再含 `hidden` 的对照面板。
- 线上 `app.js`：122,449 B，SHA-256 `fa08c787b63829ab5c80e8e9cb332a8f62a347722a1ab2ecb136fc3400bde439`，与本地 `public/app.js` **完全一致**（`appMatch = true`）。

**代码级原因备注**：`public/app.js` 的 `drawBlindBox()` 设置 `state.blindboxDrawing = true` 并启动 **700ms** 定时器；动画未结束时再点击会被 `if (state.blindboxDrawing) return;` 静默忽略（早期测试中 `pack-file-test.json` 记录 500ms 间隔点击后仍显示 `本轮 0 / 100` 正是这个原因，改为 1.2s 间隔后 3 次全部成功，见 `pack-bb-final.json`）。因此演示与口播必须每次间隔 ≥1 秒。

---

## 3. dist 独立包详情

| 项目 | 值 |
|---|---|
| 生成命令 | `npm run standalone`（`scripts/build-standalone.mjs`），退出码 0 |
| 构建输入 `public/` | **128 个文件** / **4,558,535 B** / 聚合 SHA-256 `d1c7505a7ee9b1cc508e34beb92efdcffb301f937ee26b40cac042dc3eec9c36`（本报告生成前复算，自 dist 构建后 `public/` 未再变动） |
| 聚合算法 | 遍历文件按 POSIX 相对路径 JS 默认 `sort()`，拼 `"<sha256>  <相对路径>"`（两空格），`\n` 连接、末尾无换行后整体取 SHA-256 |
| 输出文件 | `dist/see-standalone.html` |
| 字节数 / 近似体积 | **986,650 B**（963.53 KiB，三份文案统一写作「约 964 KiB」，旧的 953 KiB 与 801 KiB 均非当前体积） |
| SHA-256 | `b179969a77fef22c2c9b636fc03242399154c534d67444ac2478f273e0063d3d` |
| 构建内嵌统计 | `stationCount: 100`、`linkOk: 100`、`connected: 0`、`candidateEdges: 246`、`inlineProfiles: 100`、`inlineFiles: 103` |
| 自检 `selfCheck` | `{ ok: true, maxBytes: 1500000, externalResources: [] }`（低于 1,500,000 B 上限，无外联资源引用） |
| 使用方式 | 双击或拖入 Chrome/Edge 即可离线打开（`file://` 无需本地服务器），适合离线评审与录屏兜底 |

---

## 4. 投稿包 ZIP 与 `PACK_MANIFEST.md`

### 4.1 包级指标与完整性校验

| 项目 | 值 |
|---|---|
| 生成命令 | `npm run submission:pack`（`scripts/submission-pack.mjs`），退出码 0 |
| ZIP 路径 | `submit/see-submission.zip` |
| ZIP 字节数 | **7,392,092 B**（约 7.05 MiB） |
| ZIP SHA-256 | `b15e2b3a28f2f4a193503c11490c0729b067844bd44bdd3d20c3cc5fff9f18d9` |
| 打包模式 | store（不压缩内容），成员路径按 `localeCompare` 排序 |
| 成员数 / 原始总字节数 | **15 个成员** / 7,390,032 B |
| 清单文件 | `docs/PACK_MANIFEST.md`（2,429 B，SHA-256 `cff91acdc358934aa7dc20b8fc08622226da271c4f2fe708d0610319bb5de6a7`，生成时间 2026-12-24 19:51:06.680+08:00） |
| Python `zipfile` 校验 | `testzip() = None`（CRC 全通过），15/15 成员解包 SHA-256 与当前磁盘同名文件比对 **`mismatch_vs_disk = []`** |
| 包内 dist 同步性 | 包内 `dist/see-standalone.html` 为 986,650 B，SHA `b179969a77fef22c…`，与磁盘最新 dist **完全一致** |
| 包内 `SUBMISSION_READY.md` 同步性 | 包内为 16,840 B，SHA `aae38c8a971624d5…`，与本次收尾后磁盘版 **完全一致** |

### 4.2 ZIP 内 15 个成员完整清单（与 `PACK_MANIFEST.md` 一致）

| # | 成员路径 | 字节数 | SHA-256 |
|---:|---|---:|---|
| 1 | `.screenshots/final/01-hero.png` | 1,538,170 | `83db422b121978c624dfc0596fdba11d7d7a2ca9ef58b1ccdb1fb3b9497a9725` |
| 2 | `.screenshots/final/02-orbit-map.png` | 1,481,302 | `2ace62561521bc1c9987a4f05761ac76ffd7b33399cfcf0f3cf5fd14ff6c3bf7` |
| 3 | `.screenshots/final/03-relation-view.png` | 1,650,312 | `9d328dcc9f80d0ffab6ac28a868144f2bfa6e8fd58934efc7843cab0ae0e4559` |
| 4 | `.screenshots/final/04-compare.png` | 227,075 | `4e280b453dccb18d664b1ba9cf9a5e85fd8b769d4929c394e113c8e4762bce9a` |
| 5 | `.screenshots/final/05-correction.png` | 447,213 | `c1ed1e947f1a058b01067668a3718621b611f2a365b2ba8b33d0c31d40302127` |
| 6 | `.screenshots/final/06-mobile-hero.png` | 546,102 | `437c8aa1257e02a155515f199fbdd5d8f6a22cd11c29ba3a8e4f6882da139cee` |
| 7 | `.screenshots/final/07-mobile-relation.png` | 449,329 | `b47adb539858aaf0880a872b7e2db0338ce7ac2043b020d7212c76f047bf9623` |
| 8 | `dist/see-standalone.html` | 986,650 | `b179969a77fef22c2c9b636fc03242399154c534d67444ac2478f273e0063d3d` |
| 9 | `docs/SUBMISSION_CHECKLIST.md` | 7,617 | `aae670c5a879029f5fd4d38592c762df3bf66f41238679b5445de9862b5adffe` |
| 10 | `docs/SUBMISSION_FINAL.md` | 2,884 | `cabe9e4d0eddf473247998a9fcc2a55b791240c232778ad714ecb76e92790c60` |
| 11 | `docs/SUBMISSION_FORM_COPY.md` | 3,574 | `d28652f784b6f0774a23cca2db0258e4045ccb39d2dc06f9dbcaa68c7b3ce452` |
| 12 | `docs/SUBMISSION_POST_V2.md` | 11,261 | `f27aabdb5286471c704e22b2a21566c850951b198a39c5681f9a974195fc0276` |
| 13 | `docs/SUBMISSION_POST.md` | 7,367 | `292362db3f2a81d49595063ba7222757347c694184758ce64d13b4af02575fbe` |
| 14 | `docs/SUBMISSION_READY.md` | 16,840 | `aae38c8a971624d5b243ad5191bddcc82ebed6b31d70fa77a1d89c2d6d71ae8a` |
| 15 | `docs/SUBMISSION_V2.md` | 14,336 | `f9ba3e0eaf37c6e36f7e62e1944e45cf86566aab41805aaeb9aef6e325ea7471` |

### 4.3 打包范围与内嵌截图的两个关键事实（务必知悉）

1. **打包收集范围是固定的**：`scripts/submission-pack.mjs` 只收集 `dist/see-standalone.html` + `docs/SUBMISSION_*.md` + `.screenshots/final/` 下的图片。
   因此 **`docs/ONE_PAGER.md`、`docs/DEMO_SCRIPT_V2.md`、`docs/PACK_MANIFEST.md`、本文件 `docs/PACK_FINAL.md` 都不在 ZIP 里**。这三份指定核对的材料中，只有 `SUBMISSION_READY.md` 被装进 ZIP；若提交平台只上传一个 ZIP，`ONE_PAGER.md` 和 `DEMO_SCRIPT_V2.md` 需要单独在正文粘贴或作为附件另行上传（或临时改名为 `SUBMISSION_*.md` 后重打包，但这会改动文件命名，本任务未擅自改名）。
2. **ZIP 内 7 张截图全是旧版画面（重大冲突）**：`.screenshots/final/01-hero.png` 至 `07-mobile-relation.png` 的修改时间全部为当天 **10:00:54–10:00:59**（早于此后的 100 站 UI 修复）。已用图像查看核实：
   - `01-hero.png`：左上角日期 `2026.12.23`，首屏大数字为 **`59 公开作品`**、**`59 / 59 巡检可达`**，底部英文 `THE ISLANDS / 59 WORKS / INDEXED`；
   - `04-compare.png`：标题「换乘对照票根」，显示 **`已选 2 / 3 站`**、**「符合筛选 59 / 59 站」**。
   这与当前文案和线上页面的 **100/100/0、对照 2 站** 直接矛盾。**当前 ZIP 只能视为「dist 与 READY 文案已同步、截图待换」的中间包，不可不处理截图就直接作为最终投稿包上传。**

---

## 5. 可提交项清单

### 5.1 立即可引用 / 可单独提交（无需等待重拍或补填）

| 可提交项 | 位置 / 地址 | 当前状态与证据 | 提交方式建议 |
|---|---|---|---|
| 线上体验链接 | https://37ric3wm347dgeuvcxc.traesite.cn/ | ✅ HTTP 200；`index.html` 与 `app.js` 与本地最新版同哈希；浏览器实测 100 / 100/100 / 0、2 站对照可用、0 红错 | 填入报名表「体验地址 / 作品链接」栏 |
| GitHub 代码仓库 | https://github.com/xiaohao8/SEE | ✅ 公开可访问（GET HTTP 200）；页面「提交作品到 GitHub ↗」「更新作品 / 联系维护者 ↗」指向该仓 issue 模板 | 填入报名表「代码仓库」栏及正文 |
| 离线独立单文件 | `dist/see-standalone.html` | ✅ 986,650 B，SHA `b179969a77fef22c…`；`file://` 实测可用；selfCheck 通过 | 单独作为离线运行包附件上传（或从 ZIP 内提取上传） |
| 投稿主说明（已收尾核对） | `docs/SUBMISSION_READY.md` | ✅ 16,840 B，SHA `aae38c8a971624d5…`；100/100/0、2 站、体验与 GitHub 链接均已核 | 粘贴正文前**先替换第 73 行 Session ID 占位** |
| 一页纸简介（已收尾核对） | `docs/ONE_PAGER.md` | ✅ 6,006 B，SHA `ac3249f46fda300f…`；100/100/0 与 GitHub 链接已核；**不在 ZIP 内** | 用于报名简介栏或作为单独附件提交 |
| 演示分镜与口播脚本（已收尾核对） | `docs/DEMO_SCRIPT_V2.md` | ✅ 8,644 B，SHA `fe97e578d6093920…`；盲盒连点坑已修正；**不在 ZIP 内** | 录屏时直接照此念稿操作；也可作文字版演示说明附上 |
| 打包清单（外部凭证） | `docs/PACK_MANIFEST.md` 与本文件 `docs/PACK_FINAL.md` | ✅ 记录当前 ZIP 成员哈希与本报告实测证据 | 供评审/团队复核包完整性，随包外部保留 |

### 5.2 处理后 / 补填后才能提交的项

| 可提交项 | 位置 | 当前状态 | 放行条件（对应 §6 编号） |
|---|---|---|---|
| 投稿 ZIP 整包 | `submit/see-submission.zip` | ⚠️ 结构与完整性合格，dist/READY 最新；但内嵌 7 张 59 站旧截图，且含未填 Session ID 的正文与部分旧数字辅助文档 | 完成 P0-1（或提交正文不走 ZIP 内未填版）、P0-3 重拍截图后重跑 `npm run submission:pack`；P1-1 辅助文案旧数字按策略处理 |
| 精简正文 `SUBMISSION_FINAL.md` / `SUBMISSION_V2.md` | ZIP 内 `docs/` 同名文件 | ⚠️ 无身份占位、可直接作备选正文底稿；但 `SUBMISSION_V2.md` 第 163 行截图清单仍写「2–3 站对照表」 | 正式引用前改掉「2–3 站」表述（若改文件需重跑 submission:pack）或仅外部参考 |
| 论坛长文 `SUBMISSION_POST_V2.md` / `SUBMISSION_POST.md` | ZIP 内 `docs/` 同名文件 | ⚠️ 正文框架可用，但各含 Session ID 占位及旧体积/旧测试数（见 §6 P1-1） | 本人填入真实 Session ID 并修正旧数字后再粘贴发布 |
| 表单速填 `SUBMISSION_FORM_COPY.md` | `docs/SUBMISSION_FORM_COPY.md` | ⚠️ 第 54–57 行有 4 处 `<待填>`，第 28 行测试数写 276/276（实测已 292/292） | 本人填写 4 个字段；测试数如对外引用改为 292/292 |

---

## 6. 缺项与风险项清单

### 6.1 P0 — 正式提交前必须处理的硬缺项

| 编号 | 缺项 | 实测铁证（文件与行号） | 责任方 / 处理办法 |
|---|---|---|---|
| **P0-1** | **Session ID 与作者身份/联系方式占位未填**（本任务按规则不编造） | ① `docs/SUBMISSION_READY.md:73`：`〈Session ID 占位：提交前填写 TRAE 工程 / 会话 ID〉`（第 104 行还有检查提示）；② `docs/SUBMISSION_FORM_COPY.md:54-57`：作者/昵称 `<待填>`、联系方式 `<待填>`、TRAE 主页/ID `<待填>`、Session ID `<待填>` 共 4 处；③ `docs/SUBMISSION_POST_V2.md:92`：`<在此填入 TRAE 工程 / 会话 ID>`；④ `docs/SUBMISSION_POST.md:76`：同款占位；⑤ 备用的 `docs/SUBMISSION.md:29-32` 另有 4 处 `【…】` 身份占位（不在 ZIP 内） | **本人**：以 TRAE 平台页面真实显示的工程/会话 ID 和真实昵称填写；不对外提交的辅助检查行（如 READY 第 104 行提示语）粘贴时可删去。**改完 ZIP 内任一文件后须重跑 `npm run submission:pack`** |
| **P0-2** | **演示视频完全缺失** | 全仓递归扫描 `.mp4 / .mov / .webm / .avi / .mkv` 结果为 **0 个文件**；`docs/SUBMISSION_POST_V2.md:119` 自记「演示视频（1–5 分钟）…未录制」；`docs/SUBMISSION_CHECKLIST.md:42`（#13）标记 ⛔。本次指定核对的三份文案均为纯文字分镜/讲稿，不等同于视频文件 | **本人**：若赛事规则要求 1–5 分钟演示视频，按已核好的 `docs/DEMO_SCRIPT_V2.md`（约 3 分钟流程）对线上地址录屏；盲盒每次点击间隔 ≥1 秒；讲 2 站对照、不讲 3 站；不夸大互链数（已核实互链 0） |
| **P0-3** | **投稿 ZIP 内 7 张截图是 59 站 / 3 站旧版画面** | `.screenshots/final/*.png` 7 张均为当天 10:00 旧文件；已亲见 `01-hero.png` 显示 `59 公开作品 / 59 / 59 巡检可达`、日期 `2026.12.23`，`04-compare.png` 显示 `已选 2 / 3 站` 与 `符合筛选 59 / 59 站`。另 `SUBMISSION_POST_V2.md:103` 的截图清单写「2 站对照 13 行」，而当前实测对照表只有 **5 行**（表头 + 4 个维度） | **本人或 UI 线**：在当前线上地址重拍首屏、轨道图、关系视图、两站对照（勾满 2 站、表 5 行）、纠错/反馈、移动端首屏、移动端关系共 7 张，覆盖 `.screenshots/final/`；同时把 `SUBMISSION_POST_V2.md:103` 的「13 行」改为当前真实行数（5 行）或「对照表完整可读」；**然后必须重跑 `npm run submission:pack` 并更新哈希记录** |

### 6.2 P1 — 强烈建议处理（ZIP 内辅助文案旧数字与表单操作）

**（a）ZIP 内非指定核对文档的旧数字残留扫描**（以下文件本次未越权修改；若正式提交 ZIP 会被评审逐份打开，建议先修再重打包；若只粘贴指定正文、不把 ZIP 内底稿当正文展示，则风险可控）：

| 文件:行号 | 残留内容 | 当前实测正确值 / 风险 |
|---|---|---|
| `docs/SUBMISSION_CHECKLIST.md:4,38` | 离线包 `801 KiB`、「自动切『离线快照』口径」 | 当前为 **986,650 B（约 964 KiB）**；离线实测可见正文无「离线快照」标签（GitHub 状态为「GitHub 索引暂不可用，继续显示最近作品」） |
| `docs/SUBMISSION_CHECKLIST.md:60` | 截图清单写「对照13行」 | 当前对照表实测 **5 行** |
| `docs/SUBMISSION_CHECKLIST.md:70,73` | `npm test` 写「69 项全通过（276/276）」 | 当前实测 **292/292 通过（fail 0）**；本清单定位为内部核对底稿，建议不外传 |
| `docs/SUBMISSION_FORM_COPY.md:28` | `npm test 本机 276/276 通过` | 当前为 **292/292 通过** |
| `docs/SUBMISSION_POST_V2.md:5,19,89,127` | 离线包写 `801 KiB`、「自动切『离线快照』口径」 | 体积与离线可见文案同上与实测不符 |
| `docs/SUBMISSION_POST_V2.md:18` | 表格写「276/276 全通过」 | 当前为 **292/292** |
| `docs/SUBMISSION_POST_V2.md:103` | 「2 站对照 13 行」 | 当前实测 5 行 |
| `docs/SUBMISSION_POST.md:27` | 「**2–3 站对照票根**」 | 当前入口上限严格为 **2 站**，与 3 份已核文案口径冲突 |
| `docs/SUBMISSION_V2.md:163` | 截图项写「**2–3 站对照表**两列完整可读」 | 同上，应改为「2 站对照」；第 25 行 `2026.12.23` 为作品索引页自身的静态日期字段，非本包错误 |
| `docs/SUBMISSION.md`（不在 ZIP 内） | `【姓名 / 社区昵称】` 等 4 处占位 | 若用 V1 版自我介绍需本人补全；正式版建议直接用已收尾的 `SUBMISSION_READY.md` |

**（b）报名表中必须由本人操作的项目**：
- **赛道与标签**：`config/site.json` 中 `seeTheme: "校园生活"`、`officialTrack: null`。数据主题明确是「校园生活」，但在 TRAE 报名表中选择赛道、勾选/填写标签（建议：作品索引、可回源、诚实快照、TRAE 校园生活）只能由本人在提交页完成（`SUBMISSION_CHECKLIST.md` #3、#4 ⚠️）。

### 6.3 P2 — 知晓即可（诚实边界与并行工程状态，不阻断提交）

1. **反馈闭环未做真实 issue 验证**：GitHub 仓库主页与 `work.yml`/`update.yml` issue 模板链接真实存在（HTTP 200），但本任务未现场创建真实测试 issue，「提交 issue → 维护者审核入库」链路仍属**待复验**；页面/文案中保持「审核入库流程待复验」的表述即可。
2. **诚实数据口径红线**：`candidateEdges = 246` 是 `tfidf-text-v1` 文本相似候选边（未人工核验），`connected = 0`（已核实互链 0）。任何口头或书面材料都不得把 246 条候选线讲成「已互链 / 已连接创作者」；首屏 100/100/0 中的 `0` 正是这个诚实数字。收录 ≠ 官方授权/推荐。
3. **离线包降级提示**：离线 `file://` 下因跨域/网络限制，GitHub 状态区显示「GitHub 索引暂不可用，继续显示最近作品」，这是诚实降级而非故障；断网时 Google Fonts 字体回退系统字体（`SUBMISSION_CHECKLIST.md` #24 已列为非阻断项）。
4. **历史文档中的旧哈希是时点快照**：`docs/DEPLOY_RECHECK.md`、`docs/DEPLOY_FINAL2.md` 及旧版部署记录里的 `public/` 聚合哈希（如 `91d4f3e3…`）对应此前时点；当前有效指纹以本报告 §3 的 `d1c7505a7ee9…` 与 §4 的 ZIP 哈希为准。重拍截图或改文档后，本报告内嵌哈希不会自动更新，以新生成的 `docs/PACK_MANIFEST.md` 为准。

---

## 7. 验证门禁汇总（本次收尾后实测）

| 门禁 | 命令 / 方式 | 结果 | 退出码 / 关键输出 |
|---|---|---|---|
| 静态资源版本号自检 | `node scripts/check-versions.mjs` | ✅ 通过 | exit 0：`styles.css / app.js 的 ?v= 与内容哈希一致` |
| 单元/契约测试套件 | `npm test` | ✅ 通过 | exit 0：**tests 292 / pass 292 / fail 0 / skipped 0**，duration_ms 7045.36 |
| 数据契约校验 | `npm run validate` | ✅ 通过 | `契约校验通过：100 站（indexed 100 / connected 0，降级 否）` |
| 档案字段体检 | `npm run profiles:audit` | ✅ 通过 | `体检：100 份档案，58 份有抽取字段，共 296 个字段…全部档案通过校验` |
| 独立包构建 | `npm run standalone` | ✅ 通过 | exit 0；986,650 B；`selfCheck.ok: true`、`externalResources: []` |
| 投稿包打包 | `npm run submission:pack` | ✅ 通过 | exit 0；15 成员；7,392,092 B |
| ZIP 完整性 | Python `zipfile.ZipFile.testzip()` + 逐成员 SHA 对磁盘 | ✅ 通过 | `testzip=None`、`mismatch_vs_disk=[]` |
| 线上可达与同源一致 | `fetch` 首页/`app.js` + Chromium 线上冒烟 | ✅ 通过 | 首页 HTTP 200，`app.js` 与本地 SHA 一致；线上实测 100/100/0、2 站对照、console 红错 0 |
| GitHub 仓库可达 | `fetch('https://github.com/xiaohao8/SEE')` | ✅ 通过 | HTTP 200 |
| `file://` 离线冒烟 | Chromium 直接打开 `dist/see-standalone.html` | ✅ 通过 | 首屏 100/100/0、2 站对照、盲盒 1→2→3/100 与归零、100 节点与抽屉正常、0 异常 |

> 注：本次按任务要求未重跑 `--fix` 写入版本号（因为版本自检直接 exit 0，无需修复），未改动 `public/`，因此无暗色模式/Sass 相关变更；以上门禁覆盖本仓库静态站构建与投稿包链路。

---

## 8. 提交前最小操作顺序（给本人的执行卡）

1. **补真实身份与 Session ID**：把 `SUBMISSION_READY.md:73`（以及你打算粘贴的 `SUBMISSION_POST_V2.md:92` 或 `SUBMISSION_FORM_COPY.md:54-57`）里的占位换成 TRAE 页面真实 Session ID 和本人昵称/联系方式。
2. **统一 ZIP 内对外文案残留**：若 ZIP 整包要交，把 §6.2（a）表中的 `801 KiB`（→ `986,650 B（约 964 KiB）`）、`276/276` 或 `69 项`（→ `292/292`）、`13 行`（→ `5 行` 或不写死行数）、`2–3 站`（→ `2 站`）、`SUBMISSION_POST.md:27` 的「2–3 站对照票根」改掉；或者明确只提交/粘贴 §5.1 的指定材料，不把 `SUBMISSION_CHECKLIST.md` 这类内部核对底稿作为正式作品材料上传。
3. **重拍 7 张截图**：打开当前线上 `https://37ric3wm347dgeuvcxc.traesite.cn/`，按 `.screenshots/final/01-hero.png`–`07-mobile-relation.png` 原文件名重拍并覆盖（首屏确认 100 / 100/100 / 0；对照勾满 2 站显示 `已选 2 / 2 站`）。拍后目视抽查一张首屏，确认不再是 59。
4. **录 1–5 分钟演示视频**：按 `docs/DEMO_SCRIPT_V2.md` 录屏（盲盒间隔 ≥1 秒），导出 `.mp4` 保存好并填入报名表视频上传项。
5. **重新冻结 dist 与投稿包**：在仓库根目录依次执行：
   ```bash
   node scripts/check-versions.mjs
   npm test
   npm run standalone
   npm run submission:pack
   ```
   跑完后打开新的 `docs/PACK_MANIFEST.md` 核对 ZIP 新字节数与 SHA-256（若第 3 步只换截图，dist 字节数应保持 986,650 B；只要改了 `public/` 或 `SUBMISSION_*.md`，dist/ZIP 哈希都会变）。
6. **在 TRAE 提交页填报**：作品名「SEE · 公开作品群岛」，赛道选「校园生活」，粘贴已填好 Session ID 的正文，填入体验地址与 GitHub 链接，上传**新重打包的** `submit/see-submission.zip`、离线单文件（如需）与演示视频，最后预览一遍确认无 `<待填>` / `〈Session ID` 字样再点提交。
