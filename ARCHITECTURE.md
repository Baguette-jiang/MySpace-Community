# 系统结构

两端使用同一套 React 界面和 TypeScript 记录模型。每台设备持有本机数据。日常编辑、查找、日历和一句话预填可以离线完成。

| 目录 | 作用 |
| --- | --- |
| `src/` | React 工作台、编辑器、主题和手机布局。浏览器调用同源 API，安卓通过 `mobile.ts` 调用原生桥 |
| `shared/` | Zod 校验、日期、复盘、整数分计算、导出、AI 草稿和同步协议 |
| `server/` | Node 24 本地 HTTP 服务、SQLite、快照、演示样例、可选 AI 和临时同步 |
| `windows/` | C# 安装程序、托盘和启动器。Python 组织编译，封装 Node、服务及前端 |
| `android/` | Java WebView 外壳、本地 SQLite、提醒、桌面组件、二维码同步和 HTTPS 请求 |
| `scripts/` | 选取项目 Node、生成许可文本、按文件清单归档 |
| `tests/` | Node、Playwright、桌面 JVM 测试入口和模拟设备 |

## 两个运行入口

- Windows 启动器创建当前用户的工作目录，启动打包的 Node 服务。浏览器访问本机回环端口 4328。退出托盘时关闭服务。源码默认端口 4329。演示和正式空间分别存储。
- Android 包名为 `org.myspace.community`。WebView 读取内置前端，通过 Java 桥读写本机 SQLite。提醒和桌面组件由系统调用原生代码，无需电脑开机。

## 联网边界

桌面主服务只监听本机。用户主动开启同步时，另一个临时服务处理配对、记录预览、冲突选择与确认。同步只处理通用版正式空间的记录，附件留在电脑。实现见 `server/sync-host.ts`、`server/merge.ts` 和 `shared/sync.ts`。

AI 为可选项。用户主动发送后，客户端通过本机服务或安卓原生桥请求用户指定的 HTTPS 接口。结果先转成可编辑草稿。记住密钥时 Windows 使用当前用户的 DPAPI，安卓使用 Android Keystore。不得把密钥写入工作台记录、备份、日志或测试截图。

持久化约定见[存储格式](DATABASE.md)，改动后请执行[测试清单](TESTING.md)。
