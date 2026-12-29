# 性能监控与调优

性能问题先定位瓶颈，再谈调优。这一页给一套可照着走的排查顺序、每类资源的指标与工具、常见场景（CPU 100%、内存泄漏、IO 等待、连接打满、OOM）和压测注意点。日志/排错概览见 [日志与性能排错](/linux/logs-debug.html)。

## 1. 方法论：先问清楚，再量

1. **现象是什么**：变慢/超时/报错/吞吐下降？影响谁（全站/某接口）、什么时候开始、是否可复现；
2. **对照基线**：正常时的 CPU/内存/IO/延迟是多少？没有基线就先记录现在的值，再改；
3. **分层定位**：负载（CPU/内存/磁盘/网络）→ 哪个进程/线程 → 哪段代码/请求 → 为什么；
4. **只看饱和和错误**：资源利用率高不一定是瓶颈，**排队/饱和**（load、run queue、await、重传、drop、swap in/out）和错误才致命；
5. **一次只改一个变量**，记录前后数据；调优要能回滚，参数写进配置（`sysctl.d`、unit、应用配置），别只 `sysctl -w`。

**排查资源维度（USE）：**

| 资源 | 使用率 U | 饱和 S | 错误 E |
| --- | --- | --- | --- |
| CPU | `top`/`mpstat` 的 `%usr/%sys`、`sar -u` | load/核数、`vmstat` 的 `r`、`%iowait`、`steal` | `dmesg` MCE、`top -H` |
| 内存 | `free -h`、`/proc/meminfo` | `available` 低、`si/so`、OOM、`vmstat` | `dmesg` OOM、`memory.events` |
| 磁盘 | `iostat -xz` 的 `%util`、`df` | `await`、`aqu-sz`、`%iowait` | `dmesg` I/O error、`iostat` 错误计数 |
| 网络 | `sar -n DEV`、`ip -s link` | `ss` 队列、重传、丢包、conntrack | `nstat`/`netstat -s` 的 retrans/drops |
| 应用 | QPS、延迟直方图、线程池 | 队列长度、超时、错误率 | 5xx、异常日志、GC |

**先看历史，再看现在**：`sar`（sysstat）提供过去 24 小时的 CPU/内存/IO/网络；线上问题可能在你登录时已经过去，`sar -f` 比 `top` 更有用。

## 2. CPU：load、top、mpstat、perf

```bash
nproc
uptime                                  # load average；> 核数说明排队，> 2×核数通常明显异常
top -b -n 1 | head -20
top -H -p <pid>                         # 线程级（找哪个线程吃满）
mpstat -P ALL 1 5                       # 每个核的 usr/sys/iowait/steal（sysstat）
pidstat -u -t 1 5                       # 按进程/线程看 %CPU（sysstat）
ps -eo pid,ppid,user,stat,pcpu,pmem,args --sort=-pcpu | head -15
```

| 指标 | 看什么 |
| --- | --- |
| `%us` | 用户态 CPU：应用计算多（算法/循环/序列化/加密）；优化代码或加机器 |
| `%sy` | 内核态 CPU：系统调用/锁/网络栈/文件 IO 频繁；`strace -c` 看调用分布 |
| `%wa` | 等 IO；高说明瓶颈可能在磁盘/网络文件系统，不是 CPU |
| `%st` | 虚拟机被宿主机抢走的 CPU（steal）；高说明宿主超卖/邻居影响 |
| `%id` | 空闲；低但吞吐也低要看 IO/锁/等待 |
| load avg | 含 `R` 可运行 + `D` 不可中断（IO）；高 load 不一定是 CPU 忙，可能 IO 卡住 |
| `run queue` | `vmstat` 的 `r` 持续 > 核数，说明 CPU 排队 |
| 上下文切换 | `vmstat` 的 `cs`、`pidstat -w` 的 `cswch/s`；异常高可能是锁竞争/线程太多 |

- **线程吃满**：`top -H -p <pid>`、`ps -L -p <pid> -o tid,pcpu,stat,comm`、`pidstat -t -p <pid> 1`；
- **采样调用栈**：`perf top -p <pid>`（实时热点）、`perf record -F 99 -g -p <pid> -- sleep 30` → `perf report`；
- **系统调用频次**：`strace -c -p <pid>`（先短时间采样，注意 overhead）；`perf trace` 更轻；
- **Java**：`jstack`/`jcmd Thread.print`、`jstat -gcutil`、async-profiler；**Python**：`py-spy top --pid`、`py-spy record`；**Go**：`pprof`（HTTP 暴露 `/debug/pprof`）；
- 不要只看 `top` 的 `%CPU` 当作瞬时值（它是进程生命周期平均）；用 `pidstat`/`mpstat` 的间隔采样。

## 3. 内存：free、vmstat、smem、OOM

```bash
free -h                                  # 重点看 available，不只看 free
cat /proc/meminfo | grep -E 'MemTotal|MemAvailable|Swap|Dirty|Slab|SReclaimable'
vmstat 1 5                               # si/so、free、buff/cache、r、wa、cs
smem -tk                                 # 按进程汇总 RSS/PSS/USS（apt install smem）
ps -eo pid,user,rss,vsz,pmem,args --sort=-rss | head -15
cat /proc/<pid>/smaps_rollup             # 某进程内存分项（Pss/Rss/Private_Dirty）
slabtop -s c | head                      # 内核 slab 占用（缓存/对象泄漏）
```

| 指标 | 解读 |
| --- | --- |
| `available` | 新程序可用内存（含可回收缓存）；长期接近 0 是内存紧张 |
| `free` | 很低通常正常：Linux 用空闲内存做页缓存 |
| `buff/cache` | 页缓存/缓冲区；可回收，压力大时会释放 |
| `si` / `so` | 换入/换出速率；持续非 0 说明内存不足或在抖动 |
| `Dirty` / `Writeback` | 等待/正在写回的脏页；高可能磁盘慢 |
| `Slab` / `SReclaimable` | 内核对象缓存；大量不可回收的 slab 可能是内核泄漏（看 `slabtop`） |
| `Committed_AS` | 已承诺的虚拟内存；`overcommit_memory=2` 模式下要注意超限 |

**OOM（Out Of Memory）：**

```bash
dmesg -T | grep -iE 'oom|killed process|out of memory' | tail -20
journalctl -k -b | grep -iE 'oom|killed process' | tail -20
cat /sys/fs/cgroup/system.slice/myapp.service/memory.events   # 容器/systemd cgroup 的 oom/oom_kill 计数
cat /sys/fs/cgroup/system.slice/myapp.service/memory.max
```

- 内核 OOM killer 按 `oom_score`（受内存用量、进程重要性/调整值影响）杀进程；被杀的常常不是“泄漏”的那个；
- 区分：**应用泄漏**（RSS 随时间增长、GC 后不下降）、**缓存增长**（buff/cache 可回收，available 稳定）、**并发/突发**（流量峰值）、**cgroup/容器限额**（容器内存超了被限，但宿主还有内存）；
- 容器 OOM：看 `docker inspect` 的 `Memory`、`docker stats`、cgroup `memory.events`；`dmesg` 可能只看到宿主 OOM 或没有（取决于 cgroup 层级）；应用日志里常见 `Killed`/`signal 9`；
- 调优方向：修泄漏 > 加内存 > 调并发/批量 > 限制 cgroup（`MemoryMax`）> swap/zram 兜底；**不要用 drop_caches 当常规操作**（`echo 3 > /proc/sys/vm/drop_caches` 只是丢了缓存，不能解决泄漏，还会让性能更差）；
- 内存调优参数：`vm.swappiness`、`vm.overcommit_memory`（0 启发式/1 总是允许/2 严格）、`vm.min_free_kbytes`、THP（`/sys/kernel/mm/transparent_hugepage/enabled`，数据库常设 `madvise` 或 `never`）；修改前看应用/数据库官方建议。

## 4. 磁盘 IO：iostat、iotop、fio

```bash
iostat -xz 1 5                          # 每设备 r/s w/s rkB/s wkB/s await aqu-sz %util（sysstat）
iotop -oP                               # 按进程看实际 IO（需 root；-b 批处理）
pidstat -d 1 5                          # 按进程看 IO（sysstat）
vmstat 1 5                              # wa、bi/bo 粗看
df -hT; df -i                           # 空间与 inode
dmesg -T | grep -iE 'I/O error|ata|nvme|blk_update' | tail
findmnt -T /data; mount | grep ' /data '
```

| 指标 | 解读 |
| --- | --- |
| `%util` | 设备忙的时间比例；高（接近 100%）说明磁盘可能饱和（对 NVMe/多队列不完全线性） |
| `await` | 平均 IO 完成时间（ms，含排队）；比 `svctm`/`%util` 更能说明慢 |
| `aqu-sz` | 平均排队请求数；持续增长说明排队 |
| `r/s`、`w/s` | IOPS；小文件随机读写看它 |
| `rkB/s`、`wkB/s` | 吞吐；大文件顺序读写看它 |
| `wa`（vmstat） | CPU 等 IO 比例；高说明 IO 慢/等待 |
| `%util 100% + await 高` | 设备瓶颈；减小 IO/换更快的盘/RAID/缓存/异步化 |
| `await 高但 %util 低` | 可能虚拟化/网络存储延迟、单个大请求、文件系统锁；`fio` 对比裸盘与应用读写模式 |

- **随机小 IO 与顺序大 IO 差别巨大**；数据库通常随机读写敏感，日志/备份偏顺序吞吐；
- `fio` 压测（在空闲测试盘/测试文件，别压生产盘）：

```bash
fio --name=randwrite --ioengine=libaio --rw=randwrite --bs=4k --numjobs=4 \
  --size=1G --runtime=60 --time_based --group_reporting --directory=/data/test
```

- 清理测试文件；`iostat` 与 `fio` 测试期间不要同时跑别的重 IO；云盘看云监控的 IOPS/吞吐上限（很多云盘有配额，`iostat` 的 `%util` 可能不高但已达云盘上限）；
- `dd` 测顺序吞吐：`dd if=/dev/zero of=/data/test bs=1M count=1024 oflag=direct status=progress conv=fsync`（`oflag=direct` 绕过缓存；写完删除文件）。

## 5. 网络：ss、sar、iperf、mtr

```bash
ss -s                                   # 连接统计（TCP/UDP/各状态数量）
ss -tnp                                 # 已建立连接与进程
ss -ltnp                                # 监听
ss -tnp state established '( sport = :443 )' | wc -l
sar -n DEV 1 5                          # 每网卡 rxpck/txpck/rxkB/txkB/ifutil（需要 sysstat）
sar -n TCP,ETCP 1 5                     # active/passive opens、重传、失败
ip -s link                              # 收发包/错误/丢包（RX/TX errors/dropped）
nstat -az | grep -iE 'retrans|drop|timewait' # 或 netstat -s（nstat 更全）
ss -ti | grep -E 'retrans|cwnd|rtt'     # 单个 TCP 的细节
iftop -nP -i eth0                       # 实时按连接流量（需 root）
nload eth0                              # 实时吞吐
mtr -rwzbc 50 <目标IP或域名>              # 路由+丢包/延迟
iperf3 -s / iperf3 -c <服务器IP> -t 10 -P 4
```

- 带宽打满看 `sar -n DEV` 的 `txkB/s`/`rxkB/s` 与网卡规格；`ifutil` 高 + 丢包 → 带宽/队列瓶颈；
- **重传/超时**：`nstat` 的 `TcpRetransSegs`、`ss -ti` 的 `retrans`、`sar -n ETCP` 的 `retrans/s`；丢包可能在链路（`mtr`）、网卡/驱动（`ip -s link` errors/dropped）、防火墙/连接跟踪（`dmesg | grep -i conntrack`、`conntrack -S`）；
- 连接数打满：`ss -s`、`ss -ltn` 的 `Recv-Q`/`Send-Q`（监听队列）、`dmesg | grep -i 'somaxconn'`、应用 backlog；调整 `net.core.somaxconn`、应用 worker/连接池、`ulimit -n`；Nginx 看 `worker_connections`/`worker_processes`；
- `conntrack` 表满：`dmesg | grep -i 'nf_conntrack: table full'`、`conntrack -S`、`sysctl net.netfilter.nf_conntrack_max`；不要盲目调大，先查连接泄漏/短连接风暴；
- DNS 也会表现为“网络慢”：`dig` 延迟、`/etc/resolv.conf`、`getent hosts`；应用里 DNS 超时/缓存时间；
- `iperf3`/`mtr`/`iftop` 需要两端/root，生产上先确认允许；`tcpdump` 抓包高流量会占 CPU/磁盘，限时用 `-c` 和 `-w` 文件。

## 6. sar 历史数据与 sysstat

```bash
sudo apt install sysstat             # RHEL: dnf install sysstat
systemctl status sysstat --no-pager  # 采集服务（Debian/Ubuntu 需在 /etc/default/sysstat 设 ENABLED="true"）
ls /var/log/sysstat/                 # Debian/Ubuntu：sa01...；RHEL: /var/log/sa/
sar -u -f /var/log/sysstat/sa$(date +%d) | tail
sar -r -f /var/log/sysstat/sa$(date +%d) | tail
sar -b -f /var/log/sysstat/sa$(date +%d) | tail
sar -d -p -f /var/log/sysstat/sa$(date +%d) | tail
sar -n DEV -f /var/log/sysstat/sa$(date +%d) | tail
sadf -d /var/log/sysstat/sa$(date +%d) -- -u | head   # 转 CSV 导入分析
```

- `sar` 默认每 10 分钟采一次（配置 `/etc/sysstat/sysstat` 或 `/etc/sysconfig/sysstat` 的 `SADC_OPTIONS`），保留约一个月（`HISTORY` 配置）；容器/极小系统可能没装；
- 线上问题先看“出问题时间段”的 `sar`，再对照 `top`/日志；`sar -q` 看 load/run queue，`sar -W` 看 swap，`sar -v` 看 inode/文件表；
- 云监控/应用 APM（Prometheus + Grafana、云监控）能提供更长保留与告警；`sar` 是每台机器都有的兜底。

## 7. strace / ltrace / perf 与火焰图

```bash
strace -p <pid>                      # 跟踪系统调用（先确认 ptrace 权限；会拖慢进程）
strace -f -p <pid> -tt -T -o /tmp/trace.txt     # 线程/时间戳/耗时/输出文件
strace -c -p <pid>                   # 统计各系统调用次数/耗时
strace -e trace=openat,read,write -p <pid>
strace -p <pid> -e trace=network -s 200
ltrace -p <pid>                      # 跟踪库函数调用（很多程序被 strip/优化后效果有限）
```

- strace 只适合**短时间采样**（它让进程每次 syscall 停两次，生产上可能放大延迟）；先看 `strace -c` 找出耗时集中在哪里，再 `-e trace=...` 缩小；
- **ptrace 限制**：`cat /proc/sys/kernel/yama/ptrace_scope`（Ubuntu 默认 1）；root 或 `sysctl -w kernel.yama.ptrace_scope=0` 才能 attach 非子进程，不要长期关；
- `perf`（Linux 内核工具，`apt install linux-tools-common linux-tools-generic`/`dnf install perf`）：

```bash
perf stat -p <pid> -- sleep 5        # 周期、指令、缓存命中、上下文切换
perf top -p <pid>                    # 实时热点函数（需符号）
perf record -F 99 -g -p <pid> -- sleep 30
perf report --stdio | head -60
perf trace -p <pid> -- sleep 3       # 类似 strace 但基于 perf 事件，开销更小
perf stat -e cycles,instructions,cache-misses,branches,branch-misses ./app
```

- **符号**：C/C++ 需要 `-g` 或安装 `-dbg`/`-debuginfo` 包；Go/Java 有各自 profiler；`perf` 看不到用户代码时先看权限 `perf_event_paranoid`（`/proc/sys/kernel/perf_event_paranoid`）和符号；
- **火焰图**：`perf script | stackcollapse-perf.pl | flamegraph.pl > out.svg`（Brendan Gregg 的 FlameGraph 脚本，需先装）；看宽度（采样占比）找热点，横轴是字母序不是时间；
- 其它：`bpftrace`/`bcc`（内核动态跟踪，见 [内核与底层进阶](/linux/kernel.html)）、Python `py-spy`、Java async-profiler、Go pprof、Node `--cpu-prof`；**引用链路/应用日志/监控**往往比单机 perf 更快定位到问题接口。

## 8. sysctl / ulimit / swap / IO 调度器 / THP 调优

原则：**先量化瓶颈，再改一个参数并复测**；把参数写进持久化配置并记录原因/日期。

```bash
sysctl -a > /root/sysctl-before.txt
# 网络/连接（示例，不当万能药）
cat > /etc/sysctl.d/99-net.conf <<'EOF'
net.core.somaxconn = 4096
net.ipv4.tcp_tw_reuse = 1
net.ipv4.ip_local_port_range = 10240 65000
fs.file-max = 1000000
EOF
sudo sysctl -p /etc/sysctl.d/99-net.conf
# 进程级：/etc/security/limits.d/90-nofile.conf（见进程与端口）
# 服务级（生产首选）：systemd unit 的 LimitNOFILE=/TasksMax=/CPUQuota=/MemoryMax=
cat /sys/block/sda/queue/scheduler      # none/mq-deadline/bfq（随内核/设备而变）
cat /sys/kernel/mm/transparent_hugepage/enabled
```

| 对象 | 常见调整 | 备注 |
| --- | --- | --- |
| 文件句柄 | systemd `LimitNOFILE`、`limits.conf`、`fs.file-max`、应用连接池 | 先查泄漏，再调大；每个连接/文件都占 fd |
| 连接队列 | `net.core.somaxconn`、应用 backlog | 要两处同时调；看 `ss -ltn` 的队列溢出 |
| 端口耗尽 | `ip_local_port_range`、`tcp_tw_reuse`、连接池复用 | 出站连接多/短连接多时 |
| 内存 | `vm.swappiness`、THP、`MemoryMax`、应用堆大小 | 数据库/Redis 的 THP/swap 建议看官方文档 |
| IO 调度 | `scheduler`、`ionice`、cgroup `io.weight` | NVMe/云盘上 `none` 可能更好；要基准测试 |
| 网络缓冲 | `net.core.rmem_max/wmem_max`、`tcp_rmem` | 只在高带宽/高延迟链路有意义；别盲目调大 |
| 并发 | 应用 worker/线程池、`CPUQuota`、`TasksMax`、`ulimit -u` | 经常是应用配置比内核参数更关键 |

- `ulimit -n` 只影响当前 shell 及子进程；已运行服务要看 `/proc/<pid>/limits` 并改 unit 后重启；
- `tuned`（RHEL）/云厂商性能模板可按场景选 profile（`tuned-adm list`/`profile <name>`），但生产启用前要读它会改哪些参数；
- **不要**把网上“一键优化脚本”直接跑在生产：很多包含已废弃参数（`tcp_tw_recycle`）、过大的缓冲、关闭 THP/安全特性等；改动前备份、灰度、可回滚。

## 9. cgroups v2 与 systemd 资源控制

资源隔离优先用 systemd（比手写 `/sys/fs/cgroup` 安全、可持久化），基础见 [进程与端口](/linux/process-ports.html)：

```ini
[Service]
CPUQuota=50%
MemoryMax=512M
MemoryHigh=400M
TasksMax=200
IOWeight=100
LimitNOFILE=65535
```

```bash
systemd-cgtop                         # 各 cgroup 的 CPU/内存/IO 实时排行
cat /sys/fs/cgroup/system.slice/myapp.service/cpu.stat       # usage_usec/nr_throttled/throttled_usec
cat /sys/fs/cgroup/system.slice/myapp.service/memory.current
cat /sys/fs/cgroup/system.slice/myapp.service/memory.events
cat /sys/fs/cgroup/system.slice/myapp.service/io.stat
```

- `cpu.stat` 的 `nr_throttled` 增长说明被 CPU 限额节流（延迟会上升）；`cpu.pressure`/`memory.pressure`/`io.pressure`（PSI）高说明该资源在拖慢任务；`pressure` 需内核 4.20+ cgroup v2；
- 容器运行时（Docker/Podman）用 cgroups 限制 `--cpus`、`--memory`、`--pids-limit`；`docker stats`、`docker inspect` 看实际限制；
- 容器里看到的 `/proc/meminfo`、`/proc/cpuinfo` 往往是宿主信息（除非 lxcfs），要判断容器实际可用资源看 cgroup 限额与指标。

## 10. 实战场景清单

| 场景 | 第一轮命令 | 常见根因与处理 |
| --- | --- | --- |
| **CPU 100%** | `top` → `top -H -p` → `pidstat -u -t` → `perf top` | 死循环/算法热点/序列化/加密/GC 线程/定时任务；修代码/降并发/限 CPU；DDOS/异常流量走网络侧 |
| **内存不足 OOM** | `free -h`、`dmesg`/`journalctl -k`、`ps --sort=-rss`、`memory.events` | 泄漏、缓存/队列过大、并发峰值、容器限额太低；修泄漏/限流/加内存；看是宿主 OOM 还是 cgroup OOM |
| **IO 等待** | `iostat -xz 1`、`iotop -o`、`pidstat -d`、`dmesg` | 磁盘/云盘到上限、随机小 IO、日志/备份、swap 抖动、文件系统错误；降 IO/换盘/异步/加缓存；云盘看配额 |
| **连接数打满** | `ss -s`、`ss -ltn`、`ss -tnp \| wc -l`、`nstat`、`dmesg` | fd 上限、backlog 太小、连接池泄漏、TIME_WAIT、conntrack、客户端重试风暴；调对应上限并修泄漏 |
| **接口慢/超时** | 应用指标/日志、`ss -tnp`、`tcpdump`、`strace -c -p` | 下游慢、锁、GC、DNS、连接池、重传；分布式追踪/日志更好用 |
| **磁盘满** | `df -h`、`df -i`、`du -xh --max-depth=1`、`lsof +L1` | 日志/缓存/容器镜像/已删未释放/inode 满；见 [磁盘与文件清理](/linux/disk-cleanup.html) |
| **突发抖动** | `sar` 历史、`vmstat 1`、`uptime` | 备份/定时任务/批处理与在线业务抢资源、IO 突发、swap；错峰/限速/cgroups |

- 排查时先记录**时间线**（何时开始、何时恢复、改了什么），方便复盘；用 `date` 对齐机器时区/日志时间（见 [时间与时区](/linux/time.html)）；
- 不确定是代码还是环境：同请求在不同实例/不同时间对比，必要时抓 CPU profile；线上调整先灰度/观察再全量。

## 11. 压测与观测工具

**压测（只在测试环境/可弃机器上）：**

```bash
# CPU/内存/IO 综合
stress-ng --cpu 4 --vm 2 --vm-bytes 1G --io 2 --timeout 60s --metrics-brief
# 磁盘
fio --name=rw --rw=randrw --bs=4k --direct=1 --numjobs=4 --size=1G --runtime=60 --time_based --group_reporting --directory=/data/test
# 网络
iperf3 -s                      # 服务端
iperf3 -c <服务器IP> -t 10 -P 4
# HTTP
ab -n 1000 -c 50 http://<服务器IP>:8080/healthz      # 简单；wrk/hey/k6 更强
wrk -t4 -c100 -d30s http://<服务器IP>:8080/
```

- 压测前确认不会影响他人/生产（云上带宽/IOPS/流量费、同一台宿主）；压完清理测试文件/进程；
- 压测要测**目标指标**（吞吐/延迟分位 P50/P95/P99/错误率），不要只报平均延迟；逐步加压找拐点；同时看被测机与服务端/数据库的 CPU/内存/IO/连接；
- `dd` 仅测顺序吞吐，受缓存影响大：用 `oflag=direct`/`conv=fsync`，别把 `dd` 结果当数据库随机 IO 能力。

**观测工具：**

| 工具 | 用途 | 备注 |
| --- | --- | --- |
| `sysstat`（`sar`/`iostat`/`mpstat`/`pidstat`） | 历史与即时指标 | 服务器必装 |
| `htop` / `btop` / `bottom` | 交互式资源查看 | 轻量、比 `top` 直观 |
| `nmon` | 单项采集/报表 | 老牌运维工具 |
| `glances` | 综合仪表盘 | Python，适合快速看 |
| `bmon` / `iftop` / `nload` | 实时网络 | 需要 root/指定网卡 |
| `dstat`（已停止维护，继任 `dool`） | 综合采样 | 新环境用 `dool` 或 `sar` |
| `sysdig` / `bpftrace` / `bcc` | 系统调用/内核跟踪 | 性能深挖 |
| `netdata` / Prometheus + node_exporter + Grafana | 监控与告警 | 生产长期方案；`sar` 不能替代告警 |

> 性能问题往往不在“工具不够”，而在**没有基线、没有对照、一次改太多**。先看 `sar` 历史与日志，再在出问题的时间点用 `top/iostat/ss/strace/perf` 采样，找到饱和资源与对应进程/代码。

> 相关：[日志与性能排错](/linux/logs-debug.html)、[进程与端口](/linux/process-ports.html)（ulimit、cgroups、nice）、[磁盘、分区与文件系统](/linux/filesystems.html)、[网络基础与排查](/linux/network.html)、[启动、内核与硬件](/linux/boot-kernel.html)（sysctl、THP 内核参数）、[故障案例库](/linux/cases.html)。