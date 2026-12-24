# 立即整包重新部署（收尾）
public 已停写，UI 三项已清：对照面板可见可选2站、档案对比度17:1、首屏100/100/100/0/首访0。
1. 先跑 check-versions --fix、npm test 全过。
2. 整包重新部署 public 到现有站点 https://37ric3wm347dgeuvcxc.traesite.cn/ ，不要新建站点。
3. 部署后验证线上：对照面板可见、首屏数字、console 0、关系视图有边。
4. 写 docs/DEPLOY_SITE.md 记录结果。立刻开始，不要排队等其他任务。
