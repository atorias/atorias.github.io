# Linux

给程序员的 Linux 完整基础体系：从「Linux 是什么、怎么装、命令怎么写」到「权限、脚本、systemd、磁盘存储、网络、SSH、服务、性能、排错案例、安全、备份、容器、内核底层、桌面」。按下面的路线读一遍、每个实验动手做一遍，日常开发和排查服务器问题就不靠猜了。

> 第一次来：先看 [Linux 是什么与发行版](/linux/intro.html) → [安装与初始化](/linux/install.html) 建好环境；忘了命令翻 [常用命令速查](/linux/commands.html)；要抄配置/脚本用 [模板与速查](/linux/templates.html)。

## 入门

<div class="card-grid">

<a class="card" href="/linux/commands.html">
  <h3>常用命令速查</h3>
  <p>按场景一页速查：文件、文本、进程/端口、lsof 专题、权限、磁盘、网络、systemd、软件包；忘了就查</p>
</a>

<a class="card" href="/linux/templates.html">
  <h3>模板与速查</h3>
  <p>快捷键、权限数字、systemd unit、Bash 脚本、cron、Nginx、MySQL 模板；路径、术语、核心命令家族</p>
</a>

<a class="card" href="/linux/intro.html">
  <h3>Linux 是什么与发行版</h3>
  <p>内核/发行版/桌面/服务器区别、发行版家族与选择、学习路线、怎么查资料与提问</p>
</a>

<a class="card" href="/linux/glossary.html">
  <h3>术语表</h3>
  <p>中英对照：inode、PID、fd、TTY、unit、SUID、LVM、namespace、cgroup、容器、网络…</p>
</a>

<a class="card" href="/linux/filesystem.html">
  <h3>目录结构（FHS）</h3>
  <p>根目录总览、/etc、/proc /sys /dev、/var、/usr；路径/硬软链/inode/挂载点、ls -l/stat/namei、文件类型/shebang/magic</p>
</a>

<a class="card" href="/linux/shell.html">
  <h3>Shell 与命令行基础</h3>
  <p>登录读哪些配置、环境变量与 PATH、引号/转义、重定向/管道、子 shell/eval、退出码、历史/快捷键、常见报错</p>
</a>

</div>

## 日常操作

<div class="card-grid">

<a class="card" href="/linux/find-text.html">
  <h3>查找与文本处理</h3>
  <p>grep / find / sed / awk / cut / sort / uniq / tr / xargs / jq；diff/patch、编码换行、批量重命名</p>
</a>

<a class="card" href="/linux/compress.html">
  <h3>压缩与归档</h3>
  <p>tar 常用参数、gzip、zip / unzip、xz / zstd、解压到指定目录</p>
</a>

<a class="card" href="/linux/time.html">
  <h3>时间与时区</h3>
  <p>timedatectl、chrony、RTC 为什么用 UTC；NTP 与自动同步</p>
</a>

<a class="card" href="/linux/vim.html">
  <h3>Vim / Nano 与编辑器</h3>
  <p>Vim 模式/移动/编辑/查找替换、vimrc/插件/LSP；Nano 快捷键；其他编辑器比较与远程编辑</p>
</a>

</div>

## 安装与软件

<div class="card-grid">

<a class="card" href="/linux/install.html">
  <h3>安装、发行版与初始化</h3>
  <p>云服务器/虚拟机/WSL2/双系统/Live USB、cloud-init、最小安装、RHEL 差异、换源、首次登录安全清单、重装/快照</p>
</a>

<a class="card" href="/linux/package-management.html">
  <h3>软件包管理</h3>
  <p>apt/dpkg 与 dnf/rpm 对照、源与 GPG、本地包、源码安装、snap/flatpak/AppImage、私有仓库、锁/缓存、安装日志</p>
</a>

<a class="card" href="/linux/compile.html">
  <h3>编译、动态库与依赖</h3>
  <p>gcc/make/CMake、静态库与 .so、ldd/rpath/LD_LIBRARY_PATH、pkg-config、gdb、nm/objdump/readelf、Makefile、ccache</p>
</a>

<a class="card" href="/linux/dev-env.html">
  <h3>开发环境与常用工具</h3>
  <p>dotfiles/stow、tmux/screen、Git 配置、语言环境（venv/uv/nvm/pnpm/Go/rustup）、命令行工具集、远程开发、devcontainer、WSL2</p>
</a>

</div>

## 用户与系统

<div class="card-grid">

<a class="card" href="/linux/permissions.html">
  <h3>Linux 权限系统</h3>
  <p>用户/组、rwx、特殊位、umask、ACL、capabilities、sudo；nginx 403、MySQL、Docker 权限实验与排查</p>
</a>

<a class="card" href="/linux/process-ports.html">
  <h3>进程、信号与资源</h3>
  <p>ps/top/线程、/proc/pid、信号/作业控制、nice/taskset、ulimit/limits.conf、守护进程、supervisord、cgroups v2</p>
</a>

<a class="card" href="/linux/systemd.html">
  <h3>systemd 与服务管理</h3>
  <p>开机流程、unit 类型/目录、service、target、journalctl、timer、socket/path/mount、journald 持久化、systemd-analyze/coredump、救援</p>
</a>

<a class="card" href="/linux/boot-kernel.html">
  <h3>启动、内核与硬件</h3>
  <p>UEFI/Secure Boot、GRUB、内核/initramfs、模块、sysctl、uevent/udev、硬件信息、内核升级、启动失败救援、编译与驱动</p>
</a>

<a class="card" href="/linux/bash-scripting.html">
  <h3>Bash 脚本基础</h3>
  <p>变量/参数、判断、循环、函数、set -euo pipefail、trap、模板、坑；getopts、数组、flock、并发、bats/CI</p>
</a>

<a class="card" href="/linux/cron.html">
  <h3>定时任务与自动化</h3>
  <p>crontab 语法、系统级 cron、环境/日志/并发坑、systemd timer、at、anacron、示例库、工程化与安全</p>
</a>

</div>

## 磁盘与备份

<div class="card-grid">

<a class="card" href="/linux/filesystems.html">
  <h3>磁盘、分区与文件系统</h3>
  <p>设备名、分区/格式化/挂载、fstab、ext4/xfs/tmpfs、df/du/inode、软硬链接、fsck/xfs_repair、挂载选项、swap、云盘扩容</p>
</a>

<a class="card" href="/linux/storage-advanced.html">
  <h3>高级存储与网络文件系统</h3>
  <p>LVM 扩卷/快照、RAID、LUKS、NFS/CIFS/SSHFS、quota、云盘扩容与数据盘迁移、swap/tmpfs 进阶</p>
</a>

<a class="card" href="/linux/disk-cleanup.html">
  <h3>磁盘与文件清理</h3>
  <p>lsblk/df 看磁盘、du 找大目录、find 按日期批量打包/删除/移动、日志与缓存清理</p>
</a>

<a class="card" href="/linux/backup.html">
  <h3>备份、恢复与灾难演练</h3>
  <p>3-2-1/RPO/RTO、tar/rsync/restic/borg、MySQL/Redis 备份、云快照、恢复演练、误删恢复、Live 救援、加密权限、调度监控、脚本模板</p>
</a>

</div>

## 网络与服务

<div class="card-grid">

<a class="card" href="/linux/network.html">
  <h3>网络基础与排查</h3>
  <p>IP/子网/端口/TCP/UDP/NAT/DNS、ip/ss/dig/curl/nc/tcpdump、防火墙位置、由下往上的排查顺序与错误对照</p>
</a>

<a class="card" href="/linux/network-config.html">
  <h3>网络配置、防火墙与代理</h3>
  <p>Netplan、NetworkManager/nmcli、ifcfg/interfaces、ufw/firewalld/nftables/iptables、代理、端口速查、WireGuard</p>
</a>

<a class="card" href="/linux/ssh.html">
  <h3>SSH 与远程操作</h3>
  <p>密钥/agent/多密钥、~/.ssh/config、scp/rsync/sftp、端口转发、tmux、跳板机、ControlMaster、远程开发、Mosh、CA、非交互、加固</p>
</a>

<a class="card" href="/linux/services.html">
  <h3>服务专题：Linux 系统侧</h3>
  <p>服务 8 问、运行用户/目录、systemd 托管、端口规划/Nginx 反代、Nginx/MySQL/Redis/Go/Docker 系统侧、备份/健康检查/排错</p>
</a>

<a class="card" href="/linux/service-index.html">
  <h3>服务专题索引</h3>
  <p>Nginx/MySQL/Redis/Go/Docker、运维/开发/工具文档索引、新增服务的 10 步检查表与阅读路线</p>
</a>

<a class="card" href="/linux/containers.html">
  <h3>容器与虚拟化</h3>
  <p>VM vs 容器、namespace/cgroup、Docker/Podman 权限/网络/卷、Dockerfile/Compose、排错、安全、KVM/LXC/cloud-init/K8s 入门</p>
</a>

</div>

## 排错与性能

<div class="card-grid">

<a class="card" href="/linux/logs-debug.html">
  <h3>日志与性能排错</h3>
  <p>日志位置、journalctl、rsyslog、资源命令、strace/ltrace、logrotate、分层排查、常见错误、故障案例入口</p>
</a>

<a class="card" href="/linux/performance.html">
  <h3>性能监控与调优</h3>
  <p>USE 方法、CPU/内存/IO/网络指标、sar、strace/perf/火焰图、sysctl/ulimit/cgroup 调优、实战场景、压测与观测工具</p>
</a>

<a class="card" href="/linux/cases.html">
  <h3>故障案例库</h3>
  <p>12 类场景：CPU 100%、OOM、磁盘满、服务起不来、403/502、网络/DNS/证书、SSH 被锁、cron、启动救援、扩容、入侵排查</p>
</a>

<a class="card" href="/linux/quiz.html">
  <h3>自测题与检查清单</h3>
  <p>命令/权限/网络/systemd/容器/备份自测题与答案、15 个动手实验、面试题、上线前/排障中/复盘清单</p>
</a>

</div>

## 安全与进阶

<div class="card-grid">

<a class="card" href="/linux/security.html">
  <h3>安全加固与审计</h3>
  <p>基线、fail2ban、auditd、入侵排查、SUID/world-writable 审计、SELinux/AppArmor、PAM、完整性校验、证书、补丁、应急响应、基线脚本</p>
</a>

<a class="card" href="/linux/kernel.html">
  <h3>内核与底层进阶</h3>
  <p>内核结构/系统调用、sysctl、namespace/cgroup v2、eBPF/bpftrace/perf/火焰图、模块、内核编译、Netfilter、VFS/文件系统、内存管理、性能方法学</p>
</a>

<a class="card" href="/linux/desktop.html">
  <h3>桌面 Linux（可选）</h3>
  <p>GNOME/KDE/XFCE、Wayland/X11/GPU 驱动、中文/输入法、蓝牙/打印/摄像头、软件安装、主题、常见桌面问题、双系统时间</p>
</a>

</div>

## 推荐学习路线与「学完能做什么」

**路线（每步都动手）：**

1. **建环境**：[安装与初始化](/linux/install.html)（云主机/虚拟机/WSL2），能 SSH 登录、有 sudo；
2. **建立地图**：[Linux 是什么与发行版](/linux/intro.html) → [术语表](/linux/glossary.html) → [目录结构（FHS）](/linux/filesystem.html) → [Shell 与命令行基础](/linux/shell.html) → [常用命令速查](/linux/commands.html)；
3. **权限（面试/线上高频）**：[Linux 权限系统](/linux/permissions.html)，能独立排查 `Permission denied`、nginx 403、MySQL 目录权限；
4. **装东西/编译**：[软件包管理](/linux/package-management.html) → [编译、动态库与依赖](/linux/compile.html)；
5. **日常效率**：[查找与文本处理](/linux/find-text.html) → [Vim / Nano](/linux/vim.html) → [压缩](/linux/compress.html) → [时间](/linux/time.html) → [Bash 脚本](/linux/bash-scripting.html) → [定时任务](/linux/cron.html)；
6. **系统与存储**：[进程、信号与资源](/linux/process-ports.html) → [systemd](/linux/systemd.html) → [启动、内核与硬件](/linux/boot-kernel.html) → [磁盘、分区与文件系统](/linux/filesystems.html) → [高级存储](/linux/storage-advanced.html) → [磁盘清理](/linux/disk-cleanup.html)；
7. **网络与远程**：[网络基础与排查](/linux/network.html) → [网络配置、防火墙与代理](/linux/network-config.html) → [SSH 与远程操作](/linux/ssh.html)；
8. **服务与排错**：[服务专题](/linux/services.html) → [日志与性能排错](/linux/logs-debug.html) → [性能监控与调优](/linux/performance.html) → [故障案例库](/linux/cases.html) → [自测题](/linux/quiz.html)；
9. **工程保障**：[安全加固与审计](/linux/security.html) → [备份、恢复与灾难演练](/linux/backup.html) → [容器与虚拟化](/linux/containers.html) → [开发环境与工具](/linux/dev-env.html)；
10. **进阶/选学**：[内核与底层进阶](/linux/kernel.html)、[桌面 Linux](/linux/desktop.html)、[服务专题索引](/linux/service-index.html)，平时查 [模板与速查](/linux/templates.html)。

**学完之后应该能做到：**

- 独立完成云主机/虚拟机/WSL2 的安装初始化、SSH 密钥登录、防火墙与首次登录加固；
- 看懂 `ls -l`/`stat`/`namei`，独立处理用户/组、umask、ACL、sudo、SUID、nginx `/var/www`、MySQL 数据目录权限问题；
- 用 apt/dnf（含源码、snap/flatpak）安装软件，排查源/依赖/动态库/头文件/链接问题，读懂 `ldd`/`rpath`；
- 写出 50~200 行可维护的 Bash 脚本（参数、判断、循环、函数、`set -euo pipefail`、`trap`、日志、`flock`、shellcheck/bats）；
- 用 `grep/find/sed/awk/cut/sort/uniq/xargs/jq` 做文本统计与批处理，处理编码/换行/批量改名；
- 用 systemd 托管服务、写 timer/socket、查 journal、定位启动失败，能从 GRUB/rescue 处理常见启动与 fstab 问题；
- 看懂磁盘/分区/挂载/fstab，处理 `df` vs `du`、inode 满、已删未释放、fsck/xfs_repair、LVM/RAID/LUKS、NFS/CIFS、云盘扩容；
- 用 `ip/ss/dig/curl/nc/tcpdump` 按顺序定位网络问题，配置 Netplan/nmcli 与 ufw/firewalld/nftables，配代理；
- 熟练 SSH 密钥/agent/config、跳板机、端口转发、rsync、tmux，能用 VS Code Remote-SSH/Gateway 远程开发；
- 用 `top/free/vmstat/iostat/sar/perf/strace/lsof/dmesg` 定位 CPU/内存/IO/句柄/网络问题，写排查/复盘记录；
- 按 3-2-1 设计备份、用 restic/borg/rsync/mysqldump 做备份并做恢复演练；
- 按安全基线加固系统、用 fail2ban/auditd/SELinux/AppArmor/PAM/完整性校验与入侵排查清单处理安全事件；
- 用 Docker/Podman 构建/运行/编排容器，理解 namespace/cgroup/权限/网络/卷，能排查容器 OOM、权限、端口、DNS；
- 管理 dotfiles、语言环境、tmux/命令行工具，理解内核/性能/容器底层概念，能准备 Linux 面试与自测题。

## 按目标找文档

| 我要解决/想学 | 先看 |
| --- | --- |
| 怎么装 Linux / WSL2 / 云服务器初始化 | [安装与初始化](/linux/install.html) |
| 命令忘了 / 查 lsof / 端口被谁占 | [常用命令速查](/linux/commands.html)、[进程、信号与资源](/linux/process-ports.html) |
| Permission denied / nginx 403 / sudo | [Linux 权限系统](/linux/permissions.html) |
| 装不上包 / 换源 / 编译报找不到库 | [软件包管理](/linux/package-management.html)、[编译、动态库与依赖](/linux/compile.html) |
| 写脚本 / 定时任务不跑 | [Bash 脚本基础](/linux/bash-scripting.html)、[定时任务](/linux/cron.html) |
| 服务起不来 / systemd / 日志 | [systemd](/linux/systemd.html)、[日志与性能排错](/linux/logs-debug.html)、[故障案例库](/linux/cases.html) |
| 磁盘满 / 扩盘 / LVM / NFS / 挂载 | [磁盘、分区与文件系统](/linux/filesystems.html)、[高级存储](/linux/storage-advanced.html)、[磁盘清理](/linux/disk-cleanup.html) |
| 网络不通 / DNS / 防火墙 / 代理 | [网络基础](/linux/network.html)、[网络配置](/linux/network-config.html) |
| SSH 登录/免密/跳板/隧道 | [SSH 与远程操作](/linux/ssh.html) |
| CPU 高 / 内存 OOM / IO 慢 | [性能监控与调优](/linux/performance.html)、[故障案例库](/linux/cases.html) |
| 备份/恢复/误删/系统救援 | [备份、恢复与灾难演练](/linux/backup.html)、[启动、内核与硬件](/linux/boot-kernel.html) |
| 安全加固/入侵排查/证书 | [安全加固与审计](/linux/security.html) |
| Docker/Compose/容器权限/K8s 入门 | [容器与虚拟化](/linux/containers.html)、[Docker](/tools/docker.html) |
| Nginx/MySQL/Redis/Go 服务系统侧 | [服务专题](/linux/services.html)、[服务专题索引](/linux/service-index.html) |
| dotfiles/远程开发/命令行工具 | [开发环境与常用工具](/linux/dev-env.html) |
| 自测/面试/检查清单 | [自测题与检查清单](/linux/quiz.html) |
| 看模板抄配置 | [模板与速查](/linux/templates.html) |
| 内核/性能原理/Netfilter/eBPF | [内核与底层进阶](/linux/kernel.html) |
| 桌面/显卡/输入法/双系统时间 | [桌面 Linux](/linux/desktop.html) |

## 29 个主题 → 页面索引

| # | 主题 | 页面 |
| --- | --- | --- |
| 01 | 入门与学习路线 | [Linux 是什么与发行版](/linux/intro.html)、[术语表](/linux/glossary.html) |
| 02 | 安装、发行版与初始化 | [安装、发行版与初始化](/linux/install.html) |
| 03 | 目录结构（FHS） | [目录结构（FHS）](/linux/filesystem.html) |
| 04 | 命令行与 Shell 基础 | [Shell 与命令行基础](/linux/shell.html) |
| 05 | 文件操作与文本处理 | [查找与文本处理](/linux/find-text.html)、[压缩与归档](/linux/compress.html)、[常用命令速查](/linux/commands.html) |
| 06 | 编辑器 Vim / Nano | [Vim / Nano 与编辑器](/linux/vim.html) |
| 07 | Bash 脚本与自动化 | [Bash 脚本基础](/linux/bash-scripting.html) |
| 08 | 用户、组与权限 | [Linux 权限系统](/linux/permissions.html)、[安全加固与审计](/linux/security.html) |
| 09 | 进程、信号与作业控制 | [进程、信号与资源](/linux/process-ports.html) |
| 10 | systemd 与服务管理 | [systemd 与服务管理](/linux/systemd.html) |
| 11 | 软件包管理与软件源 | [软件包管理](/linux/package-management.html) |
| 12 | 编译、动态库与依赖 | [编译、动态库与依赖](/linux/compile.html) |
| 13 | 磁盘、分区、文件系统与挂载 | [磁盘、分区与文件系统](/linux/filesystems.html)、[高级存储与网络文件系统](/linux/storage-advanced.html)、[磁盘与文件清理](/linux/disk-cleanup.html) |
| 14 | 启动流程、内核与硬件 | [启动、内核与硬件](/linux/boot-kernel.html) |
| 15 | 性能监控与调优 | [性能监控与调优](/linux/performance.html)、[日志与性能排错](/linux/logs-debug.html) |
| 16 | 网络基础与配置 | [网络基础与排查](/linux/network.html)、[网络配置、防火墙与代理](/linux/network-config.html) |
| 17 | SSH 与远程操作 | [SSH 与远程操作](/linux/ssh.html) |
| 18 | 网络服务在 Linux 上的系统侧 | [服务专题：Linux 系统侧](/linux/services.html) |
| 19 | 日志、监控与故障排查 | [日志与性能排错](/linux/logs-debug.html)、[故障案例库](/linux/cases.html) |
| 20 | 安全加固与审计 | [安全加固与审计](/linux/security.html) |
| 21 | 定时任务与自动化 | [定时任务与自动化](/linux/cron.html) |
| 22 | 备份、恢复与灾难演练 | [备份、恢复与灾难演练](/linux/backup.html) |
| 23 | 容器与虚拟化（Linux 视角） | [容器与虚拟化](/linux/containers.html) |
| 24 | 开发环境与常用工具 | [开发环境与常用工具](/linux/dev-env.html) |
| 25 | 常见故障案例与实战题库 | [故障案例库](/linux/cases.html)、[自测题与检查清单](/linux/quiz.html) |
| 26 | 速查表、模板库与术语表 | [常用命令速查](/linux/commands.html)、[模板与速查](/linux/templates.html)、[术语表](/linux/glossary.html) |
| 27 | 内核与底层进阶（可选） | [内核与底层进阶](/linux/kernel.html) |
| 28 | 桌面 Linux（可选） | [桌面 Linux](/linux/desktop.html) |
| 29 | 中间件/服务专题索引 | [服务专题索引](/linux/service-index.html) |

> 通用基础（字符编码、正则表达式、USB 接口、开源许可证）在 [基础知识](/foundation/)；Nginx、MySQL、Redis、部署等专题在 [开发](/dev/)、[运维](/ops/)；Docker 实例在 [工具](/tools/docker.html)。本分区共 38 页：**入门 7、日常操作 4、安装与软件 4、用户与系统 6、磁盘与备份 4、网络与服务 6、排错与性能 4、安全与进阶 3**。