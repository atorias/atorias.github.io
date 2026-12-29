# systemd 与系统启动

现代 Linux（Ubuntu 15.04+、RHEL 7+、Debian 8+…）用 systemd 作为 PID 1：负责启动系统、管理服务、收集日志，以及定时器、挂载点、socket 激活等。日常最常用的是 `systemctl` 和 `journalctl`。

## 1. 开机到登录发生了什么

```text
BIOS/UEFI → 引导程序（GRUB2）→ 内核（vmlinuz）+ initramfs → 挂载根文件系统 → 启动 systemd（PID 1）
→ systemd 按默认 target（multi-user.target / graphical.target）启动各 unit
→ 登录管理器 / getty → 登录 shell
```

- 固件（BIOS/UEFI）按启动顺序找引导设备；GRUB2 读 `/boot/grub/grub.cfg`，加载内核和 initramfs（`/boot/vmlinuz-*`、`/boot/initramfs-*`），并传入内核参数（`/proc/cmdline` 可看）；
- initramfs 负责挂载真正的根（含加密/LVM/RAID 所需的驱动与逻辑），然后切换根、执行 `/sbin/init`（systemd）；
- 内核日志：`dmesg` 或 `journalctl -k`；本次启动的日志：`journalctl -b`（上一次启动 `-b -1`）。

## 2. unit 类型与常见目录

| 类型 | 后缀 | 说明 | 例子 |
| --- | --- | --- | --- |
| 服务 | `.service` | 守护进程 / 一次性任务 | nginx.service、docker.service |
| 定时器 | `.timer` | 定时触发对应 service | 见 [定时任务](/linux/cron.html) |
| 挂载点 | `.mount` | 由 systemd 管理的挂载 | `/etc/fstab` 生成的 mount |
| 套接字 | `.socket` | 按需激活服务（socket activation） | ssh.socket、docker.socket |
| 目标 | `.target` | 一组 unit 的集合（类似“运行级别”） | multi-user.target、graphical.target |
| 路径 / 切片 / 作用域 | `.path` `.slice` `.scope` | 文件变化触发、资源分组 | 较少直接写 |

系统 unit 目录：`/usr/lib/systemd/system`（或 `/lib/systemd/system`，发行版自带）→ `/etc/systemd/system`（管理员覆盖，优先级更高）。用户级：`~/.config/systemd/user/`，配合 `systemctl --user`（不用 root 的用户服务；开机自启需要 `loginctl enable-linger <user>`）。

## 3. 写一个自定义 service

```ini
# /etc/systemd/system/myapp.service
[Unit]
Description=My Go app
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/opt/myapp
Environment="APP_ENV=production"
EnvironmentFile=-/etc/myapp/env          # 可选的 KEY=VALUE 文件；开头的 - 表示文件不存在也不报错
ExecStart=/opt/myapp/bin/myapp
ExecReload=/bin/kill -HUP $MAINPID
Restart=on-failure
RestartSec=2
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload          # 改了 unit 文件必须执行
sudo systemctl enable --now myapp     # 开机自启 + 立即启动
systemctl status myapp                # 状态 + 最近日志
sudo systemctl restart myapp
sudo systemctl stop myapp
systemctl is-enabled myapp; systemctl cat myapp        # 查看实际加载的文件与覆盖
systemctl list-units --type=service --state=running    # 正在跑的服务
systemctl list-units --failed                          # 启动失败的服务
```

- `Type=`：`simple`（默认，ExecStart 就是主进程）/ `oneshot`（一次性任务，如备份脚本）/ `forking`（老式守护进程自己 fork）/ `notify`（配合 sd_notify）；
- `After=` / `Requires=` / `Wants=`：`After` 只排启动顺序，`Wants` 拉依赖但失败不致命，`Requires` 失败则本服务也失败；网络不一定就绪，用 `network-online.target` 并让程序自己重试；
- **systemd 不读 `~/.bashrc` / `/etc/profile`**：PATH 很干净，`ExecStart` 用绝对路径，或设 `Environment=PATH=...`；
- 改动后 `daemon-reload`；`sudo systemctl edit myapp` 会创建 drop-in 覆盖片段（`/etc/systemd/system/myapp.service.d/override.conf`），升级软件包时不会冲突，比直接改包自带的 unit 好；
- 日志：`journalctl -u myapp -f`，见下。

## 4. target（运行级别）

```bash
systemctl get-default                          # 默认 target
sudo systemctl set-default multi-user.target   # 服务器改成无图形
sudo systemctl isolate multi-user.target       # 立刻切换（会停图形界面）
sudo systemctl rescue                          # 救援模式（单用户，挂载本地文件系统）
sudo systemctl emergency                       # 紧急模式（几乎不挂载任何东西）
```

记住两个：`multi-user.target`（多用户、无图形）和 `graphical.target`（图形）。老的 `telinit 3/5`、`runlevel` 在 systemd 上大多指向 target。

## 5. journalctl：看日志

```bash
journalctl -u myapp -f                     # 实时跟踪某服务
journalctl -u nginx --since "10 min ago"
journalctl -u nginx --since today --until "1 hour ago"
journalctl -b                             # 本次启动以来的全部日志
journalctl -b -1                          # 上一次启动的日志（排“重启前发生了什么”）
journalctl -p err -b                       # 只看错误级别（emerg alert crit err warning notice info debug）
journalctl -k                             # 内核日志（等价 dmesg）
journalctl -xe                            # 最近日志 + 解释（排错常用）
journalctl --disk-usage                   # 日志占用空间
sudo journalctl --vacuum-size=200M        # 清理到 200M 以内（--vacuum-time=7d 按时间）
journalctl -o short-precise --since today | tail -50   # 精确到微秒
```

- 日志存哪看配置：`/etc/systemd/journald.conf` 的 `Storage=`；`/var/log/journal/` 存在且持久化开启才跨重启保留，否则在 `/run/log/journal`（内存，重启丢）。`systemctl restart systemd-journald` 让配置生效；
- 普通用户看系统日志需要加入 `systemd-journal` 组（`sudo usermod -aG systemd-journal "$USER"`，重新登录）或 `sudo`；
- 应用自己写 `/var/log/xxx.log` 的（不走 journal）用 `tail -f` 和 logrotate 看/管，见 [日志与性能排错](/linux/logs-debug.html)。

## 6. 常见排查

| 现象 | 处理 |
| --- | --- |
| 服务起不来 | `systemctl status myapp`；`journalctl -u myapp -n 100 --no-pager`；看退出码、权限、路径、端口占用（[进程与端口](/linux/process-ports.html)） |
| 改了 unit 不生效 | `sudo systemctl daemon-reload`；用 `systemctl cat myapp` 确认加载的是哪个文件（包自带 / `/etc/systemd/system` 覆盖 / drop-in） |
| 启动失败但日志为空 | 程序可能把日志写到别处；`journalctl -xe`；检查 `Type=`、`ExecStart` 绝对路径、`User=` 对目录/文件的权限（[权限系统](/linux/permissions.html)） |
| 开机没启动 | `systemctl is-enabled myapp` → `sudo systemctl enable myapp`；确认 `[Install]` 的 `WantedBy=` 存在 |
| 端口占用 | `sudo ss -ltnp`、`sudo lsof -i :80` |
| 想进恢复模式 | GRUB 选内核按 `e`，在 `linux` 行尾加 `systemd.unit=rescue.target`（或 `init=/bin/bash`，之后可能要 `mount -o remount,rw /`）——谨慎，改完重启 |

## 7. socket / path / mount / automount unit

| 类型 | 作用 | 典型 |
| --- | --- | --- |
| `.socket` | 先监听端口/套接字，有连接时再启动对应 `.service`（socket activation） | `ssh.socket`、`docker.socket` |
| `.path` | 监控文件/目录变化，触发对应 `.service` | 收到文件就处理 |
| `.mount` | 由 systemd 管理的挂载点，对应 `/etc/fstab` 生成的单元 | `data.mount` |
| `.automount` | 访问挂载点时才真正挂载（按需挂载） | `data.automount` |

**socket 激活**（服务需要自己从 `$LISTEN_FDS`/fd 3 接收连接，普通程序不支持）：

```ini
# /etc/systemd/system/myapp.socket
[Unit]
Description=myapp socket

[Socket]
ListenStream=127.0.0.1:9000
# ListenStream=/run/myapp.sock（Unix socket）
Accept=no

[Install]
WantedBy=sockets.target
```

```bash
sudo systemctl enable --now myapp.socket
systemctl list-sockets --no-pager        # 看所有 socket 及对应服务
systemctl list-units --type=socket --state=LISTENING
```

- 启用 `.socket` 后**不要再 `enable` 同名 `.service`**（由 socket 触发启动）；`Accept=yes` 是每连接一个服务实例的 inetd 模式，需要 `myapp@.service` 模板；
- 改 `sshd` 为 socket 激活前先读发行版文档（Ubuntu 22.10+ 默认 `ssh.socket`），改完要保留一个已登录会话。

**path unit：文件/目录变化触发：**

```ini
# /etc/systemd/system/process-incoming.path
[Unit]
Description=Watch incoming dir
[Path]
PathChanged=/srv/app/incoming
Unit=process-incoming.service

[Install]
WantedBy=paths.target
```

```bash
sudo systemctl enable --now process-incoming.path
systemctl list-units --type=path
journalctl -u process-incoming.service -n 20 --no-pager
```

`.service` 用 `Type=oneshot`，处理完退出；注意 `PathChanged` 只监控修改，`PathExists`/`PathExistsGlob`/`DirectoryNotEmpty` 按需选；服务处理时间可能长于文件产生速度，配合 `flock`/幂等。

**mount / automount：** fstab 里的挂载会自动生成 `.mount`（名字按挂载点路径转义，`/data` → `data.mount`，`/var/www` → `var-www.mount`）。

```ini
# /etc/systemd/system/data.mount
[Unit]
Description=Data disk
[Mount]
What=UUID=<文件系统UUID>
Where=/data
Type=ext4
Options=defaults,noatime
[Install]
WantedBy=multi-user.target
```

```ini
# /etc/systemd/system/data.automount
[Unit]
Description=Automount data
[Automount]
Where=/data
TimeoutIdleSec=600
[Install]
WantedBy=multi-user.target
```

- **同一个挂载点不要在 fstab 和 `.mount` 里重复写**（用 `/etc/fstab` 更常见，systemd 自动生成；手工 unit 适合特殊覆盖）；fstab 里 `x-systemd.automount` 也可启用按需挂载；
- 改完 `sudo systemctl daemon-reload`、`sudo mount -a` 或 `systemctl start data.mount`；`systemctl status data.mount` 看失败原因；
- automount 在访问目录时触发，闲置超时后卸载（`TimeoutIdleSec`）；网络盘要配 `_netdev`/依赖 `network-online.target`。

## 8. journald 配置与日志持久化

默认日志可能只在内存（`/run/log/journal`，重启丢失），或保存在 `/var/log/journal`（持久化）。看 `/etc/systemd/journald.conf`：

```ini
[Journal]
Storage=auto            # auto：有 /var/log/journal 就持久化，否则内存；persistent/volatile/none
SystemMaxUse=1G         # 日志总占用上限
SystemKeepFree=2G       # 至少给磁盘留的空闲
RuntimeMaxUse=200M      # /run 里的内存日志上限
MaxRetentionSec=30day   # 最长保留时间
MaxFileSec=1week        # 单个日志文件最大时间跨度（轮转）
Compress=yes
ForwardToSyslog=no      # 需要同时写 /var/log/syslog 时设 yes（rsyslog 服务要运行）
RateLimitIntervalSec=30s
RateLimitBurst=10000
```

```bash
sudo mkdir -p /var/log/journal
sudo systemd-tmpfiles --create --prefix /var/log/journal
sudo systemctl restart systemd-journald
journalctl --disk-usage
sudo journalctl --vacuum-time=7d       # 只保留 7 天
sudo journalctl --vacuum-size=500M
```

- 推荐用 drop-in 而不是改主配置：`sudo systemctl edit systemd-journald` 会生成 `/etc/systemd/journald.conf.d/override.conf`，写 `[Journal]` + 覆盖项，重启 `systemd-journald`；
- **`ForwardToSyslog=yes`** 时 journald 把日志转给 rsyslog → `/var/log/syslog`（Ubuntu）/`messages`（RHEL）；反过来 rsyslog 不转发到 journald。是否重复写由发行版默认配置决定；
- `journalctl` 常用（完整见 [日志与性能排错](/linux/logs-debug.html)）：`-u nginx`、`-f`、`-b`/`-b -1`、`--since "10 min ago"`、`-p err`、`-o json-pretty`、`-k`（内核）、`--user -u`（用户服务）、`_PID=<pid>`、`-t <syslog tag>`；
- 应用日志别都丢进 journal 就不管：日志量大时配 `MaxRetentionSec`/转发到集中日志（Loki/ELK/SLS）；`journalctl` 被 OOM 或磁盘满影响前先 `df -h`。

## 9. systemd-analyze 与 coredumpctl

```bash
systemd-analyze time                   # 内核 + initrd + 用户态启动耗时
systemd-analyze blame                  # 各 unit 启动耗时排行（看前 10）
systemd-analyze critical-chain          # 关键路径：谁拖慢了启动
systemd-analyze verify /etc/systemd/system/myapp.service  # 语法/依赖检查
systemd-analyze security nginx.service  # 服务暴露面评分与建议（很严格，按需）
systemd-analyze plot > boot.svg         # 启动时序图（可放浏览器看）
systemd-analyze cat-config systemd/system.conf
```

**core dump：** 崩溃转储由 `systemd-coredump` 接管（`/proc/sys/kernel/core_pattern` 以 `|` 开头）。

```bash
coredumpctl list                     # 历史崩溃
coredumpctl info <PID或可执行名>      # 概要（信号、栈、unit、文件）
coredumpctl debug <PID>              # 用 gdb 打开（需安装 gdb 与调试符号）
coredumpctl gdb <PID>
journalctl -u systemd-coredump -n 20 --no-pager
```

- 程序崩溃后先看 `coredumpctl`/`dmesg`（是否 OOM/段错误），再看是否被 systemd 自动重启（`Restart=on-failure`、`NRestarts`）；core 文件可能很大，用 `coredump.conf` 的 `MaxUse=`/`ProcessSizeMax=` 控体积；
- 排查 `ExecStart` 程序不存在/权限不对：`status=203/EXEC`；工作目录不存在：`status=200/CHDIR`。

## 10. 启动失败排查与救援

```bash
systemctl --failed --no-pager            # 所有失败的 unit
systemctl status myapp --no-pager -l     # 状态、最近日志、退出码
journalctl -u myapp -b -p err --no-pager # 本次启动该服务的错误
systemctl reset-failed myapp             # 清掉 start-limit 计数后再启动
systemctl list-dependencies myapp --reverse   # 谁依赖它
systemctl show myapp -p ExecMainStatus -p Result -p NRestarts
```

常见退出码/现象：

| 现象 | 原因 | 查法 |
| --- | --- | --- |
| `status=203/EXEC` | `ExecStart` 文件不存在、没有执行权限、shebang 错、架构不符 | `ls -l`、`file`、看 `ExecStart=` 绝对路径 |
| `status=200/CHDIR` | `WorkingDirectory=` 不存在/无权限 | 检查目录与 `User=` |
| `status=1/FAILURE` | 程序自己退出非 0 | `journalctl -u` 看应用日志；`ExecMainStatus` |
| `start-limit-hit` | 短时间重启太多次（默认 5 次/10 秒） | 修根因，`reset-failed`；临时别用 `Restart=always` 掩盖 |
| 依赖失败 | `Requires=`/`After=` 的前置 unit 挂了 | `systemctl list-dependencies`、`journalctl -b -p err` |
| 端口占用 | 旧进程还在/别的服务占了 | `ss -ltnp \| grep :<端口>`、`lsof -i :<端口>` |
| 改了 unit 不生效 | 没 `daemon-reload`，或有 drop-in 覆盖 | `systemctl cat myapp`、`systemctl edit myapp` |

**进救援模式的几种方式（开机时在 GRUB 里按 `e` 编辑内核命令行）：**

| 参数 | 进入 | 适用 |
| --- | --- | --- |
| `systemd.unit=rescue.target` | 单用户救援（需 root 密码） | 修 fstab、服务、网络 |
| `systemd.unit=emergency.target` | 更早的最小环境（需 root 密码） | 根文件系统/驱动问题 |
| `init=/bin/bash` | 直接进 bash（绕过 systemd，无需密码） | 改密码、修 fstab/fsck；之后通常要 `mount -o remount,rw /`，改完 `exec /sbin/init` 或重启 |
| `rd.break`（RHEL 系 initramfs） | 进入 initramfs 的 shell | 改 root 密码、修复 initramfs/加密盘；`mount -o remount,rw /sysroot`、`chroot /sysroot` |

- 进救援后先看 `journalctl -b -p err`、`cat /proc/cmdline`、`findmnt`、`df -h`；改 `/etc/fstab` 错误行先注释，或加 `nofail`；
- 修完 `systemctl default` 或 `reboot`；GRUB 菜单/启动项/内核参数在 [启动、内核与硬件](/linux/boot-kernel.html) 有完整步骤；
- **云端机器**进不了 GRUB：用控制台 VNC/串口或云平台的救援模式（挂载系统盘到救援实例修复），先给磁盘做快照。

## 11. 用户级服务：`systemctl --user` 与 linger

普通用户不起 root 也能管理自己的服务（适合开发工具、定时拉取、个人 bot）：

```bash
mkdir -p ~/.config/systemd/user
# 放 mybot.service 到 ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now mybot.service
systemctl --user status mybot --no-pager
journalctl --user -u mybot -n 50 --no-pager
```

- 用户实例要求用户有已登录会话（`XDG_RUNTIME_DIR`，通常是 `/run/user/<uid>`）；**退出登录后仍要运行**需要 `loginctl enable-linger <user>`（开机自启用户服务），同时 `sudo loginctl show-user <user>` 确认 `Linger=yes`；
- 用户 unit 不受 `/etc/systemd/system` 影响；系统级 unit 里的 `User=` 是另一回事（systemd 以 root 管理，降权运行）；
- 用户服务里的 `$HOME`/path 可用，但尽量用绝对路径；`systemd --user` 也有 `journalctl --user`；
- 需要绑 80 等特权端口：用 `AmbientCapabilities=CAP_NET_BIND_SERVICE`（系统 unit），或前面放 Nginx 反代。

> 更多 `systemctl` 命令示例和 Go 服务的 unit 模板见 [systemctl](/ops/linux/systemctl.html)；unit 的 `User=`/`UMask=`/`AmbientCapabilities=` 与权限的关系见 [Linux 权限系统](/linux/permissions.html)；定时任务见 [定时任务](/linux/cron.html)；启动流程、GRUB、内核与救援见 [启动、内核与硬件](/linux/boot-kernel.html)；性能资源限制见 [性能监控与调优](/linux/performance.html)。
