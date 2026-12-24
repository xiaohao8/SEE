# JUDGE_UI3 · 本地构建三项 UI 只读复验

复验时间：2026-12-24 19:07–19:17（Asia/Shanghai）
复验对象：本地构建 `public/`，服务 `http://127.0.0.1:8124/`
快照：`index.html` 17,740B @18:58:57 · `app.js` 120,929B @18:58:03 · `styles.css` 111,360B @19:02:33 · `motion.js` 33,870B @17:57:43 · `styles-immersive.css` 29,850B @17:57:17
方式：Edge headless + CDP（真实布局、真实点击、真实滚动），只读；**未修改任何源码或 `public/` 文件**，本报告与 `.screenshots/ui3-*.png` 为新增产物。

## 一句话结论

**三项里 1 项未通过：对照面板被 `hidden` 整块藏掉，桌面和手机都没有可用入口。** 档案对比度 17.0:1 达标；首屏 0 / 100 / 0 数字全对，但第三格文案是「可核实关系」，不是要求的「已核实互链（尚未核验）」——而线上同一位置恰恰写着正确文案，说明这是本地 18:58 那次改写造成的**文案回退**。

| # | 复验项 | 判定 | 关键证据 |
|---|---|---|---|
| ① | 对照入口可选 2 站出表 | **未通过（P0）** | `#compare-panel` 带 `hidden` + `aria-hidden="true"`，`display:none`，全站无解除逻辑；桌面「05 对照」点击后 `scrollY` 0→0；390 宽按钮 0×0 |
| ② | 观察舱档案对比度 ≥4.5 | **通过** | 档案字段 12px `rgb(245,245,247)` on `rgb(15,20,28)` = **17.0:1**（旧值 1.40:1） |
| ③ | 首屏 0 / 100 件公开作品 / 首访 0 | **数字通过，文案偏差** | 100 · 100/100 · 0 · 首访 0；lede 100 件；第三格标签「可核实关系」 |
| — | console 错误 / 4xx-5xx | **0 / 0** | 首页滚完全程 4,534px + 抽屉 + 手机端，`Runtime.exceptionThrown`、`console.error`、`Network ≥400` 均为空 |

## 静默窗口

任务要求「等 `public` 停写 5 分钟后再测」。第一轮窗口 18:49:43–18:54:43 本来干净，但随后：

- 18:58:03 `app.js` 改写（120,918 → 120,929B）
- 18:58:57 `index.html` 改写（17,759 → 17,740B）
- 19:02:33 `styles.css` 再次改写（→ 111,360B）

第一轮测试作废。**终窗 19:02:33 → 19:07:33 满 5 分钟无写入**，19:07:39 起开测；至 19:17:23 复查，五个文件 mtime 未再变化（静默 14 分 50 秒），本轮全部数据取自同一快照。

## ① 对照入口：未通过（P0）

**现象**：在页面上找不到「两站对照」这块内容，桌面滚到底也看不到；胶囊坞里的「05 对照」点了没反应。

**证据链**

1. 标记层：`public/index.html:81` 是
   `<section class="compare-panel panel" id="compare-panel" aria-labelledby="compare-title" hidden aria-hidden="true">`
   `[hidden]{display:none !important}`（`styles.css:148`）直接生效，计算样式 `display:none`，`getBoundingClientRect()` 全 0。
2. 脚本层：`app.js` 全文没有任何 `#compare-panel` 引用，也没有 `comparePanel.hidden = false` 之类的解除逻辑——面板一旦出生就是隐藏的，永远不会被打开。
3. 交互层：1440 宽下「05 对照」按钮可见（62×32，y≈846），点击后 `scrollY 0→0`、`location.hash` 不变、面板仍 `display:none`。它绑定的目标就是这块被藏掉的 section，所以「静默失败」。
4. 手机层：390 宽下该按钮 `0×0`（胶囊坞整体不可见），面板同样 `display:none`，等于完全没有入口。
5. 样式层：`styles.css:2756–2758` 有
   `#compare-panel #compare-tools { display:block !important }`、`#compare-panel #compare-picker { display:grid !important }`，
   这是之前修「immersion 层藏掉工具条」的补丁，但**父级 `hidden` 没解除，给子元素加 `!important` 没有意义**。

**内部逻辑其实是好的**（所以这不是「没做」，是「被藏了」）：

- `#compare-picker` 内有 100 个复选（`input[data-compare-id]`）；
- 程序化点选 NO.00（topicId 616505）与 NO.42（617107）→ `#compare-count` 显示「已选 2 / 2 站」；
- 表格 **10 行 = 1 行表头 + 9 个维度**：解决的问题 / 面向对象 / 交互形态 / 使用门槛 / 技术与部署 / 功能边界 / 收录状态 / 可达性巡检 / 原始证据；
- 在测试页面临时 `panel.hidden = false` 后，面板排版正常、表可读（见 `ui3-compare-forced.png`，**该图仅用于证明「内容本身可用」，不代表站点实际状态**）；
- 第三站被拒：上限 2 站生效。

**修复方向（本轮不改代码）**：删掉 `index.html:81` 的 `hidden` 与 `aria-hidden="true"`，或在 `renderCompare()` 里显式 `panel.hidden = false`；同时给 390 宽一个入口（胶囊坞在窄屏整体 0×0，需单独确认是否要恢复）。

## ② 档案对比度：通过（17.0:1）

打开方式：`?route=617107` → 点 42 号节点 → 观察舱 → 点票面翻到背面。

- 档案字段（`#ticket-problem`、`#ticket-audience`、`#ticket-interaction`、`#ticket-barrier`、`#ticket-technology`、`#ticket-boundary`、`#ticket-check` 等）：12px，`rgb(245,245,247)`；
- 抽屉底 `rgba(15,20,28,.96)` 叠在页面 `rgb(10,14,20)` 上 → 实际底色 `rgb(15,20,28)`；
- 对比度 **17.0:1**，远超 4.5:1；截图 `ui3-drawer-back-final.png` 目视清晰，字段可逐行读。
- 旧值 `#24323a`（1.40:1）已不存在；`styles.css:1391`（`.archive-list strong`）与 `1386`（`.ticket-back h3`）为当前生效规则，`#ticket-problem` 实测 `color: rgb(245,245,247)`、`font-size: 12px`。
- 反面正文 `p`（`rgb(208,215,224)`）12.7:1，同样达标。

**残留小项**（不影响本项判定）：「这些作品的公开文本有相近用词。」这类辅助说明是 `rgba(245,245,247,.38)`，合成后约 **3.4:1**，12px 正文标准下偏低；它不是档案字段，属提示性文字。若要一并抠干净，把 alpha 提到 ≥0.55。

## ③ 首屏：数字通过，第三格文案偏差

实测（1440×900）：

| 位置 | 实测 | 要求 | 判定 |
|---|---|---|---|
| 公开作品 | `100` | 100 | ✅ |
| 公开链接 | `100 / 100` | — | ✅ |
| 互链 | `0` | 0 | ✅ 数字 |
| 互链标签 | **「可核实关系」** | 「已核实互链（尚未核验）」 | ⚠️ 文案不符 |
| 首访看见 | `0` | 0 | ✅ |
| lede | 「这里先让 **100** 件公开作品出现…」 | 100 件 | ✅ |

- `index.html:52`：`<strong id="hero-connected">0</strong><span>可核实关系</span>`；
- 同屏 `#snapshot-status` 写的是「100 站公开快照 · connected 0（尚未核验）」，**口径信息在，只是第三格标签没按要求的措辞写**；
- 对照线上（18:33 版本）同一位置是「已核实互链（尚未核验）」——本地 18:58 的 index 改写把这句话退回了更早的说法。

**同时发现一处 P0 级数据冲突**：地图区块眉题仍是 `THE ISLANDS / 59 WORKS / INDEXED`（`index.html:67` 硬编码），而同屏上方写着 100 件、地图里也是 100 个节点。`index.html` 里还留有 6 处 `59` 静态回退（`:42` lede、`:50` hero-total、`:51` hero-pages、`:67` 眉题、`:77` discovery-count、`:156` blindbox-progress）；运行时 JS 覆盖了其中 5 处（实测 `100`、`100/100`、`公开作品 · 近期发现 · 100 条`、`本轮 0 / 100`），**只有眉题没人覆盖，59 直接露在页面上**。

## 额外回归（本轮新发现，均只读）

1. **本地比线上更差**：线上 `https://37ric3wm347dgeuvcxc.traesite.cn/` 当前返回 17,759B 的 index，`#compare-panel` **没有** `hidden`（`display:block`），第三格文案正是「已核实互链（尚未核验）」，眉题是 `100 WORKS`，console 0、404 0；本地 18:58 的 17,740B 反而把这三处都改坏了。也就是说 18:33 那个版本是对的，18:58 的改写是回退。
2. **版本哈希失真**：`node scripts/check-versions.mjs` 失败——`styles.css` 当前 `?v=60f430d2` 应为 `163b4884`，`app.js` 当前 `?v=01beeb03` 应为 `db3b072a`。线上 index 里也是这两个旧串，所以「同一串哈希」并不代表「同一份内容」，缓存检测形同虚设。
3. **测试门禁**：`npm test` **291 / 292**，唯一失败 `not ok 180 - index.html 受 check-versions 管理的 ?v= 均为内容哈希`；`node scripts/validate.mjs` 通过（100 站 / indexed 100 / connected 0 / 降级 否）。
4. **独立包落后**：`dist/see-standalone.html` 975,255B @18:48:33，早于 `public` 19:02 的样式改动，单文件分发版不含本轮样式。
5. **窄屏导航缺失**：390 宽下胶囊坞所有项 `0×0`，「05 对照」不可点，页面上也没有替代入口。
6. **窄屏首屏统计被裁**：390 宽时 `.hero-stats` 是 2 列 × 163px、`overflow:hidden`；`#hero-total` 用 54.6px 大字（宽 102px），「公开作品」标签 69px 从 x=168 起排、右溢出单元格 42px，被容器裁掉，屏幕上只剩「公开作…」「可核…」（`ui3-m-hero-final.png`）。数字能看见，说明文字看不见；建议窄屏把标签换行到数字下方或缩字号。
7. **抽屉空字段**：42 号站没有「官方赛道」，但 `.archive-list` 里该行标签仍渲染（`#ticket-track-official` 为空字符串），视觉上是一行空值；建议空值整行不渲染，与对照表的「缺字段整行不出现」保持一致。

## 放行意见

三项里 ① 是硬阻断：功能完整、数据正确、样式也在，纯粹被一个 `hidden` 属性关掉了。按优先级：

1. 去掉 `#compare-panel` 的 `hidden` / `aria-hidden`（或 `renderCompare` 里解除），确认桌面「05 对照」点击后能滚到面板；
2. 眉题 `59 WORKS` 改 100（并清掉 `index.html` 里其余 `59` 静态回退，防止下次再露）；
3. 第三格标签改回「已核实互链（尚未核验）」；
4. `check-versions --fix` 重建 `?v`，重新导 `dist/see-standalone.html`；
5. 窄屏补对照入口（或明确「手机上不做对照」并在导航里去掉该项，别留一个点不动的按钮）。

第 1 项修完就值得再跑一遍这三项；②可判过，③数字已对、只差一句标签文案。

## 证据文件

- `.screenshots/ui3-hero.png` — 首屏 100 / 100/100 / 0 / 首访 0，眉题 59 WORKS，第三格「可核实关系」
- `.screenshots/ui3-nav-compare-click.png` — 点「05 对照」后仍停在首屏（`scrollY` 未变）
- `.screenshots/ui3-compare-forced.png` — 测试页临时解除 `hidden` 后的完整面板与 9 维表（诊断用，非站点实际状态）
- `.screenshots/ui3-drawer-back-final.png` — 42 号站观察舱背面，档案 17.0:1 可读
- `.screenshots/ui3-m-hero-final.png` — 390 宽首屏：无横向滚动，但统计卡标签被裁切、胶囊坞不可见
- `.screenshots/ui3-online-compare.png` — 线上同屏（面板可见、100 WORKS、「已核实互链（尚未核验）」正确文案）对照