# v0.2.1 — 修复与真实验证

本版本修复真实账号验证中发现的歌单曲目移动问题，仍为开发者预览。

## 修复

- `movePlaylistTrack` 改用 `/api/playlist/manipulate/tracks` 的 `op=update`。此前调用 `/api/playlist/order/update` 只适用于歌单排序，曲目顺序不会变化。

## 真实验证

- 旧版 YesPlayMusic 登录态恢复、重启保留、喜欢/收藏/关注可回滚切换、歌单完整写流程和三次听歌上报均通过。
- 九档请求返回 6 种不同实际档位，6 个唯一报价完整下载并校验字节数与 SHA-256。
- 账号不是 SVIP，`jymaster`/`dolby`/`sky` 正确降级到 `jyeffect`；未宣称 SVIP 三档真实音频已验证。

脱敏证据见 `docs/LIVE-VERIFICATION.md`。
