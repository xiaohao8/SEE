# 第二轮修复（裁判43分打回）
依据 docs/JUDGE_ACCEPTANCE.md 第5节6个P0。
## A线 public/styles.css+index.html
P0-2关系视图节点逃逸：父级position:relative+overflow:hidden，375px不溢出。P0-4静态兜底数字与真实数据一致或改加载中占位，禁止59与0/0并存、时间写死。P1对照表横向滚动、meta description/OG、删404引用。首屏大数字突出59/59巡检可达。
## B线 public/app.js
P0-1 renderOrbitMap缺失：实现或改用现有lib，boot连锁渲染全部恢复，首屏无报错无英文异常。P0-3 relations.json entries契约对齐，147边真实显示。P0-5纠错下拉有59选项可下载JSON。搜索筛选排序。变化报告真实diff数字。
## 验收
跑test、本地打开首屏/关系/对照/纠错截图存.screenshots/round2/，写docs/ROUND2_EVIDENCE.md记录结果。诚实口径不变。
