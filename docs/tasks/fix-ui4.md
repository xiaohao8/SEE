# UI 回退修复（裁判复验打回）
读 docs/JUDGE_UI3.md，只改 public/index.html、public/styles.css、public/app.js：
1. 去掉 #compare-panel 的 hidden 与 aria-hidden，桌面点对照能滚到面板，选2站出表；390宽有可用入口。
2. 眉题 59 WORKS 改 100，清 index 里 59 静态回退。
3. 第三格标签改回「已核实互链（尚未核验）」。
4. check-versions --fix 同步 ?v，npm test 全过，console 0，截图证据。
完成后停写汇报，不要部署。
