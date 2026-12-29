# 进程与端口

查「端口被谁占用」「进程打开了哪些文件」「正在跑的程序到底是哪个文件」。

> 查看别的用户的进程（nginx worker、mysql 等）要 `sudo`；进程以谁的身份运行、权限怎么排错，见 [Linux 权限系统](/linux/permissions.html)。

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

## 查一个运行中软件的路径（recipe）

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

## 信号与作业控制

进程之间用信号通知；`kill -l` 列出全部。日常只用得到这几个（编号以 x86/ARM Linux 为例，写脚本时用名字 `kill -TERM` 更通用）：

| 信号 | 编号 | 含义 | 常见用法 |
| --- | --- | --- | --- |
| `SIGTERM` | 15 | 请求终止，程序可捕获并清理后退出（`kill` 默认发的就是它） | `kill <pid>`、`systemctl stop` |
| `SIGKILL` | 9 | 强制杀死，程序无法捕获/清理 | `kill -9 <pid>`（最后手段） |
| `SIGINT` | 2 | 中断（Ctrl+C） | 停止前台命令 |
| `SIGHUP` | 1 | 终端挂断；守护进程约定用它重读配置 | `kill -HUP <pid>`、`systemctl reload nginx` |
| `SIGUSR1` / `SIGUSR2` | 10 / 12 | 用户自定义（各程序定义不同） | nginx：USR1 重开日志、USR2 热升级 |
| `SIGSTOP` / `SIGCONT` | 19 / 18 | 暂停 / 继续（不可捕获） | Ctrl+Z、`bg` / `fg` |

```bash
kill -l                       # 列出信号编号/名字
kill <pid>                    # 发 SIGTERM（默认）；进程没响应再 kill -9
kill -9 <pid>                 # 强杀：不给清理机会，可能留下临时文件/锁/不一致数据
pkill -f "python3 app.py"     # 按完整命令行匹配（小心匹配到脚本自己）
pgrep -a nginx                # 按名字找 PID（-a 显示命令行）
killall -u deploy myapp       # 按用户 + 名字
jobs                          # 当前 shell 的作业列表
fg %1 / bg %1                 # 把 1 号作业调到前台 / 放到后台继续
disown                        # 脱离当前 shell（之后关终端不再收到 SIGHUP）
setsid ./long-job.sh &        # 脱离终端会话运行（长期任务更推荐 systemd 或 tmux）
```

- 普通用户只能给**自己拥有的进程**发信号，root 可以给任何进程发（权限原理见 [Linux 权限系统](/linux/permissions.html)）；
- 优雅停止：先 `SIGTERM`（或 `systemctl stop`，等 `TimeoutStopSec` 后才 KILL）；进程卡死再 `kill -9`；
- 想“按名字杀”先用 `pgrep -a` 确认命中的进程，再 `pkill`（`-f` 匹配整条命令行，范围大，容易误杀）；
- Ctrl+Z 是**挂起**不是退出：`jobs` 查看、`bg` 继续在后台跑、`fg` 调回前台。

## 进程基础：PID、状态与 ps

- **进程**是运行中的程序实例；**线程**是进程内可调度的执行流，同一进程的线程共享地址空间（`ps -L`、`top -H`）；容器里看到的进程也是普通进程，只是命名空间/Cgroups 隔离了视图；
- **PID** 进程号，**PPID** 父进程号；PID 1 是 init（systemd），负责收养孤儿进程和兜底清理僵尸；PID 会复用，不要长期保存 PID 当身份；
- 父进程 `fork()` 出子进程再 `exec()` 新程序；父进程先退出 → **孤儿**被 init 收养；子进程退出但父进程没 `wait()` → **僵尸进程**（`Z` 状态，不占 CPU 但占 PID 表项）；
- 进程状态（`ps` 的 `STAT`）：`R` 运行/可运行、`S` 可中断睡眠、`D` 不可中断睡眠（多在等 IO，杀不掉）、`Z` 僵尸、`T` 暂停/被跟踪、`I` 空闲内核线程。

```bash
ps -ef                              # 全部进程（-e）完整格式（-f）
ps -ef --forest                     # 树状看父子关系
pstree -p                           # 更清楚的进程树（含 PID）
ps -eo pid,ppid,user,stat,%cpu,%mem,rss,etime,args --sort=-%cpu | head -15
ps -p <pid> -o pid,ppid,user,stat,etime,args   # 单个进程
ps -L -p <pid>                      # 看该进程的线程
pgrep -a nginx                      # 按名字找 PID + 命令行
pidof nginx                         # 只输出 PID
```

- `ps` 的快照看 `STAT`/`PPID`；`%CPU` 是累计平均（进程生命周期内），不是瞬时值；瞬时值看 `top`/`pidstat`；
- `RSS` 是实际驻留内存；`VSZ` 是虚拟地址空间（包含未使用/共享映射，参考价值小）；`etime` 是已运行时间；
- 僵尸进程处理：`ps -eo pid,ppid,stat,args | awk '$3 ~ /Z/'`，找到 PPID 后让父进程 `wait`/重启父进程；**kill 僵尸本身无效**，要解决父进程；
- `D` 状态多且 `wa` 高：查 IO/挂载/驱动问题，不是“杀进程”能解决的（见 [性能监控与调优](/linux/performance.html)）。

## 实时观察：top / htop

```bash
top                     # 交互：P 按 CPU、M 按内存、T 按运行时间、1 展开每核、c 显示完整命令行、H 看线程、k 杀进程、q 退出
top -b -n 1 | head -20  # 批处理模式：日志/脚本里抓一次快照
top -H -p <pid>         # 看某进程的线程
htop                    # 更友好（apt install htop / dnf install htop）：F6 排序、F4 过滤、F9 杀、树状
```

- 顶部 `load average` 是 1/5/15 分钟的平均可运行任务数，和 `nproc` 比；**I/O 等待（D 状态）也会计入 load**；
- `%CPU` 在多核机器上可超过 100%（一个进程用满 4 核是 400%）；`%MEM` 是占物理内存比例；
- `RES` 比 `VIRT` 更接近实际占用；共享库/共享内存会被多个进程重复计数，别直接相加；
- `buff/cache` 大不是问题，看 `available`；`swap` 有使用不一定是问题，持续换入换出（`si/so`）才是。

## 优先级：nice / renice / CPU 亲和性

```bash
nice -n 10 ./batch.sh            # 以较低优先级启动（nice 值越大优先级越低，范围 -20~19，默认 0）
sudo renice -n 5 -p <pid>        # 调整运行中进程的 nice
sudo renice -n 10 -u deploy      # 调整某用户所有进程（谨慎）
chrt -f 50 ./rt-task             # 实时调度策略（FIFO，需要 root/CAP_SYS_NICE；生产慎用）
taskset -cp <pid>                # 查看/设置 CPU 亲和性；taskset -c 0-1 ./app 绑到 0、1 核
ionice -c2 -n7 ./backup.sh       # IO 调度优先级（best-effort，数值越大越低）
```

- 普通用户只能**调高 nice 值**（降低优先级），降低 nice 值/实时调度需要 root 或 `CAP_SYS_NICE`；
- nice 只在 CPU 竞争时起作用；IO 瓶颈要看 `ionice` 与 cgroups `io.weight`；
- 更可靠的资源隔离用 systemd/cgroups（`CPUQuota`、`CPUWeight`、`MemoryMax`、`IOWeight`），见下面和 [性能监控与调优](/linux/performance.html)。

## ulimit、打开文件数与 limits.conf

```bash
ulimit -a                       # 当前 shell 的全部限制（soft limit）
ulimit -n                       # 打开文件数（nofile）
ulimit -Sn / ulimit -Hn         # soft / hard
ulimit -n 65535                 # 只改当前 shell 的 soft（不超过 hard；永久改要 limits.conf/unit）
ulimit -Hn 65535                # root 才能提高 hard
cat /proc/<pid>/limits          # 某进程实际生效的限制
```

**`Too many open files` 排查顺序：**

1. `cat /proc/<pid>/limits | grep 'open files'` 看进程实际限制；
2. `lsof -p <pid> | wc -l`、`ls /proc/<pid>/fd | wc -l` 看打开了多少，是否泄漏（大量 socket/日志/临时文件）；
3. `ls /proc/<pid>/fd | sed 's/.* -> //' | sort | uniq -c | sort -rn | head` 看谁占得多；
4. 调整：systemd 服务在 unit 里 `LimitNOFILE=65535`（**最可靠**）；登录会话/普通进程在 `/etc/security/limits.d/90-nofile.conf`：

```text
# /etc/security/limits.d/90-nofile.conf
*       soft    nofile  65535
*       hard    nofile  65535
root    soft    nofile  65535
root    hard    nofile  65535
```

- `limits.conf` 只对通过 PAM 登录的会话/进程生效，**对 systemd 托管的服务不生效**（systemd 用自己的 `LimitNOFILE=`/`DefaultLimitNOFILE=`）；改完要重新登录；
- 系统级上限：`sysctl fs.file-max`、`fs.nr_open`；不要盲目设成百万，进程泄漏不修只是拖延；
- 其他常见：`nproc`（进程数）、`core`（core dump 大小）、`memlock`（锁定内存）、`stack`；容器里还受 `pids.max`/`RLIMIT` 限制。

## 守护进程与托管：nohup / tmux / systemd / supervisord

**守护进程**是脱离终端、常驻后台运行的进程。临时任务用 `nohup`/`tmux`，**需要开机自启、自动重启、日志托管的服务用 systemd**（见 [systemd 与系统启动](/linux/systemd.html)）。

| 方式 | 适合 | 局限 |
| --- | --- | --- |
| `nohup cmd >out.log 2>&1 &` | 临时跑长任务、退出 SSH 后继续 | 不自动重启、不自动开机、日志要自己管 |
| `tmux` / `screen` | 交互式长任务、要看输出 | 人肉管理，不是服务托管 |
| `setsid cmd &` | 脱离控制终端（会忽略 HUP） | 同样没有托管/重启 |
| `systemd` unit | 生产服务、需要 `Restart=`/依赖/资源限制 | 要写 unit（不复杂） |
| `supervisord` | 容器/老环境/多进程管理 | 没有 systemd 时用；与 systemd 选一个，别双重托管 |

```ini
# /etc/supervisor/conf.d/myapp.conf（Debian: apt install supervisor）
[program:myapp]
command=/opt/app/myapp
directory=/opt/app
user=deploy
autostart=true
autorestart=true
startsecs=3
stdout_logfile=/var/log/myapp.log
stderr_logfile=/var/log/myapp.err.log
stopasgroup=true
killasgroup=true
```

```bash
sudo supervisorctl reread
sudo supervisorctl update
sudo supervisorctl status
sudo supervisorctl restart myapp
```

- systemd 的 `Type=`：`simple`（默认，ExecStart 后即认为启动）、`exec`（ExecStart 成功才启动）、`oneshot`（一次性任务，配 `RemainAfterExit`）、`forking`（老式自守护程序）、`notify`（程序 `sd_notify` 就绪，如 Go 用 `go-systemd`/`kardianos/service`）；
- 前台运行更利于托管：别在服务里自己 `daemon()`，日志写 stdout/stderr 交给 journald；需要日志文件时 `StandardOutput=append:/var/log/myapp.log`（systemd 240+）或 `StandardOutput=journal`；
- `KillMode=control-group`（默认）、`TimeoutStopSec=30`：`systemctl stop` 先发 `SIGTERM`，超时再 `SIGKILL`；
- **不要同时用 systemd 和 supervisord 管同一个程序**（会互相拉起/端口冲突）。

## cgroups v2 基础与 systemd 资源控制

cgroups（control groups）把进程分组并限制/统计 CPU、内存、IO、PID 数；cgroups v2 统一层级在 `/sys/fs/cgroup`。systemd 每个 unit 对应一个 cgroup，**日常优先用 systemd 的资源选项**，不用手写 cgroup 文件。

```ini
# myapp.service 里的 [Service] 片段
CPUQuota=50%            # 最多用半核（单核为 100%）
CPUWeight=200           # 竞争时的相对权重（默认 100）
MemoryMax=512M          # 硬上限；超过会 OOM kill 该组进程
MemoryHigh=400M         # 软上限：超过后开始回收/放缓
TasksMax=200            # 进程+线程数上限
IOWeight=100            # IO 相对权重
```

```bash
sudo systemctl daemon-reload && sudo systemctl restart myapp
systemd-cgtop                      # 按 cgroup 看 CPU/内存/IO（类似 top）
systemd-cgls                       # 树状看 cgroup 与进程
cat /sys/fs/cgroup/system.slice/myapp.service/memory.current
cat /sys/fs/cgroup/system.slice/myapp.service/cpu.stat
```

**临时实验**（不改 unit）：

```bash
sudo systemd-run --unit=demo --property=MemoryMax=256M --property=CPUQuota=50% sleep 600
systemctl status demo --no-pager
cat /sys/fs/cgroup/system.slice/demo.service/memory.max
sudo systemctl stop demo
```

- 直接操作 `/sys/fs/cgroup` 做实验（如 `mkdir /sys/fs/cgroup/demo`、`echo 256M > memory.max`、把 PID 写入 `cgroup.procs`）只建议在测试机；注意先把控制器加入父级 `cgroup.subtree_control`（`echo +memory +cpu > ...`），且不要把当前 shell 自己移进去；
- `memory.max` 是硬限制，超过会触发该 cgroup 内 OOM；容器、systemd unit 都靠这个；`memory.events` 看 `oom`/`oom_kill` 计数；
- 查看进程属于哪个组：`cat /proc/<pid>/cgroup`；cgroup 只管资源，**不隔离文件系统/网络/进程视图**（那是 namespace 的事，见 [容器与虚拟化](/linux/containers.html)）。

> 相关：[Linux 权限系统](/linux/permissions.html)（`/proc/<pid>/` 的权限与服务的运行用户）、[目录结构（FHS）](/linux/filesystem.html)（`/proc`、`/dev` 是什么）、[systemd 与系统启动](/linux/systemd.html)（服务管理、日志、资源限制）、[日志与性能排错](/linux/logs-debug.html)、[性能监控与调优](/linux/performance.html)（load/CPU/内存/IO 指标）、[容器与虚拟化](/linux/containers.html)。
