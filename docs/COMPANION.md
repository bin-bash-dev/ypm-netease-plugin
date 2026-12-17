# Companion 临时渲染器与 IPC 变体

这是 P7 的过渡路径，不是正式 `PLUGIN-UI`。它由独立进程渲染脱敏 ViewModel，并把用户意图经本地 IPC 回传插件；不保存网易云会话、不访问网易云、不直接调用播放器。

## 组成

- `src/companion/protocol.js`：协议版本 1、消息类型、16 KiB 大小上限、intent 动作白名单、revision 与 messageId。
- `src/companion/ipc-gateway.js`：插件侧按行分帧、连接/断开、重连、发布 ViewModel、回传错误和 intent 到授权播控网关。
- `src/host/player-gateway.js`：stock 只读；只有显式 `host.capabilities.playerControl` 且存在 `player.applyCommand` 才转发。
- `companion-ui/server.mjs`：零依赖 Node 服务，监听本地 IPC，并只在 `127.0.0.1` 提供带随机令牌的网页。
- `companion-ui/public/`：静态页面，使用 `textContent` 渲染，不执行 ViewModel 中的 HTML；权威动作由服务端再次校验。
- `scripts/build-companion-variant.mjs`：复制运行时、写入独立的 companion-enabled 清单，不修改生产清单。

## 启动与打包

```bash
node companion-ui/server.mjs
npm run build:companion -- <新的输出目录>
```

服务启动后终端会打印带随机令牌的本地 URL。构建出的变体：

- id 为 `binbash.netease.companion`，独立于生产列表；
- `main` 为 `companion-entry.js`；
- 显式声明 `permissions.ipc: ["ypm-netease-together"]`；
- 不申请 `process` 或额外权限；生产 `plugin.json` 仍无 IPC。

## 安全边界

- 浏览器只绑定回环地址；所有状态和 intent API 要求随机 token。页面用严格 CSP。
- ViewModel 不含昵称外的账号标识、Cookie、token 或密码；成员以 `member-N` 匿名成员号呈现。
- intent 只有 play/pause/seek/next/previous/replaceQueue，且 revision 必须匹配当前 ViewModel；重复 messageId 被拒绝。
- 网关只在宿主显式授权播控时调用 `player.applyCommand`；stock 返回 `player-control-unavailable`，页面禁用按钮。
- 本地服务不持久化任何内容，退出后无状态。

## 验证与限制

已做：协议/网关纯测试、假连接重连测试、真实本地 HTTP 与命名管道/Unix socket 端到端测试、真实 QuickJS 宿主加载 companion-enabled 变体并检查显式 IPC 权限。

未做：当前 `companion-entry.js` 只发布初始 idle 房间快照，尚未把真实一起听 `service` 的建房/加入/心跳事件接入网关；真实双账号/官方客户端互通仍属 P6 门禁，`PLUGIN-PLAYER` 的授权 applyCommand 仍需扩展宿主合同。独立渲染器不是正式产品 UI，也不得作为长期第二套核心。
