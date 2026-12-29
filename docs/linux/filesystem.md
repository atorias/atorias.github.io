# 目录结构（FHS）

Linux 的文件系统是一棵以 `/` 为根的树，FHS（Filesystem Hierarchy Standard）约定了每个目录的用途。
现代 Ubuntu / Debian 做了 **usrmerge**：`/bin`、`/sbin`、`/lib`、`/lib64` 往往只是指向 `/usr/...` 的软链接（`ls -ld /bin` 可以看到）。

> 目录的属主、`x` 权限怎么影响访问，见 [Linux 权限系统](/linux/permissions.html)；本文只讲“什么东西放在哪儿”。

## 总览

| 目录 | 干什么的 | 一句话 |
| --- | --- | --- |
| `/` | 根目录 | 一切的起点 |
| `/boot` | 内核、initramfs、GRUB 配置 | 开机用 |
| `/etc` | 系统和程序的全局配置 | 改配置来这里 |
| `/home`、`/root` | 普通用户 / root 的家目录 | 用户数据 |
| `/usr` | 系统级程序、库、文档 | 只读为主 |
| `/var` | 运行中会变化的数据：日志、缓存、数据库 | 会越来越大 |
| `/tmp` | 临时文件，重启可能被清空 | 别放重要东西 |
| `/opt` | 第三方独立软件（整目录安装） | 比如 /opt/august |
| `/srv` | 本机对外提供服务的数据 | 网站 / 文件服务 |
| `/proc`、`/sys` | 内核与设备的虚拟文件系统（在内存里） | 不是真文件 |
| `/dev` | 设备文件 | 一切皆文件 |
| `/run` | 本次启动以来的运行时数据（pid、socket） | 重启就没 |
| `/media`、`/mnt` | 自动挂载点 / 手动临时挂载点 | U 盘、光盘 |
| `/lost+found` | 非正常关机后 fsck 找回的碎片 | 一般空着 |

## 程序、命令与库

| 目录 | 说明 |
| --- | --- |
| `/bin` | 最基础的普通用户命令：`ls`、`cp`、`cat`……（通常是 `/usr/bin` 的软链） |
| `/sbin` | 系统管理命令：`shutdown`、`reboot`、`fsck`……（通常是 `/usr/sbin` 的软链） |
| `/lib`、`/lib64` | 基础命令依赖的共享库，类似 Windows 的 DLL（通常是 `/usr/lib` 的软链） |
| `/usr/bin` | 发行版包管理器安装的用户命令 |
| `/usr/sbin` | 发行版包管理器安装的系统管理命令（`nginx`、`sshd` 等） |
| `/usr/lib` | 动态库、静态库、systemd 单元文件、驱动模块等 |
| `/usr/include` | C 头文件（编译第三方源码时用） |
| `/usr/local` | 管理员手动安装的软件（源码编译默认前缀）；下面同样是 `bin/`、`lib/`、`include/` |
| `/usr/share` | 架构无关的共享数据：文档（`/usr/share/doc`）、man 手册、图标、locale |
| `/usr/src` | 源码，例如内核源码 |

## 配置：`/etc`

程序启动时先读用户家目录的配置，没有再读 `/etc` 下的全局配置。

| 文件 / 目录 | 说明 |
| --- | --- |
| `/etc/os-release` | 发行版、版本号、代号（`cat /etc/os-release`） |
| `/etc/hostname` | 主机名 |
| `/etc/hosts` | 本地静态域名解析 |
| `/etc/resolv.conf` | DNS 服务器地址 |
| `/etc/fstab` | 开机自动挂载表 |
| `/etc/passwd` | 用户账号（不含口令） |
| `/etc/shadow` | 加密口令，仅 root 可读 |
| `/etc/group` | 用户组 |
| `/etc/sudoers`、`/etc/sudoers.d/` | sudo 权限，用 `visudo` 修改 |
| `/etc/profile`、`/etc/profile.d/` | 全局 shell 环境变量 |
| `/etc/shells` | 系统认可的登录 shell 列表 |
| `/etc/skel/` | 新建用户时拷贝到家目录的模板 |
| `/etc/systemd/system/` | 管理员自定义的 systemd 单元 |
| `/etc/ssh/sshd_config` | SSH 服务配置（见 [SSH 加固](/ops/security/ssh-hardening.html)） |
| `/etc/nginx/` | Nginx 配置（见 [Nginx](/ops/linux/nginx-apt.html)） |
| `/etc/apt/`、`/etc/yum.repos.d/` | 包管理器的源配置（见 [软件包管理](/linux/package-management.html)） |
| `/etc/logrotate.d/` | 日志轮转规则 |
| `/etc/crontab` | 系统级定时任务 |

> 老教材里常见的 `/etc/inittab`、`/etc/syslog.conf`、`/etc/printcap`、`/etc/xinetd.d` 等属于 SysV init 时代，systemd 的发行版基本不用了。

## 设备与虚拟文件系统：`/dev`、`/proc`、`/sys`

`/dev` 下的常用设备文件：

| 设备 | 说明 |
| --- | --- |
| `/dev/null` | 黑洞：写进去就丢，读出来为空 |
| `/dev/zero` | 无穷的零字节 |
| `/dev/random`、`/dev/urandom` | 随机数（一般用 urandom，不会阻塞） |
| `/dev/tty[0-63]` | 虚拟终端 |
| `/dev/ttyS[0-3]` | 串口 |
| `/dev/sd[a-z]` | SCSI / SATA / USB 磁盘；新机器常见 `/dev/nvme0n1` |
| `/dev/loop[0-7]` | 回环设备（挂载 ISO、squashfs 镜像） |
| `/dev/md[0-31]` | 软件 RAID |
| `/dev/ram[0-15]` | 内存盘 |
| `/dev/console` | 控制台 |
| `/dev/fb[0-31]` | framebuffer |
| `/dev/cdrom` | 光驱（指向实际设备的软链） |

`/proc` 是内核暴露的虚拟目录，文件内容在内存里、不在硬盘上：

| 文件 | 看什么 |
| --- | --- |
| `/proc/meminfo` | 内存统计（`free` 读的就是它） |
| `/proc/cpuinfo` | CPU 信息（`lscpu` 也读它） |
| `/proc/loadavg` | 平均负载（`uptime`、top 的数据源） |
| `/proc/uptime` | 运行时长 |
| `/proc/cmdline` | 内核启动参数 |
| `/proc/filesystems` | 已注册的文件系统 |
| `/proc/interrupts` | IRQ 分配 |
| `/proc/ioports` | I/O 端口 |
| `/proc/modules` | 已加载的内核模块（`lsmod`） |
| `/proc/mounts` | 已挂载的文件系统（`mount` / `findmnt`） |
| `/proc/swaps` | swap 分区 |
| `/proc/partitions` | 分区信息（`lsblk` / `fdisk -l`） |
| `/proc/version` | 内核版本（`uname -a`） |
| `/proc/kcore` | 内核内存映像——很大，别直接读 |
| `/proc/<pid>/` | 进程信息（见 [进程与端口](/linux/process-ports.html)） |

`/sys` 是 sysfs，和 `/proc` 类似但更偏设备与驱动：`/sys/class/net/` 是网卡，`/sys/block/` 是块设备，`/sys/class/thermal/` 是温度传感器。

## 日志与可变数据：`/var`

| 路径 | 说明 |
| --- | --- |
| `/var/log/` | 日志目录。Ubuntu：`syslog`、`auth.log`；RHEL 系：`messages`、`secure` |
| `/var/log/wtmp` | 登录记录（`last`、`who` 的数据源） |
| `/var/log/journal/` | journald 的持久化日志（开启持久化存储时） |
| `/var/lib/` | 程序运行状态：`/var/lib/mysql` 是 MySQL 数据、`/var/lib/dpkg` 是 apt 安装状态 |
| `/var/cache/` | 可再生成的缓存，例如 `/var/cache/apt/archives` |
| `/var/spool/` | 队列数据：cron、邮件、打印 |
| `/var/spool/cron/` | 用户的 crontab |
| `/var/mail/`、`/var/spool/mail/` | 邮件 |
| `/var/tmp/` | 比 `/tmp` 存得久的临时文件（重启不清） |
| `/var/lock/` | 锁文件 |
| `/var/run/` | 现在通常是 `/run` 的软链接 |

## `/usr` 下的子目录

| 目录 | 说明 |
| --- | --- |
| `/usr/bin` | 用户命令 |
| `/usr/sbin` | 系统管理命令，例如 `nginx`、`sshd`、`tcpdump` |
| `/usr/lib` | 共享库与静态库 |
| `/usr/include` | C 头文件 |
| `/usr/local` | 本地安装的软件：`/usr/local/bin`、`/usr/local/lib`、`/usr/local/include` |
| `/usr/share` | 文档、man、图标、locale 等 |
| `/usr/src` | 源码 |

## 用户数据与其它目录

| 目录 | 说明 |
| --- | --- |
| `/home` | 普通用户家目录，如 `/home/<你>` |
| `/root` | root 的家目录（**不是** `/home/root`） |
| `/opt` | 第三方附加软件，整目录安装（如 `/opt/august`） |
| `/srv` | 服务数据（WWW、FTP 等） |
| `/media` | 自动挂载的可移动设备（U 盘、光盘） |
| `/mnt` | 临时挂载点；建议在里面建子目录再挂 |
| `/tmp` | 临时文件，所有用户可写；很多系统启动时清空 |
| `/lost+found` | 非正常关机后 fsck 恢复出的文件碎片 |

> 相关：[进程与端口](/linux/process-ports.html)（`/proc/<pid>/` 里看进程）、[Linux 权限系统](/linux/permissions.html)（目录 / 文件权限）、[软件包管理](/linux/package-management.html)（`/etc/apt`、`/usr/bin` 等目录的由来）。
