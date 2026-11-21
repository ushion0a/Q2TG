# Q2TG
QQ 群与 Telegram 群相互转发的 bot

交流 https://t.me/+XkF-96lLnFU3ZTM1

## 安装方法

请看 [手册](https://kb.0w.al/文档/Q2TG/安装部署)，[从 V3 更新到 V4](https://kb.0w.al/文档/Q2TG/从%20V3%20更新到%20V4)

需要 Telegram 机器人账号和自行注册的 Telegram API ID / API Hash，并按部署方式配置 PostgreSQL 等辅助服务。

运行环境为 Node.js 26.13.1 或更新版本，仓库的 `.node-version`、Docker 镜像和开发容器固定使用 26.13.1，包管理器为 pnpm 9.13.2。

QQ 端通过 OneBot 11 WebSocket 连接 NapCat 或 LLOneBot。部署时可用 `NAPCAT_WS_URL` 为零号实例指定 `ws://` 或 `wss://` 地址，也可以在 `/setup` 中输入地址。icqq 后端和签名服务配置已移除；已有 icqq 实例需要改为 OneBot WebSocket 后端。数据库中的旧后端字段保留用于保护已有数据，但不能继续使用旧协议登录。

初始化时，机器人会发送 Telegram UserBot 登录二维码。在 Telegram 手机客户端的「设置 → 设备 → 连接桌面设备」中扫码；如果账号启用了二步验证，再按机器人提示输入密码。二维码刷新、登录完成或失败时会删除相应二维码，二步验证输入也会删除。之后可在与机器人的私聊中发送 `/userbot_login` 重新扫码登录，只有实例主人可以操作。

UserBot 暂时无法登录时，程序可以继续以 Bot 模式运行；也可以设置 `DISABLE_TG_USERBOT=true` 跳过登录。直接检测 Telegram 消息删除、自动创建个人模式群组等依赖个人账号的功能将不可用。需要启用时移除该环境变量并重启，再发送 `/userbot_login`。

GitHub Actions 在推送后使用仓库的 `GITHUB_TOKEN` 发布 `ghcr.io/<仓库所有者>/q2tg`，需要 `contents: read` 和 `packages: write` 权限。发布后会按镜像 digest 拉取，并检查容器内 Node 版本和 OCI 提交标记。

## 合并聊天记录的 Telegram 即时预览

配置公网 HTTPS 的 `WEB_ENDPOINT` 后，合并记录除了原查看器，还可通过 `/forward/<记录 UUID>` 获取不依赖 JavaScript 的完整文章页，供 Telegram 抓取。文字、图片、发送者、时间和嵌套记录均在服务器端输出；原查看器仍保留，用于复杂卡片和无法直接播放的媒体。

在 [Telegram Instant View 编辑器](https://instantview.telegram.org/my/) 中打开一条实际记录的文章 URL，将 `main/assets/instant-view.template` 的规则粘贴到模板中并保存。确认生成结果后，从「View in Telegram」链接中取得 `rhash`，设置 `INSTANT_VIEW_RHASH=<你的 rhash>` 并重启 Q2TG。新的合并转发消息会附带 Telegram 原生即时预览卡片（该条消息不再显示 Rich Header，并保留「📃查看」原查看器按钮）；嵌套记录也使用同一个模板。未配置 `INSTANT_VIEW_RHASH` 时继续使用原查看器。

Telegram 的服务器必须能访问文章页和媒体地址。内容由自己的 Q2TG 服务提供，不会另行发布到 Telegraph；Instant View 会将抓取结果缓存到 Telegram。该路径不能放在登录页或 JavaScript 验证之后。文章页与原查看器使用相同的 UUID 链接权限。

## 支持的消息类型

- [x] 文字（双向）
- [x] 图片（双向）
  - [x] GIF
  - [x] 闪照
    闪照每个 TG 用户也只能查看 5 秒
- [x] 图文混排消息（双向）
- [x] 大表情（双向）
  - [x] TG 中的动态 Sticker<br>
    目前是[转换成 GIF](https://github.com/ed-asriyan/tgs-to-gif) 发送的，并且可能有些[问题](https://github.com/ed-asriyan/tgs-to-gif/issues/13#issuecomment-633244547)
- [x] 视频（双向）
- [x] 语音（双向）
- [x] 小表情（可显示为文字）
- [x] 链接（双向）
- [x] JSON/XML 卡片<br>
  （包括部分转化为小程序的链接）
- [x] 位置（TG -> QQ）
- [x] 群公告
- [x] 回复（双平台原生回复）
- [x] 文件<br>
  QQ -> TG 按需获取下载地址<br>
  TG -> QQ 将自动转发 20M 以下的小文件
- [x] 转发多条消息记录
- [x] TG 编辑消息（撤回再重发）
- [x] 双向撤回消息
- [x] 戳一戳

## 关于模式

### 群组模式

群组模式就是 1.x 版本唯一的模式，是给群主使用的。如果群组想要使自己的 QQ 群和 Telegram 群联通起来，就使用这个模式。群组模式只可以给群聊配置转发，并且转发消息时会带上用户在当前平台的发送者名称。

### 个人模式

个人模式适合 QQ 轻度使用者，TG 重度使用者。可以把 QQ 的好友和群聊搬到 Telegram 中。个人模式一定要登录机器人主人自己的 Telegram 账号作为 UserBot。可以自动为 QQ 中的好友和群组创建对应的 Telegram 群组，并同步头像简介等信息。当有没有创建关联的好友发起私聊的时候会自动创建 Telegram 中的对应群组。个人模式在初始化的时候会自动在 Telegram 个人账号中创建一个文件夹来存储所有来自 QQ 的对应群组。消息在从 TG 转发到 QQ 时不会带上发送者昵称，因为默认发送者只有一个人。

## 如何撤回消息

在 QQ 中，直接撤回相应的消息，撤回操作会同步到 TG

在 TG 中，可以选择以下操作之一：

- 将消息内容编辑为 `/rm`
- 回复要撤回的消息，内容为 `/rm`。如果操作者在 TG 群组中没有「删除消息」权限，则只能撤回自己的消息
- 如果正确配置了个人账号的 User Bot，可以直接删除消息

为了使撤回功能正常工作，TG 机器人需要具有「删除消息」权限，QQ 机器人需要为管理员或群主

即使 QQ 机器人为管理员，也无法撤回其他管理员在 QQ 中发送的消息

## 免责声明

一切开发旨在学习，请勿用于非法用途。本项目完全免费开源，不会收取任何费用，无任何担保。请勿将本项目用于商业用途。由于使用本程序造成的任何问题，由使用者自行承担，项目开发者不承担任何责任。

本项目基于 AGPL 发行。修改、再发行和运行服务需要遵守 AGPL 许可证，源码需要和服务一起提供。

## 许可证

```
This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <http://www.gnu.org/licenses/>.
```
