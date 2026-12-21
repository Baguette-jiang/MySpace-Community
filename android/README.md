# 安卓本地构建

Windows x64 下使用 Python 3、项目 Node 24、JDK 17 和本机缓存工具。依赖安装完毕、工具准备好后，在源码根目录执行以下命令。

```powershell
npm.cmd run build:android
npm.cmd run test:android
$env:MYSPACE_TEST_APK='1'
npm.cmd run test:e2e
```

产物位于 release，包含 APK 和同名 SHA-256 文件。可选的 VerifyUpgrade 命令需要同时保留旧版和新版安装包，用于比较签名证书。build.py 先用 AAPT2 编译并链接资源、生成 R.java，再编译 Java，用 D8 生成 DEX，把 dist 中的静态文件按相对路径写到 assets。最低 API 26，目标 API 35。签名后检查 v2/v3、包名和启动 Activity、资源对齐、CRC 和每个静态文件。不会把电脑数据库、Node、证书私钥、测试代码或日志放入应用。

## 工具来源

构建前在项目 .local/mobile-tools 下准备下表文件，也可用 MYSPACE_ANDROID_TOOLS 指向已有工具目录。build.py 校验 JAR 的 SHA-256，并比对 aapt2.exe 与 JAR 内的字节。编译用 Android 类与资源仅作编译依赖，不作为运行时打包。

| 文件 | 来源与版本 |
| --- | --- |
| jdk17.0.21_1 | [Amazon Corretto 17 Windows x64](https://corretto.aws/downloads/latest/amazon-corretto-17-x64-windows-jdk.zip)，可将 MYSPACE_JDK 指向本地 JDK 17 的根目录 |
| android-35.jar | [Android SDK Platform 35 ext15 r01](https://dl.google.com/android/repository/platform-35-ext15_r01.zip)，取 android-35-ext15/android.jar。ZIP 的 SHA-1 为 `ce757091f933b7ac646bf197ce8957cc73b95614`，JAR 的 SHA-256 为 `aec874bb691a604a64b93c907b65c26bcc1311050e09413cf050bc5bd9e68488` |
| android-alt.jar | [Robolectric Android 6.0.1](https://maven.aliyun.com/repository/public/org/robolectric/android-all/6.0.1_r3-robolectric-r1/android-all-6.0.1_r3-robolectric-r1.jar)，仅供桌面 JVM 测试运行 android.util.JsonReader |
| aapt2.jar、aapt2.exe | [Google Maven AAPT2 8.7.3-12006047](https://dl.google.com/dl/android/maven2/com/android/tools/build/aapt2/8.7.3-12006047/aapt2-8.7.3-12006047-windows.jar)，从该 JAR 提取 aapt2.exe |
| r8.jar | [Google Maven R8 8.7.18](https://dl.google.com/dl/android/maven2/com/android/tools/r8/8.7.18/r8-8.7.18.jar) |
| apksig.jar | [Google Maven apksig 8.7.3](https://dl.google.com/dl/android/maven2/com/android/tools/build/apksig/8.7.3/apksig-8.7.3.jar) |

## 签名和升级

包名为 `org.myspace.community`。首版 versionCode 为 1，versionName 为 0.4.0-beta.1。
第一次构建在 `.local/community-signing` 生成自己的签名文件 local.p12 和随机口令文件 password.txt。请把两者一起离线妥善备份，不要上传。署名证书随 APK 分发，私钥不进入 APK 或源码压缩包。自行构建时会产生自己的签名，不能覆盖由其他签名发布的版本。需要与上游通用版并存时请另设包名。

更新同一应用时复用原签名，递增 AndroidManifest.xml 的 versionCode 并同步修改 versionName 与 package.json、package-lock.json 中的版本。可选用以下命令比较两个已签名安装包。

```powershell
& '.\.local\mobile-tools\jdk17.0.21_1\bin\java.exe' -cp '.local/mobile-tools/apksig.jar' android/test/VerifyUpgrade.java old.apk new.apk
```

真机验收步骤见[测试清单](../TESTING.md)。WebView 只读内置静态资源。通知与两种桌面小组件使用手机本机数据。AI 仅在用户点发送后向自行配置的 HTTPS 服务发出请求，密钥记忆使用 Android Keystore。同步为实验功能。
