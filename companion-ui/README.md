# 临时 companion UI

零依赖、独立启动的过渡界面，只渲染脱敏 ViewModel 并转发白名单 intent。它不保存网易云会话、不访问网易云、不直接控制播放器。

```bash
node companion-ui/server.mjs
```

启动后终端会显示带随机令牌的 `http://127.0.0.1:<port>/?token=...` 地址。仅绑定回环地址，不要分享该地址。Ctrl+C 退出并清理本地 IPC socket。

- IPC 名：`ypm-netease-together`（Windows 为命名管道；macOS/Linux 为 `$XDG_RUNTIME_DIR`/`$TMPDIR` 下的 Unix socket）。
- 仅 companion-enabled 变体声明 `permissions.ipc`，生产基础清单不继承。
- 浏览器轮询 `/api/state`，`/api/intent` 只转发白名单动作；授权播控关闭时按钮禁用。
- 本目录不属于正式 `PLUGIN-UI`，正式交付前应退出路径。
