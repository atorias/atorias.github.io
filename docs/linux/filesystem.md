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

## 常用 `/proc` 文件怎么读

`/proc` 不是磁盘上的目录，是内核现场生成的数据；文件大小常显示 0，读的时候才去内核取值。

| 文件 | 内容 |
| --- | --- |
| `/proc/cpuinfo` | 每个逻辑 CPU 的型号、频率、flags、核数 |
| `/proc/meminfo` | 内存总量/空闲/可用、buffers、cached、swap、dirty、slab |
| `/proc/loadavg` | 1/5/15 分钟负载 + 运行中/总进程数 + 最近 PID |
| `/proc/uptime` | 开机时长与累计空闲时间 |
| `/proc/mounts` | 当前挂载（`mount` 读的就是它；`findmnt` 更易读） |
| `/proc/filesystems` | 内核支持的文件系统类型 |
| `/proc/version` | 内核版本与编译信息 |
| `/proc/cmdline` | 启动时内核参数（`dmesg` 的开头也有） |
| `/proc/swaps` | 启用的 swap 设备/文件 |
| `/proc/partitions` | 内核识别到的块设备与分区 |
| `/proc/diskstats` | 块设备读写的原始统计（`iostat` 的来源） |
| `/proc/net/dev` | 每张网卡收发包/字节/错误/丢包 |
| `/proc/net/tcp`、`/proc/net/udp` | 监听/连接（`ss` 的数据来源，十六进制地址） |
| `/proc/sys/` | 内核参数（`sysctl` 的读写入口，见 [启动与内核](/linux/boot-kernel.html)） |

**`/proc/meminfo` 的重点字段：**

```bash
awk '/^(MemTotal|MemFree|MemAvailable|Buffers|Cached|SwapTotal|SwapFree|Dirty|Writeback|Slab|SReclaimable):/ {print}' /proc/meminfo
```

| 字段 | 含义 |
| --- | --- |
| `MemTotal` | 可用物理内存总量（内核保留部分已扣除） |
| `MemFree` | 完全未用；Linux 会用空闲内存做缓存，所以它通常很小，**不等于「可用」** |
| `MemAvailable` | 估算的可分配给新程序的内存量（含可回收缓存）——看内存紧不紧优先看它 |
| `Buffers` / `Cached` | 块设备缓存 / 页缓存（可回收） |
| `SwapTotal` / `SwapFree` | swap 总量/剩余 |
| `Dirty` / `Writeback` | 待写回/正在写回的脏页；长期很高说明 IO 慢或刷盘压力大 |
| `Slab` / `SReclaimable` | 内核对象缓存 / 其中可回收部分 |

- 读单个进程：`/proc/<pid>/status`、`cmdline`、`environ`、`fd/`、`io`、`oom_score`（详见 [进程与端口](/linux/process-ports.html)）；
- `/proc` 数值随内核版本/配置略有差异；没有某个文件（如某些容器里）不代表坏了。

## 路径、链接、inode 与挂载点

**路径：**

- **绝对路径**从 `/` 开始：`/var/log/nginx/error.log`；**相对路径**从当前目录开始：`../conf/nginx.conf`；
- `.` 是当前目录、`..` 是上级目录；`~` 是家目录（shell 展开，不适用于所有场景，脚本里用 `$HOME`）；
- `cd` 不带参数 = 回家目录；`cd -` = 回上一个目录（`$OLDPWD`）；`pwd -P` 显示解析软链后的物理路径；
- 路径里任意一段是符号链接时，内核默认跟随它；`realpath x` 打印解析后的绝对路径。

**硬链接 vs 符号链接：**

| | 硬链接 | 符号链接（软链） |
| --- | --- | --- |
| 本质 | 同一 inode 的另一个目录项（另一个名字） | 独立文件，内容是一段路径字符串 |
| 建法 | `ln 原文件 新链接` | `ln -s 目标 链接名` |
| 跨文件系统 | 不行 | 可以 |
| 链接目录 | 不允许（普通用户） | 可以（`ln -s /var/www/html /srv/site`） |
| 原文件删除 | 只要还有硬链接，数据仍在；`ls -l` 的链接数减一 | 软链悬空（`lrwxrwxrwx ... a -> /gone`），读出 `No such file or directory` |
| 权限/大小 | 与 inode 共享 | 权限恒为 `lrwxrwxrwx`，大小是路径长度，与目标无关 |
| `ls -l` 第一列 | `-`（与普通文件一样） | `l`，名字后显示 `-> 目标` |

- `inode` 是文件的元数据（权限、属主、大小、时间、数据块位置），**文件名不存在 inode 里**；目录本质是「文件名 → inode 号」的表；
- `ls -li` 看 inode 号，`stat file` 看完整元数据；同一 inode 被多个名字引用时链接计数 > 1；
- `df -i` 看 inode 是否耗尽——**有时 `df -h` 还有空间但新建文件失败，就是 inode 满了**（小文件太多，例如失控的缓存/邮件队列）；
- 删除一个文件只是删掉目录项并减引用；只有链接计数为 0 且没有进程打开它，数据块才释放（这也是「`df` 显示满但 `du` 找不到大文件」的原因，见 [磁盘与文件清理](/linux/disk-cleanup.html)）。

```bash
# 动手看一遍 inode / 硬链接 / 软链
mkdir -p /tmp/fs-demo && cd /tmp/fs-demo
echo hello > a.txt
ln a.txt a-hard.txt          # 硬链接
ln -s a.txt a-sym.txt        # 符号链接
ls -li                        # 看 inode 号与链接计数：a.txt 和 a-hard.txt 同号，计数 2
stat -c '%n inode=%i links=%h size=%s' a.txt a-hard.txt a-sym.txt
rm a.txt
cat a-hard.txt                # 仍然可读（数据还在）
cat a-sym.txt                 # 悬空：No such file or directory
readlink a-sym.txt            # 输出 a.txt（符号链接的目标字符串）
```

**挂载点：** 一个目录被挂载文件系统后，访问它就进入新文件系统；根目录下被挂载覆盖的原有内容会被遮住（卸载后才可见）。

```bash
findmnt -T /var/log          # 该路径属于哪个文件系统、挂载点、选项
df -T /var/log               # 文件系统类型与用量
stat -c '%d %n' / /var /tmp  # 设备号（十六进制）；不同的设备号通常意味着跨了文件系统
```

> 判断“为什么 `mv` 提示跨设备/为什么硬链接失败”：看挂载点是否跨越了文件系统。跨文件系统搬数据用 `rsync -a` 再删源；同文件系统内 `mv` 是改目录项的原子操作。

## `ls -l` / `stat` / `namei` 输出怎么读

```text
-rw-r--r--  1 deploy deploy 1234 Dec 29 10:00 app.conf
drwxr-xr-x  2 deploy deploy 4096 Dec 29 10:00 conf.d
lrwxrwxrwx  1 root   root     20 Dec 29 10:00 access.log -> /var/log/nginx/access.log
```

| 位置 | 含义 |
| --- | --- |
| 第 1 位 | 类型：`-` 普通文件、`d` 目录、`l` 符号链接、`c` 字符设备、`b` 块设备、`p` FIFO、`s` socket |
| 第 2–10 位 | 属主/属组/其它 的 `rwx`，特殊位占用 `x` 位（如 `rws` 是 setuid + 可执行，`rwt` 是 sticky） |
| 链接计数 | 普通文件是硬链接数；目录是子目录数（含 `.` 和 `..`） |
| 属主 / 属组 | 用户和组名；`stat` 里有数字 UID/GID |
| 大小 | 普通文件是字节数；目录一般是元数据块大小；软链是目标路径长度 |
| 时间 | 默认是 mtime（修改内容的时间）；`ls -l --full-time` 看完整时间 |
| 名字 | 软链显示 `名字 -> 目标` |

**`stat` 输出：**

```text
  File: app.conf
  Size: 1234        Blocks: 8          IO Block: 4096   regular file
Device: 0,45        Inode: 1234567     Links: 1
Access: (0644/-rw-r--r--)  Uid: ( 1000/  deploy)   Gid: ( 1000/  deploy)
Access: 2026-12-29 10:00:00.000000000 +0800   # atime 访问时间
Modify: 2026-12-29 10:00:00.000000000 +0800   # mtime 内容修改时间
Change: 2026-12-29 10:00:00.000000000 +0800   # ctime inode 变更时间（改权限/属主/内容都会变）
```

| 命令 | 用途 |
| --- | --- |
| `stat -c '%a %A %U:%G %s %n' f` | 八进制权限、符号权限、属主:属组、大小、名字 |
| `stat -c '%y' f` / `stat -c '%Y' f` | 可读 mtime / Unix 秒数 |
| `stat -c '%i %h' f` | inode 号 / 硬链接数 |
| `ls -la --time-style=long-iso` | 完整时间，适合记笔记/对比 |
| `file f` | 文件类型（按内容判断，不只看扩展名）；`file -i` 猜 MIME 与字符集 |
| `lsattr f` | 扩展属性（`chattr` 设置的不可变/只追加等） |

**`namei -l`：逐级显示路径上每一段的权限**（排查“到某一层目录就进不去了”极好用）：

```bash
namei -l /var/www/html/index.html
# f: /var/www/html/index.html
# drwxr-xr-x root  root  /
# drwxr-xr-x root  root  var
# drwxr-xr-x root  root  www
# drwxr-xr-x root  root  html
# -rw-r--r-- root  root  index.html
```

逐行看：**每一级目录都要有 `x` 才能进入**，读文件内容需要文件本身的 `r`；权限判断只认最终结果（属主 > 属组 > 其它，ACL 另算），详细规则见 [Linux 权限系统](/linux/permissions.html)。

## 文件类型、扩展名、shebang 与 magic number

- Linux 不靠扩展名决定文件类型：`a.txt` 可以是脚本，`run` 可以是图片；**可执行文件靠 `x` 权限 + 内容格式**；
- 扩展名只是约定/给程序识别用（`.conf`、`.sh`、`.log`），`file` 按内容判断；
- **magic number** 是文件开头若干字节的固定标识，例如 ELF 可执行文件以 `7f 45 4c 46`（`\x7fELF`）开头、PNG 以 `89 50 4e 47`、gzip 以 `1f 8b`、PDF 以 `25 50 44 46`；
- `file` 命令读的就是 magic 数据库（`/usr/share/misc/magic.mgc` 或 `/usr/share/file/magic`）加内容特征。

```bash
file /bin/ls                 # ELF 64-bit LSB executable, x86-64, dynamically linked...
file -k script.sh            # 不只看第一印象，继续判断
file --mime-type image.png   # image/png
file --mime-encoding note.md # utf-8 / us-ascii / iso-8859-1
head -c 16 file | hexdump -C # 看 magic bytes
xxd file | head              # 十六进制查看（vim 里 :%!xxd 也行）
strings binary | head        # 从二进制里提取可打印字符串（查版本/路径/提示）
```

**shebang**（脚本第一行的 `#!`）：

```bash
#!/usr/bin/env bash        # 用 PATH 里的 bash（跨发行版更稳，推荐）
#!/bin/bash                # 固定路径
#!/usr/bin/env python3
#!/usr/bin/env -S python3 -u   # env -S 可传多个参数（新版 coreutils）
```

- 内核执行 `./script` 时读 shebang，用对应解释器运行；**shebang 必须在第 1 行第 1 个字节**，前面有空格或 BOM 会失效；
- 没有 shebang 的可执行文本由 shell 兜底按 `sh` 解释；直接 `bash script.sh` 不依赖 shebang；
- 文件有 `x` 权限才能 `./script`；仅 `bash script.sh` 只要求读权限；shebang 指定的解释器要存在且路径正确，否则 `bad interpreter: No such file or directory`；
- Windows 上编辑的脚本变成 CRLF 时，shebang 行尾的 `\r` 会让解释器路径变成 `/usr/bin/env bash\r`，报 `No such file or directory`——`dos2unix` 或 `sed -i 's/\r$//'`（见 [查找与文本处理](/linux/find-text.html)）。

> 相关：[进程与端口](/linux/process-ports.html)（`/proc/<pid>/` 里看进程）、[Linux 权限系统](/linux/permissions.html)（目录/文件权限、`namei` 看权限）、[启动与内核](/linux/boot-kernel.html)（`/proc/sys` 与 sysctl）、[常用命令速查](/linux/commands.html)、[查找与文本处理](/linux/find-text.html)（编码与换行）。
