# 内核与底层进阶（按需）

这一页给想深入内核/性能/容器原理的人：内核组成与系统调用、sysctl、namespace/cgroup、eBPF/perf、模块、内核编译、Netfilter、文件系统与内存管理原理。**先熟练上一层的命令与排错，再来读这里**；生产上任何调参/编译/加载模块都要有回滚与测试。

## 1. 内核结构、系统调用、用户态/内核态

```text
用户态：应用 / shell / 库  ──系统调用(open/read/write/socket/mmap/fork/execve...)──▶
内核态：系统调用接口 → 进程调度 → 内存管理 → VFS/文件系统 → 网络栈 → 设备驱动/安全模块 → 硬件
```

| 子系统 | 职责 | 观测入口 |
| --- | --- | --- |
| 进程调度 | 分配 CPU、上下文切换、优先级/实时调度 | `/proc/<pid>/sched`、`/proc/sched_debug`、`perf sched`、`runqlat` |
| 内存管理 | 虚拟内存/分页、分配器、页缓存、回收、swap、OOM | `/proc/meminfo`、`/proc/vmstat`、`smaps_rollup`、`/sys/kernel/mm` |
| VFS/文件系统 | 统一文件接口、inode/dentry、页缓存、writeback | `/proc/fs`、`/proc/slabinfo`、`strace`、`bpftrace` |
| 网络栈 | socket、TCP/IP、Netfilter、驱动/队列 | `/proc/net`、`ss`、`tcpdump`、`nstat`、eBPF |
| 设备/模块 | 驱动、udev、DMA、中断 | `lsmod`、`lspci -k`、`/proc/interrupts`、`dmesg` |
| 安全 | capabilities、SELinux/AppArmor、seccomp、keyring | `audit`、`/proc/self/status`、`bpftrace` |

- **用户态/内核态**：CPU 特权级（ring 0/3）隔离；应用不能直接访问硬件/内核内存，必须通过**系统调用**（或异常/信号进入内核）；一次系统调用有上下文切换/参数拷贝成本（常被调用在热路径要优化，如缓冲 IO、io_uring 等）；
- **系统调用追踪**：`strace -c` 看次数/耗时、`strace -e trace=network`、`perf trace`；**库函数**用 `ltrace`（可能效果有限）；
- **中断/内核线程**：`kworker`、`ksoftirqd`、`migration` 等是内核线程；`%sy` 高、`softirq`/`ksoftirqd` 高可能网络/IO 中断压力；
- 内核版本/配置：`uname -a`、`/boot/config-$(uname -r)`（或 `/proc/config.gz`）、`ls /lib/modules/$(uname -r)`；内核参数见 [启动、内核与硬件](/linux/boot-kernel.html)；
- 内核源码/文档：<https://www.kernel.org/doc/html/latest/>、`man 2 syscalls`（或 `man syscalls`）、各 `man 5 proc`/`man 7`；内核代码/驱动开发是另一门课，这里只要求能观测/理解概念。

## 2. `/proc/sys` 与 sysctl 深入

- `/proc/sys/...` 是内核参数的运行时视图（`/proc/sys/net/ipv4/ip_forward` 对应 `net.ipv4.ip_forward`）；`sysctl -a` 列出可调参数，`sysctl -n` 只输出值；
- 持久化优先级：`/etc/sysctl.d/*.conf` 覆盖 `/usr/lib/sysctl.d/`、`/run/sysctl.d/`（按文件名排序）；`sysctl --system` 重新加载；`/etc/sysctl.conf` 是老的集中文件，部分发行版不再默认处理它；
- 参数有命名空间/只读限制：容器里的 `/proc/sys` 常只读或只能改部分；网络参数按 network namespace 隔离；某些参数修改后只对新连接/新文件生效；
- 高危/常见目录：
  - `net.core`、`net.ipv4`、`net.ipv6`、`net.netfilter`：队列、端口范围、TIME_WAIT、conntrack、路由转发；
  - `vm`：`swappiness`、`dirty_ratio`/`dirty_background_ratio`、`overcommit_memory`、`min_free_kbytes`、`max_map_count`（Elasticsearch/ML 可能需要调大 `vm.max_map_count`）；
  - `fs`：`file-max`、`nr_open`、`inotify`、`epoll`、`pipe-max-size`；
  - `kernel`：`pid_max`、`threads-max`、`shm*`、`printk`（`dmesg` 代理扫描的 `kernel.dmesg_restrict`）、`yama.ptrace_scope`、`unprivileged_bpf_disabled`；
- 改之前记录基线：`sysctl -a > /root/sysctl-before.txt`；一次改一个并复测；不要用来源不明的“一键优化脚本”（含已废弃参数/全局放宽安全限制）；`.conf` 里不要重复/拼错键名（`sysctl -p` 会报错）；
- **容器/K8s**：容器内改 sysctl 常被拒绝/只影响自身命名空间；宿主机参数才是全局的；`/proc/sys/kernel/core_pattern` 会被 systemd-coredump 等接管，手动改可能影响 core dump；
- `sysrq`（`/proc/sysrq-trigger`）：内核排障/紧急重启用（`echo b > /proc/sysrq-trigger` 直接重启、`echo m` 打内存信息等），**生产慎用**；它绕过正常关机流程，可能丢数据。

## 3. namespace 与 cgroup v2 深入

**namespace 类型与查看：**

```bash
lsns                              # 列出所有 namespace 及其进程（util-linux）
ls -l /proc/self/ns/              # 当前进程的各 namespace 句柄（mnt/pid/net/uts/ipc/user/cgroup/time）
readlink /proc/self/ns/net        # 如 net:[4026531992]
cat /proc/self/cgroup             # 属于哪些 cgroup（v2 层级路径）
unshare --help | head -40
```

| 类型 | 隔离 | 典型用法 |
| --- | --- | --- |
| `mnt` | 挂载点/文件系统树 | 容器根文件系统；`unshare -m` 后 `mount --make-rslave /` |
| `pid` | 进程号/进程视图 | 容器 PID 1 是容器首进程；`unshare --pid --fork` |
| `net` | 网卡、IP、端口、路由、iptables | `ip netns add`；容器网络 |
| `uts` | 主机名/域名 | 容器独立 hostname |
| `ipc` | SysV IPC/消息队列/共享内存 | 隔离应用 IPC |
| `user` | uid/gid 映射、capabilities | rootless 容器；`unshare -Ur` 映射 root |
| `cgroup` | cgroup 命名空间视图 | 容器内看到自己的 cgroup |
| `time` | 时钟偏移/启动时间（新内核） | 时间隔离 |

```bash
# 手动体验（在测试机/容器里；部分需要 root 或 userns）
unshare --user --map-root-user --pid --fork --mount-proc sh -c 'id; ps -ef'
# 将当前 shell 放进新的 mount namespace 后改动挂载，不影响外部
unshare -m sh -c 'mount -t tmpfs tmpfs /mnt && df -h /mnt && umount /mnt'
# nsenter：进入已有 namespace 调试（容器/宿主 PID 可见时）
sudo nsenter -t <pid> -n ip addr
sudo nsenter -t <pid> -m -p --root sh       # 进入挂载/进程空间
sudo nsenter -t <pid> --net --target <pid>  # 具体参数看 man nsenter
ip netns add demo-ns; ip netns exec demo-ns ip link; ip netns del demo-ns
```

- 容器运行时（runc/crun）就是创建这些 namespace + cgroup + pivot_root/chroot + capabilities/seccomp + 网络 veth/bridge；`docker exec` 本质是 `nsenter` 进容器的 namespace；
- **user namespace** 让非 root 用户创建带 root 映射的 namespace（rootless 的基础）；受发行版 `kernel.unprivileged_userns_clone`/`user.max_user_namespaces` 影响；user namespace 不是绝对安全边界，内核漏洞可导致逃逸；
- `nsenter`/`unshare` 需要 `CAP_SYS_ADMIN`（或 userns 内相应能力）；调试容器网络/挂载/进程时非常有用（容器里没 shell 也能从宿主 `nsenter`）。

**cgroup v2：**

```bash
mount | grep cgroup                  # 通常是 cgroup2 on /sys/fs/cgroup type cgroup2
cat /sys/fs/cgroup/cgroup.controllers        # 可用控制器
cat /sys/fs/cgroup/cgroup.subtree_control    # 已启用的子控制器
systemd-cgls | head -30                       # systemd 创建的层级
systemd-cgtop                                  # 按 cgroup 的 CPU/内存/IO
```

| 控制器/文件 | 作用 |
| --- | --- |
| `cpu.max`（`$MAX $PERIOD`） | 带宽上限（配额）；`cpu.weight` 相对权重；`cpu.stat` 的 `usage_usec`/`nr_throttled`/`throttled_usec` |
| `cpuset.cpus`/`cpuset.mems` | 绑定 CPU/内存节点（NUMA/隔离） |
| `memory.max` / `memory.high` / `memory.low` | 硬上限/软限/保护；`memory.current`、`memory.stat`、`memory.events`（oom/oom_kill） |
| `io.max` / `io.weight` | 块设备 IOPS/带宽上限/权重；`io.stat` |
| `pids.max` | 进程+线程数上限；`pids.current` |
| `cgroup.procs` / `cgroup.threads` | 迁移进程/线程到该组 |
| `*.pressure`（cpu/memory/io） | PSI 压力指标（内核 4.20+） |

```bash
# 用 systemd-run 安全实验（不直接动 /sys/fs/cgroup）
sudo systemd-run --unit=cg-demo --property=MemoryMax=256M --property=CPUQuota=50% sleep 600
cat /sys/fs/cgroup/system.slice/cg-demo.service/memory.max
cat /sys/fs/cgroup/system.slice/cg-demo.service/cpu.stat
sudo systemctl stop cg-demo

# 直接操作（仅测试机；注意 root cgroup 与控制器启用/委派）
sudo mkdir -p /sys/fs/cgroup/demo
# 若父级未启用控制器：echo '+cpu +memory' | sudo tee /sys/fs/cgroup/cgroup.subtree_control
# 新内核中可能需要先在父级启用；已有进程会阻止把控制器下放（no internal process 规则）
echo max | sudo tee /sys/fs/cgroup/demo/memory.max
sleep 600 & echo $! | sudo tee /sys/fs/cgroup/demo/cgroup.procs
```

- cgroup v2 规则：一个 cgroup 不能同时有子 cgroup 和进程（“no internal processes”），进程要放叶子；控制器要逐级 `cgroup.subtree_control` 下放；systemd 已构建 `/sys/fs/cgroup/<slice>/<unit>` 层级，优先用 unit 的资源选项；
- **delegation**：普通用户/systemd user service 可被委派管理子树（rootless 容器用）；直接写 `/sys/fs/cgroup` 常需 root 且受 systemd 管理冲突；
- 容器限额来自 cgroup（Docker `--memory/--cpus/--pids-limit`）；容器内 `/proc/meminfo` 可能是宿主值，**看 cgroup 的 `memory.max`/`memory.current`/`memory.events`** 判断容器实际限制；`OOMKilled` 看 `memory.events` 的 `oom_kill`；
- 内存回收/PSI：`memory.pressure`、`cpu.pressure`、`io.pressure` 高说明任务因该资源而停顿（比利用率更能反映体验）；`cpu.stat` 的 throttling 说明 CPU 限额导致延迟。

## 4. eBPF / bpftrace / perf 火焰图

eBPF 在内核事件（kprobe/uprobe/tracepoint/perf_event/cgroup hooks 等）上运行受验证的字节码程序，安全地在内核里过滤/聚合/输出；是 tracing/可观测性/网络/安全的现代基础（`bcc`、`bpftrace`、Cilium、Falco 等）。

```bash
# 安装（工具/内核支持：CONFIG_BPF、CONFIG_BPF_SYSCALL、BTF 等）
sudo apt install bpftrace bpfcc-tools linux-tools-common   # 名称随发行版；RHEL 需 EPEL/对应包
sudo bpftrace -l 'tracepoint:syscalls:sys_enter_execve'   # 列出可挂载点
sudo bpftrace -e 'tracepoint:syscalls:sys_enter_execve { printf("%-16s %s\n", comm, str(args->filename)); }'
sudo bpftrace -e 'kprobe:vfs_read { @[comm] = count(); } interval:s:5 { exit(); }'
sudo bpftrace -e 'tracepoint:syscalls:sys_enter_openat { @[comm] = count(); } interval:s:5 { exit(); }'
# bcc 工具（多数在 /usr/sbin 或 /usr/share/bcc/tools）
sudo execsnoop-bpfcc        # 新进程执行
sudo opensnoop-bpfcc        # 打开文件
sudo biolatency-bpfcc       # 块 IO 延迟直方图
sudo runqlat-bpfcc          # 调度运行队列延迟
sudo tcpretrans             # TCP 重传（名称随包）
sudo profile-bpfcc 10       # CPU 采样
```

- **kprobe** 挂内核函数、**uprobe** 挂用户函数、**tracepoint** 稳定内核事件、**perf_event** 采样、**USDT** 应用静态探针；**CO-RE** + BTF（`/sys/kernel/btf/vmlinux`）让程序跨内核版本；
- eBPF 需要特权（`CAP_BPF`/`CAP_SYS_ADMIN` 或 root），`kernel.unprivileged_bpf_disabled` 常为 1/2；生产用需评估安全/资源/内核版本；`bpftrace` 一行式适合定位，长期用 bcc/libbpf 工具/商业可观测平台；
- **perf 采样与火焰图**：`perf record -F 99 -g -p <pid> -- sleep 30`、`perf report`；火焰图工具（Brendan Gregg 的 FlameGraph）：`perf script | stackcollapse-perf.pl | flamegraph.pl > out.svg`；看宽度（采样频率占比）找热点；用户态符号需要 `-g`/debuginfo，Java/Python/Go 有各自 profiler；
- **off-CPU 分析**：`offcputime-bpfcc`/`wakeuptime` 之类看线程为何不运行（等锁/IO/网络），CPU 火焰图看不到阻塞；`runqlat` 看调度延迟（CPU 竞争/配额节流）；
- `tracefs`：`/sys/kernel/tracing`（或 debugfs `/sys/kernel/debug/tracing`）可配置 ftrace/kprobe 事件；`perf_event_paranoid`、`kernel.perf_event_paranoid`、内核 lockdown/Secure Boot 可能限制；生产 tracing 注意开销与数据量。

## 5. 内核模块、参数与黑名单

基础操作见 [启动、内核与硬件](/linux/boot-kernel.html) §4，这里补参数/依赖/调试：

```bash
modinfo <模块>                       # 描述、参数、依赖、文件
modinfo -p <模块>                    # 列出可用参数及说明
cat /sys/module/<模块>/parameters/<参数>   # 当前参数值（部分可写，需 root）
sudo modprobe <模块> <参数>=<值>      # 临时加载并传参
# 持久化：/etc/modprobe.d/99-<名字>.conf
# options <模块> <参数>=<值>
```

- **依赖**：`modprobe` 自动处理 `depends`；`lsmod` 的 `Used by` 非 0 不能 `modprobe -r`；模块引用计数/内核线程可能持有；
- **加载时机**：udev 按硬件别名（`MODALIAS`）自动加载；`/etc/modules-load.d/*.conf` 开机加载；initramfs 里也有模块（LUKS/RAID/网卡启动需要，`/etc/initramfs-tools/modules` 或 `dracut` 配置）；
- **blacklist**：阻止 udev/modprobe 按别名自动加载（如 `nouveau`），但若被其他模块 `depends` 或显式 `modprobe` 仍可能加载；彻底阻止用 `install <模块> /bin/false`；`blacklist` 对 built-in 模块无效（需内核参数/重新编译）；
- **签名/安全**：Secure Boot 下未签名模块加载报 `Operation not permitted`/`module verification failed`；需签名并注册 MOK，或关闭 Secure Boot；内核 lockdown 会限制部分功能；
- 自己编译模块：需要 `linux-headers-$(uname -r)`/`kernel-devel`、`/lib/modules/$(uname -r)/build`；最小 Makefile：

```makefile
obj-m += hello.o
# make -C /lib/modules/$(uname -r)/build M=$(pwd) modules
```

  加载 `sudo insmod hello.ko`（依赖/参数处理少）或 `sudo modprobe hello`（需 `depmod` 后）；卸载 `rmmod hello`/`modprobe -r`；`dmesg` 看输出；内核模块崩溃=内核 oops/panic，务必在测试机/虚拟机验证。

## 6. 内核编译与自定义内核

```bash
# 1) 依赖（Debian/Ubuntu；RHEL 对应 gcc make ncurses-devel bison flex elfutils-libelf-devel openssl-devel dwarves）
sudo apt install build-essential libncurses-dev bison flex libssl-dev libelf-dev dwarves
# 2) 取源码：发行版源码包（推荐，含发行版补丁）或 kernel.org；解压到 /usr/src
# 3) 配置：从当前内核复制
cp /boot/config-$(uname -r) .config
make olddefconfig
# 减少不需要的驱动（在相同机器上）：make localmodconfig
make menuconfig
# 4) 编译/安装
make -j"$(nproc)"
sudo make modules_install
sudo make install
sudo update-initramfs -u -k all      # Debian/Ubuntu；RHEL 用 dracut -f --regenerate-all
sudo update-grub                     # 或 grub2-mkconfig -o /boot/grub2/grub.cfg
```

- 首次编译耗时/占磁盘大（十几 GB 源/构建产物）；在**相同架构**编译；交叉编译按 `ARCH`/`CROSS_COMPILE`；
- 编完保留旧内核，在 GRUB 里能选回；先虚拟机测试，再考虑生产（生产优先用发行版内核/官方 backport）；
- Secure Boot：自编译内核/模块未签名会被拒，需签名（MOK/发行版密钥）；某些发行版内核包流程会签名；
- 打包内核：`make deb-pkg`/`make rpm-pkg`（需对应工具）；发行版工具 `fpm`/`checkinstall` 可辅助；模块版本不匹配会 `insmod` 失败（vermagic）；
- 内核头文件/`build` 目录：DKMS 驱动需要 `linux-headers-$(uname -r)`（Ubuntu）/`kernel-devel`（RHEL），升级内核后 DKMS 自动重建；Secure Boot 下还要签；
- 内核参数/启动失败恢复见 [启动、内核与硬件](/linux/boot-kernel.html)；不要在没有控制台的远程服务器上直接替换当前内核并重启。

## 7. Netfilter / iptables / nftables 原理

**Netfilter 钩子（简化）：** 包进入 → `PREROUTING`（DNAT/决定是否转发）→ 路由判断 → `INPUT`（本机）或 `FORWARD`（转发）→ 本机发包走 `OUTPUT` → `POSTROUTING`（SNAT/MASQUERADE）。

| 表（iptables） | 作用 | nftables 对应 |
| --- | --- | --- |
| `filter` | 放行/拒绝（INPUT/FORWARD/OUTPUT） | 自建 table/chain + hook |
| `nat` | 地址/端口转换（PREROUTING/OUTPUT/POSTROUTING） | nat 链（`snat`/`dnat`/`masquerade`） |
| `mangle` | 改 TOS/TTL/MARK 等 | 直接在链/包上 `ip ttl set`/`meta mark` |
| `raw` | 连接跟踪前处理（NOTRACK） | `notrack` |
| `security` | SELinux 等安全标记 | 安全框架集成 |

- **iptables**（传统工具）与 **nftables**（新内核默认，统一 IPv4/IPv6、集合、映射、更高效）不是两套内核机制：现代 `iptables` 命令往往通过 `iptables-nft` 转译为 nft 规则（`iptables-legacy` 才是旧后端）；**不要同时用 iptables 和 nft 命令随意混改**，先 `iptables --version`/`nft list ruleset` 看实际后端；
- **连接跟踪（conntrack）**：NAT/状态防火墙依赖；`conntrack -L`、`conntrack -S`、`/proc/sys/net/netfilter/nf_conntrack_max`；表满会丢弃新连接（`dmesg` 报 `nf_conntrack: table full`）；短连接风暴/泄漏/Docker/K8s 会产生大量条目；
- **Docker** 会插入 `DOCKER`、`DOCKER-USER` 链/规则做端口映射与隔离；K8s/CNI 也是；**不要 `iptables -F`/`nft flush ruleset`**，会破坏容器网络/安全规则；
- **调试**：`nft list ruleset`（可能很大，`nft list table inet filter`）、`iptables -L -n -v --line-numbers`、`iptables -t nat -L -n -v`、`conntrack -L | head`、`tcpdump` 看包是否到达/被丢；规则加 `counter` 看命中；`nft monitor trace`（需 trace 规则）；日志规则 `log prefix` 才看得到 DROP 记录（否则静默）；
- **写规则建议**：用发行版持久化方式（`nftables.conf` + `systemctl enable nftables`、`ufw`、`firewalld`、`netfilter-persistent` 等）之一；不要多个管理器同时改同一套规则；改写前备份 `nft list ruleset > /root/nft-backup.txt`，保留一个可用会话/控制台；规则里的 `0.0.0.0/0` 放行要谨慎；
- 性能：规则数量多/连接跟踪大/日志规则会耗 CPU；按需精简、使用 nft `set`/`map`（哈希查找）、限速/限连接（`limit`/`connlimit`）防御，规则调优见 [网络配置](/linux/network-config.html) 与 [性能监控](/linux/performance.html)。

## 8. 文件系统与 VFS 原理

- **VFS**：统一 `open/read/write/stat` 接口；**inode**（元数据+数据块指针/布局）、**dentry**（名字→inode）、**superblock**（文件系统实例）、**file**（打开的文件/偏移）、page cache（文件页缓存）；
- **路径解析**：逐级目录查 `x` 权限；符号链接解析（最大深度限制 `ELOOP`）；挂载点跨越进入不同 superblock；硬链接只共享 inode、不能跨文件系统；
- **ext4**：extent 树、日志（journal）保证崩溃一致性、延迟分配、目录索引（HTree）、预留 inode/块；`debugfs`/`dumpe2fs`/`tune2fs` 查看调试；`fsck` 是 `e2fsck`；
- **XFS**：分配组（AG）、B+ 树、日志、延迟分配；适合大文件/大并发；**不能缩容**；`xfs_repair`/`xfs_db`/`xfs_growfs`/`xfs_info`；元数据校验/`xfs_scrub`（如启用）；
- **写时复制（COW）**：Btrfs/ZFS 快照/校验/压缩/子卷；快照不是备份（同存储）；Btrfs `btrfs subvolume snapshot`、`btrfs scrub`、`btrfs balance`；ZFS `zfs snapshot`/`send`/`receive`；内存/配置取舍；
- **overlayfs**：容器镜像层（lowerdir/upperdir/workdir/merged），写时复制到 upper；容器可写层不持久化；`mount | grep overlay` 看容器挂载；
- **页缓存/writeback**：读写经过 page cache，`fsync`/`fdatasync` 才保证落盘；脏页比例（`vm.dirty_ratio`/`dirty_background_ratio`）影响延迟/吞吐；`sync` 只触发刷新不等待所有 IO 完成；数据库有自己的刷盘策略；断电可能丢未 fsync 的数据；
- **崩溃一致性**：日志文件系统在挂载时回放日志；fsck 是修复不是备份；`mount -o ro`/救援处理坏盘；`fsync`/barrier；虚拟机/云盘缓存模式（writeback/none）影响持久性，云盘需看产品文档；
- 观测：`/proc/fs`、`/proc/slabinfo`（dentry/inode 缓存）、`/proc/vmstat`（pgpgin/out、dirty）、`iostat`、`bpftrace`（`vfs_*`、`ext4_*` 事件）；`strace` 看应用文件调用模式（小文件多/随机写/fsync 频繁）；文件系统选型/挂载选项见 [磁盘文件系统](/linux/filesystems.html)。

## 9. 内存管理原理

- **虚拟内存**：每个进程独立虚拟地址空间（用户态 0~大端、内核态高地址），页表映射物理页；MMU/TLB 缓存；缺页（page fault）→ 分配/映射/从磁盘读；匿名页（堆/栈/`mmap` 匿名） vs 文件页（可回收的 page cache）；
- **内存分配器**：内核 `kmalloc`/`vmalloc`、slab/slub（`/proc/slabinfo`）、伙伴系统（`/proc/buddyinfo`、`/proc/pagetypeinfo`）；用户态 glibc malloc/Go/Java 堆有自己的管理，RSS 高不一定是 OS 泄漏；
- **回收与 swap**：LRU 回收文件页/匿名页（写回交换区）；`vm.swappiness` 影响换出倾向；`vm.dirty_*` 影响写回；OOM killer 在无法回收/分配失败时按 `oom_score` 杀进程；`oom_score_adj`/systemd `OOMScoreAdjust`；
- **overcommit**：`vm.overcommit_memory=0` 启发式/1 总是允许/2 严格（配合 `overcommit_ratio`）；`Committed_AS`；严格模式可能让大内存申请失败；
- **大页/THP**：`/sys/kernel/mm/transparent_hugepage/enabled`（always/madvise/never）；透明大页降低 TLB miss 但可能增加延迟/内存碎片，数据库/低延迟服务常按厂商建议设为 `madvise`/`never`，需实测；
- **NUMA**：多路服务器内存节点，`numactl --hardware`/`numactl --membind`/`--cpunodebind`、`/sys/devices/system/node/`；跨 NUMA 访问慢，数据库/大内存应用可能需绑定；
- **cgroup 内存**：`memory.max`/`memory.high`/`memory.current`/`memory.stat`（anon/file/slab/sock 等）/`memory.events`；`memory.high` 软限先回收/限速，`memory.max` 硬限触发 cgroup OOM；`memory.oom.group`；容器限额与宿主 OOM 区分；
- **观测**：`free -h`/`/proc/meminfo`/`vmstat`/`smaps_rollup`/`slabtop`/`/proc/pagetypeinfo`/`numastat`/PSI；`/proc/<pid>/oom_score`；`dmesg`/`journalctl -k` 的 OOM；内存泄漏 vs 页缓存 vs 碎片 vs 并发峰值要分开看（见 [性能监控](/linux/performance.html)）。

## 10. 性能剖析方法学（进阶）

- **先定义问题与指标**：吞吐/延迟分位/错误率/资源饱和度/成本；是持续变慢还是突发；基线是什么；
- **采样 vs 精确测量**：`perf`/eBPF 采样（低开销、统计热点，需符号/聚合）、`strace`（精确但开销大）、应用 profiler（语言级调用栈，Java async-profiler/Go pprof/Python py-spy）、APM/分布式 tracing（请求链路）；
- **CPU**：`perf top`/`perf record` 火焰图找热点；`runqlat` 看调度等待；`offcputime` 看阻塞；区分用户态/内核态/中断/steal；`perf stat` 指令/缓存/分支指标定位微架构问题（谨慎，需专业知识）；
- **IO/网络**：文件系统/块层事件（`biolatency`、`biosnoop`、`ext4slower`）、`tcpretrans`、socket 队列/重传；`tcpdump` 精确报文（短时间）；应用侧连接池/超时/重试；
- **锁/并发**：off-CPU 火焰图、`perf lock`、`futex` 跟踪；Java `jstack`/JFR、Go `pprof mutex/block`；锁竞争常表现为 CPU 不高但吞吐上不去；
- **内存**：用户态 heap profiler（Java/Go/Python）、`smaps`/`pmap` 看映射、`bpftrace` 看 `kmem` 分配（谨慎）；OOM/回收/THP/NUMA；
- **方法**：USE（Utilization/Saturation/Errors）逐资源；**对照实验**（同请求/实例/时间对比）；**一次一变量**；压测模拟真实流量；**不要在生产长时间开高开销 trace**；采样结果要结合代码/配置/流量解释；
- **常见误区**：只看平均值（看 P95/P99/长尾）、只看 CPU（锁/IO/GC/依赖慢）、把缓存当泄漏、无基线乱调参、把压力测试当容量规划、忽略宿主机/云平台/网络/数据库等外部瓶颈、在容器里看 `/proc` 宿主机信息误判；
- **工具选型**：`perf` + 火焰图/eBPF（bcc/bpftrace）是 Linux 底层分析主线；语言 profiler 更贴近业务代码；APM/OpenTelemetry 做请求级追踪；`pidstat`/`iostat`/`sar` 做日常第一轮；组合使用，先用低开销工具缩小范围。

> 相关：[启动、内核与硬件](/linux/boot-kernel.html)、[性能监控与调优](/linux/performance.html)、[进程与端口](/linux/process-ports.html)（cgroups/namespace 基础）、[容器与虚拟化](/linux/containers.html)、[磁盘、分区与文件系统](/linux/filesystems.html)、[高级存储与网络文件系统](/linux/storage-advanced.html)、[网络基础与排查](/linux/network.html)、[网络配置、防火墙与代理](/linux/network-config.html)、[日志与性能排错](/linux/logs-debug.html)。