# Linux 常用命令速查

按场景整理的一页高频命令：忘了某个命令怎么用先翻这里；每个主题后面链接到对应的详解页。`<...>` 是占位符，带 `sudo` 的命令按需加。

## 0. 先学会“查命令”

```bash
man ls                   # 手册（/ 搜索、n 下一个、q 退出）；man 5 fstab 看配置文件格式、man 7 signal 看概念
ls --help                # 快速看选项
man -k password          # 按关键词搜手册（apropos password 也行）
type -a python3          # 命令实际是别名/函数/内建/哪个文件
command -v curl          # 只输出路径（写脚本用）
watch -n 2 'ss -ltn'     # 每 2 秒刷新执行一次（Ctrl+C 退出）
timeout 5 curl -sI url   # 最多跑 5 秒就停
time ls                  # 看命令耗时
```

手册章节：`1` 用户命令、`5` 配置文件格式、`8` 系统管理命令。

## 1. 文件与目录

| 目的 | 命令 |
| --- | --- |
| 当前路径 / 切换 | `pwd`；`cd -` 回上一个目录；`cd` 回家目录 |
| 列目录 | `ls -lah`（含隐藏文件 + 人类可读大小）；`ls -lhS` 按大小；`ls -lt` 按时间；`ls -ltr` 最近修改的在最后 |
| 建目录 / 建空文件 | `mkdir -p a/b/c`；`touch file` |
| 复制 | `cp src dst`；`cp -r dir dst`；`cp -a src dst`（保留权限/时间/软链，归档用） |
| 移动 / 改名 | `mv old new` |
| 删除 | `rm file`；`rm -r dir`；`rm -rf`（**确认路径**）；`rmdir` 只删空目录 |
| 软链接 | `ln -s /opt/app/current/app /usr/local/bin/app`；看真实目标 `readlink -f 链接` |
| 类型 / 元数据 | `file x`；`stat x`；`stat -c '%a %U:%G %n' x` |
| 大小 / 行数 | `du -sh dir`；`wc -l file` |
| 权限 | `chmod 644 f`；`chmod -R u=rwX,go=rX dir`；`chown user:group f`；`chgrp group f`（[详解](/linux/permissions.html)） |
| 磁盘占用 | `df -hT`；`df -i`；`du -sh *`（[详解](/linux/filesystems.html)） |

```bash
# 当前目录下最占空间的前 10 项
du -xh --max-depth=1 . 2>/dev/null | sort -hr | head -10
# 按修改时间列出最新的 10 项
ls -lt | head -10
```

## 2. 查看文件内容

| 目的 | 命令 |
| --- | --- |
| 全部 / 分页 | `cat file`；`less -S file`（`/` 搜、`n` 下一个、`g`/`G` 首尾、`F` 跟踪、`q` 退出） |
| 头 / 尾 | `head -n 20 file`；`tail -n 20 file`；`tail -f app.log`；`tail -F app.log`（logrotate 轮转后自动重开） |
| 行号 | `nl file`；`cat -n file` |
| 二进制 / 乱码 | `file x`；`hexdump -C x \| head`；`strings x` |
| 某几行 | `sed -n '10,20p' file` |

## 3. 查找与文本处理（[详解](/linux/find-text.html)）

| 目的 | 命令 |
| --- | --- |
| 文件里找内容 | `grep -n "ssl" nginx.conf`；`grep -rn "ssl" /etc/nginx`；`grep -rn --include="*.conf" "ssl" /etc/nginx` |
| 选项 | `-i` 忽略大小写；`-w` 整词；`-v` 反选；`-E` 扩展正则；`-F` 字面量；`-C 3` 上下文；`-c` 计数；`-l` 只列文件名；`-o` 只输出匹配 |
| 找文件 | `find /etc -type f -name "*.conf"`；`find . -type d -name node_modules`；`find . -type f -mtime -7`；`find . -type f -size +100M`；`find . -iname "*.log"` |
| 找到后执行 | `find . -name "*.log" -exec ls -lh {} \;`；`find . -name "*.tmp" -exec rm -f {} +`；`find . -name "*.log" -print0 \| xargs -0 rm -f` |
| 替换 / 按行 | `sed -i 's/old/new/g' file`（先不带 `-i` 看输出）；`sed -n '1,20p' file`；`sed '/^$/d' file` |
| 按列处理 | `awk -F: '{print $1}' /etc/passwd`；`awk '{sum+=$1} END{print sum}'`；`awk '$3 >= 1000 {print $1}'` |
| 排序 / 去重 | `sort file`；`sort -n`；`sort -h`；`sort -u`；`sort file \| uniq -c \| sort -nr` |
| 列 / 字符 | `cut -d: -f1 /etc/passwd`；`cut -c1-10 file`；`tr 'a-z' 'A-Z'`；`tr -d '\r'`；`tr -s ' '` |
| 其它 | `wc -l file`；`diff -u a b`；`tee`；`xargs -0`；`jq`（JSON）；`column -t`；`rg`（ripgrep，更快） |

## 4. 进程与端口（[详解](/linux/process-ports.html)、[日志与性能](/linux/logs-debug.html)）

| 目的 | 命令 |
| --- | --- |
| 进程列表 | `ps aux`；`ps -ef`；`ps -eo pid,ppid,user,stat,pcpu,pmem,etime,args --sort=-pcpu`；`ps -ef --forest` |
| 实时资源 | `top`（`P`/`M` 排序、`1` 看每核）；`htop` |
| 按名字找 / 杀 | `pgrep -a nginx`；`pkill -f "python3 app.py"`；`kill <pid>`（SIGTERM）；`kill -9 <pid>`（最后手段） |
| 进程树 | `pstree -p`；`ps -o pid,ppid,args -p <pid>` |
| 作业 / 后台 | `cmd &`；`jobs`；`fg %1`；`bg %1`；`nohup cmd > out.log 2>&1 &`；`tmux`（[SSH](/linux/ssh.html)） |
| 端口监听 | `ss -tunlp`；`sudo ss -ltnp`；`sudo lsof -i :8080`；`sudo fuser -n tcp 8080` |
| 连接 | `ss -tnp`；`ss -s`；`ss -tan` |
| 程序路径 | `readlink -f /proc/<pid>/exe`；`tr '\0' ' ' < /proc/<pid>/cmdline; echo`；`readlink -f /proc/<pid>/cwd` |
| 打开的文件 | `sudo lsof -p <pid>`；`ls -l /proc/<pid>/fd` |

```bash
# 80 端口被谁占着（三选一）
sudo lsof -i :80
sudo ss -ltnp | grep ':80 '
sudo fuser -n tcp 80
# 某个进程的完整启动命令、工作目录、打开的文件
PID=<pid>; sudo tr '\0' ' ' < /proc/$PID/cmdline; echo; sudo readlink -f /proc/$PID/cwd; sudo lsof -p $PID
```

## 5. `lsof`（list open files）

`lsof` 列出进程打开的文件：普通文件、目录、socket、管道、内存映射的库都在内。**看其他用户的进程要 `sudo`**；没装：`sudo apt install lsof` / `sudo dnf install lsof`。

```text
COMMAND  PID USER      FD   TYPE DEVICE SIZE/OFF    NODE NAME
nginx   1234 root       6u  IPv4  12345      0t0    TCP *:80 (LISTEN)
nginx   1235 www-data   4w   REG  253,0    12345 1234567 /var/log/nginx/access.log
```

- `COMMAND` 命令名 / `PID` 进程号 / `USER` 用户；
- `FD` 文件描述符：`cwd` 工作目录、`txt` 可执行文件、`mem` 内存映射、`0u`/`1w`/`2w` 标准输入/输出/错误、数字是具体 fd（`u`=读写、`r`=读、`w`=写）、`DEL`=已删除；
- `TYPE`：`REG` 普通文件、`DIR` 目录、`IPv4`/`IPv6` 网络 socket、`unix` 本地 socket、`FIFO` 管道；
- `NAME`：路径或地址；后面可能有 `(LISTEN)`（监听）、`(ESTABLISHED)`（已连接）、`(deleted)`（已删除）。

| 目的 | 命令 |
| --- | --- |
| 谁占了端口 | `sudo lsof -i :8080`；`sudo lsof -i tcp:80` |
| 只看监听 | `sudo lsof -i -sTCP:LISTEN -n -P`（`-n` 不解析 DNS、`-P` 不解析端口为服务名） |
| 某进程打开的所有文件 | `sudo lsof -p <pid>` |
| 某进程的网络连接 | `sudo lsof -a -p <pid> -i`（`-a` = 多个条件 AND，不是 OR） |
| 某进程的工作目录 | `sudo lsof -a -p <pid> -d cwd` |
| 某进程加载的库 | `sudo lsof -a -p <pid> -d mem` |
| 某用户打开的文件 | `sudo lsof -u deploy` |
| 命令名以某开头 | `sudo lsof -c nginx` |
| 谁在用这个文件 | `sudo lsof /var/log/app.log`；目录下递归 `sudo lsof +D /var/www`（慢） |
| 已删除但未释放（df 满） | `sudo lsof +L1`；`sudo lsof -nP +L1` |
| 只输出 PID / 定时刷新 | `sudo lsof -t -i :8080`；`sudo lsof -r 2 -i :8080` |
| 脚本友好的字段输出 | `sudo lsof -Fpc -i :80` |

```bash
# 80 的监听进程（确认后再动手！）
sudo lsof -i :80
sudo lsof -t -sTCP:LISTEN -i :80          # 只输出 PID
# 谁在写这个日志、它的工作目录在哪
sudo lsof /var/log/nginx/access.log
# 已经 rm 掉但空间没释放的文件（df 满时先查这个）
sudo lsof +L1
# 某进程打开了哪些库（可配 grep libfoo）
sudo lsof -a -p <pid> -d mem | grep libfoo
```

> 没装 `lsof` 或嫌慢的替代：`ss -ltnp`（端口/连接）、`sudo fuser -n tcp 80`、`ls -l /proc/<pid>/fd`、`sudo find /proc/*/fd -lname '*deleted*' 2>/dev/null`（找已删除句柄）。

## 6. 用户与权限（[详解](/linux/permissions.html)）

| 目的 | 命令 |
| --- | --- |
| 看身份 / 登录 | `id`；`whoami`；`groups`；`w`；`who`；`last`；`lastb`（失败登录） |
| 用户管理 | `sudo adduser alice`；`sudo usermod -aG sudo alice`；`sudo usermod -aG www-data alice`；`sudo passwd -l alice`；`sudo userdel -r alice` |
| 组管理 | `sudo groupadd deploy`；`sudo gpasswd -a alice deploy`；`getent group sudo` |
| 提权 / 切换 | `sudo cmd`；`sudo -u www-data cmd`；`sudo -i`；`sudo -l`；`su - deploy`；`sudoedit /etc/nginx/nginx.conf` |
| 文件权限 | `chmod 640 f`；`chmod -R u=rwX,go=rX dir`；`chown deploy:www-data f`；`chgrp`；`umask` |
| ACL | `getfacl f`；`setfacl -m u:nginx:rX f`；`setfacl -d -m g:deploy:rwX dir` |
| 排查权限 | `namei -l /var/www/app/index.html`；`stat -c '%a %U:%G %n' f`；`sudo -u www-data test -r f && echo ok`；`find / -xdev -perm -4000 -type f 2>/dev/null` |

## 7. 磁盘、分区与文件系统（[详解](/linux/filesystems.html)、[清理](/linux/disk-cleanup.html)）

| 目的 | 命令 |
| --- | --- |
| 磁盘 / 分区 / 文件系统 | `lsblk -fp`；`lsblk -o NAME,SIZE,FSTYPE,UUID,MOUNTPOINTS`；`sudo fdisk -l`；`sudo blkid` |
| 空间 / inode | `df -hT`；`df -i`；`du -sh *`；`du -xh --max-depth=1 /` |
| 挂载 | `findmnt`；`mount`；`sudo mount /dev/sdb1 /data`；`sudo umount /data`；`sudo mount -a` |
| 格式化 / 检查 | `sudo mkfs.ext4 /dev/sdb1`；`sudo fsck /dev/sdb1`；`sudo tune2fs -l /dev/sdb1` |
| 目录占用 | `du -xh --max-depth=1 / 2>/dev/null`；`sort -hr` |

```bash
# 根目录下谁最占空间（深度 1）
du -xh --max-depth=1 / 2>/dev/null | sort -hr | head
# 删了但没释放
sudo lsof +L1 | head
# 哪个挂载点最满
df -hT | sort -k5 -h
```

## 8. 网络（[详解](/linux/network.html)、[SSH](/linux/ssh.html)）

| 目的 | 命令 |
| --- | --- |
| 地址 / 路由 | `ip -br addr`；`ip route`；`ip link`；`hostname -I`；`cat /etc/resolv.conf` |
| 端口 / 连接 | `ss -tunlp`；`ss -tnp`；`ss -s`；`ss -ltnp \| grep ':80'` |
| DNS | `dig example.com +short`；`dig @<DNS服务器IP> example.com`；`getent hosts example.com`；`cat /etc/hosts` |
| 连通性 | `ping -c 3 example.com`；`traceroute example.com`；`nc -vz example.com 443` |
| HTTP 测试 | `curl -I https://example.com`；`curl -v https://example.com`；`curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' https://example.com` |
| 临时指定 IP | `curl --resolve example.com:443:<IP> https://example.com` |
| 抓包 | `sudo tcpdump -i any -nn port 80 -c 20`；`sudo tcpdump -w cap.pcap` |
| 防火墙 | `sudo ufw status verbose`；`sudo firewall-cmd --list-all`；`sudo nft list ruleset` |
| 远程 / 传输 | `ssh user@host`；`scp file user@host:/tmp/`；`rsync -avz src/ user@host:/opt/app/`；`ssh -N -L 8080:127.0.0.1:80 user@host` |

## 9. 服务、systemd 与日志（[详解](/linux/systemd.html)、[日志排错](/linux/logs-debug.html)）

| 目的 | 命令 |
| --- | --- |
| 服务控制 | `systemctl status name`；`systemctl start/stop/restart/reload name`；`systemctl enable --now name`；`systemctl is-enabled name`；`systemctl cat name`；`systemctl edit name`；`systemctl daemon-reload` |
| 服务总览 | `systemctl list-units --type=service --state=running`；`systemctl list-units --failed`；`systemctl list-timers` |
| 日志 | `journalctl -u name -f`；`journalctl -u name -n 100 --no-pager`；`journalctl -b`；`journalctl -b -1`；`journalctl -p err -b`；`journalctl --since "10 min ago"`；`journalctl --disk-usage` |
| 内核 | `dmesg -T \| tail -50`；`journalctl -k -n 100` |
| 系统分析 | `systemd-analyze blame`；`systemd-analyze critical-chain` |
| 文件日志 | `tail -F /var/log/nginx/error.log`；`sudo logrotate -d /etc/logrotate.conf` |

## 10. 压缩与归档（[详解](/linux/compress.html)）

| 目的 | 命令 |
| --- | --- |
| 打包 / 压缩 | `tar -zcvf archive.tar.gz dir/`；`tar -cvf archive.tar files`；`gzip file.txt`；`zip -r archive.zip dir/` |
| 查看内容 | `tar -tf archive.tar.gz`；`unzip -l archive.zip` |
| 解压 | `tar -zxvf archive.tar.gz`；`tar -zxvf archive.tar.gz -C /tmp`；`tar -xvf archive.tar`；`gzip -d file.txt.gz`；`unzip archive.zip -d /tmp` |

`.tar.xz` 用 `-J`、`.tar.zst` 用 `--zstd`；详细说明见 [压缩与归档](/linux/compress.html)。

## 11. 软件包管理（[详解](/linux/package-management.html)）

| 目的 | Debian / Ubuntu | RHEL 系 |
| --- | --- | --- |
| 刷新索引 | `sudo apt update` | `sudo dnf makecache` |
| 安装 / 卸载 | `sudo apt install pkg`；`sudo apt remove pkg`；`sudo apt purge pkg` | `sudo dnf install pkg`；`sudo dnf remove pkg` |
| 搜索 / 详情 | `apt search kw`；`apt show pkg`；`apt policy pkg` | `dnf search kw`；`dnf info pkg` |
| 升级 | `sudo apt upgrade`；`sudo apt full-upgrade` | `sudo dnf upgrade` |
| 清理 | `sudo apt autoremove`；`sudo apt clean` | `sudo dnf autoremove`；`sudo dnf clean all` |
| 本地文件属于谁 | `dpkg -S /path`；`dpkg -L pkg`；`dpkg -i x.deb` | `rpm -qf /path`；`rpm -ql pkg`；`rpm -i x.rpm` |
| 装编译依赖 | `sudo apt install build-essential libssl-dev pkg-config` | `sudo dnf groupinstall "Development Tools"`；`sudo dnf install openssl-devel` |

其他：`dpkg -l` 列已安装、`rpm -qa`；`dnf provides '*/foo.h'` 找头文件属于哪个包。

## 12. 系统信息与时间（[时间](/linux/time.html)）

| 目的 | 命令 |
| --- | --- |
| 系统 / 内核版本 | `uname -a`；`cat /etc/os-release`；`lsb_release -a`；`cat /proc/version` |
| 硬件 | `lscpu`；`free -h`；`lsblk`；`lspci`；`lsusb` |
| 负载 / 运行时间 | `uptime`；`cat /proc/loadavg`；`vmstat 1 5` |
| 主机名 | `hostname`；`hostnamectl` |
| 时间 / 时区 | `date`；`timedatectl`；`sudo timedatectl set-timezone Asia/Shanghai`；`chronyc tracking` |

## 13. 开发 / 排错小工具

| 工具 | 用途 / 例子 |
| --- | --- |
| `watch` | 周期执行：`watch -n 1 'ss -ltn'` |
| `timeout` | 限时：`timeout 5 curl -sI url` |
| `strace` | 跟踪系统调用：`sudo strace -p <pid>`、`strace -f -o t.log ./app` |
| `ltrace` | 跟踪库函数调用（需安装） |
| `ldd` | 看动态库依赖：`ldd ./app`（[编译](/linux/compile.html)） |
| `pkg-config` | 编译参数：`pkg-config --cflags --libs openssl` |
| `jq` | JSON：`curl -s url \| jq '.data[].name'` |
| `xargs` | 拼参数：`... \| xargs -0 -P4 -n1 cmd` |
| `tee` | 分流输出：`cmd \| tee out.log` |
| `python3 -m http.server 8000` | 当前目录临时起一个 HTTP 文件服务（测试用） |
| `openssl s_client -connect example.com:443 -servername example.com` | 看 TLS 证书与握手 |
| `ssh-keygen -R <host>` | 删除旧的主机指纹 |
| `tldr <命令>` | 社区版“简明例子”（需安装：`npm i -g tldr` 或 `apt install tldr`） |
| `coredumpctl` | 查看 systemd-coredump 保存的崩溃转储：`coredumpctl list`、`coredumpctl gdb <pid>` |
| `journalctl -xe` | 最近错误 + 解释说明 |

## 14. 危险 / 易误操作清单

- `rm -rf`、`find ... -delete`：先 `-print` 看清单；确认当前目录和路径；别对变量未定义的路径动手；`rm -- "$f"` 处理以 `-` 开头的文件名；
- `> file` 会立刻把文件清空（`set -C` / `noclobber` 可防止误覆盖；追加用 `>>`）；
- `dd`、`mkfs`、`fdisk`、`parted`：确认设备名（先 `lsblk`），云盘还要在控制台确认；
- `chmod -R 777` / `chown -R root` / `chown -R user:group`：改系统和站点目录前想清楚，能把程序/服务搞挂；
- `kill -9`：最后手段，优先 `kill`（SIGTERM）或 `systemctl stop`；
- `lsof -t ... | xargs kill`、`pkill -f ...`：先看命中的进程再杀；
- `sudo cmd > file`：重定向由当前 shell 做，要用 `sudo tee` 或 `sudo sh -c`；
- 改 `/etc/fstab`、`/etc/sudoers`、`sshd_config` 前备份、`mount -a` / `visudo -c` / `sshd -t` 验证，留一个已登录的会话；
- 别在生产直接测试防火墙规则（`ufw enable` / `firewall-cmd` 可能把自己关在外面），先确认放行了 SSH 端口。

## 15. 相关页面

- 入门：[目录结构（FHS）](/linux/filesystem.html)、[Shell 与命令行基础](/linux/shell.html)、[Linux 权限系统](/linux/permissions.html)、[软件包管理](/linux/package-management.html)、[编译、动态库与依赖](/linux/compile.html)
- 日常：[查找与文本处理](/linux/find-text.html)、[压缩与归档](/linux/compress.html)、[时间与时区](/linux/time.html)、[定时任务](/linux/cron.html)、[Vim 速查](/linux/vim.html)
- 系统与网络：[进程与端口](/linux/process-ports.html)、[systemd 与系统启动](/linux/systemd.html)、[磁盘、分区与文件系统](/linux/filesystems.html)、[磁盘与文件清理](/linux/disk-cleanup.html)、[网络基础与排查](/linux/network.html)、[SSH 与远程操作](/linux/ssh.html)、[日志与性能排错](/linux/logs-debug.html)
- 其它分区：[基础知识](/foundation/)（字符编码 / 正则 / USB / 许可证）、[工具](/tools/docker.html)（Docker、Git、Markdown）、[运维](/ops/)、[开发](/dev/)
