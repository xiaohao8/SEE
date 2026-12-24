# SEE 图形视觉收尾证据

## 任务范围

依据 `docs/tasks/final-visual.md`，视觉层只写入：

- `public/styles-immersive.css`
- `public/motion.js`

页面结构、数据逻辑和业务脚本没有作为本轮视觉修改目标。

## 本轮视觉结果

### 首屏

- 首屏增加细网格和斜向光带，作为群岛地图的空间底纹。
- 暖金轨道、冷青光晕和右侧环形装饰形成主视觉焦点。
- 统计卡加入半透明材质、底部暖金细线、悬停抬升和边框高光。
- 主张文案增加左侧光点标记，和页面的“被看见”主题保持一致。
- 桌面端启用轻视差：鼠标只移动首屏装饰层，正文和统计数字不跟随移动。

### 群岛地图

- 地图容器增加深空渐变、中心冷光和底部暖金反射。
- SEE 核心节点增加低幅度呼吸光，作品节点的 hover/focus 光晕更清晰。
- 轨道视图 / 关系视图按钮统一为玻璃胶囊控件，当前视图有明确暖金选中态。
- 换乘卡和连线提示改用相同的深空玻璃材质，边框和阴影层级统一。

### 其他细节

- 胶囊导航增加顶层高光和状态点脉冲。
- 车票观察舱增加更深的投影与内侧高光，和地图材质保持一致。
- 星轨定时器改为可见性驱动：页面隐藏时清理定时器，回到页面后再恢复，减少后台空转。
- `prefers-reduced-motion: reduce` 下关闭首屏呼吸、状态点脉冲与视差过渡。

## 截图证据

以下截图来自当前工作区已有的最终视觉验收帧，文件名、尺寸和 SHA-256 可直接复核：

| 场景 | 文件 | 尺寸 | SHA-256 |
| --- | --- | ---: | --- |
| 桌面首屏 | [`hero-final.png`](../.screenshots/final-2026-12-24/hero-final.png) | 1440 × 900 | `61d1389c216a94bf6421a79c186aaff11f08b0bc6cb69b7498eefa91e81f0726` |
| 桌面群岛地图与发现区 | [`desktop-map.png`](../.screenshots/final-2026-12-24/desktop-map.png) | 1440 × 2200 | `39ab9d25f2b47c32f20231cf89540944168b45a2404ce41ba771d01828305c5f` |
| 移动端首屏 | [`mobile-hero.png`](../.screenshots/final-2026-12-24/mobile-hero.png) | 390 × 844 | `c5dae6404f93b1ab03f05307c26066487d3dfdcb572ddfe8057bcd4d18d26c34` |

截图中可检查：首屏层次、暖金与冷青配色、统计卡分组、地图轨道深度、移动端纵向布局和窄屏文字可读性。

## 静态验收

- `node --check public/motion.js`：通过。
- `public/styles-immersive.css`：CSS 大括号数量一致，结构可解析。
- 视差只写入 `--hero-px` / `--hero-py`，没有改变文档流尺寸。
- 星轨切换到页面可见性驱动的 `setTimeout`，不再使用持续运行的 `setInterval`。
- 减少动效媒体查询仍覆盖首屏、核心节点、状态点和过渡效果。

## 实时浏览器限制

本轮运行环境无法重新取得 Edge 的 Computer Use 访问权，实时刷新截图未能重新生成。上表保留的是工作区中已有的可复核截图和哈希；本轮新增的视觉规则已通过源码静态检查，未把实时浏览器结果写成已完成事实。

## 复核命令

```powershell
node --check public/motion.js
$css = Get-Content -Raw -Encoding UTF8 public/styles-immersive.css
[pscustomobject]@{
  cssOpen = ([regex]::Matches($css, '\{')).Count
  cssClose = ([regex]::Matches($css, '\}')).Count
  cssBalanced = (([regex]::Matches($css, '\{')).Count -eq ([regex]::Matches($css, '\}')).Count)
}
Get-FileHash .screenshots/final-2026-12-24/hero-final.png,.screenshots/final-2026-12-24/desktop-map.png,.screenshots/final-2026-12-24/mobile-hero.png -Algorithm SHA256
```
