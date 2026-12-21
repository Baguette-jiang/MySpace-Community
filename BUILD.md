# 从源码构建

以下步骤在 Windows x64 的 PowerShell 中执行，当前目录为解压后含有 `package.json` 的文件夹。只想体验功能可直接使用[发行文件](README.md)。

## 运行网页版

先准备可以调用 npm 的 Node.js 环境，推荐 Node.js 24。保持锁文件，保留可选依赖。Windows x64 上的运行脚本优先使用项目内锁定的 Node.js 24.14.0，无需切换系统 Node。

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd start
```

打开 <http://127.0.0.1:4329>，按 Ctrl+C 停止。也可以双击「启动自留地.cmd」。源码默认写入当前项目的 `community-data`、`community-backups`，与安装包使用的 4328 端口和数据目录分开。

首次安装依赖需要访问锁文件记录的 npm 镜像，缓存放在项目内的 `.npm-cache`。环境已缓存全部依赖时可用 `npm.cmd ci --offline --ignore-scripts`。构建会按锁文件汇集本地依赖的许可文本，再进行类型检查和前端打包。

开发前端时，先在一个终端设置 `$env:MYSPACE_DEV='1'` 并运行 `npm.cmd start`。另开终端运行 `npm.cmd run dev`，访问 <http://127.0.0.1:5184>。开发界面使用源码服务的数据库。请用专门的测试记录。

## 打包桌面端

另需 Python 3.10 或更新版本（命令为 `python.exe`）和 .NET Framework 4.8 的 64 位 C# 编译器。构建脚本使用系统的 `Microsoft.NET\Framework64\v4.0.30319\csc.exe`。安装程序按当前用户安装，不要求系统全局的 Node.js。

```powershell
npm.cmd run build:windows
npm.cmd run test:windows
```

脚本只收集明确列出的文件，生成独立的 ZIP 和带相同内容的安装程序。在项目临时目录中验证安装程序解包与启动器，不会创建桌面快捷方式。

## 打包 Android

准备 Python、JDK 17、Android 平台和编译工具，路径及工具来源见[安卓构建说明](android/README.md)。默认放在项目的 `.local/mobile-tools`。也可以设置 `MYSPACE_ANDROID_TOOLS` 和 `MYSPACE_JDK` 指向已有目录。

```powershell
npm.cmd run build:android
npm.cmd run test:android
```

首次构建会在 `.local/community-signing` 创建自己的证书私钥和口令。请将两者一起离线备份，后续更新复用。请勿上传、分发或提交签名目录。自行构建的 APK 与其他签名的同包名安装包不能互相覆盖。

## 生成完整本地发行目录

准备好两端的环境，在源码根目录执行下列命令。

```powershell
npm.cmd run release:local
```

脚本按顺序构建网页、APK、Windows 双包，运行 Windows 包验证，然后创建源码 ZIP、中文试用指南及 SHA-256 校验清单。只写入本地 `release/`。完整验收还需执行[测试清单](TESTING.md)中的单元测试、安卓测试和浏览器测试。

新增源文件时更新 `scripts/source-files.txt`。源码压缩包只收录清单列出的文件，构建脚本会核对文件路径、部分敏感内容特征和两端前端资源。提交或分享前仍需人工审阅文件。请保留 MIT 与第三方许可。修改版本时同步修改 `package.json`、锁文件、安卓清单、文档和试用指南，并递增安卓 versionCode。更新 Node 运行时应同步更换对应的完整许可文本。
