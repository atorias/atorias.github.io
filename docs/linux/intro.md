# Linux 是什么、发行版选择与学习路线

学 Linux 先要分清三件事：内核在做什么、发行版提供了什么、你每天打交道的工具是什么。这一页回答「我该用哪个发行版」「要学哪些东西」「遇到问题去哪查」。

## 1. 内核、发行版、桌面、服务器

| 名词 | 是什么 | 例子 |
| --- | --- | --- |
| **内核（kernel）** | 唯一直接管硬件资源的那层：进程调度、内存、文件系统、网络、驱动 | Linux 内核（Linus Torvalds 1991 年发起），版本号形如 `6.8.0-xx-generic` |
| **GNU 工具 / 用户态程序** | 内核之外的全部用户态世界：`bash`、`coreutils`、`systemd`、`glibc` | 说“Linux”时通常指“内核 + GNU 工具 + 桌面/服务软件” |
| **发行版（distribution）** | 内核 + 基础工具 + 包管理器 + 软件源 + 默认配置 + 支持周期的整体 | Ubuntu、Debian、Fedora、Rocky、Arch |
| **桌面环境** | 图形登录、窗口管理、面板、文件管理器 | GNOME、KDE Plasma、XFCE、Cinnamon |
| **桌面版 vs 服务器版** | 同一内核和包管理，区别在默认软件与优化方向 | 桌面版装图形/驱动/输入法，服务器版最小化、无图形、默认开 SSH |
| **WSL** | Windows 上的 Linux 子系统（运行真实 Linux 内核/用户态） | WSL2（Ubuntu、Debian 等） |

内核版本 `uname -r`；发行版信息 `cat /etc/os-release`；桌面上看内核与发行版的对应关系可以忽略——**日常写脚本、部署、排错都按发行版的包管理器和工具版本来**。

## 2. 发行版家族与选择

| 家族 | 代表发行版 | 包管理 / 软件格式 | 默认特点 | 适合 |
| --- | --- | --- | --- | --- |
| **Debian 系** | Debian、Ubuntu、Linux Mint、Kali（安全） | `apt` / `.deb`；`systemd` | 稳定、软件多、文档多；Ubuntu 有 LTS | 服务器、桌面、云主机、新手首选 |
| **RHEL 系** | RHEL、Rocky Linux、AlmaLinux、Fedora（上游）、CentOS Stream（滚动预览） | `dnf` / `.rpm`；`systemd` | 企业级、支持周期长、默认 SELinux + firewalld | 企业服务器、政企环境、RHEL 兼容认证 |
| **SUSE 系** | openSUSE Leap/Tumbleweed、SUSE Linux Enterprise | `zypper` / `.rpm`；`systemd` | YaST 管配置、企业支持强 | 欧洲企业、SAP 环境 |
| **Arch 系** | Arch Linux、Manjaro、EndeavourOS | `pacman` / `.pkg.tar.zst`；`systemd` | 滚动更新、软件最新、需要自己动手 | 想折腾、追新软件、学底层 |
| **国产/开源社区** | 麒麟 Kylin、统信 UOS、openEuler、Anolis OS、龙蜥 | `rpm`/`dnf` 或 `apt` | 信创/国产化适配、部分长期支持 | 政企、国产 CPU 平台 |
| **容器/精简** | Alpine（musl 库 + `apk`）、Distroless | 非 glibc，体积极小 | 镜像小、无包管理/无 shell（Distroless） | 容器基础镜像、学习 |

**怎么选：**

- **云服务器 / 生产**：Ubuntu LTS 或 Debian 稳定版，或 Rocky/Alma（公司用 RHEL 时）；不要追最新内核和滚动发行版。
- **个人桌面**：Ubuntu LTS / Linux Mint / Fedora Workstation；NVIDIA 显卡或国产外设多的话 Ubuntu 生态更好。
- **学习 Linux 本身**：Ubuntu LTS 或 Debian 先打基础，等熟悉后再碰 Arch，知道「每个配置文件为什么这样」。
- **公司/政企已有环境**：跟着环境走（RHEL 系命令与 Debian 系不同，见 [软件包管理](/linux/package-management.html)）。
- **WSL2**：日常在 Windows 开发时选 Ubuntu LTS 镜像即可，步骤见 [安装与初始化](/linux/install.html)。

> 不必纠结“哪个最好”。**包管理器、服务管理、权限、网络、排错**这些通用原理在所有发行版上都一样；差异集中在包管理命令、默认防火墙/SELinux、源配置和个别路径。

## 3. 版本号与支持周期怎么看

```bash
cat /etc/os-release          # PRETTY_NAME、VERSION_ID、ID、ID_LIKE
uname -r                     # 内核版本
uname -m                     # CPU 架构：x86_64 / aarch64 / riscv64
lsb_release -a               # Ubuntu/Debian 可用；最小系统可能没装
```

- **Ubuntu**：版本号 = 年份.月份，如 `24.04`；带 `LTS` 的是长期支持（约 5 年，Ubuntu Pro 可延长），非 LTS 约 9 个月；升级用 `do-release-upgrade`；
- **Debian**：主版本号，如 11/12/13，对应代号 Bookworm/Trixie；稳定版支持周期长，`stable`/`oldstable` 会有安全更新；
- **RHEL/Rocky/Alma**：主版本 8/9/10，每个主版本约 10 年生命周期，小版本 8.9/9.4 按季度发；
- **Fedora**：约每 6 个月一版，版本支持约 13 个月，适合桌面/尝鲜；
- **内核**：主线/稳定更新远快于发行版；发行版自带内核（如 Ubuntu 的 `linux-image-generic`）由发行版维护，**不要随意手动升级内核绕过发行版包管理**。

> 生产服务器选 **LTS/稳定版**，并在维护窗口升级；升级前先看发行版 release notes，再在测试机验证。

## 4. 一个程序员需要学到什么

把 Linux 能力拆成 5 层，由下往上：

| 层 | 内容 | 站内页面 |
| --- | --- | --- |
| 1. 会操作 | 目录、路径、文件、文本处理、编辑器、压缩 | [目录结构](/linux/filesystem.html)、[Shell](/linux/shell.html)、[查找与文本处理](/linux/find-text.html)、[Vim/Nano](/linux/vim.html)、[常用命令速查](/linux/commands.html) |
| 2. 能写自动化 | 权限、Bash、cron/systemd timer | [权限系统](/linux/permissions.html)、[Bash 脚本](/linux/bash-scripting.html)、[定时任务](/linux/cron.html) |
| 3. 能装能配 | 软件包、编译与动态库、systemd、启动内核、存储 | [软件包管理](/linux/package-management.html)、[编译动态库](/linux/compile.html)、[systemd](/linux/systemd.html)、[启动与内核](/linux/boot-kernel.html)、[磁盘与文件系统](/linux/filesystems.html)、[高级存储](/linux/storage-advanced.html) |
| 4. 能连能调 | 网络、SSH、防火墙、性能、日志排错、安全 | [网络基础](/linux/network.html)、[网络配置与防火墙](/linux/network-config.html)、[SSH](/linux/ssh.html)、[性能监控](/linux/performance.html)、[日志与排错](/linux/logs-debug.html)、[安全加固](/linux/security.html) |
| 5. 能扛事 | 故障案例、备份恢复、容器、内核底层、桌面 | [故障案例库](/linux/cases.html)、[备份恢复](/linux/backup.html)、[容器与虚拟化](/linux/containers.html)、[内核与底层](/linux/kernel.html)、[桌面 Linux](/linux/desktop.html) |

**推荐学习路线（每步都动手敲一遍）：**

1. **装一台可用环境**：[安装与初始化](/linux/install.html)（云主机/WSL2 都行），能 SSH 登录、有 sudo 权限；
2. **地图与命令**：[目录结构](/linux/filesystem.html) → [Shell 与命令行基础](/linux/shell.html) → [常用命令速查](/linux/commands.html)；
3. **权限（最容易踩坑）**：[Linux 权限系统](/linux/permissions.html) → 能独立排查 `Permission denied`、nginx 403；
4. **装东西与编译**：[软件包管理](/linux/package-management.html) → [编译、动态库与依赖](/linux/compile.html)；
5. **日常效率**：[查找与文本处理](/linux/find-text.html)、[压缩](/linux/compress.html)、[时间](/linux/time.html)、[Vim](/linux/vim.html)、[Bash 脚本](/linux/bash-scripting.html)、[定时任务](/linux/cron.html)；
6. **系统与网络**：[进程与端口](/linux/process-ports.html) → [systemd](/linux/systemd.html) → [磁盘文件系统](/linux/filesystems.html) → [网络基础](/linux/network.html) → [网络配置](/linux/network-config.html) → [SSH](/linux/ssh.html)；
7. **排错与安全**：[日志与性能排错](/linux/logs-debug.html) → [性能监控](/linux/performance.html) → [故障案例库](/linux/cases.html) → [自测题](/linux/quiz.html) → [安全加固](/linux/security.html)；
8. **进阶按需**：[备份恢复](/linux/backup.html)、[容器](/linux/containers.html)、[内核底层](/linux/kernel.html)、[桌面](/linux/desktop.html)、[服务专题索引](/linux/service-index.html)。

## 5. 术语与文档地图

- 常用术语（inode、PID、fd、TTY、unit、SUID、LVM、namespace、cgroup…）见 [术语表](/linux/glossary.html)；
- 按 29 个大类组织的完整目录见 [Linux 落地页](/linux/)；服务/中间件专题见 [服务专题索引](/linux/service-index.html)；
- 通用基础（字符编码、正则、USB、许可证）在 [基础知识](/foundation/)；Nginx/MySQL/Redis/部署在 [运维](/ops/)、[开发](/dev/)；Docker 实例在 [工具](/tools/docker.html)。

## 6. 怎么查资料、怎么问问题

**先查本机**（比搜索引擎快，且与你的版本一致）：

```bash
man ls                      # 命令手册：/ 搜索、n 下一个、q 退出
man 5 fstab                 # 配置文件格式（第 5 节）
man 7 signal                # 概念、信号（第 7 节）
ls --help                   # 快速选项
man -k passwd               # 按关键词搜手册（apropos passwd）
tldr tar                    # 社区精简示例（apt install tldr / dnf install tldr，或 tldr --update）
/usr/share/doc/<包名>/      # 发行版自带的 README、examples
rpm -ql nginx / dpkg -L nginx   # 包里的文件
```

**再查线上**：发行版官方文档（Ubuntu/Debian/RHEL 文档、Arch Wiki）、软件的官方文档/`--help`/示例配置、man 手册页；注意版本和发行版，很多“复制就能用”的答案在别的发行版上未必成立。

**问问题时带上这些信息**（能省掉十轮来回）：

```bash
cat /etc/os-release         # 发行版与版本
uname -a                    # 内核与架构
whoami; id                  # 当前用户与组
systemctl --version         # systemd 版本（若要查服务）
# 命令原样 + 完整报错（不要只贴一句“报错了”）
# 已经试过什么、期望什么
```

**问的方式**：目标（我想让 nginx 反代到 8080）→ 现象（curl 返回 502）→ 实际命令与完整输出 → 相关配置片段（脱敏）→ 已排查项（端口在监听、访问日志是什么）。在线提问时用占位符替换真实 IP/域名/口令/私钥。

> 相关：[术语表](/linux/glossary.html)、[常用命令速查](/linux/commands.html)、[Linux 落地页](/linux/)、[安装与初始化](/linux/install.html)、[故障案例库](/linux/cases.html)、[自测题与检查清单](/linux/quiz.html)。
