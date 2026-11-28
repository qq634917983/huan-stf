# 从设备页面添加 Android 设备

## 局域网访问

`npm run local` 默认检测局域网 IPv4 地址，并使用该地址生成登录跳转、WebSocket 和设备屏幕连接地址。网页入口监听 `0.0.0.0:7100`，同一局域网可以使用 `http://服务器IP:7100/` 访问。

多网卡或 VPN 环境可以明确指定地址：`npm run local -- --public-ip 192.168.50.6`。服务器防火墙需允许局域网访问 TCP 7100、7110 和设备端口范围 7400–7700。ADB 和数据库端口不需要对局域网开放。更换服务器 IP 后需重启项目。Linux 使用相同启动方式，并配置对应防火墙规则。

首次运行项目时，在项目根目录执行 `npm run init`。初始化会优先查找已安装的 ADB，找不到可用版本时下载官方 Android Platform Tools，并将路径写入 `.stf/adb.json`。整个目录已排除版本控制。

也可以使用已有 ADB：

```powershell
# Windows：路径包含空格时需要引号
node lib/cli/index.js init --adb-path "C:\Android SDK\platform-tools\adb.exe"
```

```sh
# Linux
node lib/cli/index.js init --adb-path /opt/android-sdk/platform-tools/adb
```

配置优先级为 `--adb-path`、`STF_ADB_PATH`、项目配置、自动查找。自动查找支持项目下载目录、`ANDROID_SDK_ROOT`、`ANDROID_HOME`、系统默认 SDK 目录及 PATH。初始化后通过 `npm run local` 启动，启动时会校验 ADB，并将同一路径传递给子进程；网页连接、adbkit 和 `stf doctor` 使用相同配置。

Linux 自动下载支持 x64；ARM64 等架构应使用系统包管理器安装匹配架构的 ADB，再执行 `init --adb-path`。下载的 Linux ADB 会自动设置可执行权限。USB 访问还需要系统配置适当的 udev 规则和用户权限，不要以 root 身份运行网页服务。Docker 内使用容器中的 ADB 路径，不能复用 Windows 主机的 `.exe` 配置。

官方平台工具与系统要求见 [Android Platform Tools](https://developer.android.com/tools/releases/platform-tools)。

点击设备页面右上角的 `+`，选择 USB、IP 直连、配对码或扫码连接。

- USB：设备连接到 STF 服务器，开启 USB 调试并允许授权，然后点击检测。
- IP 直连：填写设备的 IPv4 地址，可携带连接端口；不填端口时使用 5555。
- 配对码：填写手机「无线调试 → 使用配对码配对设备」显示的 IP、配对端口和六位码。可额外填写无线调试首页的连接地址，配对后立即连接。
- 扫码：生成二维码，在手机「无线调试 → 使用二维码配对设备」中扫描。二维码有效期两分钟，服务端自动发现配对服务并配对。若自动连接没有发生，使用无线调试首页的连接地址进行 IP 直连。

服务器需安装新版 Android Platform Tools，确保 `adb` 在 PATH 中，或通过 `STF_ADB_PATH` 指定可执行文件完整路径。无线配对需要 Android 11+，扫码还需要 ADB mDNS 发现可用。手机与 ADB 服务器必须网络互通。

`stf local` 会将已有的 `--adb-host` 和 `--adb-port` 传递给网页服务，且默认允许网络设备；可用 `--no-allow-remote` 禁用。分布式部署时，给 `stf app` 配置相同的 `--adb-host`、`--adb-port`，并给对应的 `stf provider` 启用 `--allow-remote`。连接成功的设备由 provider 自动纳入设备列表，仍受 provider 的序列号筛选等配置约束。

接口位于 `/app/api/v1/device-connections`，使用现有的登录会话和 CSRF 保护。二维码会话按登录用户隔离，配对完成后失效。

## 网页重新启动项目

上边栏退出按钮左侧的重新启动按钮供所有已登录用户使用，不要求管理员身份。通过 `stf local` 启动的 Android 项目会停止并重新创建各个服务进程，保留启动参数和 ADB 配置。Windows 会清理服务的子进程树，Linux 使用进程终止信号。网页检测到新的网页服务后自动刷新；重启期间设备控制会短暂断开。

首次加入该功能后需要手动重启一次项目，让主进程加载重启处理逻辑。独立服务、分布式部署以及带 `--ios-config` 的项目仍由原有的服务管理器重启，网页会提示当前不支持。
