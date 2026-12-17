# YesPlayMusic 网易云音乐源插件

[![tests](https://github.com/bin-bash-dev/ypm-netease-plugin/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/bin-bash-dev/ypm-netease-plugin/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![status: developer preview](https://img.shields.io/badge/status-developer%20preview-orange.svg)](docs/STATUS.md)

独立从零实现的 YesPlayMusic 音乐源插件，面向 QuickJS 插件沙箱，不依赖本地 Node API 服务。

> **开发者预览**：当前为 `0.1.0` 源码预览，不是完成真实账号与六目标验证的正式首版。不要把它当作可日常依赖的完整客户端。

## 当前能力

| 导出 | 状态 | 说明 |
| --- | --- | --- |
| `account` / `signIn` / `signOut` | 已实现，离线验证 | 二维码登录、状态轮询、账号确认、仅保存会话；不保存密码 |
| `search` | 已实现，离线与匿名实测 | 单曲、专辑、歌手、歌单；支持 offset 分页 |
| `album` / `artist` / `playlist` | 已实现，离线与匿名端点实测 | 字段映射、权限标记、缺失曲目补齐、大歌单上限 |
| `stream` | 已实现，离线与匿名实测 | 九档优先级与逐级降级，拒绝试听片段，返回实际 level/br/size/type |
| `lyrics` | 已实现，离线与匿名实测 | LRC、翻译、YRC 逐字时间；输出 `lines[].words` |

运行时代码只使用 QuickJS 可用 API 与 `host`，无第三方运行时依赖。`package.json` 仅用于 Node 开发测试与仓库元数据。

## 当前验证

- `npm test`：45 项 Node 测试全部通过，覆盖签名、客户端错误与脱敏、会话失效、扫码取消/过期/超时、目录映射、九档降级、试听拒绝、YRC/LRC 与整机装配。
- 真实 QuickJS 宿主：在 YesPlayMusic 3.1.1+1 的 `PluginRuntime` 中成功加载并枚举全部 9 个导出；离线调用通过。
- 匿名真实请求（未登录、未读取任何本地凭据）：宿主内搜索返回 50 条；歌词返回 52 行；`standard` 取流返回非试听报价，`size=5105833`。未下载音频字节，不能据此宣称完整曲字节已校验。
- 额外匿名端点探针：专辑、歌手、歌手专辑、歌单、取流、`lyric/v1` 均返回业务码 200。

## 明确未完成

- 未用真实账号完成扫码、重启保留会话、登出或失效验证；网页、短信、手机/邮箱密码登录尚未实现。
- 未实现个人主页、喜欢/收藏、云盘、评论、听歌上报、URL 续签、下载与完整首页。
- 九档仅 `standard` 做过匿名实测；会员、地区、版权和全部音质档仍需隔离测试账号。
- 一起听协议、companion、PLUGIN-PLAYER、PLUGIN-UI、增强元数据与六目标安装包均未开始。
- 未在桌面插件安装器中完成安装验证；宿主验证使用上游真实运行时。

## 安装与试用

目标宿主为 YesPlayMusic 3.1.1 或更高版本。当前只在真实宿主运行时中验证过加载与匿名读取，尚未在桌面安装器中走完安装流程。

- 源码试用：在 YesPlayMusic 的插件页选择“从本地文件夹安装”，指向本仓库目录。
- 发布包：从 [Releases](https://github.com/bin-bash-dev/ypm-netease-plugin/releases) 获取 `0.1.0` 开发者预览源码包；它是预发布版本，不是正式稳定包。
- 任何真实账号实验都应使用隔离测试账号，并先阅读 [安全策略](SECURITY.md)。

## 权限与凭据边界

- 生产清单只声明 `interfacepc.music.163.com` 网络权限，无 `process`、`ipc` 或 `player` 权限。
- `session.v1` 仅保存会话 Cookie 与公开账号资料；`device.v1` 保存设备标识。登出只删除本插件会话，保留设备标识。
- 密码、验证码、Cookie 不写入日志；服务端错误文本经脱敏并截断。播放结果不向音频 CDN 转发 Cookie。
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
