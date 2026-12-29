# 故障案例库（25 个实战场景）

每个案例按「现象 → 先查什么 → 常见根因 → 处理 → 预防」组织。命令可直接套，但**先确认环境/时间线/变更**，不要照抄破坏性命令。方法论见 [日志与性能排错](/linux/logs-debug.html) 与 [性能监控与调优](/linux/performance.html)；安全事件见 [安全加固与审计](/linux/security.html)。

| 警报/现象 | 看这里 |
| --- | --- |
| CPU 100%、负载高 | 案例 1 |
| 内存不足、OOM、swap 抖动 | 案例 2 |
| 磁盘满、inode 满、删了空间不释放 | 案例 3 |
| 服务起不来、systemctl failed | 案例 4 |
| 网站 403/404/502/超时 | 案例 5 |
| 网络不通、DNS/证书/时间 | 案例 6 |
| SSH 登不上、改 sshd 被锁 | 案例 7 |
| 命令找不到、sudo/权限报错 | 案例 8 |
| 定时任务不执行、环境失败 | 案例 9 |
| 系统起不来、只读、GRUB | 案例 10 |
| 云盘扩容、LVM、数据盘迁移 | 案例 11 |
| 入侵/异常进程/端口/账号/持久化 | 案例 12 |

## 1. CPU 打满（负载高）

**现象**：`uptime` 的 load 远超核数；监控 CPU 100%；接口变慢/超时，但磁盘/内存可能正常。

```bash
nproc; uptime
top -b -n 1 | head -15
top -H -p <pid>                           # 哪个线程
pidstat -u -t 1 5                          # 进程/线程 CPU
mpstat -P ALL 1 3                          # 每核、%steal
cat /proc/loadavg; vmstat 1 3              # r 队列、%wa
perf top -p <pid>                          # 热点函数
jstack <pid> | head                       # Java；Python py-spy，Go pprof
```

**常见根因**：应用死循环/热门接口/正则回溯/大量序列化或加密；定时任务/批处理与在线业务抢 CPU；GC 线程/线程数过多；日志/监控采集；被挖矿/爆破/CC（看异常进程/外连）；虚拟化宿主机抢走 CPU（`%st` 高）。

**处理**：临时 `renice`/`CPUQuota`/限流降级；确认异常进程来源（`/proc/<pid>/exe`、`cmdline`、cwd）；修热点代码/缓存/分页；扩副本/升配；定时任务错峰；DDoS/入侵走网络/安全流程。

**预防**：监控 CPU/load/延迟分位；压测找拐点；限制定时任务/批处理资源；异常进程/外连告警；保留 CPU profile 方便对比。

## 2. 内存不足：OOM / swap 用满 / 泄漏

**现象**：服务无响应或被杀、日志 `Killed`、`dmesg` 有 oom-kill、swap 使用高/`si so` 抖动、容器 `OOMKilled`。

```bash
free -h; cat /proc/meminfo | grep -E 'MemTotal|MemAvailable|Swap|Dirty|Slab'
ps -eo pid,user,rss,pmem,args --sort=-rss | head -15
vmstat 1 5
dmesg -T | grep -iE 'oom|killed process' | tail -20
journalctl -k -b | grep -iE 'oom|killed process' | tail
cat /sys/fs/cgroup/system.slice/<unit>/memory.events
docker inspect <容器> --format '{{.State.OOMKilled}} {{.State.ExitCode}}'
```

**常见根因**：内存泄漏（RSS 持续增长、重启后恢复）；缓存/队列/批量无上限；并发峰值；容器/unit `MemoryMax` 太低或宿主超卖；`vm.overcommit`/tmpfs 占内存；Java 堆/Go 内存上限配置不当；内核/slab 泄漏。

**处理**：先止血（重启/限流/降并发/切流量），但要保留现场（`smaps_rollup`、heap dump、监控曲线）；确认是泄漏还是容量不足；临时加内存/加 swap/调 `MemoryMax` 只是缓解；修代码/配置/最大并发；OOM killer 杀错进程可调 `OOMScoreAdjust`（systemd），不能根治。

**预防**：容器/unit 设置 `MemoryMax` 作为保护而非唯一依赖；监控 `available`/`memory.events`/RSS 增长；压测峰值；定期重启不能代替修泄漏；swap/zram 仅兜底。

## 3. 磁盘满 / inode 满 / 已删未释放

**现象**：`No space left on device`，写入失败、服务/数据库启动失败、日志写不进；`df -h` 满或 `df -i` 满。

```bash
df -hT; df -i
findmnt -T /var
sudo du -xh --max-depth=1 / 2>/dev/null | sort -hr | head -20
sudo du -xh --max-depth=1 /var/log /var/lib /var/cache 2>/dev/null | sort -hr | head -30
sudo lsof +L1 | head -30                    # 已删除但进程占着
journalctl --disk-usage
docker system df                            # 容器环境
find / -xdev -type f -size +100M 2>/dev/null | head -20
```

**常见根因**：日志未轮转/异常海量日志；journald 无上限；`/var/cache`/apt/dnf 缓存；Docker 镜像/容器日志/构建缓存/卷；数据库 binlog/慢查询/数据增长；备份文件；已删未释放（`lsof +L1`，重启/重载对应服务释放）；inode 满（小文件太多，`df -i`、按 inode 统计目录 `du --inodes` 或 `find | wc -l`）；挂载覆盖/保留块/稀疏文件。

**处理**：先删明确可再生的（日志轮转/清缓存/旧内核/`journalctl --vacuum-*`/`docker builder prune`）；数据库 binlog 按保留策略清理（先确认复制/PITR 需要）；已删未释放重启服务或 `truncate` 正在写的日志（`> file` 先确认是日志且可截断）；inode 满找小文件目录；空间恢复前避免重启数据库/宿主机导致更大故障；不要删除未知大文件/数据库文件。

**预防**：logrotate/journald 限制/监控容量；磁盘/inode 70%/85% 告警；Docker 日志驱动/定期清理；备份与数据分离盘；数据库监控 binlog/磁盘；上线前容量评估。

## 4. 服务起不来（systemd）

**现象**：`systemctl start x` 失败 / `failed` / 自动重启循环；端口没起来；依赖服务报错。

```bash
systemctl status <unit> --no-pager -l
journalctl -u <unit> -b -p err --no-pager | tail -50
systemctl cat <unit>; systemctl show <unit> -p ExecStart -p User -p WorkingDirectory -p NRestarts
systemctl --failed
systemctl list-dependencies <unit> --reverse
ss -ltnp | grep ':<端口> '; sudo lsof -i :<端口>
sudo -u <运行用户> <完整 ExecStart 命令>      # 用服务账号复现
```

**常见根因**：ExecStart 路径错/无执行权限/shebang 或架构不符（`status=203/EXEC`）；`WorkingDirectory` 不存在（`200/CHDIR`）；配置语法错（Nginx `nginx -t`、sshd `sshd -t`）；端口被占（旧进程/另一个服务）；权限/属主/SELinux/AppArmor；环境变量/`EnvironmentFile` 缺失；依赖服务未起/网络未就绪；`start-limit-hit`（重启风暴）；资源不足（OOM/磁盘满/NOFILE）；`daemon-reload` 没执行或 drop-in 覆盖；`Type` 与实际不符（前台/自守护）。

**处理**：先看退出码与日志，再修配置/权限/端口/依赖；`systemctl reset-failed` 后重试；保留 `systemctl cat`/日志；Nginx 用 `nginx -t` 再 reload；改 unit 记得 `daemon-reload`；不要 `kill -9` 服务后不管清理锁/PID/临时文件。

**预防**：部署前语法检查/健康检查；systemd `Restart=on-failure` + 监控；配置变更可回滚；升级后验证；端口/权限/环境有文档（[服务专题](/linux/services.html)）。

## 5. 网站 403 / 404 / 502 / 超时

**现象**：浏览器/`curl` 返回 403/404/502/504 或超时；有时静态正常、动态接口不行。

```bash
curl -vI http://<域名或服务器IP>/                       # 看状态码/响应头（HTTPS -k 仅测试）
tail -n 100 /var/log/nginx/error.log
tail -n 20 /var/log/nginx/access.log
sudo nginx -T | grep -nE 'server_name|root|proxy_pass|listen' | head -30
ps -eo pid,user,args | grep '[n]ginx'; sudo ss -ltnp | grep -E ':80|:443|:8080'
curl -vI http://127.0.0.1:8080/healthz                  # 绕过 Nginx 直连后端
namei -l /var/www/<站点>/index.html                     # 逐级权限
getenforce; sudo ausearch -m avc -ts recent | tail      # RHEL
```

- **403**：Nginx 进程（worker 用户）对目录/文件无权限（每级目录要 `x`、文件要 `r`）；目录没有 `index` 且未开自动索引；`.htaccess`/隐藏文件规则；Nginx 配置了 `allow/deny`；SELinux 上下文（`restorecon`）或 `httpd_can_network_connect`（反代时）；AppArmor；
- **404**：`root`/`alias` 路径错、站点配置没生效（看 `nginx -T` 实际 server）、文件确实不存在、重写规则；前端 SPA 需要 `try_files $uri $uri/ /index.html;`；`index` 文件名；
- **502**：后端没起/端口错/监听地址不对（`127.0.0.1` vs 反代目标）、后端崩溃/权限（后端进程启动失败）、上游超时（`proxy_read_timeout`）、连接被拒、SELinux 拦截 Nginx 连后端；看 Nginx error.log 的 `connect() failed`；
- **504/超时**：后端处理慢（DB/下游/GC）、`proxy_read_timeout` 太短、连接池耗尽、网络/防火墙丢包；先直连后端测延迟，再看后端日志/性能；
- **413**：`client_max_body_size`；**499**：客户端提前断开；**500**：后端/应用异常（看后端日志）。

**处理**：先判定“Nginx 层还是后端层”（直连后端 8080）；修权限/路径/上游地址/超时/应用；改 Nginx 后 `nginx -t && systemctl reload nginx`；不要一上来给 777/关 SELinux。

**预防**：统一 Nginx 配置检查/健康检查/错误日志监控；权限用组/ACL；证书到期/后端存活告警；上线前 `curl` 验证。

## 6. 网络不通 / DNS / 防火墙 / 证书 / 时间漂移

**现象**：服务间连接超时/拒绝、域名解析失败、证书报错、登录/签名异常、凌晨订单失败等。

```bash
ip -br addr; ip route; cat /etc/resolv.conf; cat /etc/hosts
ping -c 3 <目标IP>; ping -c 3 <域名>
getent hosts <域名>; dig <域名> +short; dig @<DNS服务器IP> <域名> +short
nc -vz <目标IP> <端口>; curl -vI https://<域名>/
sudo ss -ltnp | grep ':<端口> '                 # 监听地址是 127.0.0.1 还是 0.0.0.0
sudo tcpdump -nn -i any host <目标IP> and port <端口>
mtr -rwzbc 30 <目标IP或域名>
timedatectl; chronyc tracking 2>/dev/null
openssl s_client -connect <域名>:443 -servername <域名> </dev/null 2>/dev/null | openssl x509 -noout -dates -issuer
```

- **二层/地址**：网卡没 up/IP 没配/路由缺失/网卡名变了（netplan/NM 配置）；安全组/防火墙放行；VPC/子网路由；
- **DNS**：`/etc/resolv.conf` 被覆盖（NetworkManager/netplan/resolved），`hosts` 优先级；DNS 服务器不可达/TCP 53 被拦/内网域名需指定解析器；`getent` 与 `dig` 结果不一致（nsswitch/缓存）；
- **端口/监听**：服务只监听 `127.0.0.1` 外部连不上（要对外需绑 `0.0.0.0` 或反代）；防火墙/安全组；`nc`/`curl` 区分拒绝（RST）与超时（DROP）；
- **证书**：过期、域名/SAN 不匹配、证书链不完整（缺中间证书）、系统 CA 过旧、系统时间不对（`timedatectl` → chrony 同步）；`curl -v` 的证书错误；内网自签 CA 要正确签发/信任；
- **时间漂移**：TOTP/证书/TLS/日志/分布式锁/订单都受影响；`chronyc tracking` 看是否同步、`timedatectl` 的 NTP 服务；NTP 123/UDP 被防火墙拦；
- **MTU/中间设备**：能 ping 小包但大包/HTTPS 卡（`ping -M do -s 1472` 测试）；VPN/隧道 MTU 调小；`tcpdump` 看大包/重传；
- **代理**：服务进程没继承 shell 的 `http_proxy`（systemd 需单独配）；`no_proxy` 误伤内网；代理证书；
- **云安全组/网络 ACL** 与主机防火墙是两层，都要查（见 [网络配置](/linux/network-config.html)）。

**处理**：按由下往上（链路→IP→路由→DNS→端口→TLS→应用）逐层排除；改防火墙/路由前保留控制台访问；一次改一处并验证。

**预防**：证书到期/时间同步/域名解析/端口探测监控；网络变更记录；DNS/代理/防火墙配置版本化；关键服务用 IP+域名两种探测定位。

## 7. SSH 登不上 / 密钥失败 / 改配置被锁

**现象**：`ssh` 超时/拒绝/认证失败；`Permission denied (publickey)`；改完 sshd 后新会话进不去。

```bash
# 客户端
ssh -vvv <你>@<服务器IP>                 # 看卡在 Connect/认证哪一步
nc -vz <服务器IP> 22; nc -vz <服务器IP> <端口>
# 服务端（若还有会话/控制台）
systemctl status sshd --no-pager; sudo sshd -t
sudo sshd -T | grep -Ei 'port|permitrootlogin|passwordauthentication|pubkeyauthentication|allowusers|allowgroups|authorizedkeysfilename'
sudo ss -ltnp | grep -E 'sshd|:22 '
grep -rnE '^(Port|PasswordAuthentication|PermitRootLogin|AllowUsers|AuthorizedKeysFile)' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/ 2>/dev/null
ls -ld ~/.ssh; ls -l ~/.ssh/authorized_keys; tail -n 5 /var/log/auth.log /var/log/secure 2>/dev/null
```

- **连接超时**：安全组/防火墙没开 22 或端口改错、机器网络坏了、sshd 没监听（改了 `Port` 但只放行 22）、监听地址限制（`ListenAddress`）；用云控制台 VNC/串口；
- **`Permission denied (publickey)`**：公钥没加到正确的用户/`AuthorizedKeysFile` 位置；权限（`.ssh` 700、私钥 600、`authorized_keys` 600、家目录不能组/其他可写）；SELinux 上下文（`restorecon -Rv ~/.ssh`）；`AllowUsers`/`AllowGroups` 不含你；客户端用了错的密钥（`ssh -i`/`-o IdentitiesOnly=yes`/`-vvv` 看提供/接受了哪些 key）；用户名写错（root vs 普通用户）；
- **改 sshd 被锁**：`Port` 改了没放行；`PasswordAuthentication no` 但密钥没生效；`AllowUsers` 漏了自己；`PermitRootLogin no`；配置语法错导致 sshd 没起（`sshd -t` 应提前验证）；cloud-init 的 `50-cloud-init.conf` 覆盖；系统没有 `ssh.service`/`sshd.service` 差异（Ubuntu 服务名 `ssh`）；
- **sudo/PAM/权限**：登录成功但 shell/PAM 报错（`pam_*`/`limits`/`nologin`/`/etc/shells`），看 auth 日志；`authorized_keys` 有强制命令/from 限制；
- **密钥泄露/被改**：怀疑入侵时先封禁来源/禁用账号/轮换密钥，再查 authorized_keys 是否被植入。

**处理**：保留当前可用会话，**先开新窗口验证新配置**；`sshd -t` 通过后再 `reload`；被锁用云控制台/救援模式改回（挂载系统盘/进 rescue）；确认密钥/权限/防火墙/安全组/端口/AllowUsers。改回后先恢复登录，再逐步加固。

**预防**：改 sshd 用自动化/先测试；`sshd -t` + 新会话验证；保留云控制台/串口/跳板机；密钥备份（离线）；fail2ban/限源；定期审计 authorized_keys/sshd 配置；明确 Ubuntu `ssh` vs RHEL `sshd` 服务名。

## 8. 找不到命令 / sudo 失效 / Permission denied

**现象**：`command not found`；`sudo: command not found`；`Permission denied`；`is not in the sudoers file`；脚本报权限错误。

```bash
type -a <命令>; command -v <命令>; echo "$PATH"
sudo -l -U <用户>
sudo id; sudo -n true; echo $?             # sudo 是否免密/可用
ls -l /usr/local/bin /usr/bin | head
echo "$SHELL"; getent passwd <用户>         # shell 是否 nologin
namei -l <路径>; ls -ln <文件或目录>
getenforce; sudo ausearch -m avc -ts recent | tail
```

- **命令找不到**：PATH 缺失（cron/ssh 非交互/systemd 环境不同）；包没装/装在 `/usr/local/bin` 但 PATH 没加；`sudo` 使用 `secure_path`（`/etc/sudoers`）忽略你的 PATH；nvm/venv 只在交互 shell 激活；脚本用绝对路径；
- **sudo 失效**：用户不在 `sudo`/`wheel` 组（重新登录生效）；`/etc/sudoers` 语法错/被改坏（`visudo -c` 检查；保留 root 会话/救援）；sudo 被 PAM 拒绝（auth 日志）；`sudo` 被卸载；`sudo -l` 看授权命令；
- **Permission denied**：`namei -l` 看哪一级目录缺 `x`；文件系统 `noexec`/`ro`（`findmnt -no OPTIONS`）；SELinux/AppArmor；ACL；`sudo` 后输出重定向写到普通用户无权文件（重定向由 shell 执行，用 `sudo tee`）；脚本 shebang 解释器无权限/CRLF（`No such file or directory` 实为解释器路径带 `\r` → dos2unix）；
- **可执行但没权限**：`chmod +x`、目录 `x`、挂载 `noexec`；`Text file busy`（程序在运行）→ 停掉再替换；
- **编辑配置保存失败**：文件只读/属主 root → `sudoedit`（见 [Vim](/linux/vim.html)）；SELinux 拒绝写入。

**处理**：先分清“没装/没在 PATH/没权限/被 MAC 拦/被挂载限制”；用绝对路径或修 PATH；用 `sudo -u` 复现服务账号；不要 `chmod 777`/关闭 SELinux 长期解决。

**预防**：脚本可执行权限/环境显式化（systemd `Environment=`、cron PATH）；sudoers 用 `visudo`/`visudo -c`；权限变更走配置管理；把“服务账号能否执行/读写”纳入上线验收。

## 9. 定时任务不执行 / cron 环境失败

**现象**：手动能跑，cron 不跑/没日志/结果不对；时间不对；任务重叠。

```bash
systemctl status cron --no-pager                # RHEL: crond
journalctl -u cron --since "1 hour ago" --no-pager | tail -30
grep -i CRON /var/log/syslog /var/log/cron 2>/dev/null | tail -20
crontab -l; sudo cat /etc/crontab; sudo ls -la /etc/cron.d /var/spool/cron/crontabs 2>/dev/null
sudo run-parts --test /etc/cron.daily
# 模拟 cron 的最小环境（PATH/HOME/无交互）
env -i HOME="$HOME" PATH=/usr/bin:/bin SHELL=/bin/sh /bin/sh -c '<你的命令>'
```

- crontab 语法错误（5 列/用户列、`%` 没转义、行尾/注释）；服务没运行（容器/最小系统没装 cron/没启）；文件权限/换行（CRLF）；放错位置（`/etc/cron.d` 文件名带点/不符合规则）；`/etc/cron.allow`；
- **环境不同**：不读 `~/.bashrc`/`~/.profile`，PATH 只有 `/usr/bin:/bin`；虚拟环境/Node/Go/自定义路径找不到 → 脚本/ crontab 里设 PATH、用绝对路径、显式激活；cwd 不同 → 用绝对路径/`cd`；环境变量/凭据用 `EnvironmentFile`/脚本内加载（权限收敛）；locale/时区；
- 脚本本身失败：没有可执行位/无 shebang/依赖命令缺失/权限不够/磁盘满/网络不通；输出默认邮件（系统可能没邮件 → 看不到）；没有重定向日志；
- 任务重叠/上一次没跑完：`flock -n`/systemd timer 不重叠；超时挂死（`timeout`）；
- 时间不对：系统时区/`timedatectl`；cron 时区；`%` 特殊字符；夏令时；关机错过 → anacron/systemd timer `Persistent=true`；
- systemd timer 不触发：`systemctl list-timers --all`、`journalctl -u <timer>/<service>`、`OnCalendar` 语法（`systemd-analyze calendar '<表达式>'`）、`Persistent=true`、`WantedBy=timers.target`、`enable` 了没；timer 对应的 service 名字/依赖。

**处理**：用最小环境复现；把逻辑放进脚本，cron 只负责触发；加日志/退出码/告警；用 `flock` 防重叠；先 `echo`/`-print` 预览删除类命令；修好后 `systemd-analyze calendar`/手动触发验证。

**预防**：定时任务模板化/版本化；日志与失败告警；测试环境验证；生产变更记录；任务清单定期 review；关键任务用 systemd timer（`Persistent`、依赖、日志统一）。

## 10. 系统起不来 / 只读 / GRUB 救援

**现象**：开机卡住、进 emergency/rescue、GRUB 提示、根文件系统只读、启动服务失败。

```bash
# 在救援 shell / 控制台
findmnt -no OPTIONS /; cat /proc/cmdline; current runlevel? 不可用则看 systemctl --failed
journalctl -b -p err --no-pager | tail -50
cat /etc/fstab; sudo mount -a
sudo dmesg -T | grep -iE 'EXT4|XFS|I/O error|read-only'
sudo mount -o remount,rw /                       # 只读尝试改读写（先看是否 fsck 需要）
```

- **fstab 错误**（UUID 变/设备不存在/挂载点不存在/选项错）→ 开机 emergency；GRUB 按 `e` 加 `nofail`/`systemd.unit=rescue.target`，或 `init=/bin/bash` 后 `mount -o remount,rw /` 编 fstab；确保 `findmnt --verify` + `mount -a` 事先验证；
- **文件系统错误/只读**：`dmesg` 看 ext4/XFS 错误；`journalctl -b`；需要卸载 fsck（`e2fsck`/`xfs_repair`），根文件系统从 Live/救援环境处理；磁盘/云盘 I/O 错误先查底层；
- **GRUB/引导损坏**：进入 GRUB 菜单（或 `grub rescue>`）；先试上一版内核（Advanced options）；Live 启动挂载根 + chroot 修 `grub-install`/`update-grub`/initramfs（见 [启动、内核与硬件](/linux/boot-kernel.html)）；UEFI 看 ESP/启动项（`efibootmgr`）；
- **kernel panic / initramfs 问题**：选旧内核启动；`update-initramfs`/`dracut` 重生成；LUKS/LVM/RAID 解锁失败看 `cryptsetup`/`rd.break`；
- **根目录满/inode 满**：`df -h`/`df -i`，清日志/缓存（见案例 3）；可能无法启动服务；
- **系统盘/云盘**：先快照再操作；云平台控制台 VNC/串口/救援模式；不要盲目 `mkfs`/重建分区。

**处理**：能从 GRUB 进旧内核/rescue 就先备份数据/配置；按日志修 fstab/文件系统/引导；修完 `reboot` 验证；无法修则从备份恢复/重建，别在原盘反复试 `fsck`。

**预防**：改 fstab/GRUB/内核前备份+快照；`fstab` 用 UUID/`nofail`；保留上一版内核；`/boot` 空间监控；启动参数/救援 Runbook；云主机保留控制台访问。

## 11. 云盘扩容 / LVM 扩空间 / 数据盘迁移

**现象**：云控制台扩了盘，`df` 没变；LVM 根盘满了；要换更大数据盘/迁移数据。

```bash
lsblk; df -hT; df -i
sudo growpart /dev/vda 1                # 按 lsblk 设备/分区号
sudo resize2fs /dev/vda1                # ext4；xfs 用 xfs_growfs /
sudo pvresize /dev/vda3                 # LVM 的 PV 扩了之后
sudo lvextend -r -l +100%FREE /dev/<vg>/<lv>
```

- 忘记其中一步：云盘扩了但分区没扩（`lsblk` 分区大小不变）；分区扩了但文件系统没扩（`df` 不变）；LVM 需 `pvresize` → `lvextend` → 文件系统扩；`growpart` 需要安装（`cloud-guest-utils`/`cloud-utils-growpart`）；
- **GPT**：扩容后分区表备份头位置可能需 `sgdisk -e /dev/vda`；分区号搞错会毁数据；不确定先快照；
- **LVM 根盘**：`vgs`/`lvs` 看 VG/LV 名与空闲空间；扩的是 LV 不是 PV；xfs 不能缩；ext4 缩容需卸载 + e2fsck + `lvreduce -r`（风险高，先备份）；
- **数据盘迁移**：新盘分区/格式化 → `mount` 到临时目录 → 停服务 → `rsync -aHAX --numeric-ids --info=progress2 /data/ /mnt/new/` → 校验（文件数/大小/抽查/数据库逻辑校验）→ 更新 fstab（新 UUID）/挂载点 → 起服务验证 → 稳定后再回收旧盘；数据库不能只 rsync 正在写的数据目录（用备份/停库/逻辑备份）；
- 没有分区表、整盘格式化的盘：直接 `resize2fs /dev/sdb`/`xfs_growfs /data`；xfs 扩必须挂载；
- 迁移/扩容后：`findmnt -T`、`df -h`、`lsblk` 验证；fstab 错误进 emergency（案例 10）。

**处理**：先确认“到哪一层没扩”，逐层验证；按顺序操作；每次只做一台/一块盘；出错用快照回滚。

**预防**：扩容 Runbook/检查表；先快照；监控磁盘使用率；数据盘与系统盘分离；迁移前容量/IO 评估与校验；fstab 用 UUID、`nofail`。

## 12. 入侵排查（异常进程 / 端口 / cron / SUID / 账号）

**现象**：CPU/带宽异常、陌生登录、异常外连、告警文件被改、多个服务异常、收到云厂商安全告警。

```bash
# 先保留证据（时间线、登录、进程、网络、持久化）；不要急着大面积删/重启
last -ai | head -30; lastb | head -30; who; w
grep -iE 'Accepted|Failed|Invalid user' /var/log/auth.log /var/log/secure 2>/dev/null | tail -50
ps -eo pid,ppid,user,stat,lstart,args --sort=-pcpu | head -30
ps -eo pid,args | grep -E '[d]eleted|base64|nc |/tmp/|/dev/shm'   # 可疑线索，不是结论
sudo ss -tunp; sudo lsof -i -P -n | grep -i listen
sudo crontab -l; ls -la /etc/cron.* /var/spool/cron* 2>/dev/null; systemctl list-timers --all
sudo find / -xdev -type f -perm -4000 -printf '%m %u:%g %p\n' 2>/dev/null | sort
sudo find /tmp /var/tmp /dev/shm -maxdepth 2 -ls 2>/dev/null | head
ls -la /etc/systemd/system /etc/systemd/system/*.d 2>/dev/null
awk -F: '$3==0 {print}' /etc/passwd; ls -la /root/.ssh /home/*/.ssh 2>/dev/null
sudo ausearch -m USER_LOGIN,USER_AUTH -ts today | tail -30
sudo ausearch -m avc -ts recent | tail                    # SELinux 异常
```

- **常见入口**：SSH 弱口令/密钥泄露；Redis/MySQL/MongoDB/Docker API 暴露；Web 漏洞/WebShell；泄露的云 AK/Token；依赖/供应链；内部人员；
- **持久化**：crontab/`/etc/cron.*`、systemd unit/timer、`authorized_keys`、`~/.bashrc`/profile、`LD_PRELOAD`/`/etc/ld.so.preload`、SUID、内核模块、容器/镜像、Git hooks/Build 脚本；
- **处理顺序**（见 [安全加固与审计](/linux/security.html) 第 14 节）：确认→隔离（安全组/防火墙/禁账号/吊销密钥）→保留证据（云盘快照/日志/内存/进程/网络/文件哈希）→分析入口/范围/外泄→清除/重建+轮换所有凭据/打补丁/关端口→从干净备份恢复→复盘；
- **不要**：只杀一个进程/删一个 WebShell 就认为解决；在生产上随便 `reboot` 丢失证据；用不可信工具/脚本“一键查杀”；忽略轮换密钥/密码/Token；
- 不确定时把主机从负载移除、重建新实例迁移业务（用 IaC/干净镜像），旧机保留取证；通知安全/合规/管理层；按组织应急流程执行；
- **事后**：加监控（异常外连/登录/进程/文件完整性）、补丁、最小权限、备份可用性、暴露面治理；把本次 IOC/入口补进基线。

> 相关：[日志与性能排错](/linux/logs-debug.html)、[性能监控与调优](/linux/performance.html)、[磁盘、分区与文件系统](/linux/filesystems.html)、[高级存储与网络文件系统](/linux/storage-advanced.html)、[systemd 与系统启动](/linux/systemd.html)、[网络基础与排查](/linux/network.html)、[网络配置、防火墙与代理](/linux/network-config.html)、[SSH 与远程操作](/linux/ssh.html)、[服务专题](/linux/services.html)、[安全加固与审计](/linux/security.html)、[自测题与检查清单](/linux/quiz.html)。