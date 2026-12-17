# YesPlayMusic 网易云音乐源插件

[![tests](https://github.com/bin-bash-dev/ypm-netease-plugin/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/bin-bash-dev/ypm-netease-plugin/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![status: developer preview](https://img.shields.io/badge/status-developer%20preview-orange.svg)](docs/STATUS.md)

独立从零实现的 YesPlayMusic 音乐源插件，面向 QuickJS 插件沙箱，不依赖本地 Node API 服务。

> **开发者预览**：当前为 `0.3.0` 源码预览，不是完成真实账号与六目标验证的正式首版。不要把它当作可日常依赖的完整客户端。

## 已实现能力

| 范围 | 能力 |
| --- | --- |
| 登录与账号 | 二维码登录；官方网页登录模式（网页、短信、密码都在宿主独立官方网页完成）；个人主页；登出；仅保存会话 |
| 搜索与发现 | 单曲/专辑/歌手/歌单搜索与分页、搜索联想、热搜、首页推荐、榜单、云盘分页 |
| 详情与评论 | 专辑、歌手、歌单详情；评论列表、发表/回复评论、评论点赞 |
| 个人曲库 | 喜欢/取消喜欢、是否喜欢、收藏专辑/歌手、最近播放、我的歌单与收藏歌单 |
| 歌单写操作 | 创建、重命名、删除、收藏/取消收藏、添加/移除曲目、按最终位置移动曲目 |
| 播放 | 九档优先级与逐级降级；拒绝试听片段；实际 `level/bitRate/size/type`；可选 `expiresAt/gain/peak` |
| 歌词 | LRC、翻译、YRC 逐字时间、罗马音；云盘内嵌歌词回退 |
| 听歌上报 | `nowPlaying`、`scrobble`、`played`，只上报本插件曲目，失败不阻断播放 |
| 一起听代码层 | 协议解析、房间状态机、心跳/重连/到期、命令去重与远端意图、脱敏 ViewModel、companion 消息合同、授权播控网关；另有独立 companion UI、本地 IPC 服务、断线重连与显式 IPC 打包变体 |

运行时代码只使用 QuickJS 可用 API 与 `host`，无第三方运行时依赖。插件静态元数据提供宿主全部 17 种界面语言的本地化。

## 当前验证

- `npm test`：83 项 Node 测试全部通过。
- 真实 QuickJS 宿主：在 YesPlayMusic 3.1.1+1 的 `PluginRuntime` 中成功加载并枚举全部 35 个导出；离线权限/错误合同通过。
- 匿名真实请求：宿主内首页返回 2 个区块、热搜 20 条、联想 7 条、评论 20 条、歌词 52 行；`standard` 取流返回非试听报价，`size=5105833`，并返回 `expiresAt`。
- 真实旧登录态（黑胶 VIP，非 SVIP）：验证登录恢复、新运行时重启保留、喜欢/收藏/关注的可回滚切换、歌单创建/改名/加删/移动/删除、三次听歌上报 HTTP 200 且最近播放出现测试曲。九档请求均完成，实际返回 6 种不同档位；6 个唯一报价均完整下载，接收字节数 = 报价 size = Content-Length，并记录 SHA-256。详见[真实验证记录](docs/LIVE-VERIFICATION.md)。
- Node 匿名端点探针：搜索、专辑、歌手、歌手专辑、歌单、取流、`lyric/v1`、首页、榜单、热搜、联想、评论均成功。

## 明确未完成或未验证

- **真实账号门禁**：已用本机旧版登录态验证会话恢复、重启保留、部分可回滚写操作和听歌上报；扫码/官方网页登录交互、登出失效、公开评论及其余未测试写操作仍未验证。`savePlaylist`、云盘读取的追加尝试被网易云安全验证拦截，未发生任何写入。
- **音质门禁**：已验证九档请求与 6 种实际档位的完整字节；`jymaster`/`dolby`/`sky` 因账号不是 SVIP 正确降级到 `jyeffect`，未验证 SVIP 三档真实音频，也未覆盖全部会员/地区/版权曲目。
- **一起听**：协议、状态机、传输和 companion 合同已完成离线测试，但没有真实双账号/官方客户端互通证据；stock 3.1.1 没有房间与播控操作，当前不会在普通宿主 UI 中暴露一起听入口。
- **扩展宿主**：`PLUGIN-PLAYER`、`PLUGIN-UI` 与续签合同仍是开放 RFC；插件只输出兼容的可选字段并检测显式 `host.capabilities`，不宣称 stock 可控制播放器或渲染正式动态 UI。
- **companion**：独立渲染器、本地 IPC 服务、断线重连、显式 IPC 打包变体已实现并通过离线及真实 QuickJS 加载验证；尚未把真实一起听房间事件接入渲染器，也未在扩展宿主演练真实授权播控。详见 [companion 说明](docs/COMPANION.md)。
- **发布门禁**：未制作六目标安装包，未在三平台实机安装，也未把 CI 跨系统测试等同于宿主实机验证。

## 安装与试用

目标宿主为 YesPlayMusic 3.1.1 或更高版本。当前只在真实宿主运行时中验证过加载与匿名读取，尚未在桌面安装器中走完安装流程。

- 源码试用：在 YesPlayMusic 的插件页选择“从本地文件夹安装”，指向本仓库目录。
- 发布包：从 [Releases](https://github.com/bin-bash-dev/ypm-netease-plugin/releases) 获取开发者预览源码包；它是预发布版本，不是正式稳定包。
- 任何真实账号实验都应使用隔离测试账号，并先阅读 [安全策略](SECURITY.md)。

## 权限与凭据边界

- 网络权限仅包含 `interfacepc.music.163.com`、`music.163.com`、`clientlog.music.163.com`、`interface9.music.163.com`，无 `process`、`ipc` 或 `player` 权限。
- 密码、验证码只在宿主官方网页窗口输入，不经过插件代码。
- `session.v1` 仅保存会话 Cookie 与公开账号资料；`device.v1` 保存设备标识。登出只删除本插件会话，保留设备标识。
- Cookie 不写入日志；服务端错误文本经脱敏并截断。播放结果不向音频 CDN 转发 Cookie。
- 存储由宿主明文落盘，依赖操作系统用户目录隔离；尚未实现额外加密。

## 开发与测试

需要 Node.js 22 或更高版本，仅用于测试。

```bash
npm test
```

公开协作前请阅读 [贡献指南](CONTRIBUTING.md)；协议来源与旧归档对照见 [协议参考](docs/PROTOCOL-REFERENCES.md)，阶段完成度见 [实施状态](docs/STATUS.md)，版本记录见 [Changelog](CHANGELOG.md)。

## 许可

本项目采用 [MIT License](LICENSE)。它是第三方、非官方项目，不隶属于网易云音乐或 YesPlayMusic。

## 使用边界

网易云端点为非公开接口，可能变化、限流或要求安全验证；插件不会绕过会员、版权、地区或购买限制，也不会把试听片段当作完整歌曲。
