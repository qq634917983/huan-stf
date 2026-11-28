# huan-stf 与原版 STF 的区别

本仓库是 [DeviceFarmer/STF](https://github.com/DeviceFarmer/stf) 的衍生版本，维护仓库为 [qq634917983/huan-stf](https://github.com/qq634917983/huan-stf)。本次变更以原版提交 `512685907e484928be8fb3d64fb9d6d52b31f0a6` 为比较基线，保留上游历史、版权声明与 Apache-2.0 许可证。

## 新增和调整

| 功能 | 比较基线中的行为 | 本版本的变化 |
| --- | --- | --- |
| 网页添加 Android 设备 | 由 provider 跟踪已接入 ADB 的设备，设备页没有本版本的添加弹窗 | 设备页右上角增加“+”，支持 USB 检测、IPv4 直连、六位配对码和手机扫描配对二维码 |
| USB 添加 | 设备连接服务器并完成 USB 调试授权后被 provider 发现 | 提供检测入口，并显示未连接、未授权等状态；不会把浏览器所在电脑的 USB 当作服务器 USB |
| 无线连接 | 可通过外部 ADB 命令连接，provider 需允许网络设备 | 网页输入 IP 和端口；配对页区分配对端口与连接端口，可在配对后立即直连 |
| 二维码配对 | 没有本版本新增的网页配对接口 | 服务端生成两分钟有效的配对二维码，按登录用户隔离会话，扫码后通过 mDNS 查找手机配对服务 |
| ADB 初始化 | 依赖已有 ADB 环境 | 增加 `npm run init`，自动查找 ADB，缺失时下载官方 Android Platform Tools，保存项目级路径配置 |
| ADB 路径 | 没有本版本的项目配置解析器 | `--adb-path`、`STF_ADB_PATH`、`.stf/adb.json`、SDK 环境变量和 PATH 统一解析，供 adbkit、网页连接及诊断使用 |
| 本地网络设备 | 默认需要显式允许网络设备 | `stf local` 默认允许网络设备，可通过 `--no-allow-remote` 禁用 |
| 局域网访问地址 | 本地启动的对外 URL 默认使用 localhost | 默认检测局域网 IPv4，网页入口监听 `0.0.0.0:7100`，可用 `--public-ip` 指定网卡地址；防火墙需放行网页、WebSocket 和设备端口 |
| 网页重新启动 | 没有本版本的重启入口 | 上边栏“退出”左侧增加重启按钮；所有已登录用户均可重启本地 Android 项目的服务进程，网页服务恢复后自动刷新 |
| 本地账号登录 | 使用姓名和邮箱进行 mock 登录 | 改用用户名和密码，密码使用 scrypt 加盐哈希，关联原有账号以保留设备权限；不再接受邮箱作为密码登录 |
| 网页账号管理 | 没有本版本的本地密码管理页面 | 增加「设置 → 账号管理」，所有用户可验证当前密码后修改自身登录名和密码；管理员可创建普通账号、修改其他账号和重置密码 |
| 账号初始化 | 没有本版本的密码账号初始化命令 | 增加 `account --bootstrap` 迁移已有身份，以及 `account 用户名` 创建/重置登录凭据，初始密码只写入本机忽略目录 |
| Windows 重启 | 终止父进程可能遗留设备子进程 | 主动停止服务时清理子进程树；Linux 保留信号终止方式 |

## ADB 的作用

原版 STF 已使用 `@devicefarmer/adbkit` 与 ADB Server 通信，借助 ADB 发现设备、部署手机组件并建立控制通道。本版本沿用这些机制。新增的网页连接接口当前通过配置好的 ADB 可执行文件执行连接、配对和 mDNS 查询，尚未全部改为 adbkit 方法。

生成二维码图片本身不需要 ADB；扫码后的发现与配对需要 ADB。HTTP 404 应检查接口路由、代理和运行进程是否加载新代码，不能归因于缺少 ADB。

## 安装与使用

先按原版文档准备 Node.js、RethinkDB 等依赖，再在源码根目录运行：

```sh
npm ci
npm run init
node lib/cli/index.js migrate
node lib/cli/index.js account --bootstrap
npm run local
```

已有 ADB 可以直接指定路径：

```powershell
# Windows
node lib/cli/index.js init --adb-path "C:\Android SDK\platform-tools\adb.exe"
```

```sh
# Linux，包括由系统包管理器安装 ADB 的 ARM64 主机
node lib/cli/index.js init --adb-path /usr/bin/adb
```

自动下载支持 Windows、Linux x64 和 macOS。Linux 下载后设置执行权限；USB 使用仍需要主机的 udev 规则及用户访问权限。不要把 Windows 的 ADB 配置复制到 Linux 或容器。`.stf/` 内的配置和工具、本机编辑器记录、依赖目录及运行数据均不上传仓库或 npm 包。

## 适用范围与验证情况

- 无线配对要求 Android 11+；扫码需要新版 ADB 和可用的 mDNS。设备应与 ADB 服务器网络互通。
- 分布式部署中，网页服务应连接正确的 ADB Server，对应 provider 需启用 `--allow-remote`。既有序列号筛选等配置仍然生效。
- 网页重启目前支持通过 `stf local` 启动的 Android 项目。独立服务、分布式部署和带 `--ios-config` 的项目仍使用原有服务管理器重启。
- 首次加入重启功能后，需要手动重启一次，以加载主进程中的重启逻辑。按钮重启服务进程，不会自动执行依赖安装或源码构建。
- 已进行 TypeScript 检查、生产构建，以及设备接口、路径解析、重启权限和按钮相关测试；已在 Windows 执行 ADB 初始化。Linux 路径逻辑有自动化测试，Linux 真机 USB、无线扫码及完整服务重启尚未全面实测。

## 账号与权限说明

- 默认本地登录已不接受姓名加邮箱的旧请求，原有邮箱仅作为内部身份关联，以保留设备权限、分组和设置。
- 账号初始化后的凭据位于 `.stf/initial-accounts.txt`，不上传仓库。详细初始化、创建和密码重置方式见 [本地账号管理](local-accounts.md)。
- 普通用户只能查看、修改自己的账号；修改自身账号需要当前密码。管理员创建的新账号默认是普通用户。
- 重启权限与账号管理权限分开：所有已登录用户都可以重启项目，未登录请求仍被拦截。
- 不提供公开注册入口，现有登录会话不会因为修改密码自动全部退出。手机正常联网也不等于 ADB 已连接，系统重启后可通过设备页重新直连。

更多操作步骤见 [添加设备说明](add-devices.md)。原版已有的 React/Mantine 界面、Android 远程控制及实验性 iOS 能力，不作为本次新增功能宣称。
