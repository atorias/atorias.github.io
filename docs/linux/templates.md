# 模板与速查库

可直接抄改的配置/脚本模板与高频速查：快捷键、权限数字、systemd unit、Bash 脚本、cron、Nginx、MySQL、路径、术语、命令家族。**所有 `<...>` 换成你的值；先 `-t`/`-n`/`--dry-run`/测试环境验证，再上生产**。常用命令基础见 [常用命令速查](/linux/commands.html)，术语详表见 [术语表](/linux/glossary.html)。

## 1. 快捷键速查

**Bash / 行编辑（readline）：**

| 快捷键 | 作用 |
| --- | --- |
| `Ctrl+A` / `Ctrl+E` | 行首 / 行尾 |
| `Ctrl+U` / `Ctrl+K` | 删到行首 / 删到行尾 |
| `Ctrl+W` | 删除前一个词；`Alt+Backspace` 类似 |
| `Ctrl+Y` | 粘贴最近删除的文本 |
| `Ctrl+L` | 清屏（保留当前命令） |
| `Ctrl+R` / `Ctrl+G` | 反向搜索历史 / 取消搜索 |
| `Ctrl+C` / `Ctrl+Z` | 中断当前命令 / 挂起到后台（`fg` 回来） |
| `Ctrl+D` | 结束输入（EOF）/退出 shell |
| `Tab` / `Tab Tab` | 补全 / 列出候选 |
| `Ctrl+X Ctrl+E` | 用编辑器编辑当前命令行 |
| `!!` / `!$` / `!nginx` / `!123` | 上一条命令 / 上一条最后参数 / 最近以 nginx 开头的历史 / 第 123 条 |
| `^old^new` | 把上一条命令中的 old 替换为 new 再执行 |
| `Alt+.`（或 `Esc .`） | 插入上一条命令的最后一个参数 |
| `Ctrl+T` | 交换光标前两个字符（部分配置） |
| `cd -` | 回到上一个目录 |

**less：**

| 按键 | 作用 |
| --- | --- |
| `Space` / `b` | 下一页 / 上一页 |
| `j`/`k` 或 `↑`/`↓` | 一行 |
| `g` / `G` | 文件头 / 文件尾 |
| `/pattern` / `?pattern` | 向下 / 向上搜索 |
| `n` / `N` | 下一个 / 上一个匹配 |
| `F` | 进入 `tail -f` 模式（`Ctrl+C` 退出） |
| `-S`（进 less 前） | 不折行长行；`-R` 显示颜色 |
| `&pattern` | 只显示匹配行（`&` 回车恢复） |
| `q` | 退出 |

**Vim（完整见 [Vim / Nano](/linux/vim.html)）：**

| 按键 | 作用 |
| --- | --- |
| `i`/`a`/`o`/`O`、`Esc` | 插入（光标前/后/下方/上方）、回普通模式 |
| `h j k l`、`w/b/e`、`0/^/$`、`gg/G`、`:42` | 移动 |
| `x`/`dd`/`dw`/`d$`、`yy`/`2yy`、`p`/`P` | 删除、复制、粘贴 |
| `ciw`/`ci"`/`ci(`、`cc` | 改词/引号内/括号内、改整行 |
| `/` `?`、`n` `N` | 查找、下一个/上一个 |
| `:%s/old/new/g`、`:%s/old/new/gc` | 全文替换/带确认 |
| `:w` `:wq` `:q` `:q!` `:x`、`ZZ` | 保存/退出/保存退出 |
| `u` / `Ctrl+R` / `.` | 撤销 / 重做 / 重复上次修改 |
| `Ctrl+v` / `v` / `V` | 块/字符/行可视模式；`Shift+i`/`Shift+a` 对选中行插入/追加 |
| `:set paste` | 粘贴时关闭自动缩进（有时用 `-` 寄存器 `"+p`） |

**tmux（默认前缀 `Ctrl+b`）：**

| 按键 | 作用 |
| --- | --- |
| `Ctrl+b d` / `tmux attach -t name` | 分离 / 重连 |
| `Ctrl+b c` / `n` / `p` / `0-9` | 新窗口 / 下 / 上 / 指定窗口 |
| `Ctrl+b ,` / `&` | 重命名窗口 / 关闭窗口 |
| `Ctrl+b %` / `"` | 左右分屏 / 上下分屏 |
| `Ctrl+b 方向键` / `o` / `z` | 切 pane / 循环 / 最大化切换 |
| `Ctrl+b x` / `[` / `]` | 关 pane / 复制模式 / 粘贴（按配置） |
| `Ctrl+b ?` / `t` / `w` | 帮助 / 时钟 / 窗口列表 |

**top（交互）：** `P` CPU 排序、`M` 内存排序、`T` 运行时间排序、`1` 每核、`c` 命令行、`H` 线程、`k` 杀进程、`r` renice、`q` 退出；`top -b -n 1` 批处理。**htop：** `F3` 搜索、`F4` 过滤、`F5` 树状、`F6` 排序、`F9` kill、`F10` 退出。

## 2. 权限数字 / 符号 / 文件类型速查

**rwx 对文件/目录：**

| 位 | 文件 | 目录 |
| --- | --- | --- |
| `r` (4) | 读内容 | 列出目录项（`ls`） |
| `w` (2) | 写/改内容 | 创建/删除/重命名条目（还需目录 `x`） |
| `x` (1) | 执行 | 进入/作为路径中间目录（路径每级都要） |
| `s` (SUID/SGID) | 执行时以属主/属组身份运行 | 目录 SGID：新文件继承目录属组 |
| `t` (sticky) | 无（历史含义） | 只能删自己的文件（或目录/文件属主/root，如 `/tmp`） |

**八进制速查：**

| 数字 | 符号 | 常见用途 |
| --- | --- | --- |
| `644` | `rw-r--r--` | 普通文件、配置（不含密钥） |
| `600` | `rw-------` | 私钥、凭据、`.env`、备份 |
| `640` | `rw-r-----` | 属主可写、组只读的配置/日志（如 `root:app`） |
| `700` | `rwx------` | 私有目录/脚本/`.ssh` |
| `750` | `rwxr-x---` | 属主管理、组可读进入的目录 |
| `755` | `rwxr-xr-x` | 可执行文件、普通目录、站点目录 |
| `775` | `rwxrwxr-x` | 组可写目录（配合组/ACL，谨慎） |
| `777` | `rwxrwxrwx` | 不要用于生产文件/目录 |
| `4755` | `rwsr-xr-x` | setuid 程序（少自造；风险高） |
| `2770` | `rwxrws---` | setgid 组共享目录（组内可写） |
| `2775` | `rwxrwsr-x` | setgid 共享目录 |
| `1777` | `rwxrwxrwt` | sticky 公共可写目录（`/tmp`） |

```bash
chmod u+x script.sh              # 属主加执行
chmod g=rX,o=rX dir              # 组/其它：目录和可执行文件有 x，普通文件无 x（大写 X）
chmod 640 /etc/myapp/app.env
chmod -R u=rwX,go=rX /var/www/site   # 递归设置目录 755/文件 644（注意已有可执行文件）
chmod u+s /path/prog; chmod u-s /path/prog   # setuid（慎用）
chown root:app /etc/myapp/app.env; chgrp app /data/app
umask; umask -S                   # 当前掩码/符号形式
stat -c '%a %A %U:%G %n' file     # 八进制/符号/属主:属组
namei -l /var/www/site/index.html # 逐级路径权限
```

**`ls -l` 第一位文件类型：** `-` 普通文件、`d` 目录、`l` 符号链接、`c` 字符设备、`b` 块设备、`p` FIFO（命名管道）、`s` socket。特殊位显示在 `x` 位置：`s`（setuid/setgid 且可执行）、`S`（有 set 位但不可执行）、`t`/`T`（sticky 且/不且可执行）。

## 3. systemd unit 模板库

**常驻服务（Go 二进制示例）：**

```ini
# /etc/systemd/system/myapp.service
[Unit]
Description=My Go app
Documentation=https://example.com/docs
After=network-online.target
Wants=network-online.target
# RequiresMountsFor=/opt/app/data

[Service]
Type=simple
User=app
Group=app
WorkingDirectory=/opt/app
EnvironmentFile=/etc/myapp/app.env
ExecStart=/opt/app/app
ExecReload=/bin/kill -HUP $MAINPID
Restart=on-failure
RestartSec=3
TimeoutStopSec=20
LimitNOFILE=65535
# 资源限制（按需）
# CPUQuota=50%
# MemoryMax=512M
# TasksMax=200
# 安全加固（按需；应用需要写目录时加 ReadWritePaths）
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=true
PrivateTmp=true
ProtectKernelTunables=true
ProtectControlGroups=true
# ReadWritePaths=/opt/app/data
# AmbientCapabilities=CAP_NET_BIND_SERVICE   # 非 root 绑 80/443

[Install]
WantedBy=multi-user.target
```

**一次性任务 + timer（备份示例）：**

```ini
# /etc/systemd/system/mybackup.service
[Unit]
Description=Backup myapp
After=local-fs.target
[Service]
Type=oneshot
User=root
ExecStart=/usr/local/bin/backup-job.sh
Nice=10
IOSchedulingClass=best-effort
IOSchedulingPriority=7
```

```ini
# /etc/systemd/system/mybackup.timer
[Unit]
Description=Run mybackup daily
[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true
RandomizedDelaySec=600
AccuracySec=1min
Unit=mybackup.service
[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now mybackup.timer
systemctl list-timers --all --no-pager | grep mybackup
systemd-analyze calendar '*-*-* 02:30:00'
journalctl -u mybackup.service -n 50 --no-pager
```

**socket 激活（服务需支持从 fd 3/`$LISTEN_FDS` 接收连接）：**

```ini
# myapp.socket
[Unit]
Description=myapp socket
[Socket]
ListenStream=/run/myapp.sock
# ListenStream=127.0.0.1:9000
Accept=no
[Install]
WantedBy=sockets.target
```

**path 触发：**

```ini
# process-incoming.path
[Unit]
Description=Watch incoming
[Path]
PathChanged=/srv/app/incoming
Unit=process-incoming.service
[Install]
WantedBy=paths.target
```

**mount / automount（特殊场景；普通磁盘优先 fstab）：**

```ini
# data.automount
[Unit]
Description=Automount /data
[Automount]
Where=/data
TimeoutIdleSec=600
[Install]
WantedBy=multi-user.target
```

**OnCalendar 速查：**

| 表达式 | 含义 |
| --- | --- |
| `*-*-* 02:30:00` | 每天 02:30 |
| `Mon..Fri *-*-* 09:00:00` | 工作日 09:00 |
| `*-*-01 04:00:00` | 每月 1 日 04:00 |
| `Sun *-*-* 03:00:00` | 每周日 03:00 |
| `*:0/15` | 每小时 0/15/30/45 分（写法按 systemd 版本，建议 `systemd-analyze calendar` 验证） |
| `hourly` / `daily` / `weekly` / `monthly` | 简写 |

- 改完 unit `sudo systemctl daemon-reload`；`systemctl enable --now`；`systemctl cat <unit>` 看实际合并结果；`systemctl edit <unit>` 生成 drop-in 覆盖而不改包文件；
- `Restart=` 与 `StartLimit*` 配合，避免重启风暴；`Type=oneshot` 不需要 `Restart=`；应用自己守护（fork）才用 `Type=forking`；
- `ProtectSystem=full` 使 `/usr`、`/boot`、`/efi` 只读（`strict` 还包括 `/etc`）；应用要写这些目录或 `/home` 时调整 `ReadWritePaths=`/`ProtectHome=`；容器/低权限测试后再上生产。

## 4. Bash 脚本模板库

**通用任务模板（日志、锁、清理、退出码）：**

```bash
#!/usr/bin/env bash
# /usr/local/bin/myjob.sh
set -euo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export LC_ALL=C

readonly PROG=${0##*/}
readonly LOG=${LOG:-/var/log/myjob.log}
readonly LOCK=${LOCK:-/var/lock/myjob.lock}
mkdir -p "$(dirname "$LOG")"

log() { printf '%s [%s] %s\n' "$(date '+%F %T')" "$1" "${*:2}" >>"$LOG" 2>&1; }
die() { log ERROR "$@"; exit 1; }

# 单实例：拿不到锁直接退出（别重叠跑）
exec 9>"$LOCK"
flock -n 9 || { log WARN "another instance is running"; exit 0; }

usage() { echo "用法: $PROG [-n] [-h]" >&2; }

main() {
  local dry_run=0
  # 简单参数：复杂选项用 getopts（见 Bash 脚本页面）
  while (($#)); do
    case "$1" in
      -n) dry_run=1 ;;
      -h|--help) usage; exit 0 ;;
      *) usage; exit 2 ;;
    esac
    shift
  done

  local tmp
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"' EXIT

  log INFO "start (dry_run=$dry_run)"
  # 核心逻辑；用绝对路径/引号；预期可能失败的命令显式处理
  # if ! some_command; then log ERROR "some_command failed"; exit 1; fi
  log INFO "done"
}
main "$@"
```

**健康检查 + 重启（带防抖/告警；生产优先监控告警，cron 重启只作兜底）：**

```bash
#!/usr/bin/env bash
set -euo pipefail
readonly URL="http://127.0.0.1:8080/healthz"
readonly SERVICE="myapp"

if curl -fsS --max-time 3 "$URL" >/dev/null; then
  exit 0
fi
# 连续失败 3 次才重启，避免抖动
readonly STATE=/run/myapp-health.fail
fails=$(cat "$STATE" 2>/dev/null || echo 0)
fails=$((fails + 1))
echo "$fails" >"$STATE"
if (( fails >= 3 )); then
  logger -t myapp-health "health check failed $fails times, restarting $SERVICE"
  systemctl restart "$SERVICE"
  echo 0 >"$STATE"
fi
exit 1
```

- 这两个是**结构模板**：真实使用要加错误处理/告警/超时/资源限制；不要在脚本里硬编码密码/token（用 600 的 EnvironmentFile/凭据文件，systemd 的 `EnvironmentFile=`）；
- `set -e` 的例外：`if grep -q`、`cmd || true`、`cmd || rc=$?`；管道用 `pipefail`；`read` 到 EOF 返回 1 在 while 条件里不触发；
- `flock` 锁文件要放所有实例都可见且可写的位置（同一文件系统）；`/tmp` 或 `/var/lock` 均可，容器/多机注意作用域；
- 脚本/密钥/日志权限：root 所有、脚本不可被非 root 写；`shellcheck -S warning`、`bash -n`；测试环境跑一遍成功/失败/中断路径；
- 更多模式（getopts、数组、并发、bats、CI）见 [Bash 脚本基础](/linux/bash-scripting.html)，完整备份脚本见 [备份恢复](/linux/backup.html)。

## 5. cron 模板库

```text
# crontab -e（用户级，5 列 + 命令）；不要忘记 PATH 与输出重定向
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
MAILTO=""

# 每天 02:30 备份（脚本内有锁/日志）
30 2 * * * /usr/local/bin/backup-job.sh >> /var/log/backup-job.log 2>&1
# 每天 03:10 清理 7 天前日志（先确认路径/预览）
10 3 * * * find /var/log/myapp -type f -name '*.log' -mtime +7 -print0 | xargs -0 -r gzip >> /var/log/cleanup.log 2>&1
# 每 5 分钟健康检查（curl -f 成功退出 0；失败由脚本处理/告警）
*/5 * * * * /usr/local/bin/healthcheck.sh >> /var/log/healthcheck.log 2>&1
# 每天 03:40 证书续期检查（certbot 自带 timer 时无需重复）
40 3 * * * certbot renew --quiet --deploy-hook 'systemctl reload nginx' >> /var/log/certbot.log 2>&1
# 每周日 04:30 清理 /tmp 3 天前文件（确认不删正在用文件）
30 4 * * 0 find /tmp -xdev -type f -mtime +3 -delete >> /var/log/tmp-clean.log 2>&1
```

- 命令里有 `%` 要写成 `\%`（如 `date +\%F`），或全部放进脚本；`/etc/cron.d/` 需要**用户列**，文件名不带 `.`；
- 不要把 `find ... -delete` 直接上生产：先 `-print` 人工确认；用 `-xdev` 不跨文件系统；`-print0 | xargs -0` 处理空格/特殊字符；
- 系统级 `/etc/cron.d/myjob`（`root root 644`）：

```text
# /etc/cron.d/myjob  — 分 时 日 月 周 用户 命令
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
30 2 * * * root /usr/local/bin/backup-job.sh >> /var/log/backup-job.log 2>&1
```

- 更推荐 systemd timer（`Persistent=true`、依赖、日志、资源限制、`RandomizedDelaySec`）：模板见第 3 节；`systemctl list-timers --all`；`systemd-analyze calendar`；
- 测试：`env -i HOME=/root PATH=/usr/bin:/bin SHELL=/bin/sh /bin/sh -c '<命令>'` 模拟最小环境；看 `journalctl -u cron`（RHEL `crond`）、`/var/log/cron`、`grep CRON /var/log/syslog`；
- 定时脚本/日志不要世界可写；口令不放 crontab；`flock` 防重叠；失败告警（[cron 页面](/linux/cron.html)）。

## 6. Nginx 配置模板

> 放到 `/etc/nginx/conf.d/` 或 `sites-enabled/`（按发行版）；`nginx -t` 通过后 `systemctl reload nginx`；不同发行版 `include`/默认 server 不同。示例域名用 `example.com`，按实际替换。

**静态站点 + SPA + 隐藏文件拒绝：**

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name example.com www.example.com;

    root /var/www/example;
    index index.html;

    # SPA 路由回退（如果不是 SPA，改成 try_files $uri $uri/ =404;）
    location / {
        try_files $uri $uri/ /index.html;
    }

    # 禁止访问隐藏文件（保留 ACME 校验目录）
    location ~ /\.(?!well-known) {
        deny all;
    }

    # 静态资源缓存
    location ~* \.(?:css|js|jpg|jpeg|png|gif|ico|svg|woff2?)$ {
        expires 7d;
        access_log off;
        add_header Cache-Control "public";
    }

    client_max_body_size 20m;
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml image/svg+xml;
    server_tokens off;
}
```

**反向代理（HTTP + WebSocket + 超时/上传）：**

```nginx
upstream myapp_backend {
    server 127.0.0.1:8080;
}

server {
    listen 80;
    server_name app.example.com;

    client_max_body_size 20m;
    location / {
        proxy_pass http://myapp_backend;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 5s;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
        # WebSocket（只需要时保留）
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
    }
    # 健康检查不写访问日志
    location = /healthz {
        proxy_pass http://myapp_backend/healthz;
        access_log off;
    }
}
```

`$connection_upgrade` 需要在 `http` 上下文定义：

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}
```

**HTTPS（证书路径按实际；Let's Encrypt 证书在 `/etc/letsencrypt/live/<域名>/`）：**

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;                       # 旧版本用 listen 443 ssl http2;
    server_name example.com;

    ssl_certificate     /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    root /var/www/example;
    index index.html;
    location / { try_files $uri $uri/ /index.html; }
    location ~ /\.(?!well-known) { deny all; }

    access_log /var/log/nginx/example.access.log;
    error_log  /var/log/nginx/example.error.log warn;
}
```

- 证书私钥权限 600；**先确保 `nginx -t` 通过再 reload**；`return 301` 与 `try_files` 不要互相冲突；HSTS 确认 HTTPS 稳定后再开长期值；
- `proxy_pass` 结尾带 `/` 会去掉 location 前缀，注意路径拼接；`upstream` 多后端可做负载均衡（`least_conn`/`ip_hash`）；`keepalive` 需要 `proxy_http_version 1.1` + `Connection ""`（本例用 `$connection_upgrade` 会有 `upgrade`/`close`，普通请求应设空；可拆两个 location）；
- 403：`namei -l`、worker 用户、`index`；502：直连后端、`ss -ltnp`、后端日志；413：`client_max_body_size`；504：后端超时/慢；SELinux：`restorecon`/`httpd_can_network_connect`。

## 7. MySQL 配置 / 备份模板

```ini
# /etc/mysql/mysql.conf.d/99-custom.cnf（Ubuntu）或 /etc/my.cnf.d/99-custom.cnf（RHEL）
# 先确认发行版 include 了该目录/文件！数值按机器内存/业务调整，别盲目复制
[mysqld]
bind-address = 127.0.0.1
port = 3306
character-set-server = utf8mb4
collation-server = utf8mb4_0900_ai_ci

# 慢查询/日志（按需）
slow_query_log = 1
slow_query_log_file = /var/log/mysql/slow.log
long_query_time = 1

# 二进制日志/PITR（按需；文件名/过期时间按版本与磁盘规划）
# log_bin = mysql-bin
# binlog_expire_logs_seconds = 604800

# 内存/连接（示例值，需结合内存与业务）
# innodb_buffer_pool_size = 2G
# max_connections = 200
# innodb_log_file_size = 256M

# 只读/主从等按需；不要与本机已有的行重复，后出现的同名参数会覆盖
```

```bash
# 备份脚本模板（放到 /usr/local/bin/backup-mysql.sh；凭据文件 600）
#!/usr/bin/env bash
set -euo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
readonly DIR=/backup/mysql
readonly CNF=/etc/mysql/backup.cnf      # [client] user=... 以及各自凭据项；chmod 600
readonly STAMP=$(date +%F_%H%M%S)
mkdir -p "$DIR"
exec 9>/var/lock/backup-mysql.lock
flock -n 9 || exit 0

mysqldump --defaults-extra-file="$CNF" --single-transaction --routines --triggers --events \
  --all-databases | gzip -9 >"$DIR/mysql-$STAMP.sql.gz"
gzip -t "$DIR/mysql-$STAMP.sql.gz"
find "$DIR" -maxdepth 1 -type f -name 'mysql-*.sql.gz' -mtime +14 -delete
logger -t backup-mysql "backup ok: $DIR/mysql-$STAMP.sql.gz"
```

```bash
# 恢复到测试实例/指定目标（不要直接对生产库“试恢复”）
gunzip -c /backup/mysql/mysql-<时间戳>.sql.gz | mysql --defaults-extra-file=/etc/mysql/restore.cnf
# 或指定库：... | mysql --defaults-extra-file=... <目标库>
# 检查
mysql --defaults-extra-file=/etc/mysql/restore.cnf -e 'SHOW DATABASES;'
mysqladmin --defaults-extra-file=/etc/mysql/health.cnf ping
```

- 先确认 `mysqldump` 的配置实际被读取（`mysqld --verbose --help | grep -A2 'Default options'`）；`99-custom.cnf` 不被 include 等于没改；
- MySQL 账号权限与系统目录权限分开：`mysql` 系统用户、数据目录 700、应用账号最小权限（[MySQL 文档](/dev/database/mysql-8.4-ubuntu.html)、[权限系统](/linux/permissions.html)）；
- 备份恢复/PITR/演练：见 [备份恢复与灾难演练](/linux/backup.html)；不要把密码写在命令行/脚本里；备份文件 600、异地/加密/监控；
- RHEL 上 MySQL/MariaDB 包名/配置文件/服务名（`mysqld`/`mariadb`）不同，改前看 `systemctl cat` 和 `/etc/my.cnf` 的 include。

## 8. 常见路径速查

| 用途 | 路径 |
| --- | --- |
| 系统配置 | `/etc/<服务>/`、`/etc/<服务>.conf`、`/etc/default/<服务>`、`/etc/sysconfig/<服务>` |
| systemd unit | `/usr/lib/systemd/system/`（包提供）、`/etc/systemd/system/`（管理员/drop-in）、用户 `~/.config/systemd/user/` |
| 临时运行时 | `/run/<服务>/`、`/run/user/<uid>/`；`/var/run` 在多数系统是指向 `/run` 的软链 |
| 日志 | `/var/log/`（`syslog`/`messages`、`auth.log`/`secure`、`nginx/`、`mysql/`、`journal/`）；`journalctl` 入口 |
| 服务数据 | `/var/lib/<服务>/`（mysql、redis、docker、apt 等） |
| 缓存 | `/var/cache/`（apt、dnf、字体等） |
| 站点/应用 | `/var/www/`、`/srv/<app>/`、`/opt/<app>/`（自建程序常见）、`/usr/local/`（源码安装默认前缀） |
| 可执行文件 | `/usr/bin/`、`/usr/sbin/`（系统/包）、`/usr/local/bin/`、`/usr/local/sbin/`（本地/源码）、`/opt/<app>/bin/` |
| 库/头文件 | `/usr/lib/`、`/usr/lib64/`、`/lib/`、`/usr/local/lib/`、`/usr/include/` |
| 用户数据 | `/home/<你>/`、`/root/`（仅 root） |
| 临时目录 | `/tmp/`（可清、常 1777）、`/var/tmp/`（保留更久）、`/dev/shm/`（内存） |
| 备份 | `/var/backups/`（发行版默认）、`/backup/`（自定）；备份脚本/凭据另放受限目录 |
| 锁文件 | `/var/lock/`（常指向 `/run/lock`）；程序自己的锁在 `/run/<服务>/` |
| 内核/启动 | `/boot/`（vmlinuz/initramfs/GRUB）、`/lib/modules/<内核>/`、`/etc/default/grub`、`/etc/modprobe.d/` |
| 挂载配置 | `/etc/fstab`、`/etc/crypttab`；当前挂载 `/proc/mounts`、`findmnt` |
| 网络配置 | `/etc/netplan/`（Ubuntu）、`/etc/NetworkManager/system-connections/`、`/etc/sysconfig/network-scripts/`（旧 RHEL）、`/etc/network/interfaces`（旧 Debian）、`/etc/hosts`、`/etc/resolv.conf` |
| 防火墙 | `/etc/ufw/`、`/etc/firewalld/`、`/etc/nftables.conf`、`/etc/sysconfig/iptables`（旧） |
| 用户/认证 | `/etc/passwd`、`/etc/shadow`、`/etc/group`、`/etc/gshadow`、`/etc/sudoers`、`/etc/sudoers.d/`、`/etc/pam.d/`、`~/.ssh/` |
| 定时任务 | `/etc/crontab`、`/etc/cron.d/`、`/etc/cron.{hourly,daily,weekly,monthly}/`、`/var/spool/cron/`、`/var/spool/anacron/` |
| 服务配置示例 | `/etc/nginx/`、`/etc/mysql/`、`/etc/redis/`、`/etc/ssh/`、`/etc/docker/`、`/etc/apt/`、`/etc/yum.repos.d/` |
| 包管理状态 | `/var/lib/dpkg/`、`/var/lib/apt/lists/`、`/var/lib/rpm/`、`/var/cache/dnf/` |
| Docker | `/etc/docker/daemon.json`、`/var/lib/docker/`（镜像/容器/卷）、`/var/run/docker.sock` |
| 源码/编译 | `/usr/src/`、`/usr/local/src/`（习惯）；构建目录放项目内 `build/`（不入 Git） |

- 找实际路径：`nginx -V`、`mysqld --verbose --help | grep -A2 'Default options'`、`systemctl show -p FragmentPath -p ExecStart <unit>`、`dpkg -L <包>`/`rpm -ql <包>`、`/proc/<pid>/cwd|exe|cmdline`；
- 不要假设所有服务路径都相同：发行版/安装方式（apt vs 源码 vs 容器）差异很大，以 `systemctl cat` 与进程为准。

## 9. 术语速查（易混淆的 12 组）

完整中英对照见 [术语表](/linux/glossary.html)。这里只列最容易混的：

| 对比 | 区别 |
| --- | --- |
| **进程 vs 线程** | 资源分配/隔离单位 vs 调度单位；线程共享地址空间 |
| **inode vs dentry** | inode 存元数据/数据块指针；dentry 是文件名→inode 的映射 |
| **硬链接 vs 软链接** | 共享 inode vs 独立文件存路径；跨文件系统/目录/悬空不同 |
| **mtime / ctime / atime** | 内容修改时间 / inode 变更时间（权限/属主/内容） / 访问时间；`find -mtime` 用 mtime |
| **SIGTERM vs SIGKILL** | 可捕获清理的请求终止 vs 不可捕获的强杀 |
| **守护进程 vs 普通进程** | 脱离终端后台常驻 vs 前台/普通进程；现代服务由 systemd 前台托管 |
| **cgroup vs namespace** | 限制/统计资源 vs 隔离可见性（PID/net/mount/user 等） |
| **镜像 vs 容器** | 只读模板/分层文件系统 vs 镜像 + 运行时可写层/进程/配置 |
| **卷 vs 绑定挂载** | Docker 管理的持久化存储 vs 直接映射宿主路径（uid/gid 由宿主决定） |
| **快照 vs 备份** | 同存储/账号的时间点副本（回滚快） vs 独立/异地副本（防误删/勒索/灾难） |
| **RPO vs RTO** | 能丢多少数据 vs 多久恢复服务 |
| **load vs CPU 使用率** | 可运行+不可中断任务平均数 vs CPU 实际忙闲；IO 等待会抬高 load |

## 10. 核心命令家族索引

| 家族/包（Debian / RHEL） | 代表命令 | 用途 |
| --- | --- | --- |
| coreutils / coreutils | `ls cp mv rm mkdir ln cat cut sort uniq wc tr chmod chown stat df du sha256sum split` | 文件/文本/权限/校验基础 |
| util-linux / util-linux | `mount umount lsblk blkid findmnt fdisk fsck flock unshare nsenter getopt` | 磁盘/挂载/命名空间/锁/参数解析；`logger` 也可能来自这里 |
| procps / procps-ng | `ps top free pgrep pkill vmstat pmap`（`pidstat`/`iostat`/`mpstat`/`sar` 在 sysstat） | 进程/内存/统计 |
| iproute2 / iproute | `ip ss tc bridge` | 网络配置/连接/流量控制 |
| iputils / iputils | `ping`、`tracepath` | 连通性（`traceroute` 另包） |
| findutils / findutils | `find xargs` | 查找/批量执行 |
| grep / grep | `grep egrep fgrep`（`egrep/fgrep` 已弃用，用 `grep -E/-F`） | 内容检索 |
| sed / sed | `sed` | 行编辑 |
| gawk / gawk | `awk gawk`（Debian 默认可能是 mawk） | 字段/报表/计算 |
| tar / tar、gzip、xz-utils、zstd、zip/unzip | `tar gzip xz zstd zip unzip` | 归档/压缩 |
| curl / curl、wget | `curl wget` | HTTP 下载/调试 |
| bind9-dnsutils / bind-utils | `dig nslookup` | DNS 查询 |
| netcat / nmap-ncat | `nc` | TCP/UDP 测试（不同实现选项略有差异） |
| tcpdump / tcpdump、mtr、traceroute | `tcpdump mtr traceroute` | 抓包/链路诊断 |
| openssh / openssh | `ssh scp sftp ssh-keygen ssh-agent` | 远程登录/传输（服务端 `sshd`/`sshd_keygen`） |
| rsync / rsync | `rsync` | 同步/备份 |
| systemd / systemd | `systemctl journalctl systemd-analyze systemd-run coredumpctl` | 服务/日志/资源/调试 |
| sysstat / sysstat | `sar iostat mpstat pidstat` | 性能历史/采样 |
| dpkg+apt / rpm+dnf | `dpkg apt` / `rpm dnf yum` | 包管理 |
| lsof / lsof | `lsof` | 打开文件/端口/进程 |
| strace / strace、ltrace | `strace ltrace` | 系统调用/库调用跟踪 |
| gdb / gdb、binutils | `gdb nm objdump readelf strings` | 调试/二进制分析 |
| docker/Podman | `docker podman` | 容器 |
| cron / cronie、at | `crontab at atq atrm` | 定时任务 |
| logrotate / logrotate | `logrotate` | 日志轮转 |
| rsyslog / rsyslog | `rsyslogd logger` | 日志收集/转发 |
| audit / audit | `auditctl ausearch aureport` | 审计 |
| openssl / openssl | `openssl` | 证书/密钥/TLS 调试 |

```bash
command -v <命令>; type -a <命令>
dpkg -S /usr/bin/rsync      # Debian：文件属于哪个包
rpm -qf /usr/bin/rsync      # RHEL
dpkg -L rsync | head        # 包装了哪些文件
rpm -ql rsync | head
man -k <关键词>              # 按手册描述找命令（apropos）
man 5 fstab; man 8 mount; man 7 signal   # 章节：1 用户命令、5 配置格式、7 概念、8 系统管理
```

> 相关：[常用命令速查](/linux/commands.html)、[术语表](/linux/glossary.html)、[Linux 落地页](/linux/)、[Bash 脚本基础](/linux/bash-scripting.html)、[systemd 与系统启动](/linux/systemd.html)、[定时任务](/linux/cron.html)、[服务专题](/linux/services.html)、[备份恢复与灾难演练](/linux/backup.html)、[Shell 与命令行基础](/linux/shell.html)、[Vim / Nano](/linux/vim.html)。