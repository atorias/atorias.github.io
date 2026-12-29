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

## at：一次性定时任务

```bash
sudo apt install at                 # RHEL: dnf install at
sudo systemctl enable --now atd     # 服务名可能是 atd
echo '/usr/local/bin/backup.sh' | at now + 10 minutes
at 02:30 <<'EOF'
/opt/app/cleanup.sh >> /var/log/cleanup.log 2>&1
EOF
atq                                 # 队列里的任务
atrm <任务号>                        # 删除
at -c <任务号> | tail -40            # 查看任务的实际脚本/工作目录/环境
```

- 一次性任务用 `at`（`at now + 2 hours`、`at 23:00`、`at -f script.sh 09:00`）；输出/报错默认通过邮件发给用户（`MAILTO`），cron 环境同样不读 `~/.bashrc`，脚本里写绝对路径/重定向；
- 权限：`/etc/at.allow`（存在则只有名单内用户可用）或 `/etc/at.deny`；`atd` 没运行任务不会执行（`systemctl status atd`）；查看 `/var/spool/cron/atjobs/`；
- 会话退出后 `at` 任务由 `atd` 接管，不依赖终端；与 cron 同样存在环境变量/路径坑；不需要一次性调度就删掉。

## anacron：按“天”补跑（不常开机的机器）

anacron 面向笔记本/桌面/不 24 小时开机的机器：如果今天没跑，下次开机后补跑；**服务器（一直运行）通常不需要 anacron**（它不按分钟/小时调度）。

```text
# /etc/anacrontab
SHELL=/bin/sh
PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin
1   5   cron.daily    run-parts --report /etc/cron.daily
7   25  cron.weekly   run-parts --report /etc/cron.weekly
@monthly 45 cron.monthly run-parts --report /etc/cron.monthly
```

- 字段：`周期(天)` `延迟(分钟)` `任务标识` `命令`；`@daily`/`@weekly`/`@monthly` 是特殊周期；时间戳记录在 `/var/spool/anacron/`；
- 现代发行版常用 systemd timer（`anacron.timer`/`cron-daily.timer`）实现同样效果；日志在 journal/syslog 中查 `anacron`；
- 服务器上若同时有 cron/run-parts 与 anacron 跑同一批 `/etc/cron.daily` 会重复执行：看发行版默认实现，不要同时启用两套。

## 常见定时任务示例库

| 场景 | 时间 | 命令/脚本 |
| --- | --- | --- |
| 每天备份 MySQL | 02:30 | `mysqldump ... \| gzip > /backup/mysql-$(date +\%F).sql.gz`（`%` 要转义，建议放进脚本） |
| 清理 7 天前日志 | 03:10 | `find /var/log/myapp -name '*.log' -mtime +7 -delete`（先预览） |
| 证书续期 | 03:40 每天 | `certbot renew --quiet`（自动续期，注意 reload Nginx） |
| 健康检查/重启 | 每 5 分钟 | `curl -fsS http://127.0.0.1:8080/healthz \|\| systemctl restart myapp` |
| 同步备份到对象存储/远端 | 04:00 | `rclone sync /backup remote:backup`（先 `--dry-run`） |
| 证书/域名到期提醒 | 每天 09:00 | 脚本检查日期并发送通知 |
| 批量清理临时文件 | 每周日 04:30 | `find /tmp -type f -mtime +3 -delete`（确认不影响正在用的文件） |

- 上面是**示例**；生产里健康检查/重启用 systemd watchdog/监控更合适，cron 里重启服务需要 root 权限且要防抖；备份脚本必须配日志/告警/锁（[模板与速查](/linux/templates.html)）；
- `%` 在 crontab 命令里有特殊含义（换行），`date +\%F` 这样写，或统一放进脚本；
- 时区：cron 使用系统时区（`timedatectl`），systemd timer 的 `OnCalendar` 也按本地时区；换时区后核对任务时间；夏令时地区注意重复/跳过的小时，`RandomizedDelaySec` 可避免整点风暴。

## 工程化：日志、锁、参数与任务编排

**定时脚本模板要点**（完整模板见 [模板与速查](/linux/templates.html)）：

```bash
#!/usr/bin/env bash
set -euo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export LC_ALL=C
log() { printf '%s [%s] %s\n' "$(date '+%F %T')" "$1" "${*:2}" >&2; }

# 防重入（flock 见 [Bash 脚本](/linux/bash-scripting.html)）
exec 9>/var/lock/myjob.lock
flock -n 9 || { log WARN "上一次还在运行"; exit 0; }

# 单实例 + 日志 + trap 清理 + 退出码 + 告警
main() {
  local tmp; tmp=$(mktemp -d); trap 'rm -rf -- "$tmp"' EXIT
  log INFO "开始"
  # ... 核心逻辑 ...
  log INFO "完成"
}
main "$@"
```

- 用绝对路径（脚本/命令/日志）；日志带时间与级别；失败时退出非 0，并由监控/告警发现（cron 的邮件常没人看）；
- 同一任务别重叠（`flock`）；加超时（`timeout`）防挂死；清理临时文件；避免在任务里无限重试拖垮系统；
- **任务编排**：简单依赖用 Makefile/`just`；配置/多机批量用 Ansible（`ansible.builtin.cron`/`systemd`）；复杂工作流用专门的调度器（Airflow/Argo Workflows/Temporal 等）；cron 只负责“何时触发”，不要在 crontab 里写复杂流程；
- 集中管理：把 crontab/脚本纳入 Git/配置管理；服务器上成百上千的 crontab 用配置管理下发，禁止手工散落；任务清单（名称/时间/脚本/日志/负责人/告警）定期 review。

## 定时任务安全

- 脚本/配置/日志目录权限收敛：root 所有、`755`/`640`/`700`；**不要让非 root 可写定时脚本或调用路径**（否则可借 root 的 cron 提权）；
- `PATH` 在 crontab/脚本里显式设置且只含可信目录；避免 `.` 和可写目录在 PATH 前面；用绝对路径调用；
- crontab 里**不要写口令/令牌**；用受限环境文件/凭据管理（`600` root 读）；注意 `ps`/日志不可泄露；
- 审计：用户 crontab `crontab -l -u <用户>` 或 `/var/spool/cron/crontabs/*`（Ubuntu）、`/var/spool/cron/*`（RHEL）；系统 `/etc/crontab`、`/etc/cron.d/*`、`/etc/cron.{hourly,daily,weekly,monthly}/`；systemd timer `systemctl list-timers --all`；`atq`；
- 入侵排查里 crontab、systemd timer、`at` 是持久化常用位置：发现异常条目先保留证据再禁用/删除（[安全加固与审计](/linux/security.html)）；
- 关闭不用的 `atd`/`crond` 视需求；限制能使用 cron 的用户（`/etc/cron.allow`/`cron.deny`）；`run-parts` 会忽略带点的文件名，别利用这点藏脚本；
- 定时任务失败/执行结果要有告警；日志保留至少覆盖一个周期；敏感操作（删库/清理/重启）应有人工确认或双人复核/演练。

> 相关：[Bash 脚本基础](/linux/bash-scripting.html)（`set -euo pipefail`、`trap`、`flock`、日志）、[Bash 脚本进阶](/linux/bash-scripting.html)、[systemd 与系统启动](/linux/systemd.html)（timer）、[日志与性能排错](/linux/logs-debug.html)、[时间与时区](/linux/time.html)、[模板与速查](/linux/templates.html)、[安全加固与审计](/linux/security.html)。
