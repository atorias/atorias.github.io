# 定时任务：cron 与 systemd timer

定时跑备份、清理日志、证书续期用 cron；现代发行版也常用 systemd timer（更适合服务化、日志进 journald）。

## crontab 格式

`分 时 日 月 周 命令`：

```text
# ┌──────── 分钟 (0-59)
# │ ┌────── 小时 (0-23)
# │ │ ┌──── 日 (1-31)
# │ │ │ ┌── 月 (1-12)
# │ │ │ │ ┌ 星期 (0-7，0 和 7 都是周日)
# │ │ │ │ │
# * * * * *  command
```

```text
# 每天 2:30 备份
30 2 * * * /usr/local/bin/backup.sh >> /var/log/backup.log 2>&1
# 每 5 分钟
*/5 * * * * /usr/bin/check.sh
# 每周一 4:00
0 4 * * 1 /usr/bin/weekly.sh
# 每月 1 号 08:00
0 8 1 * * /usr/bin/monthly.sh
# 每小时的第 5、35 分 / 每天 9 点到 17 点每个整点
5,35 9-17 * * * /usr/bin/x.sh
```

- 特殊字符串（部分实现支持）：`@reboot`、`@daily`、`@hourly` 等，不确定就用五列写法；
- 日期和周几同时指定时（如 `0 0 1 * 1`）是“或”的关系（vixie/cronie 语义）；一般只写一个；
- `%` 在 crontab 里是换行符的特殊含义：命令里要写 `date +\%F`，或更省心——放到脚本里。

## 放在哪里

| 位置 | 说明 |
| --- | --- |
| `crontab -e`（用户级） | 当前用户的定时任务，不需要 sudo；`crontab -l` 查看，`crontab -r` 删除全部（慎用） |
| `/etc/crontab` | 系统级，**多一列用户**：`分 时 日 月 周 用户 命令` |
| `/etc/cron.d/*` | 系统级片段（同样要写用户列），文件名只能用字母数字、`_`、`-`（不要带 `.`，部分实现会忽略）；`root:root 644` |
| `/etc/cron.{hourly,daily,weekly,monthly}/` | 放可执行脚本，由 run-parts 按周期执行 |
| systemd timer | 见下 |

用户级 crontab 文件在 `/var/spool/cron/crontabs/<用户>`（Ubuntu）或 `/var/spool/cron/<用户>`（RHEL），由 `crontab` 命令维护，不要手改。

## cron 的四个坑

1. **环境和你登录时不一样**：cron 不读 `~/.bashrc`，PATH 通常只有 `/usr/bin:/bin`。用绝对路径调用命令/脚本，或在 crontab 顶部设 `PATH=...`、`KEY=value`；脚本里显式写全路径、加载虚拟环境（如 `/path/to/venv/bin/python app.py`）。
2. **输出会丢**：cron 的 stdout/stderr 默认发本地邮件，很多机器没配等于丢了。**必须重定向到日志**：`>> /var/log/backup.log 2>&1`。
3. **并发/重复**：任务比周期还长会叠着跑；用 `flock` 加锁（注意加锁的路径要放在命令里）：

```text
*/10 * * * * /usr/bin/flock -n /tmp/myjob.lock /usr/local/bin/job.sh >> /var/log/myjob.log 2>&1
```

4. **cwd 是家目录**：脚本里先 `cd /path || exit 1`；脚本要有可执行权限和正确的 shebang（见 [Bash 脚本](/linux/bash-scripting.html)）。

## systemd timer（更适合服务化任务）

```ini
# /etc/systemd/system/mybackup.service
[Unit]
Description=Nightly backup

[Service]
Type=oneshot
User=backup
ExecStart=/usr/local/bin/backup.sh
```

```ini
# /etc/systemd/system/mybackup.timer
[Unit]
Description=Run backup nightly

[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now mybackup.timer
systemctl list-timers --all
journalctl -u mybackup.service -n 50 --no-pager   # 看某次执行日志
```

- `Persistent=true`：关机期间错过的那次，开机后补跑；
- 测试：`systemd-analyze calendar '*-*-* 02:30:00'` 看下次触发时间；`sudo systemctl start mybackup.service` 立即执行一次 service（不走 timer）；
- `OnCalendar=hourly` / `daily` / `Mon *-*-* 04:00:00` 等写法；`OnUnitActiveSec=10min` 表示距上次激活 10 分钟后再跑；
- 不要给同一个任务同时配 cron 和 timer。

## 验证与排错

```bash
crontab -l                          # 当前用户的
sudo crontab -l -u deploy           # 某用户的
sudo cat /etc/crontab; ls -l /etc/cron.d
# 用最小的 PATH/HOME 手动模拟 cron 环境，看脚本能不能跑（最常见的失败原因）
env -i PATH=/usr/bin:/bin SHELL=/bin/sh HOME="$HOME" /bin/sh -c '/usr/local/bin/job.sh'
# cron 执行日志
journalctl -u cron -n 50 --no-pager      # Debian/Ubuntu
# RHEL：/var/log/cron
run-parts --test /etc/cron.daily         # 看哪些脚本会被执行（需可执行、文件名不能带点）
```

| 现象 | 排查 |
| --- | --- |
| 手动能跑、cron 不跑 | PATH/环境变量、绝对路径、cwd、脚本可执行权限、shebang、日志在哪 |
| 脚本报 `command not found` | cron 的 PATH 精简：在 crontab 或脚本里设置 PATH / 用绝对路径 |
| 没任何日志 | 没重定向；或 cron 服务本身没运行（`systemctl status cron` / `crond`） |
| 任务重叠 | 加 `flock -n`（或 systemd timer 的 `Type=oneshot` + 不重叠触发） |

> 相关：[Bash 脚本基础](/linux/bash-scripting.html)（`set -euo pipefail`、`trap`、日志）、[systemd 与系统启动](/linux/systemd.html)、[日志与性能排错](/linux/logs-debug.html)、[时间与时区](/linux/time.html)。
