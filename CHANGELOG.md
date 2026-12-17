# Changelog

本项目的显著变更记录在此文件。格式参考 Keep a Changelog，版本遵循语义化版本。

## [Unreleased]

## [0.3.0] - 2026-12-17

### Added

- 独立 companion 本地服务：命名管道/Unix socket、回环 HTTP 随机令牌、只渲染脱敏 ViewModel。
- companion 页面与白名单 intent：授权播控关闭时禁用，seek/replaceQueue 参数校验，严格 CSP。
- 插件侧 IPC 网关：按行分帧、重连、重复/过期拒绝、把授权 intent 映射到 `player.applyCommand`。
- `companion-entry.js` 与 `scripts/build-companion-variant.mjs`：显式 `permissions.ipc` 的独立变体，不污染生产清单。

### Verified

- 83 项 Node 测试通过，含 IPC gateway、重连、本地 HTTP/pipe 端到端与授权网关测试。
- 真实 QuickJS 宿主成功加载 companion-enabled 变体，确认独立 id、显式 IPC 权限与基础导出。
- 尚未把真实一起听房间事件接到 companion 页面，也未在扩展宿主验证真实播控。

## [0.2.1] - 2026-12-17

### Fixed

- `movePlaylistTrack` 改用人实际验证有效的 `/api/playlist/manipulate/tracks` `op=update`；`/api/playlist/order/update` 是歌单排序，不会移动歌单内曲目。

### Verified

- 使用本机旧版 YesPlayMusic 登录态完成会话恢复、重启保留、可回滚写操作与听歌上报。
- 九档请求返回 6 种实际档位；6 个唯一报价完整下载，字节数与 SHA-256 校验通过。详见 `docs/LIVE-VERIFICATION.md`。

## [0.2.0] - 2026-12-17

### Added

- 官方网页登录模式，支持在宿主独立官方网页完成网页、短信或密码登录；插件不接触密码。
- 个人主页、喜欢/是否喜欢、收藏专辑/歌手、最近播放、我的歌单、云盘分页、首页推荐与榜单。
- 歌单创建/重命名/删除/收藏/增删曲目/移动，以及评论读取、发表、回复和点赞。
- `nowPlaying`、`scrobble`、`played` 的 clientlog 上报。
- 罗马音、云盘内嵌歌词回退；取流可选 `expiresAt/gain/peak`。
- 一起听协议解析、房间状态机、命令去重、脱敏 ViewModel、companion 消息合同与授权播控网关。
- 宿主全部 17 种界面语言的插件静态元数据。

### Verified

- 80 项离线测试通过；真实 QuickJS 宿主成功加载全部 35 个导出，并完成匿名首页、热搜、联想、评论、歌词和标准取流。
- 未进行真实账号写操作、会员音质、一起听互通或六目标实机验证。

## [0.1.0] - 2026-12-17

### Added

- 独立第三方网易云音乐源插件首个开发者预览。
- 二维码登录状态机、取消/过期/超时处理、会话版本化保存与登出。
- 单曲、专辑、歌手、歌单搜索，以及专辑、歌手、歌单详情映射。
- 九档音质优先级与逐级降级，拒绝试听片段，返回实际档位字段。
- LRC、翻译与 YRC 逐字歌词解析。
- 最小网络权限清单、离线测试、mock host 与协议来源记录。

### Verified

- 45 项 Node 离线测试通过。
- 在 YesPlayMusic 3.1.1+1 的真实 QuickJS 运行时成功加载并完成匿名搜索、歌词和标准取流。

### Known limitations

- 未使用真实账号完成扫码登录或重启保留验证。
- 未实现网页、短信、密码登录、个人曲库、云盘、评论、续签、一起听、扩展 UI 与六目标发布包。
- 会员音质、全部音质档和完整音频字节尚未验证。

[Unreleased]: https://github.com/bin-bash-dev/ypm-netease-plugin/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/bin-bash-dev/ypm-netease-plugin/releases/tag/v0.3.0
[0.2.1]: https://github.com/bin-bash-dev/ypm-netease-plugin/releases/tag/v0.2.1
[0.2.0]: https://github.com/bin-bash-dev/ypm-netease-plugin/releases/tag/v0.2.0
[0.1.0]: https://github.com/bin-bash-dev/ypm-netease-plugin/releases/tag/v0.1.0
