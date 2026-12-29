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

## 8. syslog / rsyslog 配置

systemd 系统里 **journald 是日志采集源头**，rsyslog 是把日志落成文本文件/转发到远端的传统服务（`ForwardToSyslog=yes` 时 journald 转给它）。很多发行版默认两者都在。

```bash
systemctl status rsyslog --no-pager
rsyslogd -N1                         # 只检查配置语法
cat /etc/rsyslog.conf                # 主配置
ls /etc/rsyslog.d/                   # 片段目录（推荐放自己的规则）
logger -t mytest "hello from logger" # 测试写入；logger -p local0.info -t mytest "..."
journalctl -t mytest -n 5             # journald 里看
```

**规则语法**（`/etc/rsyslog.d/50-my.conf`）：

```text
# 选择器：facility.severity   动作：写文件 / 转发 / 丢弃
auth,authpriv.*                 /var/log/auth.log
*.*;auth,authpriv.none          -/var/log/syslog
*.info;mail.none;authpriv.none;cron.none   /var/log/messages
local0.*                        /var/log/myapp.log

# 远程转发（@ = UDP 514，@@ = TCP 514；远端要有服务端）
# *.*  @@<日志服务器IP>:514
```

- facility：`kern`、`user`、`mail`、`daemon`、`auth`/`authpriv`、`cron`、`local0`~`local7`；severity 从高到低 `emerg alert crit err warning notice info debug`；`*` 任意，`none` 排除；`.` 表示“该级别及以上”；
- 文件前 `-` 表示延迟写（性能）；`stop`（或旧版 `& ~`）丢弃后续规则；**注意 `authpriv.*` 不要转发到不可信机器**；
- 改完 `rsyslogd -N1` 校验，再 `sudo systemctl restart rsyslog`；日志目录/文件权限（`/var/log/auth.log` 通常 root:adm 640）；logrotate 规则在 `/etc/logrotate.d/rsyslog`；
- **接收远端日志**：服务端 `/etc/rsyslog.d/10-remote.conf`：

```text
module(load="imtcp")
input(type="imtcp" port="514")
# 也可开 UDP：module(load="imudp") input(type="imudp" port="514")
template(name="RemoteLogs" type="string" string="/var/log/remote/%HOSTNAME%/%PROGRAMNAME%.log")
*.* ?RemoteLogs
```

  放行 514/UDP 或 514/TCP（主机防火墙 + 安全组，限制来源）；`%HOSTNAME%` 来自客户端主机名，客户端可伪造，安全场景用 TLS（`gtls`）或专用日志通道，并做目录权限限制；服务端 `systemctl restart rsyslog` 后 `ls /var/log/remote/` 验证；
- 日志量很大时 rsyslog 转存过多会占磁盘：限制保留/轮转、转发到集中日志（Loki/ELK/云日志），或用 `rate-limit` 防止日志风暴；应用日志优先打 stdout 交给 journald，减少自写文件。

**logrotate 常用项补充：**

```text
/var/log/myapp/*.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    create 0640 app adm
    sharedscripts
    postrotate
        systemctl reload myapp >/dev/null 2>&1 || true
    endscript
}
```

- `copytruncate` 适合不支持重新打开日志文件的程序，但复制瞬间可能丢几行；优先用 `create` + 通知程序重新打开（`systemctl reload`/`kill -USR1`）；
- `logrotate -d` 调试（不实际执行）、`logrotate -f /etc/logrotate.d/xxx` 强制执行；`dateext` 用日期后缀；`maxsize`/`size` 与时间条件同时存在时按谁先到；
- journald 自己轮转（`journald.conf`），不要用 logrotate 管 `/var/log/journal`（见 [systemd](/linux/systemd.html)）。

## 9. 故障案例入口（19.8–19.13）

现象对应的案例、根因和完整排查步骤见 [故障案例库](/linux/cases.html)：

| 主题 | 案例 |
| --- | --- |
| 服务启动失败 / 端口占用 / 403 / 502 | [故障案例库](/linux/cases.html) 服务类案例 |
| CPU 100% / OOM / 磁盘满 / inode 满 | 资源类案例；[性能监控与调优](/linux/performance.html) |
| 网络不通 / DNS / 防火墙 / 证书 / 时间漂移 | 网络类案例；[网络基础](/linux/network.html)、[网络配置](/linux/network-config.html) |
| SSH 登不上 / 改 sshd 被锁 | 登录类案例；[SSH 加固](/ops/security/ssh-hardening.html)、[SSH](/linux/ssh.html) |
| 系统起不来 / 只读 / 救援 | 启动类案例；[启动、内核与硬件](/linux/boot-kernel.html) |
| 定时任务 / 脚本问题 | [定时任务](/linux/cron.html)、[Bash 脚本](/linux/bash-scripting.html) |

**统一排查记录**：时间线（何时开始/变化）、现象与影响面、已查项与结论、根因、修复、验证、预防（监控/配置/流程），事后复盘模板见 [模板与速查](/linux/templates.html)。

> 相关：[进程与端口](/linux/process-ports.html)、[systemd 与系统启动](/linux/systemd.html)（journalctl）、[磁盘、分区与文件系统](/linux/filesystems.html)、[网络基础与排查](/linux/network.html)、[时间与时区](/linux/time.html)、[Linux 权限系统](/linux/permissions.html)、[性能监控与调优](/linux/performance.html)、[故障案例库](/linux/cases.html)、[模板与速查](/linux/templates.html)。
