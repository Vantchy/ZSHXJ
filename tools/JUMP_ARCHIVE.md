# 跳跃功能暂时封存

游戏房间与四角色预览统一由 `public/motion-features.js` 中的
`JUMP_ENABLED=false` 关闭跳跃入口。全部五位角色均受控。

保留 `hai-jump-rig.js`、`hai-moving-jump.js`、骨架跳跃接口、动作素材及测试。
以后恢复时将开关改成 `true`，同步到实际服务目录后刷新。
侧身待机仍使用原有跳跃模块中的 idle 渲染接口，不应删除该模块。
