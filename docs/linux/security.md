# 安全加固与审计

目标不是“把安全选项全打开”，而是：**账号/权限最小化、只开必要端口、补丁及时、日志可查、凭据不泄露、出事能发现并恢复**。这一页是 Linux 系统侧的加固基线、安全工具（fail2ban、auditd、SELinux/AppArmor、PAM、完整性校验、证书）和入侵排查/应急清单。权限原理见 [Linux 权限系统](/linux/permissions.html)，SSH 服务器配置见 [SSH 加固](/ops/security/ssh-hardening.html)。

## 1. 安全基线清单（上线前逐项过）

| 项 | 基线 | 检查 |
| --- | --- | --- |
| 账号 | 日常用普通用户+sudo；root 不直接登录；无多余/默认账号；服务账号 nologin、无密码 | `awk -F: '$3==0 {print}' /etc/passwd`、`awk -F: '$2=="" {print}' /etc/shadow`（root 看）、`id`、`lastlog` |
| SSH | 密钥登录、关密码、`PermitRootLogin no`/`prohibit-password`、允许用户白名单、限制来源 | `sshd -T \| grep -Ei 'passwordauth\|permitroot\|allowusers\|listenaddress'` |
| 权限 | 无 777；敏感文件 600/640；私钥 600；目录 700/750；定期查 SUID/可写文件 | `find` 审计（见第 3 节）、`namei -l` |
| sudo | 最小授权、精确命令、不滥用 `NOPASSWD`/通配符；`visudo` 校验 | `sudo -l -U <用户>`、`/etc/sudoers.d/` |
| 防火墙 | 默认拒绝入站；只放行业务端口；管理端口限源；云安全组同步 | `ufw status verbose` / `firewall-cmd --list-all` / `nft list ruleset` |
| 服务/端口 | 不装不必要的服务；数据库/缓存只监听本机/内网；不暴露 Docker API | `ss -ltnpu`、`systemctl list-unit-files --state=enabled` |
| 更新 | 及时打安全补丁；内核/CVE 关注；重启使内核生效 | `apt list --upgradable` / `dnf updateinfo list security` |
| 强制访问控制 | SELinux enforcing / AppArmor enforce（Ubuntu）；不永久关闭 | `getenforce`、`aa-status` |
| 日志/审计 | journald 持久化；auth 日志；auditd（关键文件）；集中日志或告警；时间同步 | `journalctl --disk-usage`、`timedatectl`、`systemctl status auditd` |
| 备份 | 3-2-1、加密、异地、定期恢复演练 | 见 [备份恢复与灾难演练](/linux/backup.html) |
| 凭据 | 密钥文件 600；不写入仓库/命令历史/脚本明文；轮换；泄露即吊销 | `git grep` 自检、`lastb`/日志查异常 |
| 监控/告警 | 登录失败、异常进程/端口、磁盘/内存/证书到期有人收到 | 告警测试 |
| 应急 | 知道怎么断网/保留现场/恢复；有联系人/流程 | 见第 9 节 |

**手动误操作比漏洞更常见**：`chmod -R 777`、把数据库/Redis 暴露公网、把私钥/口令提交到 Git、把 root 密码写进云初始化脚本、长期不重启内核。加固先避免这些。

## 2. SSH、防火墙、sudo（索引）

- SSH 加固完整步骤（关密码、改配置、IP 白名单、`sshd -t`、保留会话验证、回滚）：[SSH 加固与动态 IP 白名单](/ops/security/ssh-hardening.html)；客户端用法/跳板/证书：[SSH 与远程操作](/linux/ssh.html)；
- 防火墙：ufw/firewalld/nftables 规则示例、顺序与云安全组：[网络配置、防火墙与代理](/linux/network-config.html)；FirewallD 常用命令：[FirewallD](/ops/linux/firewalld.html)；
- sudo 最小权限、`sudoers` 写法和“重定向”提权坑：[Linux 权限系统](/linux/permissions.html) §5；`sudo -l -U <用户>` 检查；
- 建议：**禁用 root 密码登录但保留密钥登录**（`PermitRootLogin prohibit-password`）或完全禁止 root 登录；日常用普通用户；云主机密码/密钥在控制台重置，别在文档里留。

## 3. fail2ban（登录爆破防护）

fail2ban 读日志（sshd、Nginx、应用登录日志）匹配失败尝试，自动加防火墙规则封 IP。**不能替代密钥登录/强密码/限源**，只是减速带。

```bash
sudo apt install fail2ban        # RHEL: dnf install fail2ban（可能需要 EPEL）
systemctl status fail2ban --no-pager
fail2ban-client status
fail2ban-client status sshd
fail2ban-client get sshd actions
sudo fail2ban-client set sshd unbanip <被封IP>
```

```ini
# /etc/fail2ban/jail.local（不要改 jail.conf；jail.d/*.conf 也可）
[DEFAULT]
bantime = 1h
findtime = 10m
maxretry = 5
# 白名单写你的管理 IP/堡垒机：ignoreip = 127.0.0.1/8 ::1 <你的管理IP>
backend = systemd

[sshd]
enabled = true
port = ssh
# logpath 在 systemd backend 下可不写；若用 file backend 写 /var/log/auth.log 或 /var/log/secure
```

- **Ubuntu 22.04+/RHEL 9 常用 `backend = systemd`**（读 journal）；若用文件，按发行版 `logpath`：Ubuntu `/var/log/auth.log`、RHEL `/var/log/secure`；`journalmatch` 不匹配会“启动了但不封”；
- 改完 `sudo fail2ban-client -t` 检查、`sudo systemctl restart fail2ban`；`fail2ban-client status sshd` 看 `Currently banned`/`Total failed` 是否在工作；
- 封禁动作依赖防火墙（默认 `iptables`/`nftables`），装了 ufw/firewalld 要选对 `banaction`（如 `ufw`/`firewallcmd-ipset`），否则规则插错地方；容器/云安全组环境可能需在云防火墙层封；
- **先确认白名单**，不要把自己/堡垒机封了；大流量时 fail2ban 日志扫描会占 CPU，必要时调 `findtime/maxretry` 或换限源/密钥；
- Nginx/应用爆破需要自定义 `filter`（`/etc/fail2ban/filter.d/`）匹配日志；测试 filter：`fail2ban-regex <日志> <filter>`。

## 4. auditd（系统调用与文件审计）

auditd 记录指定系统调用/文件访问/账号变更，适合合规、入侵排查、追查“谁改了配置/加了用户”。

```bash
sudo apt install auditd audispd-plugins     # RHEL: dnf install audit
systemctl status auditd --no-pager
sudo auditctl -l                            # 当前规则
sudo auditctl -w /etc/passwd -p wa -k passwd_changes
sudo auditctl -w /etc/ssh/sshd_config -p wa -k sshd_config
sudo auditctl -w /etc/sudoers -p wa -k sudoers
sudo auditctl -s                            # 状态/是否 enabled
sudo ausearch -k passwd_changes --start recent | head -60
sudo ausearch -m USER_AUTH -ts today | tail -30
sudo aureport --auth --summary              # 认证统计
sudo aureport --login --summary
sudo aureport -f -i --start yesterday       # 文件访问事件
```

- `-p wa`：写+属性变更；`-p x` 执行；`-k key` 便于检索；规则持久化到 `/etc/audit/rules.d/`（如 `99-custom.rules`），`sudo augenrules --load`；**不要同时用 `auditctl` 临时规则并期待重启保留**；
- `-w` 监控文件/目录（目录递归需 `-F dir=/path -F perm=wa -k key`）；监控太多会拖慢/占磁盘，按合规要求选择关键文件/系统调用（`execve` 全量日志量巨大，只在需要时开）；
- 日志在 `/var/log/audit/audit.log`，轮转/保留配置 `/etc/audit/auditd.conf`（`max_log_file`、`num_logs`、`max_log_file_action`）；`auditd` 停了可能被入侵者利用，监控它本身；
- `ausearch -ts` 时间格式用 `recent`/`today`/`now-1h` 或 `MM/DD/YYYY HH:MM:SS`；`aureport` 做汇总；完整规则/Interpretation：官方的 `audit.rules` 示例；
- 站内已有 auditd 实践：[auditd 审计](/ops/security/audit.html)。

## 5. 日志与入侵排查（发现异常）

**入侵排查常用命令：**

```bash
# 账号与登录
last -ai | head -30                       # 成功登录历史（含 IP/时间）
lastb | head -30                          # 失败登录（btmp；需 root）
who; w                                   # 当前登录（注意陌生 IP/tty）
grep -iE 'Accepted|Failed|Invalid user' /var/log/auth.log /var/log/secure 2>/dev/null | tail -50
sudo ausearch -m USER_LOGIN,USER_AUTH -ts today | tail -50
# 账号文件变更
sudo stat /etc/passwd /etc/shadow /etc/sudoers /etc/ssh/sshd_config
awk -F: '$3==0 {print}' /etc/passwd       # 只应 root（以及明确允许的）
awk -F: '$2=="" {print}' /etc/shadow      # 空口令账号（应为空）
# 进程/端口/网络
ps -eo pid,ppid,user,stat,lstart,args --sort=-pcpu | head -30
sudo lsof -i -P -n | grep -i listen
sudo ss -tunp | head -50
ps -eo pid,args | grep -E '[d]eleted|base64|/tmp/|/dev/shm' # 可疑进程/路径（不是结论）
# 持久化/定时/启动
crontab -l; sudo crontab -l; ls -la /etc/cron.* /var/spool/cron/ 2>/dev/null
systemctl list-timers --all --no-pager
systemctl list-units --type=service --state=running
ls -la /etc/systemd/system /etc/systemd/system/*.d 2>/dev/null
# 文件/权限
sudo find / -xdev -type f -perm -4000 -o -type f -perm -2000 2>/dev/null | sort
sudo find /tmp /var/tmp /dev/shm -type f -o -type d -perm -0002 2>/dev/null | head -50
# 网络连接/抓包（异常外连）
sudo tcpdump -nn -i any -c 100 'tcp[tcpflags] & tcp-syn != 0' 2>/dev/null | head
```

- **不要只凭一个命令下结论**：结合时间线、登录来源、文件/进程/网络/账号/crontab/服务/sshd 改动综合判断；
- 可疑特征：陌生 IP 成功登录、新加 UID 0/隐藏用户名、奇怪的 SUID/可写目录、`/tmp` 或 `/dev/shm` 下的可执行文件、随机名进程、异常外连、新增 crontab/timer/服务、sshd_config 被改、`authorized_keys` 多出密钥；
- 常见入口：弱密码/密钥泄露、暴露的 Redis/MySQL/Docker API、未授权上传/命令执行、过期的 Web 漏洞、被泄露的 Git token/云 AK；**先止血**（断网/安全组封禁/禁用账号/吊销密钥）；
- Docker/容器环境：`docker ps`、`docker inspect`、`docker logs`；宿主机 `docker` 组≈root，注意谁会操作 Docker；容器逃逸/特权容器是高危面；
- 日志可能被清：`journalctl --verify`、`ls -la /var/log`、`last` 缺记录、/var/log 异常时间戳；auditd 要开；远程集中日志更可靠；排查时先保留证据再重启/清理；
- `rkhunter`/`chkrootkit`/rootkit 扫描只作辅助，误报/漏报都有；系统被确认入侵时**优先重建**而不是试图手工清理干净。

## 6. SUID/SGID、world-writable 与提权面审计

```bash
# SUID（属主权限里的 s）与 SGID 文件
sudo find / -xdev -type f -perm -4000 -printf '%m %u:%g %p\n' 2>/dev/null | sort
sudo find / -xdev -type f -perm -2000 -printf '%m %u:%g %p\n' 2>/dev/null | sort
# 全局可写文件/目录（排除 /proc /sys /run；/tmp /var/tmp 是预期可写）
sudo find / -xdev \( -path /proc -o -path /sys -o -path /run \) -prune -o -type f -perm -0002 -print 2>/dev/null | head -50
sudo find / -xdev \( -path /proc -o -path /sys -o -path /run \) -prune -o -type d -perm -0002 -print 2>/dev/null | head -50
# capabilities
sudo getcap -r / 2>/dev/null
# 看文件属于哪个包（判断是否“系统本来就有”）
dpkg -S /usr/bin/passwd 2>/dev/null; rpm -qf /usr/bin/passwd 2>/dev/null
```

- 常见合法 SUID：`su`、`sudo`、`passwd`、`chsh`、`chfn`、`newgrp`、`mount`/`umount`（部分系统）、`ping`（capability 替代）、`unix_chkpwd`、`pkexec`、`polkit` 等；**不在预期列表里的 SUID 要查清来源/包归属**；
- 找到不需要的 SUID 程序：`chmod u-s <path>`（先确认不影响功能/后续升级会恢复）；世界可写文件改为合理权限或删；`/tmp` 用 `nodev,nosuid,noexec` 挂载降低风险（见 [磁盘文件系统](/linux/filesystems.html)）；
- `getcap` 有 `cap_net_admin`/`cap_sys_admin` 等强大能力也要审计；`/etc/ld.so.preload`、`LD_PRELOAD`、`sudo` 规则、可写 PATH 目录、可写 systemd unit、cron 脚本都是提权常见点；
- 不要给普通用户 `docker` 组/`/var/run/docker.sock` 访问权（等价 root）；不要给用户 `sudo` 执行可编辑器/可逃逸的命令（`vi`、`less`、`awk`、`find`、`python`、`tar` 等），详见 [权限系统](/linux/permissions.html)。

## 7. SELinux（RHEL 系）

```bash
getenforce                       # Enforcing / Permissive / Disabled
sestatus
ls -Z /var/www/html              # 看安全上下文（user_u:object_r:httpd_sys_content_t:s0）
sudo ausearch -m avc -ts recent | tail -30
sudo journalctl -t audit | grep -i avc | tail -20
sudo restorecon -Rv /var/www/html    # 按策略恢复默认上下文（新加的文件/改了路径后常用）
sudo semanage fcontext -a -t httpd_sys_content_t '/srv/web(/.*)?'  # 给非标准目录设定上下文类型
sudo restorecon -Rv /srv/web
sudo getsebool -a | grep httpd
sudo setsebool -P httpd_can_network_connect on    # 允许 httpd 连接后端（Nginx 反代/远程 DB 时可能遇到）
```

- **模式**：`Enforcing` 拦截并记录；`Permissive` 只记录不拦（排错可临时 `sudo setenforce 0`，**重启会回到配置的 Enforcing，不要长期关闭**；永久关闭要改 `/etc/selinux/config` 并重启，不推荐）；
- 上下文错误是新部署 403/不能写/不能绑端口最常见原因：从 `/tmp` 移动文件到 `/var/www` 会保留原上下文（用 `mv` 可能保留，用 `cp` 通常按目标路径默认？以 `ls -Z` 实测为准），**用 `restorecon` 修复**，别用 `chcon` 作为长期方案（重新打标签会丢）；`semanage fcontext` 持久化；
- 常见 `boolean`：`httpd_can_network_connect`（反代到后端）、`httpd_can_network_connect_db`、`httpd_read_user_content`、`httpd_can_network_relay`；按实际需要开，`-P` 持久化；
- 策略模块开发/修改是最后手段：`audit2allow -a` 生成规则需要审阅，不要无脑把所有 AVC 变允许；
- 排错工具 `sealert`（`setroubleshoot-server`）会把 AVC 翻译成人话；`.autorelabel`：大规模改上下文/密码后 `touch /.autorelabel && reboot` 会让系统重新打标签（耗时，谨慎）；
- 容器/K8s 的 SELinux 标签（`:Z` 卷挂载）另见容器文档。

## 8. AppArmor（Ubuntu 默认）

```bash
sudo aa-status                          # 已加载/强制/投诉模式的 profile
ls /etc/apparmor.d/
sudo aa-complain /etc/apparmor.d/usr.sbin.nginx   # 临时改为投诉模式（只记录不拦）
sudo aa-enforce /etc/apparmor.d/usr.sbin.nginx    # 改回强制
sudo apparmor_parser -r /etc/apparmor.d/usr.sbin.nginx
sudo journalctl -k | grep -i apparmor | tail -20
sudo dmesg | grep -i apparmor | tail -20
```

- AppArmor 是路径式 MAC；Nginx/MySQL 等的 profile 限制可读写路径/能力；新站点目录、日志路径、socket 路径不在允许列表就会 403/启动失败；在日志里找 `apparmor="DENIED"`、`name=...`、`profile=...`，按需修改 profile 或把路径放到允许位置；
- 调试用 `aa-complain` 或 profile 里 `complain` 标志，修好改回 `enforce`；不要直接 `aa-disable` 长期关；
- profile 工具 `aa-genprof`/`aa-logprof` 可辅助生成规则；`apparmor-utils` 包；与 SELinux 不要同时开（发行版各开其一）。

## 9. PAM 与密码策略

PAM 是登录/密码/会话认证框架：`/etc/pam.d/` 下的服务文件（`sshd`、`login`、`sudo`、`passwd`、`common-password` 等）按顺序调用模块；**改错 PAM 可能所有人都登录不了**——先备份、保留一个已登录 root 会话、准备控制台。

```bash
ls /etc/pam.d/
cat /etc/pam.d/common-password        # Debian/Ubuntu；RHEL 是 /etc/pam.d/system-auth / password-auth
cat /etc/security/pwquality.conf      # 密码复杂度（RHEL；Ubuntu 有 libpam-pwquality）
```

**密码复杂度**：

```text
# /etc/security/pwquality.conf（示例；按组织策略调整）
minlen = 12
minclass = 3
maxrepeat = 3
dcredit = -1
ucredit = -1
lcredit = -1
ocredit = -1
# Debian/Ubuntu 在 /etc/pam.d/common-password 的 pam_pwquality.so retry=3 后可加参数
```

- 现代建议：长口令/密码短语 + 2FA/密钥，不强制复杂字符轮换；但合规环境按等保/公司策略；
- 账号过期与锁定：`/etc/login.defs` 的 `PASS_MAX_DAYS`/`PASS_MIN_DAYS`/`PASS_WARN_AGE`；`chage -l <用户>`、`chage -M 90 -m 1 -W 7 <用户>`；新用户默认值由 `useradd` 的 `LOGIN_DEFS` 决定；
- **登录失败锁定**：RHEL 用 `authselect` + `pam_faillock`（`/etc/security/faillock.conf`、`faillock --user <用户>`、`faillock --user <用户> --reset`）；老版本 `pam_tally2`；Ubuntu 可用 `pam_faillock` 配置 `common-auth`（不同版本差异大，先在测试机验证）；
- 2FA：`libpam-google-authenticator`/`pam_google_authenticator`，sshd 配 `AuthenticationMethods publickey,keyboard-interactive`，按需；不要在没验证的情况下把所有人都锁在门外；
- PAM 限制资源/环境：`pam_limits`（`ulimit`/limits.conf）、`pam_systemd`、`pam_env`、`pam_mkhomedir`；`sudo` 的 PAM 配置与 `/etc/pam.d/sudo` 相关；
- 工具：Ubuntu `pam-auth-update`/`authselect`（RHEL）管理 PAM 配置组合；改完新开一个 SSH 会话验证再关旧会话；常见 PAM 报错看 `/var/log/auth.log`/`messages`、`journalctl -t sshd`；
- PAM 配置只能防“猜/撞密码”，**不能替代密钥登录和防火墙/限源**。

## 10. 其它权限边界：ptrace/yama、chattr、挂载选项

```bash
cat /proc/sys/kernel/yama/ptrace_scope     # 0 允许同用户任意 attach；1 仅父进程/root（Ubuntu 默认）；2 仅 root；3 禁止
sudo sysctl -w kernel.yama.ptrace_scope=1  # 临时
# /etc/sysctl.d/99-ptrace.conf: kernel.yama.ptrace_scope = 1
lsattr /etc/passwd
sudo chattr +i /etc/resolv.conf            # 不可修改（root 也改不了，除非 -i）；+a 只追加（日志防篡改）
sudo chattr -i /etc/resolv.conf
```

- ptrace 限制：高安全环境收紧（2/3），但会阻止 gdb/strace 调试，也会影响 systemd-coredump 等；按需权衡；
- `chattr +i` 用于保护 `/etc/passwd`/`/etc/shadow` 等防误改（也会阻止正常改密码/加用户，升级/管理时注意）；`+a` 用于只追加日志（防删除/覆盖）；`lsattr` 看；`+i` 的文件 `rm -f` 会报 `Operation not permitted`；
- 挂载选项：`nosuid,nodev,noexec` 用于 `/tmp`、上传目录、数据盘；`ro` 用于备份/取证；`/proc` 的 `hidepid=` 隐藏其他进程；`apparmor`/`selinux` 配合；
- 内核锁定（Secure Boot `lockdown`）/模块签名限制会阻止未签名模块，见 [启动、内核与硬件](/linux/boot-kernel.html)；
- 不要给普通用户 `CAP_SYS_PTRACE`/`CAP_SYS_ADMIN`/`CAP_DAC_READ_SEARCH`；容器里的 `privileged`/挂载宿主目录同理，见 [容器与虚拟化](/linux/containers.html)。

## 11. 完整性校验（AIDE / rpm -Va / Tripwire）

```bash
# AIDE（Debian/Ubuntu: apt install aide；RHEL: dnf install aide）
sudo aideinit                      # 生成初始数据库（路径可能是 /var/lib/aide/aide.db.new）
sudo cp /var/lib/aide/aide.db.new /var/lib/aide/aide.db
sudo aide --check                  # 对比当前与初始数据库，输出差异（文件增删改/权限）
sudo aide --update                 # 确认变更后更新基线（// 先审核差异！）
# 计划任务：/etc/cron.daily/aide 或 systemd timer；数据库/结果放受保护位置，最好异地保存/签名

# 包文件完整性（RHEL）
rpm -Va                            # 列出与包清单不一致的文件（配置修改会显示 .conf?；读 man rpm 的 9 个标记）
rpm -Vf /usr/bin/ssh               # 单文件校验
rpm -V nginx | head
# Debian/Ubuntu
debsums -c 2>/dev/null             # 需要 debsums 包；列出校验和不一致的文件
dpkg --verify                      # 新版 dpkg 支持已安装文件 md5 校验
```

- `rpm -Va` 里 `S.5....T. /etc/...` 这种“配置改动”很常见（`.rpmnew`/`.rpmsave` 正常）；**二进制/库文件被改**（`/usr/bin`、`/usr/sbin`、`/lib`）且没有升级记录要高度怀疑；`rpm -qf`/`dpkg -S` 查归属、`rpm -Vf` 确认；
- AIDE 适合“配置/可执行文件基线”；首次基线要在**干净、已打补丁**的系统上建立；升级/改配置后要审核差异再更新基线，否则等于把后门加进基线；
- 定期（每日）运行并告警；数据库/结果文件限制访问、异地存一份；Tripwire 商业/开源版本类似；
- 完整性校验不能防 rootkit 篡改内核/校验工具本身；高风险环境配合只读挂载/远程校验/TPM/Secure Boot/集中日志。

## 12. 密钥、证书与 TLS

**生成/检查证书（不要用命令行的 `-passout pass:` 明文，改用交互或受限文件）：**

```bash
openssl genpkey -algorithm ED25519 -out server.key        # 或 RSA：openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048
chmod 600 server.key
openssl req -new -key server.key -out server.csr -subj "/CN=example.com"
openssl x509 -req -in server.csr -signkey server.key -days 90 -out server.crt
openssl x509 -in server.crt -noout -subject -issuer -dates -ext subjectAltName
openssl x509 -in server.crt -noout -enddate
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null | openssl x509 -noout -subject -dates -issuer
openssl s_client -connect <目标域名>:443 -servername <目标域名> </dev/null   # 看握手、证书链、TLS 版本
```

- 私钥权限 `600`，属主 root/运行用户；证书 `644`；Nginx/Apache 私钥不要让其他用户可读，证书目录 `700/750` 按需；
- Let's Encrypt/certbot：`sudo apt install certbot python3-certbot-nginx`（或 `--webroot`），`sudo certbot --nginx -d example.com -d www.example.com --email <你的邮箱> --agree-tos --no-eff-email`；续期 `sudo certbot renew --dry-run` 测试，timer `systemctl list-timers | grep certbot`；续期后要 `reload` Nginx（`--deploy-hook "systemctl reload nginx"`）；
- 证书过期排查：`openssl s_client ... | openssl x509 -noout -enddate`、浏览器/`curl -v`；系统时间漂移会让证书看起来无效（`timedatectl`/chrony 见 [时间与时区](/linux/time.html)）；
- 自签只用于内网/测试；内网机器信任自签 CA 要显式配置，不要全局 `--insecure`/`curl -k` 到生产；
- SSH 密钥与 TLS 证书是两套东西：SSH 主机/用户证书见 [SSH](/linux/ssh.html)；TLS 私钥泄露要吊销/重签（Let's Encrypt 吊销或替换证书）；不要复用同一私钥/口令在多个系统；
- 证书/密钥**不要提交到仓库**；用 secret 管理/环境注入；`,env`、`*.pem` 加 `.gitignore` 并做提交前扫描（仓库 AGENTS 有自检规则）。

## 13. 漏洞/补丁与安全扫描

```bash
# Debian/Ubuntu
sudo apt update
apt list --upgradable | head
sudo apt full-upgrade -y
sudo apt list --installed | grep -i unattended     # 自动安全更新
systemctl status unattended-upgrades --no-pager
# RHEL
sudo dnf check-update --security
sudo dnf updateinfo list security
sudo dnf upgrade --security -y
systemctl status dnf-automatic.timer --no-pager
# 需要重启判断
[ -f /var/run/reboot-required ] && cat /var/run/reboot-required
sudo dnf needs-restarting -r; command -v needrestart && sudo needrestart
```

- 安全更新优先，尤其是 OpenSSH/OpenSSL/内核/容器运行时/Web 服务器/数据库；生产先在测试/灰度验证，再滚动升级；内核更新后重启生效（livepatch 可缓解但不能替代重启）；
- 扫描：`lynis audit system`（只读审计，输出建议/评分；安装 `apt install lynis`/`dnf install lynis`）；OpenSCAP（`oscap xccdf eval --profile ...`，RHEL 常用）；`debsecan`（Debian）；`rkhunter`/`chkrootkit` 辅助；云平台的漏洞扫描/镜像扫描；
- 不要把漏洞扫描器目标指向未授权系统；扫描在生产要控速/避开高峰；扫描结果按风险优先级修，不要只看数量；
- 依赖/镜像：`Trivy`/`Grype` 扫容器镜像（CVE）；固定基础镜像版本、定期重建，不在运行容器里 `apt upgrade`（重建镜像更一致）；
- **补丁管理要有节奏**：自动安全更新 + 每月维护窗口 + 应急 CVE 流程；记录版本/回滚方案；`dnf versionlock`/`apt-mark hold` 只作临时手段。

## 14. 入侵应急响应清单

**前提：先确认是真事件，别把正常运维当入侵；一旦确认，按顺序：隔离 → 保留证据 → 修复/清除 → 恢复 → 复盘。**

| 阶段 | 动作 | 注意 |
| --- | --- | --- |
| 1. 发现/确认 | 告警、异常登录、性能异常、文件/账号变更、外部通报；核对时间线 | 记录发现时间/来源/现象；先别大面积重启/删文件 |
| 2. 隔离 | 云安全组/防火墙限制出站入站；禁用可疑账号；吊销泄露的密钥/token；暂停容器/服务；必要时从负载均衡摘除 | 不要直接关机（内存/临时证据会丢；如需保留内存，先做取证镜像）；断网前保留远程控制通道 |
| 3. 保留证据 | 云盘快照/镜像；复制 `/var/log`、`journalctl --since` 导出、audit 日志、`ps`/`ss`/`lsof`/`last`/`crontab`/`systemctl list-units` 输出、`/proc` 关键信息、可疑文件哈希（`sha256sum`）/样本；记录操作命令与时间 | 证据写只读介质/另一台机器；不要在原机继续登录操作破坏日志；涉及法律/监管按流程上报 |
| 4. 分析 | 入口（Web 漏洞/弱口令/密钥泄露/供应链/内部）；持久化位置（crontab/systemd/rc.local/authorized_keys/内核模块/WebShell）；横向移动；数据是否外泄 | 用 IaC/基线对比、“干净”镜像/包校验；不确定时扩大排查范围 |
| 5. 清除/加固 | 从可信源重装或重建主机/容器；轮换所有相关口令/密钥/证书/云 AK；打补丁；关闭暴露端口；修复配置/权限；清理后门（无法确保干净就重建） | **只杀一个进程/删一个文件通常不够**；轮换凭据比清理更重要；检查备份是否被感染/被删除 |
| 6. 恢复 | 从已知干净备份恢复数据；验证完整性/服务；分批上线；加强监控 | 确认备份时间点在入侵之前且未被篡改；恢复后再次扫描 |
| 7. 复盘 | 时间线、根因、影响、处置、改进项（监控/补丁/权限/备份/流程）；通知相关方；更新 Runbook | 写报告，明确责任人和截止时间；对外沟通口径按组织流程 |

**快速止血命令示例**（按实际风险使用；云上优先安全组/控制台）：

```bash
# 只允许你的管理 IP 访问 SSH（先确认不会断掉现有连接；更好的是用云安全组）
# 断网/禁账号示例（需要 root 控制台）：usermod -L <账号>；sshd 限 AllowUsers
# 查当前外连、把可疑任务/服务列出来再决定停哪些
sudo ss -tunp | head -50
systemctl list-units --failed --no-pager
sudo crontab -l; sudo ls -la /var/spool/cron/crontabs/ /etc/cron.d/ 2>/dev/null
```

- **保留至少一条可用的恢复通道**（云控制台/串口/救援模式）；断网/关 SSH 前确认能回去；
- 数据外泄/勒索/供应链/内部威胁等事件按组织安全响应流程、法务与合规要求处理；不要私下与攻击者交互；
- 事后把本次 IOCs/规则/监控补上（异常登录告警、文件完整性、外连监控、补丁、备份恢复演练）。

## 15. 安全基线检查脚本（只读，先看输出）

```bash
#!/usr/bin/env bash
# 仅收集信息，不修改系统；建议 sudo 运行，输出到文件后人工复核
set -uo pipefail
out="${1:-/tmp/security-baseline-$(date +%Y%m%d-%H%M%S).txt}"
{
  echo "== $(date -Is) $(hostname) =="
  echo "--- os ---"; cat /etc/os-release | grep -E '^(NAME|VERSION_ID)='
  echo "--- uid 0 accounts ---"; awk -F: '$3==0 {print $1}' /etc/passwd
  echo "--- empty password accounts ---"; sudo awk -F: '$2=="" {print $1}' /etc/shadow 2>/dev/null
  echo "--- sshd effective ---"; sudo sshd -T 2>/dev/null | grep -Ei '^(permitrootlogin|passwordauthentication|pubkeyauthentication|allowusers|allowgroups|permitemptypasswords|maxauthtries)'
  echo "--- listening ports ---"; sudo ss -ltnpu 2>/dev/null
  echo "--- failed units ---"; systemctl --failed --no-pager 2>/dev/null
  echo "--- firewall ---"; (sudo ufw status verbose 2>/dev/null || sudo firewall-cmd --list-all 2>/dev/null || sudo nft list ruleset 2>/dev/null | head -40)
  echo "--- SELinux/AppArmor ---"; getenforce 2>/dev/null; sudo aa-status 2>/dev/null | head -10
  echo "--- SUID binaries (top-level sample) ---"; sudo find / -xdev -type f -perm -4000 -print 2>/dev/null
  echo "--- world-writable dirs (sample) ---"; sudo find / -xdev -type d -perm -0002 -not -path '/proc/*' -not -path '/sys/*' -print 2>/dev/null | head -30
  echo "--- cron/timers ---"; sudo ls -la /etc/cron.d /etc/cron.* 2>/dev/null; systemctl list-timers --all --no-pager 2>/dev/null
  echo "--- recent auth failures (sample) ---"; sudo ausearch -m USER_LOGIN -ts today 2>/dev/null | tail -20
  echo "--- updates ---"; (apt list --upgradable 2>/dev/null || dnf check-update --security 2>/dev/null) | head -30
  echo "--- reboot required ---"; [ -f /var/run/reboot-required ] && cat /var/run/reboot-required
} | tee "$out"
echo "报告已写入 $out"
```

- 脚本里的输出可能含主机名/路径/用户信息，**别直接贴到公开网站/群里**；发布/共享前脱敏；
- 这是“人工检查辅助”而不是完整合规扫描；按组织基线（等保/CIS/云安全中心）使用专业工具和流程；
- 只读脚本也有开销（`find /`、SUID 扫描），生产上避开业务高峰；别把脚本放在世界可写目录执行。

> 相关：[Linux 权限系统](/linux/permissions.html)（sudo/ACL/SUID/nginx/MySQL/Docker 权限实验）、[SSH 加固与动态 IP 白名单](/ops/security/ssh-hardening.html)、[auditd 审计](/ops/security/audit.html)、[网络配置、防火墙与代理](/linux/network-config.html)、[SSH 与远程操作](/linux/ssh.html)、[日志与性能排错](/linux/logs-debug.html)、[备份恢复与灾难演练](/linux/backup.html)、[故障案例库](/linux/cases.html)、[容器与虚拟化](/linux/containers.html)、[模板与速查](/linux/templates.html)。