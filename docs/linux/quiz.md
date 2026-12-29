# 自测题、动手实验与检查清单

用来检验「学完之后能不能干活」：先做题，再对照答案；动手实验在虚拟机/WSL2/云测试机上做；上线前/排障中/复盘时用检查清单。答案在每题下方，建议先遮住答案自己答。

## 1. 自测题：命令与文件（25.13）

1. 删除一个大日志后 `df -h` 仍显示满，`du` 找不到大文件，最可能的原因是什么？怎么确认/释放？
2. `ls -l` 第一列 `-rw-r--r--`、`drwxr-x---`、`lrwxrwxrwx` 分别是什么文件？目录的 `x` 位有什么用？
3. `chmod 4755 /tmp/tool` 和 `chmod 2775 /data/share` 分别加了什么特殊位？有什么风险/用途？
4. 同一个文件 `ln a b` 后 `ls -li a b` 的 inode、链接计数如何？`rm a` 后 `b` 还能读吗？换成 `ln -s a c` 呢？
5. `awk '{print $1}' access.log | sort | uniq -c | sort -rn | head` 在统计什么？`cut -d: -f1 /etc/passwd` 呢？
6. `sed -i 's/foo/bar/g' file` 和 `grep -c foo file` 各自做什么？`grep` 无匹配时退出码是多少？
7. `find /var/log -type f -name '*.log' -mtime +7 -print0 | xargs -0 gzip` 做了什么？为什么用 `-print0`/`-0`？
8. `diff -u old new > p.patch` 后如何应用/撤销？`-p1` 是什么？
9. 文件第一行是 `#!/usr/bin/env bash`，它叫什么？脚本报 `bash^M: command not found` 是什么问题？
10. `cat -A` 显示行尾 `^M$` 说明什么？怎么转换？

<details><summary>参考答案（1–10）</summary>

1. 文件被进程打开（已删除未释放）：`sudo lsof +L1` 找进程/PID，重启或重载服务/关闭句柄；不要先删别的文件。
2. 普通文件/目录/符号链接；目录 `x` 表示可进入（路径中间每一级都要 `x`），`r` 才是列目录名，`w` 才能在目录里创建/删除条目。
3. 4755 = setuid（执行时以属主 root 身份运行，风险极高，可能是提权后门）；2775 = setgid（目录里新文件继承目录属组，共享目录常用）。
4. 同一 inode、链接计数 2；`rm a` 后 `b` 仍可读（数据还在）；`ln -s a c` 是软链，`rm a` 后 `c` 悬空不可读。
5. 按第 1 列（通常是 IP）统计访问量降序 Top；取 `/etc/passwd` 冒号分隔的第 1 列（用户名）。
6. `sed` 原地把每行所有 foo 替换为 bar；`grep -c` 数匹配行数，无匹配退出码 1（脚本里注意 `set -e`）。
7. 7 天前修改的 `.log` 文件压缩（gzip）；`-print0`/`-0` 用 NUL 分隔，避免空格/换行文件名被拆错。
8. `patch -p1 < p.patch` 应用；`patch -R -p1 < p.patch` 撤销；`-p1` 去掉补丁路径第一层（如 `a/`）。
9. shebang；Windows 的 CRLF 行尾导致解释器路径带 `\r`，用 `dos2unix` 或 `sed -i 's/\r$//'`。
10. Windows 换行 CRLF（`\r\n`）；`dos2unix file` 或 `sed -i 's/\r$//' file`（先确认是文本文件）。

</details>

## 2. 自测题：权限与账号

1. 进程访问文件时，内核按什么顺序判断权限？主组和附加组分别在哪一步？
2. `umask 022` 时新建普通文件和目录的默认权限分别是多少？`umask 077` 呢？
3. `sudo` 和 `su` 的区别？为什么 `sudo echo x > /root/f` 失败，而 `sudo tee /root/f` 可以？
4. nginx 报 403，有哪几类可能？给出至少 5 个检查点。
5. MySQL 数据目录属主应该是谁？为什么不能 `chmod 777 /var/lib/mysql`？
6. 为什么普通用户能写 `/tmp` 里的文件、却删不了别人的文件？哪个特殊位实现？
7. ACL 的 `getfacl`/`setfacl` 用来干什么？默认 ACL 对新建文件有什么影响？
8. SELinux 的 Enforce/Permissive 区别？新站点放 `/srv/web` 被拒，正确修复思路是什么？
9. 用 Docker 做权限实验时，为什么“容器里的 root”不能简单当成普通用户？哪三个前提要记住？
10. 为什么不要把用户加入 `docker` 组？还有什么等价 root 的坑？

<details><summary>参考答案</summary>

1. 逐级目录 `x` → 文件属主（UID/EUID）rwx → 属组（含附加组）→ 其它；ACL 在常规位之后/按条目匹配（setfacl 细节见权限页）。
2. `022`：文件 644、目录 755；`077`：文件 600、目录 700（文件不默认有 x）。实际还受 `chmod`/ACL/挂载选项影响。
3. `sudo` 按 sudoers 以目标用户身份执行命令，`su` 切换用户（需目标用户密码或 root）；重定向 `>` 由当前 shell 执行，写 `/root` 失败；`sudo tee` 让 root 进程写。
4. 目录逐级权限（`namei -l`）、worker 用户（`ps`/`/proc`）、文件/目录属主、`index`/`try_files`、Nginx `root`/`alias` 路径、`allow/deny`、SELinux/AppArmor、挂载 `noexec`/只读；用 `sudo -u www-data` 测。
5. `mysql`；777 让任何本机用户可读写数据/篡改，且 mysql 会因“权限过宽”拒绝启动/不安全；应 700 左右属 mysql。
6. `/tmp` 有 sticky 位（1777），只能删除自己拥有的文件（或目录属主/root）。
7. 细粒度给某用户/组加权限；默认 ACL 让目录中新建文件/子目录继承 ACL 条目（`setfacl -d`）。
8. Enforce 拦截并记录，Permissive 只记录不拦；新站点用 `semanage fcontext` 设正确类型 + `restorecon`，看 `ausearch -m avc`；不要长期 `setenforce 0`。
9. 默认容器 root 映射到宿主 root（无 user namespace 时），只是受 namespace/cgroup/capabilities 限制；三前提：挂载目录的容器 root ≈ 宿主 root；容器内无 systemd；Docker Desktop bind mount 权限可能失真。
10. `docker` 组能访问 docker.sock → 可启动特权容器挂载宿主根 → 等价 root；等价坑还有挂载宿主目录跑 root、`--privileged`、挂载 docker.sock 给容器、容器内 root 与宿主 uid 映射、K8s privileged/hostPath。

</details>

## 3. 自测题：进程、systemd、网络、磁盘

1. 僵尸进程和孤儿进程的区别？有僵尸进程了，kill 它有用吗？
2. `load average` 高但 CPU 空闲，可能是什么原因？看哪个指标？
3. `ulimit -n` 调大后服务仍报 `too many open files`，为什么？正确做法是什么？
4. `SIGTERM` 和 `SIGKILL` 区别？`systemctl stop` 的流程？
5. 写一个最小 systemd service，说明 `Type=`/`User=`/`ExecStart=`/`Restart=` 的作用。
6. `systemctl enable` 和 `systemctl start` 区别？改了 unit 文件为何要 `daemon-reload`？
7. `journalctl -u nginx -b -p err` 各选项含义？日志只存在内存如何持久化？
8. 服务启动报 `status=203/EXEC`、`start-limit-hit` 分别怎么查？
9. 网络不通的排查顺序（至少 6 步）？`nc -vz host port` 超时和拒绝分别说明什么？
10. DNS 解析正常但应用连不上？`curl` 能否成功但浏览器不行，可能是什么？
11. `ss -ltnp` 各选项含义？如何看已建立的 SSH 连接？
12. 网站 403、404、502、504 各自先看什么？
13. `df -h` 有空间但写文件失败？`df -i` 的作用？
14. `du` 和 `df` 结果不一致的常见原因（至少 3 个）？
15. ext4 和 xfs 扩/缩容的命令？xfs 能缩容吗？
16. fstab 写错的后果？改 fstab 前后怎么验证？
17. `rsync -aHAX` 每个选项作用？`--delete` 风险怎么防？
18. 解释 `mount --bind`、`nosuid`、`noexec`、`nodev` 的作用与场景。

<details><summary>参考答案</summary>

1. 孤儿是父进程先退出被 init 收养的进程；僵尸是已退出但父进程没 wait 的子进程（Z 状态）。kill 僵尸无效，要找父进程 wait/重启父进程。
2. 可能是 IO 等待（D 状态）、大量不可中断任务、内存换页/锁；看 `vmstat` 的 `r`/`wa`/`si so`、`iostat` await、`ps -eo stat`。
3. `ulimit` 只影响当前 shell 及子进程/登录会话；systemd 服务要看 `/proc/<pid>/limits`，在 unit 设 `LimitNOFILE=` 后重启；还要修 fd 泄漏。
4. TERM 可捕获清理，KILL 不可捕获/清理；`systemctl stop` 先 TERM，等 `TimeoutStopSec` 后 KILL（`KillMode`）。
5. 示例：

```ini
[Unit]
Description=My app
After=network-online.target
[Service]
Type=simple
User=app
WorkingDirectory=/opt/app
ExecStart=/opt/app/app
Restart=on-failure
[Install]
WantedBy=multi-user.target
```

6. enable 设置开机/启动依赖链接，start 是现在启动；enable 不启动，start 不持久；改 unit 需 `daemon-reload` 重读（`systemctl edit` 生成 drop-in 后同理）。
7. `-u` 指定 unit、`-b` 本次启动、`-p err` 错误级别及以上；持久化：`Storage=auto/persistent`、创建 `/var/log/journal`、`systemd-tmpfiles --create --prefix /var/log/journal`、重启 journald。
8. 203/EXEC：ExecStart 程序不存在/无执行位/shebang/架构；看 `systemctl cat`、`ls -l`、`file`、`journalctl -u`；start-limit-hit：重启太频繁触发限制，修根因、`reset-failed`，临时调整 `StartLimit*`（不建议长期）。
9. 链路/网卡/IP → 路由/网关 → DNS → 端口监听/防火墙 → 服务/后端 → 抓包；超时多为包被 DROP/不可达（路由/安全组），拒绝（RST）多为端口未监听或 REJECT。
10. 可能是 DNS 在应用里走 IPv6/缓存、监听地址/端口、防火墙、代理、TLS SNI/证书；浏览器问题可能代理/CORS/HSTS/混合内容/前端。
11. `-l` 监听、`-t` TCP、`-u` UDP、`-n` 数字、`-p` 进程；`ss -tnp state established '( sport = :22 )'`。
12. 403 权限/索引/访问控制；404 路径/重写/文件不存在；502 后端不可用/连接失败；504 后端超时；都先看 Nginx error.log 并直连后端验证。
13. inode 满、进程占用已删文件、挂载覆盖、保留块；`df -i` 看 inode 使用率，`lsof +L1`、`du` 找大目录/`df -i` 定位小文件目录。
14. 已删未释放、挂载覆盖、硬链接/稀疏文件、保留块、`du` 权限不足/漏算、`du -x` 限制。
15. ext4 `resize2fs`（在线扩，缩需卸载）；xfs `xfs_growfs`（挂载扩）；xfs **不能缩容**。
16. 设备不存在/挂载点不存在/语法错 → 开机 emergency、服务失败；改前备份，改后 `findmnt --verify` + `mount -a` 验证，云上先快照/保留控制台。
17. `-a` 保留权限/时间/软链/设备、`-H` 硬链接、`-A` ACL、`-X` xattr；`--delete` 会删目标中多余文件，先 `--dry-run`，备份目录不要随意用/配合保留策略。
18. bind 把已有目录挂到另一位置；nosuid 禁用 setuid 生效；noexec 禁止执行；nodev 不解释设备文件；常用于 `/tmp`、上传目录、数据盘和加固。

</details>

## 4. 自测题：脚本、容器、备份与安全

1. `set -euo pipefail` 分别是什么？`grep` 没匹配时脚本为什么退出，怎么处理？
2. `trap 'rm -rf "$tmp"' EXIT` 作用？`mktemp -d` 比固定 `/tmp/xxx` 好在哪？
3. `"$@"` 和 `$@`、`"$*"` 区别？`IFS= read -r line` 为什么加 `-r`/`IFS=`？
4. 写一个用 `flock` 防重叠的 cron 脚本要点。
5. 容器和虚拟机区别？namespace 和 cgroup 各管什么？
6. `docker run -p 8080:8080` 和 `-p 127.0.0.1:8080:8080` 区别？为什么加了 `-p 127.0.0.1` 更安全？
7. 容器里写 bind mount 目录报 Permission denied，有哪些原因/解决办法？
8. 容器退出码 137、143、203/127 各可能是什么？
9. 容器里数据放哪才不会随 `docker rm` 丢失？`docker compose down -v` 会发生什么？
10. RPO 和 RTO 是什么？3-2-1 是什么？为什么快照/RAID 不等于备份？
11. `mysqldump --single-transaction` 的作用？备份密码为什么不写在命令行？
12. 备份怎么验证“真的能恢复”？至少 3 项。
13. 误删文件后第一时间做什么？为什么不建议在原盘装恢复工具？
14. 发现入侵时，先断网还是先重启？为什么？应急顺序是什么？
15. SUID 审计命令是什么？为什么不能一发现 SUID 就删？
16. `chattr +i`/`+a` 各是什么？有什么副作用？
17. PAM 改错会怎样？如何防止把自己锁在外面？
18. 证书过期怎么查（命令）？续期后还要做什么？

<details><summary>参考答案</summary>

1. `-e` 命令失败退出、`-u` 未定义变量报错、`pipefail` 管道任一段失败算失败；`grep` 无匹配返回 1 触发 `-e`；用 `if grep -q` 或在预期失败处 `|| true`/`|| rc=$?`，不要全局 `set +e`。
2. EXIT 时清理临时目录；`mktemp -d` 生成唯一目录/名字，避免并发撞名/可预测路径被利用；权限默认受限。
3. `"$@"` 每个参数保持独立；`$@` 未加引号会分词/通配；`"$*"` 拼成一个串；`IFS=` 保留行首空白、`-r` 不把反斜杠当转义。
4. `exec 9>/var/lock/x.lock; flock -n 9 || exit 0`；脚本开头 `set -euo pipefail`，绝对路径，日志/告警，退出码，`timeout`，用完释放（进程退出自动释放）。
5. VM 有独立内核/虚拟硬件，隔离强；容器共享宿主内核，用 namespace 隔离视图、cgroup 限制资源，启动快/开销小。
6. 前者默认绑 `0.0.0.0`，公网/所有网卡可达；后者只绑宿主机回环，外部需 Nginx/隧道/反代或显式暴露；减小暴露面（但仍要防本机其他用户/容器）。
7. 容器用户 uid 与宿主不一致、宿主目录属主/权限、只读挂载、SELinux 标签；解决：匹配 uid/gid（chown/`--user`）、用命名卷、ACL、`:Z` 标签；不要 777。
8. 137 被 SIGKILL（常为 OOM/内存限额或 docker kill）；143 SIGTERM；127 命令不存在；126 不可执行/权限；也可能是应用自身退出码。
9. 命名卷或绑定挂载到宿主目录；`down -v` 会删除 Compose 声明的（命名/匿名）卷，数据丢（除非卷标记 external/绑定挂载）。
10. RPO 能容忍丢多少数据（时间），RTO 能容忍多久恢复；3-2-1：3 份、2 种介质、1 份异地；快照/RAID 与源同步/同账号，误删/勒索/逻辑错误/区域故障会一起没，不能替代离线异地备份。
11. 对 InnoDB 用一致性快照备份且不长时间锁表；命令行密码会出现在 `ps`/shell history/监控，改用 `--defaults-extra-file` 权限 600。
12. 在隔离环境实际恢复（文件/数据库/整机）；核对数量/校验和/关键查询；记录耗时（RTO）；验证凭据/密钥可用；最近一次和关键时间点都测；备份本身有监控。
13. 停止写入、不要在原盘安装/写文件；先快照/只读挂载/从备份恢复；恢复工具装到其他盘，输出到其他盘；必要时 `ddrescue` 做镜像。
14. 先隔离/控制（安全组/防火墙/禁账号/吊销凭据）并保留证据，不急于重启/关机（丢失内存/临时证据，攻击者可能清理/持久化仍在）；顺序：确认→隔离→取证→分析→清除/重建+轮换→恢复→复盘；按组织流程。
15. `find / -xdev -type f -perm -4000 -printf '%m %u:%g %p\n' 2>/dev/null`；合法系统程序（sudo/passwd/su 等）也需要 SUID，要按包归属/基线判断，删错会破坏系统功能。
16. +i 不可修改/删除（root 也需先 -i），保护关键配置；+a 只追加（日志防篡改）；副作用：正常升级/改密码/服务写日志失败，要记得解除。
17. 可能所有登录/认证失败，甚至无法 sudo/登录；先备份、保留已登录 root 会话、用 `visudo -c`/`pam-auth-update`/`authselect` 校验、在测试机验证、保留控制台/救援。
18. `openssl s_client -connect <域名>:443 -servername <域名> </dev/null | openssl x509 -noout -dates`、`curl -v`；续期后 `systemctl reload nginx`（证书被加载才生效），并确保续期 timer 正常/续期演练。

</details>

## 5. 动手实验清单（25.14）

在测试机/虚拟机/WSL2 做；破坏性操作先快照。完成一项打勾。

| # | 目标 | 关键步骤 | 验收 |
| --- | --- | --- | --- |
| 1 | 目录与权限 | 建用户/组、共享目录 setgid、`namei -l`、ACL、软硬链接 | 能解释 `id`/`ls -l`；`sudo -u` 验证读写；硬链接 inode 相同 |
| 2 | 文本处理 | 构造 access.log，统计 Top IP、状态码分布、按小时计数；`sed` 脱敏、`awk` 求和 | 一行管道出结果；能解释每个参数 |
| 3 | Bash 脚本 | 写带参数、`set -euo pipefail`、trap、日志、flock 的脚本；shellcheck 通过 | 正常/错误/重复执行行为符合预期 |
| 4 | 历史与排查 | 用 `/proc/<pid>` 查 nginx/自己的进程；`strace -p` 跟踪；`ss`/`lsof` 找端口 | 不看 `which` 能说出实际二进制/配置/日志 |
| 5 | systemd | 写 myapp.service + mybackup.timer；改 drop-in；`journalctl` 查日志 | `enable --now` 开机/定时生效；stop/restart 行为正确 |
| 6 | systemd 救援 | 故意写错 fstab（测试机/快照）→ 进 rescue/emergency 修回 | 能描述从 GRUB 进救援并恢复；改前有备份 |
| 7 | 磁盘与文件系统 | 给虚拟机加一块盘（或 loop 文件）、分区、mkfs、挂载、fstab；`growpart`/`resize2fs` | `lsblk`/`df`/`findmnt` 正确；重启后自动挂载 |
| 8 | 高级存储 | 创建 LVM 并扩容；mdadm 测试（可用 loop）；LUKS 加密/解锁（可选） | `lvs`/`lsblk` 验证；能说出 LVM/xfs 缩容风险 |
| 9 | NFS/网络配置 | 两台 VM 或本机 NFS 导出+挂载；nmcli/netplan 改静态 IP（保留控制台） | `showmount`/`mount` 成功；`ss`/路由正确 |
| 10 | 网络排查 | 模拟：服务只监听 127.0.0.1、端口未开、防火墙 DROP、DNS 错 | 能用 `ss`/`nc`/`curl`/`tcpdump` 区分并修复 |
| 11 | 性能 | `stress-ng`/`dd`/`fio` 制造 CPU/IO 压力，用 `top/vmstat/iostat/pidstat` 观察；限 cgroup 再观察 | 能定位到压力进程/资源；`cpu.stat`/`memory.events` 会看 |
| 12 | 备份恢复 | 配置 tar/rsync/restic 或 mysqldump；删除测试数据并恢复；记录耗时 | 恢复后数据/权限一致；能说出 RPO/RTO 和改进点 |
| 13 | 权限实战 | 用 Docker 复现 nginx 403 与 MySQL 数据目录权限（见权限页 §13） | 能复现、定位、修复并说明为什么 |
| 14 | SSH | 生成密钥、`ssh-copy-id`、`~/.ssh/config`、`-L/-R` 隧道、跳板（本机容器/VM） | 能解释并演示各隧道方向；改 sshd 前保留会话 |
| 15 | 安全审计 | 跑 `agents` 类似的基线脚本/SUID 审计/`ausearch`/`journalctl -u`；`lynis audit system`（可选） | 能列出一份系统加固清单并解释每项 |

## 6. 面试题（Linux 基础高频，25.15）

| 问题 | 回答要点 |
| --- | --- |
| Linux 启动流程？ | BIOS/UEFI → GRUB → 内核 + initramfs → 挂载根 → systemd → target → 登录；能说 `rescue`/`rd.break` |
| 进程和线程区别？ | 资源分配/调度单位、共享地址空间、`ps -L`、`/proc/<pid>/task`；容器里看到的进程 |
| 孤儿/僵尸/守护进程？ | 父退出被 init 收养；子退出父未 wait；守护脱离终端、systemd 托管 |
| `kill -9` 和 `kill -15`？ | TERM 可捕获清理，KILL 强杀不可捕获；systemd stop 先 TERM 后 KILL |
| load average 高就 CPU 满吗？ | 不一定，含 D 状态/IO 等待；看核数、`vmstat`、`iostat`、`%st` |
| 内存 free 很低有问题吗？ | 不一定，看 available/buff-cache；页缓存可回收；OOM/swap 抖动才是问题 |
| 硬链接和软链接？ | inode 共享/独立路径；跨文件系统、目录、删除影响、`ls -li` |
| inode 是什么？inode 满？ | 元数据/数据块指针；小文件多 → `df -i`，找目录、清理或扩 inode |
| 权限判断顺序？ | 目录逐级 x → 属主 → 属组（含附加组）→ 其它 → ACL 等 |
| 特殊权限位？ | suid/sgid/sticky；4755/2775/1777；安全风险 |
| umask？ | 默认权限掩码；022→644/755；077→600/700 |
| sudo vs su？ | 按 sudoers 执行单命令 vs 切换用户；重定向坑；最小授权 |
| `set -euo pipefail`？ | 失败退出/未定义变量/管道失败；例外与处理 |
| 管道/重定向？ | fd 0/1/2、`>` `>>` `2>` `&>` `tee`、`\|`；进程替换 |
| `grep` 无匹配退出码？ | 1；脚本 `set -e` 要注意；`-q` |
| 查看端口/进程/文件？ | `ss -ltnp`、`lsof -i`、`fuser`、`/proc/<pid>/fd`、`lsof +L1` |
| 磁盘满怎么查？ | `df -h/-i`、`du -x`、`lsof +L1`、`journalctl --disk-usage`、Docker、binlog；清理顺序 |
| df vs du？ | 文件系统分配 vs 可见文件；已删未释放、挂载覆盖、硬链接、稀疏文件、保留块 |
| ext4 vs xfs？ | 特性/扩缩容/工具；`resize2fs` vs `xfs_growfs`；`fsck` vs `xfs_repair` |
| LVM 是什么？ | PV/VG/LV；扩卷/快照；xfs 不能缩；`lvextend -r` |
| RAID 0/1/5/10？ | 性能/冗余/最少盘；RAID 不是备份 |
| LUKS？ | 磁盘加密；header 备份；crypttab/initramfs；忘密码不可恢复 |
| NFS/CIFS/SSHFS？ | 协议/场景/权限映射/uid-gid；NFSv4 端口 |
| systemd unit 类型？ | service/timer/socket/mount/path/target；目录优先级 |
| `Type=`？ | simple/oneshot/notify/forking；日志 stdout → journald |
| 改 unit 为何 daemon-reload？ | systemd 缓存配置；drop-in/覆盖 |
| journalctl？ | `-u/-f/-b/-p/--since/--disk-usage`；持久化；rsyslog |
| 203/EXEC / start-limit？ | 路径/权限/shebang；重启风暴；reset-failed |
| 网络排查？ | 链路/IP/路由 → DNS → 端口/防火墙 → 服务/证书 → 抓包 |
| DNS 解析流程？ | `/etc/hosts` → nsswitch → resolv.conf → DNS；`dig`/`getent`；缓存 |
| 抓包？ | `tcpdump -nn -i eth0 host ... and port ...`；Wireshark 打开 pcap；注意开销 |
| 防火墙？ | ufw/firewalld/nftables/iptables 关系；默认拒绝；安全组两层；Docker 绕过坑 |
| 容器 vs VM？ | 共享内核/namespace/cgroup/镜像层 vs 独立内核/虚拟硬件；隔离强度 |
| 容器 root/权限？ | 默认≈宿主 root；user namespace/rootless；bind mount uid/gid；docker 组=socket=root |
| 备份 3-2-1/RPO/RTO？ | 3 份 2 介质 1 异地；恢复点/时间目标；快照/RAID 不是备份；演练 |
| 误删恢复？ | 停写、快照/备份、`/proc/fd`、恢复工具装别盘、`ddrescue`、数据库 PITR |
| 入侵排查顺序？ | 隔离→取证→分析→清除/重建+轮换凭据→恢复→复盘；持久化位置 |
| 性能优化方法？ | 基线/现象/指标/定位瓶颈进程/代码；一次一变量；压测；避免盲目调参 |
| 硬链接删了空间没释放？ | 进程持有 fd / 链接计数 / 快照；`lsof +L1`；数据块真正释放条件 |
| CPU 100% 怎么查？ | top/线程/pidstat/perf/应用 profiler；根因/限流/优化 |
| 内存 OOM 怎么查？ | free/available/dmesg/journal/`memory.events`/smaps；泄漏 vs 限额 vs 峰值 |
| SSH 密钥登录排错？ | `-vvv`、权限、authorized_keys、AllowUsers、SELinux、Port/防火墙、公钥是否提供 |
| 定时任务不跑？ | 服务/cron 语法/环境 PATH/绝对路径/权限/日志/时区/flock/timer |
| 安全基线？ | 账号最小权限、SSH、防火墙、补丁、日志/审计、SELinux/AppArmor、备份、凭据、监控 |

## 7. 检查清单（25.16）

### 上线前（服务/主机）

- [ ] 有业务负责人、变更窗口、回滚方案；配置/脚本已入 Git 并 review；
- [ ] 安全组/防火墙只开必要端口；管理端口限源；SSH 密钥登录、密码登录关闭、保留控制台/会话；
- [ ] 运行用户非 root；目录/文件权限最小化；凭据不入库、不入镜像、不出现在命令行/日志；
- [ ] systemd unit：`User/Group/WorkingDirectory/EnvironmentFile/Restart/LimitNOFILE` 正确，`enable` 后重启验证；日志可查/轮转；
- [ ] 依赖（DB/Redis/下游/证书/时间同步）可用；健康检查返回正确；Nginx/配置语法检查通过；
- [ ] 磁盘/内存容量评估；cgroup/云主机规格与并发匹配；监控、日志、告警已接；
- [ ] 备份已配置并**做过恢复验证**；保留策略/异地/加密；RPO/RTO 可接受；
- [ ] 补丁/SELinux/AppArmor/容器安全（非特权、固定镜像、资源限制）；无 777/公开 DB/公开 Docker API；
- [ ] 上线后又一个小流量验证/灰度，观察错误率/延迟/资源；回滚命令可执行。

### 排障中

- [ ] 记录时间线、影响面、最近变更（代码/配置/证书/升级/安全组/磁盘）；
- [ ] 从下往上/分层定位：资源（CPU/内存/IO/网络）→ 进程/端口 → 日志/依赖 → 代码/请求；
- [ ] 每个结论有证据（命令输出/日志/监控），不靠猜；一次只改一个变量并记录；
- [ ] 先止血再根治；保留现场（日志/转储/快照）；不做不可逆操作（rm/格式化/清锁/强杀）前确认；
- [ ] 被锁/断网前保留控制台/会话/云快照；改 sshd/fstab/网络前先测试/备份；
- [ ] 通知相关方/升级（如需）；记录临时动作，便于恢复后清理。

### 复盘（事后）

- [ ] 事件时间线（发现/影响/定位/恢复）、根因（技术+流程）、影响（用户/数据/时长/SLA）；
- [ ] 触发与发现机制（监控是否提前/漏报）；为何没有在更早阶段拦住；
- [ ] 修复/回滚是否有效；备份恢复是否可用；命令/Runbook 是否缺失/错误；
- [ ] 改进项（代码/配置/监控/告警/备份/权限/流程/文档），每项有负责人/截止时间；
- [ ] 更新案例库/测试/演练；验证改进项；必要时对外沟通/合规报告；
- [ ] 经验脱敏后分享（含命令/结论），日志/配置不含真实凭据/敏感信息。

> 相关：[Linux 落地页](/linux/)、[常用命令速查](/linux/commands.html)、[故障案例库](/linux/cases.html)、[Linux 权限系统](/linux/permissions.html)、[日志与性能排错](/linux/logs-debug.html)、[性能监控与调优](/linux/performance.html)、[安全加固与审计](/linux/security.html)、[备份恢复与灾难演练](/linux/backup.html)、[服务专题](/linux/services.html)、[模板与速查](/linux/templates.html)。