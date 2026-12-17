# 贡献指南

感谢愿意改进这个插件。当前项目是开发者预览，优先接受有证据、可回退的小改动。

## 开发环境

- Node.js 22 或更高版本，仅用于开发与测试；插件运行时是 YesPlayMusic 的 QuickJS。
- 不需要安装任何 npm 依赖。
- 运行 `npm test` 执行全部离线测试。

## 代码边界

- `src/` 只能使用 QuickJS 可用 API 与宿主 `host`；不要引入 Node.js 内置模块、DOM、`process` 或原生依赖。
- 协议、状态机与宿主 I/O 分层。纯逻辑通过参数注入时钟、存储、加密和网络，便于离线测试。
- 不申请 `process`、`ipc` 或新的网络主机，除非 PR 同时说明必要性、威胁模型与测试。
- 不在日志、错误消息、夹具或文档中写入真实 Cookie、密码、令牌、手机号、邮箱或账号标识。

## 提交改动

1. 从 `main` 创建聚焦的分支。
2. 为新行为或缺陷补测试；协议变化请同时更新 `docs/PROTOCOL-REFERENCES.md` 的证据与未知项。
3. 保持提交可审查，避免混入格式化无关文件或真实账号实验记录。
4. 确认 `npm test` 全部通过，并在 PR 中写明未验证的真实环境。

提交信息建议使用 Conventional Commits，例如 `feat(catalog): add album pagination` 或 `fix(auth): cancel stale QR polls`。

## 许可

提交贡献即表示你同意以仓库的 [MIT License](LICENSE) 授权该贡献，并确认有权提交相关代码。
