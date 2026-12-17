# Changelog

本项目的显著变更记录在此文件。格式参考 Keep a Changelog，版本遵循语义化版本。

## [Unreleased]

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

[Unreleased]: https://github.com/bin-bash-dev/ypm-netease-plugin/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/bin-bash-dev/ypm-netease-plugin/releases/tag/v0.1.0
