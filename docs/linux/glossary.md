# Linux 术语表（中英对照）

按主题分组，查到词先看“一句话”，需要展开的地方给了站内链接。写文档、看日志、面试时都会遇到这些词。

## 1. 系统与发行版

| 术语 | 中文 / 一句话 | 说明 |
| --- | --- | --- |
| kernel | 内核 | 管理 CPU、内存、文件系统、网络、设备驱动；`uname -r` |
| distribution | 发行版 | 内核 + 用户态工具 + 包管理器 + 软件源 + 配置 |
| GNU | GNU 工具集 | bash、coreutils、gcc 等；Linux 发行版多为「Linux 内核 + GNU 用户态」 |
| userland | 用户态 | 内核之外的应用程序、库、工具 |
| POSIX | 可移植操作系统接口 | shell、系统调用的标准；`sh` 脚本按它写可跨 Unix |
| LTS | 长期支持 | Long Term Support，如 Ubuntu 24.04 LTS |
| desktop environment | 桌面环境 | GNOME/KDE/XFCE 等图形界面 |
| server edition | 服务器版 | 默认无图形、最小化、常开 SSH |
| WSL | Windows Subsystem for Linux | 在 Windows 上跑 Linux 用户态（WSL2 用真实 Linux 内核） |
| cloud-init | 云初始化工具 | 云主机首次启动按 user-data 设主机名/用户/SSH 密钥 |
| runlevel / target | 运行级别 / 目标 | systemd 用 `*.target` 表达系统状态，如 `multi-user.target` |

## 2. Shell 与命令行

| 术语 | 中文 / 一句话 | 说明 |
| --- | --- | --- |
| shell | 命令解释器 | bash、zsh、dash、fish；读命令、展开、执行 |
| terminal | 终端 | 承载 shell 的窗口/程序；`tty` 是终端设备 |
| TTY | 终端设备 | `/dev/tty*`；`tty` 命令显示当前终端名 |
| console | 控制台 | 物理/虚拟控制台，内核日志常输出到 tty0 |
| stdin / stdout / stderr | 标准输入/输出/错误 | 文件描述符 0 / 1 / 2 |
| fd | 文件描述符 | File Descriptor，进程打开文件/管道/socket 的编号 |
| pipe | 管道 | `cmd1 \| cmd2`，前一个的 stdout 接到后一个的 stdin |
| redirection | 重定向 | `>` 覆盖、`>>` 追加、`2>` 错误、`&>` 全部、`<` 输入 |
| environment variable | 环境变量 | `PATH`、`HOME`、`LANG`；`export` 导出给子进程 |
| PATH | 命令搜索路径 | 用冒号分隔；`echo $PATH`、`which`/`command -v` |
| alias / function | 别名 / 函数 | shell 内的快捷方式；`type -a` 区分 |
| builtin | 内建命令 | `cd`、`echo`、`export` 等由 shell 自己执行 |
| exit code | 退出码 | 0 成功，非 0 失败；`$?`、`&&`、`\|\|` |
| signal | 信号 | 进程间通知：TERM/KILL/HUP/INT/USR1… |
| job | 作业 | shell 里的一条命令/管道；`jobs`、`fg`、`bg` |
| shebang | 脚本首行 `#!` | 指定解释器，如 `#!/usr/bin/env bash` |
| glob | 通配符 | `*`、`?`、`[abc]`；由 shell 展开 |
| here-doc | 内嵌文档 | `<<EOF ... EOF` 把多行内容喂给命令 |
| subshell | 子 shell | `( cmds )`；不改变当前 shell 状态 |
| umask | 默认权限掩码 | 新建文件 `666 & ~umask`、目录 `777 & ~umask` |

## 3. 文件与目录

| 术语 | 中文 / 一句话 | 说明 |
| --- | --- | --- |
| root | 根用户 / 根目录 | UID 0 的用户（`/root` 是其家目录）；`/` 是根目录 |
| FHS | 文件系统层次标准 | `/etc`、`/usr`、`/var`、`/home` 等目录约定；见 [目录结构](/linux/filesystem.html) |
| mount / mount point | 挂载 / 挂载点 | 把文件系统接到某个目录；`mount`、`findmnt`、`/etc/fstab` |
| inode | 索引节点 | 存元数据（权限/属主/大小/时间/数据块指针）；`ls -i`、`df -i` |
| dentry | 目录项 | 文件名 → inode 的映射；目录本质是「名字 → inode」的表 |
| hard link | 硬链接 | 多个名字指向同一 inode；`ln a b`；不能跨文件系统、不能链目录 |
| symlink / soft link | 符号链接 | 单独文件，内容是路径；`ln -s`；可跨文件系统、可悬空 |
| symlink loop | 符号链接环 | 链接互相指向，`loops` 错误 |
| block device | 块设备 | 按块读写的设备，如 `/dev/sda`、`/dev/nvme0n1` |
| character device | 字符设备 | 按字符流访问，如 `/dev/null`、`/dev/tty` |
| loop device | 回环设备 | 把文件当块设备挂载，如挂 ISO：`mount -o loop x.iso /mnt` |
| tmpfs | 内存文件系统 | 存在内存中，重启即失，如 `/run`、`/dev/shm` |
| swap | 交换分区/文件 | 内存不够时换出到磁盘；`swapon`、`free` |
| journaling FS | 日志文件系统 | ext4/xfs：先写日志再改数据，崩溃后一致性更好 |
| UUID | 唯一标识 | 文件系统的 UUID，`blkid` 查，`/etc/fstab` 推荐用 |
| GPT / MBR | 分区表格式 | GPT 支持大容量和 >4 分区，UEFI 机器推荐 |
| fsck | 文件系统检查 | 检查修复，需卸载或只读；xfs 用 `xfs_repair` |
| quota | 配额 | 限制用户/组的容量或 inode 数 |
| LVM | 逻辑卷管理 | 物理卷 PV → 卷组 VG → 逻辑卷 LV，可在线扩容/快照 |
| RAID | 磁盘阵列 | 冗余/性能；硬件 RAID 或 `mdadm` 软件 RAID |
| LUKS | Linux 统一密钥设置 | 磁盘/分区加密；`cryptsetup` |
| NFS / CIFS / SSHFS | 网络文件系统 | NFS（类 Unix 互传）、CIFS/SMB（Windows 共享）、SSHFS（基于 SSH 挂载远端） |
| fsync / sync | 刷盘 | 把内存中的脏数据写回磁盘；`sync` 命令、`fsync()` 调用 |

## 4. 权限与账号

| 术语 | 中文 / 一句话 | 说明 |
| --- | --- | --- |
| UID / GID | 用户 ID / 组 ID | 0 是 root；`id`、`/etc/passwd` |
| EUID | 有效用户 ID | 进程实际权限判断用；SUID 会改变它 |
| superuser | 超级用户 | 通常是 root，绕过大部分权限检查 |
| passwd / shadow | 用户 / 密码文件 | `/etc/passwd` 用户信息，`/etc/shadow` 密码哈希（仅 root 可读） |
| rwx | 读/写/执行 | 文件与目录含义不同；目录的 `x` 是进入 |
| octal mode | 八进制权限 | `644`、`755`、`600`、`2775`、`1777`；`chmod` |
| setuid / setgid | 特殊位 | 执行时临时获得属主/属组权限；目录 setgid 让新文件继承组 |
| sticky | 粘滞位 | 如 `/tmp`：目录里只能删自己的文件 |
| ACL | 访问控制列表 | 细粒度授权；`getfacl`、`setfacl`、`getfacl` |
| capability | 能力 | 把 root 特权拆成细项，如 `CAP_NET_BIND_SERVICE`；`getcap` |
| sudo / su | 提权 | sudo 按 sudoers 授权执行单条命令；su 切换用户 |
| sudoers | sudo 规则文件 | `/etc/sudoers`、`/etc/sudoers.d/`；用 `visudo` 改 |
| PAM | 可插拔认证模块 | 登录/密码/会话认证框架；`/etc/pam.d/` |
| SELinux | 安全增强 Linux | 强制访问控制，RHEL 系默认；`getenforce`、`sestatus` |
| AppArmor | 应用防护 | 路径式强制访问控制，Ubuntu 默认；`aa-status` |
| chattr / lsattr | 扩展属性 | 如 `chattr +i` 不可修改；`+a` 只追加 |

## 5. 进程、服务与资源

| 术语 | 中文 / 一句话 | 说明 |
| --- | --- | --- |
| process | 进程 | 运行中的程序实例；有 PID、内存、fd、环境 |
| PID / PPID | 进程号 / 父进程号 | PID 1 是 init（systemd）；`ps -ef --forest` |
| init | 初始化进程 | 开机第一个进程；现代 Linux 是 systemd |
| daemon | 守护进程 | 后台常驻服务，名字常带 `d`；由 systemd 等托管 |
| orphan / zombie | 孤儿 / 僵尸进程 | 父进程先退出 → 孤儿被 init 收养；已退出但父进程未 wait → 僵尸（`Z` 状态） |
| signal | 信号 | 见上；`kill -l`、`SIGTERM`、`SIGKILL` |
| nice / priority | 谦让值 / 优先级 | nice 值 -20（最高）~19（最低）；`nice`、`renice` |
| ulimit | 资源限制 | 进程级限制，如打开文件数；`ulimit -a`、`limits.conf` |
| `/proc/<pid>` | 进程信息目录 | `status`、`cmdline`、`environ`、`fd/`、`cwd`、`exe`、`io` |
| systemd | 初始化与服务管理器 | PID 1；管理 unit、日志、定时器、挂载 |
| unit | 单元 | systemd 管理的对象：`.service`、`.timer`、`.socket`、`.mount`、`.target` |
| target | 目标 | 一组 unit 的集合，类似运行级别 |
| daemon-reload | 重载配置 | 改了 unit 文件后 `systemctl daemon-reload` |
| journald / journalctl | 日志服务/查看 | systemd 日志；`-u` 服务、`-f` 跟踪、`-b` 本次启动 |
| drop-in | 覆盖片段 | `systemctl edit` 生成 `*.d/*.conf`，不改原 unit |
| cgroup / cgroups v2 | 控制组 | 资源限制与统计（CPU、内存、IO、PID）；`/sys/fs/cgroup` |
| namespace | 命名空间 | 隔离视图（PID/net/mount/user/uts/ipc/cgroup）；容器基础 |
| OOM killer | 内存耗尽杀手 | 内存不足时内核杀进程；`dmesg` 可见 |
| load average | 平均负载 | 1/5/15 分钟可运行+不可中断任务数；`uptime` |
| page cache | 页缓存 | 内核缓存文件内容；`free` 的 buff/cache |
| THP | 透明大页 | Transparent Huge Pages，数据库场景常关 |
| sysctl | 内核参数工具 | `/etc/sysctl.d/`、`sysctl -a` |

## 6. 启动、内核与硬件

| 术语 | 中文 / 一句话 | 说明 |
| --- | --- | --- |
| BIOS / UEFI | 固件 | 开机初始化硬件并加载引导程序；UEFI 是现代标准 |
| Secure Boot | 安全启动 | 只允许签名的引导程序/内核 |
| GRUB2 | 引导程序 | 读 `/boot/grub/grub.cfg`，加载内核与 initramfs |
| initramfs | 初始内存盘 | 挂载真正根文件系统前用的临时根；`/boot/initramfs-*` |
| kernel module | 内核模块 | 可加载的驱动/功能，`.ko`；`lsmod`、`modprobe` |
| udev | 设备管理器 | 根据规则创建设备节点、设权限、触发动作 |
| dmesg / kernel ring buffer | 内核日志 | `dmesg -T`、`journalctl -k` |
| microcode | CPU 微码 | 修复 CPU 缺陷；`intel-microcode`/`amd64-microcode` |
| IRQ | 中断请求 | 硬件通知 CPU；`/proc/interrupts` |
| `/proc` / `/sys` | 伪文件系统 | 内核暴露状态与参数的接口 |
| `/dev` | 设备目录 | 设备节点由 udev/内核创建 |
| Free/available | 空闲/可用内存 | 看 `free -h` 的 available，不只看 free |

## 7. 网络

| 术语 | 中文 / 一句话 | 说明 |
| --- | --- | --- |
| IP address | IP 地址 | IPv4/IPv6；`ip addr`、`hostname -I` |
| subnet / CIDR | 子网 / 无类域间路由 | 如 `192.168.0.0/24`、`10.0.0.0/8`；掩码决定网络范围 |
| gateway | 网关 | 出本网段的下一跳；`ip route` 的 `default via` |
| loopback | 回环 | `127.0.0.1` / `::1`；`localhost` |
| MAC address | 网卡物理地址 | `ip link` 看 `link/ether` |
| MTU | 最大传输单元 | 单包最大字节数，以太网通常 1500；`ip link` |
| TCP / UDP | 传输层协议 | TCP 面向连接可靠；UDP 无连接；端口 0–65535 |
| socket | 套接字 | `IP:端口` 的程序接口；`ss` 看 |
| listening | 监听 | 服务在等连接；`ss -ltnp` |
| NAT | 网络地址转换 | 私网地址 ↔ 公网地址；云主机与 Docker 端口映射 |
| DNS | 域名系统 | 域名 → IP；`/etc/resolv.conf`、`dig`、`getent hosts` |
| DHCP | 动态主机配置 | 自动分配 IP/网关/DNS |
| proxy | 代理 | `http_proxy`/`https_proxy`，`no_proxy` |
| firewall | 防火墙 | ufw、firewalld、nftables/iptables |
| reverse proxy | 反向代理 | Nginx 代理到后端服务；`proxy_pass` |
| tunnel | 隧道 | SSH `-L/-R/-D`、WireGuard/VPN |
| tcpdump | 抓包 | `tcpdump -i eth0 -nn` |
| mtr | 路由+丢包 | 诊断链路丢包；`mtr <host>` |

## 8. 存储、容器与其它

| 术语 | 中文 / 一句话 | 说明 |
| --- | --- | --- |
| PV / VG / LV | LVM 三件套 | 物理卷/卷组/逻辑卷；`pvs`、`vgs`、`lvs` |
| snapshot | 快照 | LVM/文件系统/云盘的时间点副本，用于回滚与备份 |
| backup / restore | 备份 / 恢复 | 策略见 [备份恢复](/linux/backup.html) |
| RPO / RTO | 恢复点/时间目标 | 能容忍丢多少数据 / 服务多久恢复 |
| image | 镜像 | 容器运行模板，如 `nginx:stable`；或云主机镜像 |
| container | 容器 | 共享宿主内核、用 namespace/cgroup 隔离的进程 |
| volume | 卷 | 容器持久化数据；Docker 命名卷/绑定挂载 |
| Dockerfile | 镜像构建文件 | 一条条 `FROM/RUN/COPY/CMD` |
| Compose | 编排工具 | `compose.yaml` 定义多容器服务 |
| OCI | 开放容器倡议 | 镜像与运行时标准 |
| KVM / QEMU | 虚拟化 | KVM 内核模块 + QEMU 模拟；云主机底层 |
| hypervisor | 虚拟机监视器 | 虚拟化层；1 型（裸金属）或 2 型（宿主上） |
| dotfiles | 点文件 | `~/.bashrc`、`~/.vimrc`、`~/.gitconfig` 等配置，常版本管理 |
| REST API? | 无 | 不是 Linux 术语，跳过 |

> 相关：[Linux 是什么与发行版](/linux/intro.html)、[Linux 落地页](/linux/)、[目录结构（FHS）](/linux/filesystem.html)、[Shell 与命令行基础](/linux/shell.html)、[Linux 权限系统](/linux/permissions.html)、[模板与速查](/linux/templates.html)。
