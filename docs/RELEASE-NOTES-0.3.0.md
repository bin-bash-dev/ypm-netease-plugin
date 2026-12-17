# v0.3.0 — companion 临时渲染器与 IPC 变体

本版本补齐 P7 的独立 companion 过渡路径，仍为开发者预览。

## 新增

- `companion-ui/server.mjs`：零依赖本地 IPC 服务与带随机令牌的回环网页。
- 独立网页渲染脱敏 ViewModel，只转发白名单 intent；只读模式禁用按钮。
- 插件侧 IPC 网关：按行分帧、重连、重复/过期拒绝、授权播控分派。
- `npm run build:companion -- <output>` 生成独立 companion-enabled 变体，显式声明 IPC 权限。

## 验证

- 83 项 Node 测试通过，包含本地 HTTP/pipe 端到端和重连测试。
- 真实 QuickJS 宿主成功加载 companion-enabled 变体并检查 IPC 权限。
- 仍缺真实一起听房间事件接入与扩展宿主真实授权播控；这不是正式 PLUGIN-UI。

发布资产含主源码包与 `ypm-netease-plugin-0.3.0-companion.zip` 临时 companion 变体。详见 `docs/COMPANION.md`。
