# ROUND4 CODEARTS

## app.js 接线点

- 在 `renderRelationMap`（app.js:489）用 `layout.nodes`/`layout.edges` 调 `tabTopicIds(nodes, edges)` 设置节点 `tabindex`（首项 0、其余 -1），并把 keydown、pointerenter、容器空白 click 规约为 `{key, topicId}` 后分别调 `handleKeyDown`、`adjacentEdgeIds`、`clearHighlight`。
- `handleKeyDown` 的 `openStation` 注入 `(topicId) => selectStation(topicId)`；按返回的 `nextTopicId` 移动焦点、按 `edgeIds` 切换 `.lit`，按 `clearHighlight()` 的返回值清空 `.is-focusing`/`.is-nbr`。
- 本轮未改 `app.js`，接线由用户完成。