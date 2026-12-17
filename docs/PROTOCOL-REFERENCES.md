# 协议参考与证据边界

本仓库为独立实现，不复制第三方源码。以下资料只用于核对协议事实、字段与降级顺序。

## 上游宿主合同

- `D:/网易云/.scratch/upstream-main-1950209/docs/plugins.zh-CN.md`：QuickJS 环境、`host.storage`、`host.crypto.md5`、`host.crypto.aesEcbEncrypt`、`host.signInPrompt`、导出合同与错误码。
- `lib/plugin/runtime.dart`、`prelude.dart`、`manifest.dart`：真实模块加载、导出枚举、调用超时、权限与宿主能力实现。
- 目标宿主版本：YesPlayMusic 3.1.1。

## 旧 Electron 归档（只读）

归档路径：`D:/网易云/archive/electron/YesPlayMusic`，未修改。

- `node_modules/@neteaseapireborn/api/util/crypto.js`（4.29.7）：EAPI 为 AES-128-ECB/PKCS7，使用固定 key、`nobody{path}use{text}md5forencrypt` 摘要与分隔符 `-36cd479b6b5-`。
- 同包 `util/request.js`：EAPI 为表单 POST，路径前缀由 `/api/` 变为 `/eapi/`；核对过设备、版本、请求标识与 Cookie 边界。
- 同包 `module/login_qr_key.js`、`login_qr_check.js`：`type=3`，状态 800/801/802/803。
- 同包 `module/song_url_v1.js`：`sky` 需要 `immerseType=c51`。
- 同包 `module/lyric_new.js`：`/api/song/lyric/v1` 与 `yv/ytv/yrv` 参数可取得 YRC。
- 归档 `src/api/track.js`：九档顺序为 `jymaster, dolby, sky, jyeffect, hires, lossless, exhigh, higher, standard`；仅接受存在 URL 且 `freeTrialInfo === null` 的结果。
- 归档内嵌 API 的 `like.js`、`likelist.js`、`album_sub.js`、`artist_sub.js`、`playlist_*.js`、`comment*.js`、`search_hot_detail.js`、`search_suggest.js`：用于核对个人曲库、歌单写操作、评论、热搜与联想的路径和参数。
- 归档 `src/api/listenTogether.js`、`src/utils/listenTogether.js`、`src/electron/ncmModules/listentogether_ichat_*.js`：用于核对一起听房间、心跳、命令类型、serverSeq/clientSeq、队列和 ichat 路由。
- 公开候选的 `client.js` 中 clientlog osx 上报字段用于交叉核对 `nowPlaying`/`scrobble`；真实账号上报已取得 HTTP 200 与最近播放证据。
- 真实账号测试确认 `/api/playlist/order/update` 只调整歌单顺序；歌单内曲目移动使用 `/api/playlist/manipulate/tracks` 的 `op=update`，已在临时歌单中验证顺序变化。

## 公开第三方候选（仅行为参考）

- `lymzzyh/ypm-plugin-netease` 的 `client.js`、`index.js`、`models.js`：用于交叉核对 `interfacepc.music.163.com` EAPI 路径、账号确认、目录与歌词字段。
- 未 fork，未复制其源码、翻译或资源；本仓库的模块边界、状态机、错误模型、测试与代码均为独立编写。

## 已执行的协议核对

- Node 独立 AES-ECB 实现生成固定向量，再与仓库签名实现对照。
- 2026-12-17/18 使用匿名请求核对 `interfacepc.music.163.com`：`cloudsearch/pc`、`v1/album`、`v1/artist`、`artist/albums`、`v6/playlist/detail`、`song/enhance/player/url/v1`、`song/lyric/v1`、`personalized/playlist`、`toplist/detail`、`hotsearchlist/get`、`search/suggest/web`、`v1/resource/comments/R_SO_4_*`。
- 真实 QuickJS 宿主中匿名执行搜索、歌词与标准取流成功。

## 未证实事项

- 登录后响应、账号会话轮换、真实会员音质、完整音频字节与 URL 过期行为。
- 所有端点随时间变化、风控、地区差异与官方客户端互通。
- 未从公开资料或实测推导出的能力不写入实现声明。
