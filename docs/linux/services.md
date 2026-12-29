# 服务专题：Linux 系统侧的统一模型

Nginx、MySQL、Redis、Go 后端、Docker 容器……在 Linux 上跑一个服务，系统侧要管的东西是一样的：**用什么用户跑、文件放哪、监听哪个端口、日志在哪、怎么用 systemd 托管、怎么备份、怎么监控**。这一页把这套通用模型讲清，再给出各服务的系统侧检查清单和站内文档入口。服务自己的配置/语法（Nginx location、MySQL SQL 等）见对应专题。

## 1. 统一模型：每个服务都要回答的 8 个问题

| 问题 | 命令 / 位置 | 说明 |
| --- | --- | --- |
| 程序在哪 | `readlink -f /proc/<pid>/exe`；`command -v`；包文件 | 注意 `/usr/sbin/nginx` 与 `/usr/local/...` 可能并存，以 `/proc/<pid>/exe` 为准 |
| 以谁运行 | `ps -o user,group -p <pid>`；`systemctl show -p User,Group <unit>` | 服务账号应无登录 shell/无密码；不要 root 跑业务 |
| 配置在哪 | `/etc/<服务>/`、`/etc/<服务>.conf`；`nginx -T`、`mysqld --verbose --help` | 确认实际加载的配置；systemd 覆盖可能改参数 |
| 数据在哪 | `/var/lib/<服务>/`、应用自定义目录 | 备份的对象；磁盘满先看这里 |
| 日志在哪 | `journalctl -u <unit>`、`/var/log/<服务>/` | 先看错误日志，再看访问日志；日志会占满磁盘 |
| 监听哪个端口 | `ss -ltnp`、`lsof -i :<端口>` | 监听 `127.0.0.1` 只允许本机访问；`0.0.0.0`/`::` 对外 |
| 怎么管理 | `systemctl status/start/stop/restart/reload <unit>` | 改了配置先 `nginx -t` 等校验，再 reload/restart |
| 怎么判断健康 | `systemctl is-active` + 端口 + HTTP 健康检查 + 日志错误率 | 只有进程在跑不等于服务可用 |

```bash
# 一条命令摸清一个 systemd 服务的“身份”
systemctl status nginx --no-pager -l
systemctl cat nginx | head -60                 # 主 unit + drop-in 的实际内容
systemctl show nginx -p MainPID -p User -p Group -p ExecStart -p EnvironmentFiles
```

**常见服务的默认用户与目录**（以发行版包为准，装完用 `systemctl show`/`ps` 核对）：

| 服务 | 运行用户（Debian/Ubuntu / RHEL） | 配置 | 数据/工作目录 | 日志 | 默认端口 |
| --- | --- | --- | --- | --- | --- |
| Nginx | `www-data` / `nginx` | `/etc/nginx/` | `/var/www/`（站点）、`/var/log/nginx` | `/var/log/nginx/{access,error}.log`；unit 日志进 journal | 80/443 |
| MySQL/MariaDB | `mysql` / `mysql` | `/etc/mysql/` 或 `/etc/my.cnf*` | `/var/lib/mysql/` | `/var/log/mysql/error.log` 或 `/var/log/mariadb/`；journal | 3306 |
| Redis | `redis` / `redis` | `/etc/redis/redis.conf` | `/var/lib/redis/` | `/var/log/redis/redis.log` 或 journal | 6379 |
| Go 后端（示例） | 自建 `app` 用户 | `/etc/myapp/` | `/opt/app/` 或 `/srv/app/` | stdout/stderr → journald，或应用日志文件 | 自定义，如 8080 |
| Docker | `root`（除非 rootless） | `/etc/docker/`、`/etc/systemd/system/docker.service.d/` | `/var/lib/docker/` | `journalctl -u docker`、`docker logs` | 2375/2376（通常不用） |

Nginx 默认用户不必改：worker 以非特权用户运行、master 以 root 绑端口是正常设计；但**站点目录权限**要正确（见 [Linux 权限系统](/linux/permissions.html)）。

## 2. 运行用户与目录权限

- 为服务建专用**系统账号**：`sudo useradd --system --no-create-home --shell /usr/sbin/nologin app`（Debian `adduser --system --no-create-home --shell /usr/sbin/nologin app`）；`id app` 验证；
- 程序目录 root 属主、可读可执行：`/opt/app` 755、二进制 755；配置 `/etc/myapp` 750/640；数据目录属主 `app`（700/750，按需）；
- 环境变量/凭据文件：`/etc/myapp/app.env`，`root:app` 640 或 root 600（systemd 以 root 读 EnvironmentFile 后再降权），**不要放 git、不要出现在 `ps`/命令行**；
- 用 `sudo -u app <命令>` 或 `systemctl` 验证服务账号能不能读配置/写目录；服务起不来先看 `User=`/`Group=`/`WorkingDirectory=`/目录权限/log；
- **不要 `chmod -R 777`**、不要把服务跑成 root 来“省事”；需要绑 1024 以下端口用 `AmbientCapabilities=CAP_NET_BIND_SERVICE` 或前置 Nginx 反代；需要写 `/var/www` 用组/ACL，不要开放整站可写。

## 3. 用 systemd 托管

```ini
# /etc/systemd/system/myapp.service
[Unit]
Description=My Go app
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=app
Group=app
WorkingDirectory=/opt/app
EnvironmentFile=/etc/myapp/app.env
ExecStart=/opt/app/app
Restart=on-failure
RestartSec=3
TimeoutStopSec=20
LimitNOFILE=65535
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=true
PrivateTmp=true
# 应用需要写 /opt/app/data 时再加：
# ReadWritePaths=/opt/app/data
# 绑定 80 且非 root 时：
# AmbientCapabilities=CAP_NET_BIND_SERVICE

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now myapp
systemctl status myapp --no-pager
journalctl -u myapp -f
```

- `Type=simple`（前台进程，最常见）；`oneshot`（一次性）；`notify`（应用 `sd_notify` 就绪，需要代码支持）；不要用 `daemon()` 自守护 + `Type=simple`；
- 应用日志优先写 stdout/stderr，交给 journald（`journalctl -u myapp -o json-pretty`）；日志文件自己轮转，或 `StandardOutput=append:/var/log/myapp.log`（systemd 240+）+ logrotate；
- `EnvironmentFile=` 里写 `KEY=value`（不要 export）；变量在 `systemctl show -p Environment`/`systemctl cat` 可查（不要放密钥）；
- `Restart=on-failure` 只做兜底，**不断重启说明程序有 bug**；配合 `StartLimitBurst`/`StartLimitIntervalSec` 防风暴，查 `systemctl show -p NRestarts`；
- 安全加固（按需）：`ProtectSystem=full`（`/usr`、`/boot`、`/efi` 只读；`strict` 还包括 `/etc`）、`ProtectHome=true`、`PrivateTmp=true`、`ReadWritePaths=` 白名单、`NoNewPrivileges=true`、`DynamicUser=true`（临时用户）；
- `systemctl edit myapp` 的 drop-in 覆盖默认 unit 片段，比直接改包提供的 unit 好（升级不冲突）；
- Go 程序建议编译为静态二进制（`CGO_ENABLED=0`），`ExecStart` 用绝对路径；需要 CGO/动态库时确认 `ldd` 依赖与 `LD_LIBRARY_PATH`。

## 4. 端口规划与 Nginx 反代

| 端口 | 访问范围 | 用途 |
| --- | --- | --- |
| 80/443 | 公网（安全组/防火墙放行） | Nginx/网关对外；HTTPS 在 Nginx 终止 |
| 8080/9000 等 | 仅本机 `127.0.0.1` | Go/Node/Python 应用，由 Nginx 反代 |
| 3306 / 6379 / 27017 | 仅本机或内网 | 数据库/缓存；**不要对公网开放**；云安全组同样限制 |
| 22 | 管理 IP/堡垒机 | 见 [SSH 加固](/ops/security/ssh-hardening.html) |

```nginx
# /etc/nginx/conf.d/app.conf（片段示意）
server {
    listen 80;
    server_name example.com;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

- 后端只监听 `127.0.0.1`，外部只能经 Nginx 访问；**Nginx 所在机器要能访问后端**（同机反代最简单；跨机时注意安全组/内网）；
- WebSocket 需要 `proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";`；
- 上传文件：`client_max_body_size 20m;`（默认 1m，413 时检查）；超时：`proxy_read_timeout`/`proxy_send_timeout`/`proxy_connect_timeout`；
- 常见错误：**502**（后端没起/端口错/后端拒绝连接 → 看 `nginx -T`、`ss -ltnp`、后端日志、SELinux `httpd_can_network_connect`）、**504**（后端处理超时）、**403**（Nginx 读不到文件/无索引，权限见 [权限系统](/linux/permissions.html)）、**413**（上传超限）；
- 改完：`sudo nginx -t` 通过后 `sudo systemctl reload nginx`（不中断连接）；不要用 `kill -9` nginx；`nginx -T` 看完整生效配置（含 include）；
- HTTPS：证书路径、权限（私钥 600 root，Nginx worker 以 root 启动后读入，一般不用给 worker 私钥可读）、续期后 reload；证书/续期见 [安全加固与审计](/linux/security.html)（证书部分）与运维文档。

## 5. Nginx（系统侧）

- 安装与配置：[Nginx（APT 源）](/ops/linux/nginx-apt.html)、[Nginx（源码编译）](/ops/linux/nginx.html)；
- 常用检查：

```bash
nginx -v; nginx -V 2>&1 | tr ' ' '\n' | grep -E 'prefix|conf-path|error-log-path|user'
sudo nginx -t                         # 配置语法检查（必须通过再 reload）
sudo nginx -T | less                  # 实际生效的完整配置（排查“改了没生效”）
systemctl reload nginx
ps -eo pid,ppid,user,args | grep '[n]ginx'
sudo ss -ltnp | grep -E ':80|:443'
tail -n 50 /var/log/nginx/error.log
```

- master 以 root 读配置/绑端口，worker 以 `www-data`/`nginx` 运行；静态文件要求每一级目录可 `x`、文件可 `r`（`namei -l /var/www/site/index.html`）；
- 日志：access/error 位置可能被配置改过，`nginx -T | grep -n 'access_log\|error_log'` 确认；logrotate 配置在 `/etc/logrotate.d/nginx`；
- 不要同时装 apt 版和源码版（端口冲突/服务名冲突）；源码版要自己写 systemd unit（参考 `/usr/lib/systemd/system/nginx.service`）；
- 403/404/502/504 排查顺序：Nginx error.log → 文件路径/权限 → 后端端口/进程 → SELinux/AppArmor → 上游超时。

## 6. MySQL / MariaDB（系统侧）

- 安装、建库建用户、备份：[MySQL 8.4 LTS on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)、[MySQL](/dev/database/mysql.html)；
- 系统侧检查：

```bash
systemctl status mysql --no-pager        # 或 mariadb；RHEL 可能是 mysqld
systemctl show mysql -p MainPID -p User -p Group
ps -o pid,user,group,args -p "$(systemctl show -p MainPID --value mysql)"
sudo ss -ltnp | grep ':3306'
sudo namei -l /var/lib/mysql             # 逐级权限
sudo ls -ld /var/lib/mysql /var/run/mysqld /var/log/mysql
sudo tail -n 100 /var/log/mysql/error.log
```

- 数据目录（如 `/var/lib/mysql`）属 `mysql`、权限 700 左右；**不要 chown 给 root / chmod 777**；配置目录 root 可读；socket 目录（`/var/run/mysqld`）属 `mysql` 或组可写；
- 只监听本机/内网：`bind-address=127.0.0.1`（或内网 IP）；不要通过安全组/防火墙把 3306 暴露公网；应用与数据库不在同机时用内网/专线 + 最小授权账号；
- 数据库账号权限与系统用户权限是两套：系统 `mysql` 用户管文件，MySQL 账号管 SQL 权限；不要混为一谈；
- 备份：`mysqldump --single-transaction`（InnoDB）或 `xtrabackup`；备份账号/凭据放受限文件或环境，不写命令行（`ps` 可见）；恢复演练见 [备份恢复与灾难演练](/linux/backup.html)；
- 启动失败常见：数据目录权限/属主、磁盘满、端口占用、配置文件语法、socket 目录不存在、OOM、InnoDB 损坏（看 error.log，必要时从备份恢复；不要删 `ibdata1`/redo 日志乱试）；
- 升级/修改配置后用 `systemctl restart mysql` 前先备份；`mysqladmin ping`/`mysqladmin status` 做基本健康检查（认证凭据用 `--defaults-extra-file` 而非命令行密码）。

## 7. Redis（系统侧）

- 详细配置：[Redis](/ops/linux/redis.html)；
- 系统侧：

```bash
systemctl status redis-server --no-pager      # RHEL 可能是 redis
ps -o pid,user,args -C redis-server
sudo ss -ltnp | grep ':6379'
sudo grep -nE '^(bind|port|protected-mode|requirepass|dir|dbfilename|appendonly)' /etc/redis/redis.conf
redis-cli ping                                 # 无密码时 PONG；设置了密码/ACL 用 --askpass 或配置
```

- **只监听本机/内网**：`bind 127.0.0.1`（需要内网访问时绑内网 IP，并配防火墙/ACL）；`protected-mode yes`；设置 `requirepass`/ACL（凭据放受限配置/环境，不提交仓库）；Redis 不应直接暴露公网（未授权访问是常见入侵入口）；
- 数据目录属 `redis`、权限 750 左右；RDB/AOF 是持久化，**不是备份**——定期把快照/备份复制到异地；`SAVE`（阻塞）vs `BGSAVE`、`LASTSAVE`；`appendonly yes` 的取舍；
- 内存：`redis-cli info memory`、`maxmemory` + `maxmemory-policy`（`allkeys-lru`/`volatile-lru` 等）；内存超过 limit 会被 OOM 杀，看 `dmesg`；大 key/慢查询 `redis-cli --bigkeys`、`slowlog get`；
- 不要把 Redis 当主存储或唯一数据源；缓存击穿/穿透/雪崩在业务侧处理；容器化部署同样注意端口与持久化卷。

## 8. Go 后端（系统侧）

```bash
# 构建（本机/CI）
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o app ./cmd/app
# 部署
sudo useradd --system --no-create-home --shell /usr/sbin/nologin app
sudo mkdir -p /opt/app /etc/myapp
sudo cp app /opt/app/app && sudo chown -R root:root /opt/app && sudo chmod 755 /opt/app/app
# /etc/myapp/app.env（600 root 或 640 root:app），内容如：
#   APP_ADDR=127.0.0.1:8080
#   APP_ENV=production
```

- systemd unit 见第 3 节；`ExecStart=/opt/app/app`；`EnvironmentFile=/etc/myapp/app.env`；`Restart=on-failure`；`LimitNOFILE`；需要写数据时 `ReadWritePaths=`；
- 应用监听 `127.0.0.1:8080`，Nginx 反代；健康检查 `/healthz`（返回 200 且最好检查依赖）；优雅退出：处理 `SIGTERM` 后停止接收新请求再退出（`http.Server.Shutdown`）；
- 日志写 stdout/stderr → journald（JSON 结构化便于检索）；记录请求 ID/耗时/错误；`GOMAXPROCS`、内存 `GOMEMLIMIT`（Go 1.19+）按容器/主机内存设置，避免 OOM；`pprof` 不要暴露公网；
- 交叉编译到 Linux/aarch64 时注意静态链接/CGO；`ldd app` 确认依赖；二进制版本/提交号写进 `--version` 或日志；
- 部署脚本模板见 [模板与速查](/linux/templates.html)；权限/目录/`/var/www` 部署参考 [Linux 权限系统](/linux/permissions.html) 与 [Vue + Go 同域名部署](/ops/deploy/vue-go.html)。

## 9. Docker 容器（系统侧）

- 安装/使用：[Docker](/tools/docker.html)；Linux 视角（namespace/cgroups、权限、网络、卷）：[容器与虚拟化](/linux/containers.html)；
- 系统侧要点：Docker 守护进程 unit `docker.service`；数据目录 `/var/lib/docker`（磁盘满常见原因）；`docker` 组几乎等于 root（谨慎加人）；默认 bridge 的容器端口发布由 Docker 改 iptables/nft；容器日志默认 json-file 会无限增长（配 `log-driver`/`max-size`/`max-file` 或 logrotate）；
- 容器健康：`docker ps`、`docker inspect`、`docker logs`、`docker stats`；`restart: unless-stopped`/`--restart`；把容器数据放 named volume/bind mount，**不要只存在容器可写层**；备份卷/数据库逻辑备份，见 [备份恢复与灾难演练](/linux/backup.html)；
- 生产可用 Compose/系统 unit 托管；不要用 `docker run` 临时起生产；镜像固定版本 tag（别用 `latest`）；容器内不要特权/不必要地挂 docker.sock；`-p 127.0.0.1:8080:8080` 限制只本机访问。

## 10. 备份与健康检查

**备份：**

| 对象 | 方式 | 注意 |
| --- | --- | --- |
| 配置 | git/配置管理/加密归档 | `/etc/nginx`、`/etc/myapp`、unit/drop-in；记录权限 |
| 应用数据/上传 | `rsync`/快照/对象存储 | 保留权限/ACL；先停写或做一致性快照 |
| MySQL | `mysqldump --single-transaction` / XtraBackup | 备份账号最小权限；定期恢复演练 |
| Redis | RDB/AOF + 异地副本 | 缓存一般可重建，但要看是否存了关键数据 |
| Docker | 命名卷备份/数据库 dump/镜像 tag | 容器可重建，数据卷/数据库不可丢 |
| 系统盘 | 云快照 | 回滚快；不能替代异地数据备份 |

策略（3-2-1、保留周期、加密、恢复演练、监控）见 [备份恢复与灾难演练](/linux/backup.html)。

**健康检查与监控（示例）：**

```bash
# systemd 单元
systemctl is-active --quiet myapp && echo alive
# HTTP
curl -fsS --max-time 3 http://127.0.0.1:8080/healthz >/dev/null && echo ok
# 端口
ss -ltn | grep -q ':8080 ' && echo listening
# Nginx
nginx -t && systemctl is-active --quiet nginx
# 数据库
mysqladmin --defaults-extra-file=/etc/mysql/health.cnf ping
redis-cli --no-auth-warning -h 127.0.0.1 ping
```

- 健康检查要查**关键依赖**（数据库连接、磁盘余量、证书有效期），但别太重/太频繁；探测失败要能触发告警，不是只写日志；
- 监控分层：存活（systemd/端口）→ 资源（CPU/内存/磁盘/连接）→ 业务（HTTP 状态/延迟/错误率）→ 日志（错误关键字/采集）；外部探测/黑盒监控（Prometheus blackbox-exporter、云监控拨测）；
- `systemd` 可配 `WatchdogSec=`（程序配合 `sd_notify`）自动拉起卡死进程；应用内 `/healthz` 与 `metrics` 分开；
- 告警要有人看/能通知（邮件/IM/电话），并配 Runbook（现象/排查/恢复/回滚）；定期演练恢复。

## 11. 服务排错清单（通用）

1. `systemctl status <unit> -l`、`journalctl -u <unit> -b -p err`——进程在不在、退出码、最近错误；
2. `systemctl cat <unit>`、`systemctl show`——实际 ExecStart/User/Environment/覆盖文件；
3. `ss -ltnp`、`sudo lsof -i :<端口>`——监听地址/端口/占用进程；`curl`/`nc` 验证连接；
4. 配置语法检查（`nginx -t`、`sshd -t`、`php -l` 等）→ 再 reload/restart；
5. 文件系统/权限：`namei -l`、`sudo -u <用户>` 实测、日志路径是否可写；SELinux/AppArmor 是否拒绝（`ausearch -m avc -ts recent`、`aa-status`）；
6. 资源：`df -h`/`df -i`、`free -h`、`dmesg` OOM、`ulimit`/`LimitNOFILE`、连接数；
7. 依赖网络/DNS/证书/时间（`timedatectl`、`curl -v`、`openssl s_client`）；
8. 最近变更：升级/配置/证书/代码/磁盘/云安全组；回滚或对比；
9. 环境/路径：`sudo -u app env`、WorkingDirectory、绝对路径、PATH、动态库（`ldd`）；
10. 仍不行：抓包（`tcpdump`）、`strace -f -p`、打开 debug 日志（短时间）、备份现场后升级/重启。

> 相关：[Nginx（APT 源）](/ops/linux/nginx-apt.html)、[MySQL 8.4 on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)、[Redis](/ops/linux/redis.html)、[Docker](/tools/docker.html)、[systemd 与系统启动](/linux/systemd.html)、[Linux 权限系统](/linux/permissions.html)、[日志与性能排错](/linux/logs-debug.html)、[备份恢复与灾难演练](/linux/backup.html)、[服务专题索引](/linux/service-index.html)。