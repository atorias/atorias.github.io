# 服务专题索引（中间件 / 部署 / 工具）

这一页是导航：把站内已有的 Nginx、MySQL、Redis、Go、Docker、部署与安全文档，按「Linux 系统侧」的视角串起来。系统侧的通用模型（运行用户、目录、端口、日志、systemd、备份、监控）见 [服务专题：Linux 系统侧](/linux/services.html)。

## 1. 服务专题总览

| 服务 | 系统侧入口 | 专题文档 | 默认端口 | 运行用户（常见） |
| --- | --- | --- | --- | --- |
| Nginx | [服务专题 §5](/linux/services.html) | [Nginx（APT 源）](/ops/linux/nginx-apt.html)、[Nginx（源码编译）](/ops/linux/nginx.html) | 80/443 | root master + www-data/nginx worker |
| MySQL / MariaDB | [服务专题 §6](/linux/services.html) | [MySQL 8.4 LTS on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)、[MySQL](/dev/database/mysql.html) | 3306 | mysql |
| Redis | [服务专题 §7](/linux/services.html) | [Redis](/ops/linux/redis.html) | 6379 | redis |
| Go 后端 | [服务专题 §8](/linux/services.html) | [Go](/dev/languages/go.html)、[Vue + Go 同域名部署](/ops/deploy/vue-go.html) | 自定义 8080 等 | 自建 app（非 root） |
| Docker | [容器与虚拟化](/linux/containers.html) | [Docker](/tools/docker.html) | 2375/2376（通常不用） | root（或 rootless） |
| 系统服务 | [systemd 与系统启动](/linux/systemd.html) | [systemctl](/ops/linux/systemctl.html) | — | 各自服务账号 |

**读一个服务的顺序**：它怎么启动（systemd unit）→ 用什么用户/哪些目录（权限）→ 监听哪个端口（网络/防火墙）→ 日志在哪（排错）→ 数据怎么备份/恢复（备份页）→ 怎么判断健康（监控/告警）。

## 2. Nginx / MySQL / Redis / Go / Docker 索引

- **Nginx**：静态站点、反代、HTTPS、403/502/504 排查：[Nginx（APT 源）](/ops/linux/nginx-apt.html)；需要模块/自定义路径时 [源码编译](/ops/linux/nginx.html)；权限：[权限系统](/linux/permissions.html) 的 `/var/www` 与 403 实战；防火墙：[UFW/Firewalld](/linux/network-config.html) 与 [FirewallD](/ops/linux/firewalld.html)。
- **MySQL**：安装/建库/建用户/备份脚本：[MySQL 8.4 on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)；[MySQL](/dev/database/mysql.html)；系统侧账号与目录权限：[权限系统](/linux/permissions.html) §8；备份恢复：[备份](/linux/backup.html)；数据目录满/IO：[磁盘清理](/linux/disk-cleanup.html)、[性能](/linux/performance.html)。
- **Redis**：[Redis](/ops/linux/redis.html)；系统侧（bind/protected-mode/密码/数据目录）见 [服务专题 §7](/linux/services.html)；备份/持久化见 [备份](/linux/backup.html)；不要暴露公网。
- **Go 部署**：[Go](/dev/languages/go.html)（交叉编译、工具链）；同域名部署前后端：[Vue + Go 同域名部署](/ops/deploy/vue-go.html)；systemd 托管与日志/端口：[服务专题 §8](/linux/services.html)、[systemd](/linux/systemd.html)、[编译与动态库](/linux/compile.html)。
- **Docker**：[Docker](/tools/docker.html)（安装、镜像、容器、compose）；Linux 原理/权限/网络/卷：[容器与虚拟化](/linux/containers.html)；权限实验：[权限系统](/linux/permissions.html) §13。

## 3. 运维文档索引

| 主题 | 文档 |
| --- | --- |
| 服务管理与日志 | [systemctl](/ops/linux/systemctl.html)、[systemd 与系统启动](/linux/systemd.html)、[journalctl](/linux/logs-debug.html) |
| 网络与防火墙 | [连接 WiFi / NetworkManager](/ops/linux/network.html)、[FirewallD](/ops/linux/firewalld.html)、[网络基础](/linux/network.html)、[网络配置/防火墙/代理](/linux/network-config.html) |
| 软件安装 | [Nginx（APT 源）](/ops/linux/nginx-apt.html)、[Redis](/ops/linux/redis.html)、[软件包管理](/linux/package-management.html) |
| 源码编译 | [Nginx（源码编译）](/ops/linux/nginx.html)、[OpenSSH](/ops/compile/openssh.html)、[OpenSSL](/ops/compile/openssl.html)、[zlib](/ops/compile/zlib.html)、[编译、动态库](/linux/compile.html) |
| 部署 | [Vue + Go 同域名部署](/ops/deploy/vue-go.html)、[Docker](/tools/docker.html) |
| 安全 | [SSH 加固与动态 IP 白名单](/ops/security/ssh-hardening.html)、[auditd 审计](/ops/security/audit.html)、[安全加固与审计](/linux/security.html) |
| 系统信息/巡检 | [sysinfo.sh 采集](/ops/linux/sysinfo.html)、[常用命令速查](/linux/commands.html)、[性能监控](/linux/performance.html) |
| Windows | [Windows](/ops/windows/windows.html)、[NSSM](/ops/windows/nssm.html) |

## 4. 开发语言 / 数据库 / 运维索引

- **语言**：[Go](/dev/languages/go.html)（工具链、交叉编译、pprof 入口）、[汇编](/dev/languages/assembly.html)（底层阅读/性能分析）、[编译与动态库](/linux/compile.html)（gcc/make/gdb）。
- **数据库**：[MySQL 8.4 on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)、[MySQL](/dev/database/mysql.html)、[人大金仓 KingbaseES](/dev/database/kingbase.html)；数据库备份/恢复见 [备份](/linux/backup.html)；数据库服务系统侧见 [服务专题](/linux/services.html)。
- **运维**：[运维概览](/ops/)；Linux 基础全部页面见 [Linux 落地页](/linux/)。

## 5. 工具索引

| 工具 | 文档 | 与 Linux 的关系 |
| --- | --- | --- |
| Docker | [Docker](/tools/docker.html) | 容器、镜像、卷、compose；系统侧见 [容器与虚拟化](/linux/containers.html) |
| Git | [Git](/tools/git.html) | 版本管理；SSH 密钥/多账号见 [SSH](/linux/ssh.html)；dotfiles 见 [开发环境](/linux/dev-env.html) |
| Markdown | [Markdown](/tools/markdown.html) | 写文档；表格/代码块/链接规范 |
| hashcat | [hashcat](/tools/hashcat.html) | 口令恢复/安全测试（授权环境） |
| 命令行工具集 | [开发环境与常用工具](/linux/dev-env.html) | ripgrep/fd/bat/fzf/jq/httpie/tldr 等 |

## 6. 服务通用模式（注册一个新服务时照此走）

| 步骤 | 要做什么 | 检查 |
| --- | --- | --- |
| 1. 运行身份 | 建系统账号（nologin、无密码），不要 root 跑业务 | `id app`、`ps -o user` |
| 2. 目录规划 | 程序 `/opt/app`、配置 `/etc/myapp`、数据 `/var/lib` 或 `/opt/app/data`、日志 | 权限/属主、磁盘余量 |
| 3. 配置/密钥 | 配置版本管理；凭据环境文件 600/640，不入库 | `systemctl cat`、`ls -l` |
| 4. 托管 | systemd unit（`Type=`/`Restart=`/`User=`/`WorkingDirectory=`/`LimitNOFILE=`） | `daemon-reload`、`enable --now` |
| 5. 网络 | 只监听内网/本机；Nginx 反代；防火墙/安全组只开必要端口 | `ss -ltnp`、外部 `curl` |
| 6. 日志 | 输出到 journald 或受控文件；轮转/保留；错误可检索 | `journalctl -u`、`logrotate -d` |
| 7. 备份 | 配置 + 数据 + 数据库逻辑备份；异地；定期恢复演练 | 备份存在且可恢复（别只验证“有文件”） |
| 8. 监控 | 存活/端口/HTTP 健康/资源/错误日志；告警能到人 | 模拟挂掉能收到告警 |
| 9. 发布/回滚 | 版本化二进制/镜像、变更窗口、灰度、回滚步骤 | 回滚一次验证 |
| 10. 安全 | 最小权限、补丁、密钥轮换、SSH 加固、审计 | 基线检查（见 [安全加固](/linux/security.html)） |

具体命令、systemd 模板、Nginx 反代片段、健康检查与排错清单见 [服务专题](/linux/services.html)；Unit/脚本/Cron/Nginx 配置模板见 [模板与速查](/linux/templates.html)；备份策略见 [备份恢复与灾难演练](/linux/backup.html)。

## 7. 推荐阅读路线

1. 先懂 Linux 系统侧：[服务专题](/linux/services.html) → [权限系统](/linux/permissions.html) → [systemd](/linux/systemd.html) → [网络基础](/linux/network.html)/[网络配置](/linux/network-config.html)；
2. 再按你的服务读专题：Nginx → [Nginx（APT 源）](/ops/linux/nginx-apt.html)；数据库 → [MySQL 8.4](/dev/database/mysql-8.4-ubuntu.html)；后端 → [Go](/dev/languages/go.html) + [Vue + Go 部署](/ops/deploy/vue-go.html)；容器 → [Docker](/tools/docker.html) + [容器与虚拟化](/linux/containers.html)；
3. 上线前：按第 6 节逐项过一遍，配好备份/监控/告警/回滚；把服务加进自己的清单，故障时按 [故障案例库](/linux/cases.html) 和 [日志与排错](/linux/logs-debug.html) 的顺序查。

> 相关：[服务专题：Linux 系统侧](/linux/services.html)、[Linux 落地页](/linux/)、[常用命令速查](/linux/commands.html)、[模板与速查](/linux/templates.html)、[运维](/ops/)、[开发](/dev/)、[工具](/tools/)。