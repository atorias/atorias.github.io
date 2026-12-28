# Linux

Linux 的目录结构、系统信息与日常操作速查。软件包管理（apt / yum / dnf）单独成篇：[软件包管理](/foundation/package-management.html)。

## 目录结构（FHS）

Linux 的文件系统是一棵以 `/` 为根的树，FHS（Filesystem Hierarchy Standard）约定了每个目录的用途。
现代 Ubuntu / Debian 做了 **usrmerge**：`/bin`、`/sbin`、`/lib`、`/lib64` 往往只是指向 `/usr/...` 的软链接（`ls -ld /bin` 可以看到）。

### 总览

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

### 程序、命令与库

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

### 配置：`/etc`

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
| `/etc/apt/`、`/etc/yum.repos.d/` | 包管理器的源配置（见 [软件包管理](/foundation/package-management.html)） |
| `/etc/logrotate.d/` | 日志轮转规则 |
| `/etc/crontab` | 系统级定时任务 |

> 老教材里常见的 `/etc/inittab`、`/etc/syslog.conf`、`/etc/printcap`、`/etc/xinetd.d` 等属于 SysV init 时代，systemd 的发行版基本不用了。

### 设备与虚拟文件系统：`/dev`、`/proc`、`/sys`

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
| `/proc/<pid>/` | 进程信息（见下文「进程与端口」） |

`/sys` 是 sysfs，和 `/proc` 类似但更偏设备与驱动：`/sys/class/net/` 是网卡，`/sys/block/` 是块设备，`/sys/class/thermal/` 是温度传感器。

### 日志与可变数据：`/var`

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

### `/usr` 下的子目录

| 目录 | 说明 |
| --- | --- |
| `/usr/bin` | 用户命令 |
| `/usr/sbin` | 系统管理命令，例如 `nginx`、`sshd`、`tcpdump` |
| `/usr/lib` | 共享库与静态库 |
| `/usr/include` | C 头文件 |
| `/usr/local` | 本地安装的软件：`/usr/local/bin`、`/usr/local/lib`、`/usr/local/include` |
| `/usr/share` | 文档、man、图标、locale 等 |
| `/usr/src` | 源码 |

### 用户数据与其它目录

| 目录 | 说明 |
| --- | --- |
| `/home` | 普通用户家目录，如 `/home/wang` |
| `/root` | root 的家目录（**不是** `/home/root`） |
| `/opt` | 第三方附加软件，整目录安装（如 `/opt/august`） |
| `/srv` | 服务数据（WWW、FTP 等） |
| `/media` | 自动挂载的可移动设备（U 盘、光盘） |
| `/mnt` | 临时挂载点；建议在里面建子目录再挂 |
| `/tmp` | 临时文件，所有用户可写；很多系统启动时清空 |
| `/lost+found` | 非正常关机后 fsck 恢复出的文件碎片 |

## 系统信息与公网 IP

```bash
# 发行版与版本号
cat /etc/os-release

# 内核版本
uname -r
cat /proc/version

# 主机名、全部 IPv4 地址
hostname
hostname -I

# 当前时间 / 时区
date
timedatectl

# 公网出口 IP（几个源，任选其一）
curl -s ifconfig.me
curl -s icanhazip.com
curl -s ip.me
```

> 要一次性采集发行版、CPU、内存、磁盘、网络、Nginx 依赖等全部信息，用 [sysinfo.sh](/ops/linux/sysinfo.html)。

## 软件包管理（apt / yum / dnf）

**单独成篇 → [软件包管理](/foundation/package-management.html)**：源配置、apt 与 dnf/yum 命令对照、本地 deb/rpm 安装、GPG 报错排查。

一句话记住用哪个：

| 发行版家族 | 工具 | 包格式 |
| --- | --- | --- |
| Debian / Ubuntu / UOS | `apt`（底层 `dpkg`） | `.deb` |
| RHEL / CentOS / Rocky / Alma / Fedora / openEuler / 麒麟 | `dnf`（新）/ `yum`（老） | `.rpm` |

## 时间与时区

```bash
# 查看时间、时区、NTP 同步状态
timedatectl

# 时区设为上海
sudo timedatectl set-timezone Asia/Shanghai

# 开启网络自动校时（Ubuntu 默认 systemd-timesyncd）
sudo timedatectl set-ntp true
```

> 硬件时钟（RTC）建议保持 **UTC**。只有在和 Windows 双系统、且 Windows 把硬件时钟当本地时间时，
> 才需要 `sudo timedatectl set-local-rtc 1`。

想用 chrony（精度更高、企业发行版默认）：

```bash
sudo apt install -y chrony     # Debian / Ubuntu
sudo dnf install -y chrony     # RHEL 系
sudo systemctl enable --now chrony
chronyc tracking               # 看同步状态
chronyc sources -v
```

旧的 `ntpdate` 方案（Ubuntu 22.04+ 默认不带，不推荐长期用）：

```bash
sudo ntpdate -u cn.ntp.org.cn
# crontab -e 里加一条定时校时：
*/20 * * * * /usr/sbin/ntpdate cn.ntp.org.cn > /dev/null 2>&1
```

## 查找文件与文本

```bash
# 搜索一个文件的内容（-n 显示行号）
grep -n "ssl" /etc/nginx/nginx.conf

# 递归搜索整个目录
grep -rn "ssl" /etc/nginx

# 只搜某种类型的文件
grep -rn --include="*.conf" "ssl" /etc/nginx

# 按文件名查找
find / -type f -name nginx.conf
find / -type f -name "*.txt"

# 查找目录
find / -type d -name nginx

# 7 天内修改过的文件
find . -type f -mtime -7

# 按内容查找（找哪些文件里写了某字符串）
grep -rl "listen 443" /etc/nginx
```

## 进程与端口

```bash
# 按端口找进程（22 换成目标端口）
sudo lsof -i:22

# 看监听端口（推荐 ss，netstat 已逐步淘汰）
sudo ss -ltnp | grep ':22'

# 看非监听状态的连接
netstat -ntp | grep ":22"
netstat -ntpl | grep ":22"

# 先按名字找 pid，再看进程详情
ps aux | grep nginx
cd /proc/<pid>
```

`/proc/<pid>/` 里几个常用的文件：

| 文件 | 说明 | 怎么用 |
| --- | --- | --- |
| `cmdline` | 完整命令行 | `cat cmdline` |
| `comm` | 进程名 | `cat comm` |
| `cwd` | 工作目录（软链） | `readlink cwd` |
| `exe` | 实际可执行文件（软链） | `readlink exe` |
| `fd` | 进程打开的每个文件描述符（软链） | `ls -la fd/` |
| `io` | IO 统计 | `cat io` |
| `status` | 内存、进程状态等 | `cat status` |
| `oom_score` | OOM killer 评分，越高越容易被杀 | `cat oom_score` |
| `sessionid` | 会话 id | `cat sessionid` |
| `cgroup` | 进程属于哪些控制组 | `cat cgroup` |

### 查一个运行中软件的路径（recipe）

想找「正在运行的 nginx 到底是哪个文件」，**别只用 `which nginx`**（那只是 PATH 里的第一个，不一定是进程用的那个）。
套路是：先拿 PID，再看 `/proc/<pid>/`。

```bash
# 1) 拿 PID：nginx 有 master + worker，取 master
pgrep -a nginx
systemctl show -p MainPID --value nginx    # 如果是 systemd 服务

# 2) 可执行文件在哪儿
sudo readlink -f /proc/<pid>/exe            # → /usr/sbin/nginx

# 3) 启动命令行（配置文件路径常出现在参数里）
sudo tr '\0' ' ' < /proc/<pid>/cmdline; echo

# 4) 工作目录
sudo readlink -f /proc/<pid>/cwd

# 5) 它打开的全部文件（日志、socket、配置…）
sudo lsof -p <pid>
```

nginx 的一行版：

```bash
PID=$(systemctl show -p MainPID --value nginx); echo "PID=$PID"
sudo readlink -f /proc/$PID/exe
sudo tr '\0' ' ' < /proc/$PID/cmdline; echo
```

| 目的 | 命令 |
| --- | --- |
| 进程的可执行文件路径 | `sudo readlink -f /proc/<pid>/exe` |
| 启动命令行 | `sudo tr '\0' ' ' < /proc/<pid>/cmdline; echo` |
| 工作目录 | `sudo readlink -f /proc/<pid>/cwd` |
| 打开的文件 / 日志 / socket | `sudo lsof -p <pid>`、`ls -l /proc/<pid>/fd` |
| 端口被谁占用 | `sudo ss -ltnp \| grep ':80 '`、`sudo lsof -i :80` |
| 包安装的全部文件 | `dpkg -L nginx`（Debian 系）/ `rpm -ql nginx`（RHEL 系） |
| 文件属于哪个包 | `dpkg -S <path>` / `rpm -qf <path>` |
| nginx 的配置路径 | `sudo nginx -T \| head -5`、`nginx -V 2>&1 \| tr ' ' '\n' \| grep conf-path` |
| PATH 里的命令 | `command -v nginx`、`type -a nginx` |

几个坑：

- **`which nginx` 不一定是运行中的那个**——机器上可能同时有 `/usr/sbin/nginx`（apt 装的）和 `/usr/local/nginx/sbin/nginx`（自己编的）。以 `/proc/<pid>/exe` 为准。
- 查看其它用户（nginx worker 是 nginx 用户）的 `exe` / `cwd` / `fd` 要加 `sudo`，否则 `Permission denied`。
- 升级后没重启：`exe` 会显示 `... (deleted)`（跑的是旧 inode），`lsof -p <pid> | grep deleted` 能看到；`systemctl restart nginx` 即可。
- 脚本型程序（python / node / java）：`/proc/<pid>/exe` 是解释器路径，**真正的脚本路径在 cmdline 里**，例如 `python3 /opt/app/main.py`。
- `pgrep -a nginx` 会同时列出 master + worker；`ps -o pid,ppid,user,args -C nginx` 更清楚——PID 最小、PPID 是 1 或 systemd 的通常是 master。

## 压缩与归档

| 参数 | 作用 |
| --- | --- |
| `-c` | 创建新归档（create） |
| `-v` | 显示过程 |
| `-f` | 指定归档文件名（后面跟文件名） |
| `-x` | 解压 |
| `-z` | 用 gzip 压缩 / 解压 |
| `-r` | 追加到已有 tar 包 |
| `-C` | 解压到指定目录 |

```bash
# 打包
tar -cvf archive.tar file1 file2 directory
tar -zcvf archive.tar.gz file1 file2 directory
gzip file.txt

# 追加文件到 tar 包
tar -rvf archive.tar newfile

# 解压
tar -xvf 1.tar
tar -zxvf 1.tar.gz
gzip -d file.txt.gz
tar -zxvf 1.tar.gz -C /tmp

# zip / unzip
zip -r archive.zip directory/
unzip archive.zip -d /tmp
```

## 磁盘与文件清理

### 查看磁盘、分区

```bash
lsblk -fp
df -hT
```

### 磁盘满了

```bash
# 根目录执行，按大小列出第一层目录
du -sh /* 2>/dev/null | sort -hr | head -n 10

# 某个目录里最大的文件
ls -lhS /tmp | head -n 20

# 查看所有目录（含子目录）的大小
du -h --max-depth=1 / | sort -hr
```

### 按日期批量处理文件

> 先把 `-exec rm` 换成 `-print` 跑一遍，**确认清单没问题**再执行删除。

```bash
# 计算早于某日期的所有文件的大小之和
find . -type f ! -newermt 2021-10-01 -exec du -b {} \; | awk '{total+=$1} END {printf "%.2f GB\n", total/1024/1024/1024}'

# 打包指定日期范围内的文件
find . -type f -newermt 2021-01-01 ! -newermt 2022-01-01 -exec tar -rvf archive2021.tar {} \;

# 删除日期范围内的文件（先 -print 确认！）
find /data/images/shebao -type f -newermt "2000-01-01" ! -newermt "2020-01-01" -exec rm {} \;

# 把日期范围内的文件移到新目录
find /data/images/shebao -type f -newermt "2000-01-01" ! -newermt "2020-01-01" -exec mv {} /home/tmp/shebao-before-2020 \;
```
