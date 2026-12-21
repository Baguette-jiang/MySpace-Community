# <img src="public/sprout.svg" width="36" alt=""> 自留地通用版 · MySpace Community

一款轻量的中文个人工作台，支持 **Windows 和 Android**。

- **安卓安装包不到 2 MB**。无需注册或自建服务器，记录保存在本机，断网也能用。
- **一句话记下日程、待办和想法**。把「待办清单」和「近期日程」两个小组件放到安卓桌面，不用打开应用就能查看接下来的安排。
- **接入 AI，帮你整理日程和待办**。发一句「明天下午三点开会，今天记得把议程发给大家」，AI 可以把它拆成明天的会议和今天的待办，由你确认后保存。

**[下载 0.4.0 Beta 1](https://github.com/Baguette-jiang/MySpace-Community/releases/tag/v0.4.0-beta.1)** · [试用指南](docs/先读我.txt) · [从源码构建](BUILD.md) · [更新记录](CHANGELOG.md) · [MIT 许可](LICENSE)

![Windows 演示空间，今日聚焦与一周日程](docs/screens/home.png)

## 选一个文件开始

| 设备 | 点击下载 | 打开方式 |
| --- | --- | --- |
| Windows 10 / 11 x64 | [安装版 EXE](https://github.com/Baguette-jiang/MySpace-Community/releases/download/v0.4.0-beta.1/MySpace-Community-0.4.0-beta.1-win-x64-Setup.exe) | 双击安装，可创建桌面快捷方式 |
| Windows 免安装 | [免安装 ZIP](https://github.com/Baguette-jiang/MySpace-Community/releases/download/v0.4.0-beta.1/MySpace-Community-0.4.0-beta.1-win-x64.zip) | 完整解压到新文件夹，打开 `MySpace.exe` |
| Android 8 及以上 | [安卓 APK · 约 1.6 MB](https://github.com/Baguette-jiang/MySpace-Community/releases/download/v0.4.0-beta.1/MySpace-Community-0.4.0-beta.1-android.apk) | 在手机上打开安装包，建议使用较新的系统 WebView |
| 开发者 | [源码 ZIP](https://github.com/Baguette-jiang/MySpace-Community/releases/download/v0.4.0-beta.1/MySpace-Community-0.4.0-beta.1-source.zip) | 包含两端源码、测试、锁文件和构建脚本 |

Windows 需要 .NET Framework 4.8 和现代浏览器，程序自带 Node.js。应用在默认浏览器内打开本机地址 `http://127.0.0.1:4328`。关掉网页后，双击系统托盘的叶子可以重新打开，右键菜单可退出。安装版与免安装版共用当前用户的通用版数据。

Windows 文件尚未做代码签名。只从可信来源取得安装包。可用 PowerShell 的 `Get-FileHash -Algorithm SHA256 文件名` 与同版 [SHA256SUMS.txt](https://github.com/Baguette-jiang/MySpace-Community/releases/download/v0.4.0-beta.1/SHA256SUMS.txt) 核对。

## 在首页试试这三句话

在「一句话记录」里输入一条，核对后保存。下面三种写法都能离线使用，无需配置 AI。

| 输入 | 保存后 |
| --- | --- |
| 明天下午三点开会 | **日程** · 在明天的日历里看到 15:00 的会议 |
| 记得归还图书 | **待办** · 在任务清单里找到「归还图书」，办完就能勾掉 |
| 给旅行照片做一本相册 | **想法** · 原文留在收件箱，以后可以整理成笔记或任务 |

如果想一次整理好几件事，打开首页的「AI 助手」，填入自己的接口信息。生成草稿后，可以接着说「会议改到下午四点」，也可以手动修改或移除草稿，再点「确认保存」。

## 把常用的安排放在手边

- **安卓桌面** · 到「设置 → 个人偏好」添加「待办清单」和「近期日程」小组件。点桌面上的条目就能查看详情。
- **日程提醒** · 在安卓日程的「手机提醒」里选提前时间和提醒方式。可到「设置 → 个人偏好」测试通知。系统通知权限、勿扰模式和省电策略会影响到达效果。
- **今日聚焦** · 点「添加今日聚焦」，给自己留一件今天最想做的事。想只看今天的安排，可以把首页切到「简洁」。
- **按需启用模块** · 在「设置 → 导航与领域」勾选学业、就业、工作、财务或生活，点「保存导航」。隐藏一个模块会保留已有记录。

<p>
  <img src="docs/screens/phone.png" width="30%" alt="简洁首页">
  <img src="docs/screens/phone-alert.png" width="30%" alt="日程提醒时间与铃声">
  <img src="docs/screens/phone-widgets.png" width="30%" alt="选择桌面小组件和测试通知">
</p>

电脑正式空间从空白开始。想先逛一圈，可切换到独立的演示空间。以上图片来自测试数据和手机界面模拟。更多预览见[初次打开](docs/screens/blank.png)、[深色主题](docs/screens/dark.png)、[导航设置](docs/screens/modules.png)、[深色设置](docs/screens/modules-dark.png)和[手机设置](docs/screens/modules-phone.png)。

## 资料和联网

- **日常记录**保存在当前设备。电脑用「设置 → 数据与备份」创建、下载和恢复快照。手机支持导出 JSON，当前还无法在手机上直接导回。卸载安卓应用前请留存记录。
- **局域网同步仍在试验**。电脑和手机都要用通用版，连接同一个可信网络，电脑临时开启同步，手机扫码，两端核对后再确认。请先各自备份，用几条不重要的记录测试。附件和 AI 密钥不随记录同步。
- **AI 助手可选**。如需使用，填入自己的 HTTPS Base URL、模型名和 API Key，接口需兼容 Chat Completions。点发送后对话会传给所选服务，可能消耗额度。助手生成的记录由你核对后保存。分发包不提供账号或密钥。

## 参与项目

遇到问题，欢迎在 [Issues](https://github.com/Baguette-jiang/MySpace-Community/issues) 提供版本号、系统版本、操作步骤、预期和实际结果。反馈是公开的，附图前请遮住私人内容，避免附上数据库、备份、配对码或密钥。

[构建说明](BUILD.md) · [测试清单](TESTING.md) · [系统结构](ARCHITECTURE.md) · [存储格式](DATABASE.md)

项目源码采用 [MIT 许可证](LICENSE)。复用时请保留版权和许可声明。第三方依赖各自保留原许可，可在「设置 → 个人偏好 → 开源许可与第三方声明」查看。Windows 另附 [Node.js 许可](licenses/Node-24.14.0.txt)。日历导入使用未改动的 [ical.js 2.2.1 源码](https://registry.npmjs.org/ical.js/-/ical.js-2.2.1.tgz)（MPL-2.0）。
