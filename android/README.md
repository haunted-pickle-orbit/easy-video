# 昊好剪安卓版

[下载安装包](https://github.com/haunted-pickle-orbit/easy-video/releases/download/v0.4.0/HaoJian-Android.apk) · [返回使用说明](../README.md) · [English](../README.en.md)

需要 Android 10 或更高版本，以及支持 WebCodecs 的较新 Android 系统 WebView。手机型号和系统组件会影响可用的编解码器。安装包内含编辑器和练习视频，无需网络、账号或本地服务器。

1. 点「选择视频」，在系统选择器里点选要剪的内容。也可以点「用一段课堂示例练习」。
2. 选开头，选时长，点「保留这段」。想加字就点「加字幕」，挑选字号和花字，点「完成」。
3. 点右上角「存相册」。多段视频请先选「单独导出第几段」或「合成 1 个视频」。等到显示「已存入相册」，点「看刚存的视频」。
4. 下次直接打开手机相册，找「昊好剪」。若系统相册分类不同，可看「最近」或「视频」。也可以回到本应用首页，点「保存的视频在哪儿？」再点「看最近保存的视频」。

**以前在浏览器下载过成片？** 首页点「把下载过的视频存进相册」，选中下载过的 MP4 或 WebM，再确认「存进相册」。这会复制一份，保留原件。只有网页预览、还没下载到手机的视频无法通过此方法找回。部分手机相册不会显示 WebM。

## 保存方式

安装包使用内置 HTML 和 Android 的 [MediaStore](https://developer.android.com/training/data-storage/shared/media)。原片由用户在系统选择器里选择，应用不申请网络、管理全部文件或读取整个相册的权限。应用只加载内置页面，跨页面导航和远程资源均不可用。

成片按块写入共享视频库的 `Movies/昊好剪/`。完整写入、关闭文件并核对字节数后才向相册公开，失败时清理本次未完成的写入。导出优先选 H.264 和 AAC，缺少编码器时可能改用 WebM。网页中的「留一份在昊好剪里」只保存在对应的浏览器中，安装版不能取出该浏览器里的数据。

## 在 Windows 上构建

需要 Node.js、PowerShell 7.2 或以上、JDK 17、Android SDK Platform 36 和 Build Tools 36.0.0。将 `ANDROID_HOME` 设为 SDK 目录。请先在项目根目录构建单文件版。

```powershell
node build.mjs
.\android\build.ps1 -KeyDir "$HOME\HaoJianKeys" -OutputDir "$HOME\HaoJianRelease" -InitializeKey
```

仅首次创建签名时使用 `-InitializeKey`。后续更新请在同一台电脑、同一 Windows 账户下保留原签名目录，去掉该参数再构建。签名目录应位于项目和发布目录之外，切勿上传其中的文件。脚本会核验 APK 的签名和对齐。自行签名的版本不能覆盖其他签名的安装包。
