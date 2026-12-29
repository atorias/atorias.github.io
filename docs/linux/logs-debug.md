# 日志与性能排错

服务出问题时，按“资源 → 进程 → 日志 → 系统调用 / 网络”的顺序看，九成问题能定位。这一页列日常最常用的命令与思路。

## 1. 日志在哪

| 位置 / 命令 | 内容 |
| --- | --- |
| `journalctl` | systemd 服务日志（优先看：`journalctl -u nginx -n 100 --no-pager`、`-f` 跟踪、`-b` 本次启动、`-p err` 只看错误、`--since "10 min ago"`） |
| `/var/log/syslog`（Ubuntu）、`/var/log/messages`（RHEL） | 系统综合日志（rsyslog 时） |
| `/var/log/auth.log`（Ubuntu）、`/var/log/secure`（RHEL） | 登录 / sudo / sshd |
| `/var/log/nginx/error.log`、`access.log` | nginx（`error.log` 排 502/403/404，`access.log` 看请求与耗时） |
| `/var/log/mysql/error.log`、`journalctl -u mysql` | MySQL |
| `dmesg -T \| tail`、`journalctl -k` | 内核：OOM、磁盘 I/O 错误、驱动、AppArmor/SELinux 拒绝 |
| 应用自己的日志 | 看应用配置/代码；Docker：`docker logs -f <容器>` |
| `last`、`who`、`w`、`lastb` | 登录记录 / 当前登录 / 失败登录 |

- 排错先对齐**时间戳**；时间不对先看 [时间与时区](/linux/time.html)；
- `journalctl` 可能只在内存（`/run/log/journal`，重启丢）；持久化设置见 [systemd](/linux/systemd.html)；
- 日志占满磁盘是经典事故：`du -sh /var/log/*`、`journalctl --disk-usage`、logrotate 没轮转；清理见 [磁盘与文件清理](/linux/disk-cleanup.html)。

## 2. 资源：CPU、内存、磁盘、网络

```bash
uptime                    # 负载 load average（1/5/15 分钟）；对比 CPU 核数 nproc：持续 > 核数 说明在排队
top                       # 交互：P 按 CPU、M 按内存排序；1 看每核；htop 更好用（apt install htop）
free -h                   # 内存：看 available，不要只看 free（buff/cache 可回收）
vmstat 1 5                # 每秒一次：r 运行队列、si/so 换页、wa IO 等待、sy 内核态
iostat -xz 1 3            # 磁盘 IO（需 sysstat：apt install sysstat / dnf install sysstat）
df -h; df -i              # 磁盘空间 / inode
ss -s; ss -tnp | head     # 连接数统计与明细
dmesg -T | tail -100      # 内核最近日志：OOM-killed、I/O error、段错误
journalctl -k -n 100      # 等价内核日志（带时间）
```

- **load 高 ≠ CPU 高**：可能是 IO 等待（`wa` 高）、D 状态进程或内存换页；`ps -eo pid,stat,pcpu,pmem,args --sort=-pcpu | head`、`ps -eo stat,pid,args | awk '$1 ~ /^D/'` 看 D 状态；
- **内存不够**：OOM killer 会杀 `oom_score` 高的进程（`/proc/<pid>/oom_score`），`dmesg | grep -i 'killed process'` 能看到杀了谁；`free` 的 available 很小且 `si/so` 持续大于 0 说明在换页；
- **磁盘满**：`df -h` → [磁盘与文件清理](/linux/disk-cleanup.html)；`df -i` → inode 满（大量小文件）；
- **CPU 100%**：`top` 看进程；线程用 `top -H -p <pid>`；`perf top`（装 perf）看热点；Java 用 `jstack`。

## 3. 进程与打开的文件

```bash
ps -eo pid,ppid,user,stat,pcpu,pmem,etime,args --sort=-pcpu | head -15
ps -o pid,stat,etime,args -p <pid>
ps -ef --forest | less                  # 进程树；pstree -p 也可以
grep -E 'State|VmRSS|Threads|Uid' /proc/<pid>/status
ls -l /proc/<pid>/fd | head             # 进程打开的 fd（文件、socket）
ls -l /proc/<pid>/cwd /proc/<pid>/exe
sudo lsof -p <pid> | head               # 某进程所有打开文件
sudo lsof -i :8080                      # 端口占用
sudo lsof +L1                           # 已删除但未释放的文件（df 满的常见原因）
```

`ps` 的 STAT：`R` 运行、`S` 可中断睡眠、`D` 不可中断 IO（IO 卡住常见）、`Z` 僵尸、`T` 停止、`l` 多线程、`s` 会话首进程、`<` 高优先级、`N` 低优先级。僵尸进程（Z）是父进程没回收子进程，杀父进程或修程序（不是杀僵尸本身）。

## 4. 事后数据：sar（sysstat）

```bash
# 需 sysstat：apt install sysstat / dnf install sysstat
sar -u 1 5          # CPU
sar -r 1 5          # 内存
sar -d -p 1 5       # 磁盘
sar -n DEV 1 5      # 网络接口
# 历史数据在 /var/log/sysstat/ 或 /var/log/sa/（保留时间看配置）
```

## 5. strace / ltrace：程序卡在哪

```bash
strace -p <pid>                       # 附加到运行中的进程（需同用户或 root；ptrace 可能被限制）
strace -p <pid> -e trace=file         # 只看文件相关系统调用（open/stat/access…）
strace -p <pid> -e trace=network      # 网络：connect/sendto/recvfrom
strace -f -o /tmp/trace.txt ./prog    # 从启动开始跟踪（含子进程），输出到文件
timeout 5 strace -p <pid> -c          # 统计 5 秒的系统调用耗时
```

- `strace` 会显著拖慢程序；生产尽量短时采样，容器里 ptrace 可能被 seccomp/权限禁止；
- 典型用途：程序卡住 / 没日志 → 看它在 `connect`（网络）、`open`（缺文件/权限）、`read/futex`（锁/等待）上阻塞；
- 程序崩溃看 `dmesg | tail`（段错误 / killed）和 core dump（`ulimit -c unlimited`、`coredumpctl`）。

## 6. 日志轮转（logrotate）

`/etc/logrotate.conf` + `/etc/logrotate.d/*` 控制切割、压缩、保留数量：

```text
# /etc/logrotate.d/myapp
/var/log/myapp/*.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
}
```

```bash
sudo logrotate -d /etc/logrotate.conf       # dry-run：看会不会轮转、怎么转
sudo logrotate -f /etc/logrotate.d/myapp    # 手动强制轮转一次
```

`copytruncate` 适用于程序自己不重开日志文件的情况（拷贝后清空，可能丢一点日志）；nginx 这类支持 `kill -USR1` 重开日志的用 `create` 方案。容器里日志通常交给 Docker（注意限制 json-file 的大小）或直接输出到 stdout 由 journald/docker 管。

## 7. 排查思路（分层）

```text
1. 现象：报错原文、时间点、影响范围（单机/全部、单用户/全部）
2. 最近改了什么：发布、配置、证书、DNS、权限、磁盘？（git log / 部署记录）
3. 资源层：CPU / 内存 / 磁盘 / inode / 连接数（uptime、free、df -h、df -i、ss）
4. 进程层：还在跑吗？重启过吗？dmesg 是否 OOM/段错误？有没有 D/Z 状态？
5. 日志：应用日志 + journalctl -u + dmesg（按时间对齐）
6. 网络 / 权限 / 依赖：端口、DNS、证书、文件权限、磁盘满
7. 工具定位：strace、tcpdump、perf；二分排查（注释配置/灰度/回滚）
8. 修复后验证，记下根因；加监控/告警防止再犯
```

| 现象 | 先看 |
| --- | --- |
| 网站 502 / 503 | nginx error.log、后端进程是否活着（`systemctl status` / `ps`）、端口是否监听、upstream 超时 |
| 网站 403 / 404 | nginx 的 root/index 配置、文件权限（[权限系统](/linux/permissions.html)）、路径大小写 |
| 服务突然全挂 | `dmesg` 看 OOM、`df -h` / `df -i` 磁盘满、负载 / 内存 / CPU 打满 |
| 响应变慢 | `top`（CPU、`wa`）、`free`（swap）、`iostat`（磁盘）、慢查询日志、`curl -w` 看网络耗时 |
| 定时任务 / 备份失败 | cron 日志、脚本在 cron 的最小环境下能否跑通（[cron](/linux/cron.html)） |
| 登录失败 | `/var/log/auth.log` 或 `secure`、`lastb`、sshd 配置（[SSH 加固](/ops/security/ssh-hardening.html)） |
| 磁盘空间莫名满 | `du -sh /*`、`lsof +L1`、`journalctl --disk-usage`、Docker 日志/镜像 |
| Connection reset / 超时 | 中间代理/负载均衡超时、后端拒绝、`tcpdump` 看 RST（[网络基础](/linux/network.html)） |

> 相关：[进程与端口](/linux/process-ports.html)、[systemd 与系统启动](/linux/systemd.html)（journalctl）、[磁盘、分区与文件系统](/linux/filesystems.html)、[网络基础与排查](/linux/network.html)、[时间与时区](/linux/time.html)、[Linux 权限系统](/linux/permissions.html)。
