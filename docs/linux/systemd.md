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

> 更多 `systemctl` 命令示例和 Go 服务的 unit 模板见 [systemctl](/ops/linux/systemctl.html)；unit 的 `User=`/`UMask=`/`AmbientCapabilities=` 与权限的关系见 [Linux 权限系统](/linux/permissions.html)；定时任务见 [定时任务](/linux/cron.html)。
