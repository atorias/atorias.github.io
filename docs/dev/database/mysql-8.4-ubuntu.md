# Ubuntu 24.04 安装 MySQL 8.4 LTS

在 **腾讯云轻量 1C1G / Ubuntu 24.04** 上从零安装 MySQL 8.4 LTS 的完整过程，包含踩过的坑、参数取舍和备份方案。

> 本文实测环境：Ubuntu 24.04（noble）、x86_64、961Mi 内存、MySQL **8.4.13.1-1ubuntu24.04**。
> 装完的最终状态：仅监听 `127.0.0.1`、root 只能本机登录、无 binlog、每日自动全量备份、被 OOM 杀掉后由 systemd 自动拉起。

## 0. 前置检查

```bash
lsb_release -a          # 期望 noble
uname -m                # 期望 x86_64
free -h                 # 1G 机器要格外注意内存参数
df -h /
dpkg -l | grep -E 'mysql|mariadb'
ss -ltnp | grep -E '3306|33060'
```

几个前提：

- **官方 APT 仓库只有 amd64 / i386**，ARM（`aarch64`）机器加不了这个源，要走通用二进制包或 Docker。
- Ubuntu 24.04 自带的是 `mysql-server-8.0`，和 Oracle 的 `mysql-community-server` 是互斥包。**全新机器**要先清掉（见第 1 节）；**已有数据**则走「dump → 装 8.4 → 导入」或 in-place 升级，别直接 purge。
- 3306 被占用时先查清是谁：`ss -ltnp | grep 3306`。

## 1. 清理 Ubuntu 自带的 MySQL 8.0（仅全新安装）

**有数据先备份**，purge 会连 `/var/lib/mysql` 一起删。

```bash
sudo systemctl stop mysql 2>/dev/null
sudo systemctl disable mysql 2>/dev/null
sudo apt-get purge -y 'mysql-*' 'mariadb-*'
sudo apt-get autoremove -y
sudo rm -rf /var/lib/mysql /etc/mysql /var/log/mysql
```

## 2. 添加 MySQL 官方 APT 仓库

### 2.1 导入 GPG 公钥（这里有个必踩的坑）

MySQL 的签名密钥 `B7B3B788A8D3785C`（MySQL Release Engineering）**已经换过版本**：

| 密钥文件 | 状态 |
| --- | --- |
| `RPM-GPG-KEY-mysql-2023` | 已过期，导入它 `apt-get update` 会报 `EXPKEYSIG` |
| `RPM-GPG-KEY-mysql-2025` | 当前有效（2026-01 更新，有效期延到 2029 左右） |

所以**不要照着老教程下 2023 版**：

```bash
sudo apt-get update
sudo apt-get install -y curl gnupg ca-certificates

sudo install -d -m 0755 /etc/apt/keyrings
sudo rm -f /etc/apt/keyrings/mysql.gpg
sudo curl -fsSL https://repo.mysql.com/RPM-GPG-KEY-mysql-2025 \
  | sudo gpg --dearmor -o /etc/apt/keyrings/mysql.gpg
sudo chmod 644 /etc/apt/keyrings/mysql.gpg

# 关键校验：expires 必须是未来日期
gpg --show-keys /etc/apt/keyrings/mysql.gpg
```

期望输出：

```text
pub   rsa4096 2023-10-24 [SC] [expires: 2029-xx-xx]
      BCA43417C3B485DD128EC6D4B7B3B788A8D3785C
uid   [ unknown] MySQL Release Engineering <mysql-build@oss.oracle.com>
```

如果仍显示已过期，按顺序试：

```bash
# 1) 时钟是否离谱
date -u

# 2) 从 keyserver 刷新同一把钥匙的元数据
sudo gpg --no-default-keyring --keyring /etc/apt/keyrings/mysql.gpg --yes \
  --keyserver hkps://keyserver.ubuntu.com --recv-keys B7B3B788A8D3785C
gpg --show-keys /etc/apt/keyrings/mysql.gpg

# 3) 换国内镜像的同名文件
sudo curl -fsSL https://mirrors.aliyun.com/mysql/RPM-GPG-KEY-mysql-2025 \
  | sudo gpg --dearmor --yes -o /etc/apt/keyrings/mysql.gpg
```

最后手段才是跳过校验（**不推荐**，装完应尽快恢复）：

```bash
echo "deb [trusted=yes] https://repo.mysql.com/apt/ubuntu/ noble mysql-8.4-lts" \
  | sudo tee /etc/apt/sources.list.d/mysql.list
```

### 2.2 写源

只启用 `mysql-8.4-lts` 这一个组件，不要用 `mysql-8.0` 或 `mysql-innovation`：

```bash
echo "deb [signed-by=/etc/apt/keyrings/mysql.gpg] https://repo.mysql.com/apt/ubuntu/ noble mysql-8.4-lts" \
  | sudo tee /etc/apt/sources.list.d/mysql.list

sudo apt-get update
```

### 2.3 确认候选版本

```bash
apt-cache policy mysql-server
```

期望：

```text
mysql-server:
  Installed: (none)
  Candidate: 8.4.13.1-1ubuntu24.04
     8.4.13.1-1ubuntu24.04 500
        500 https://repo.mysql.com/apt/ubuntu noble/mysql-8.4-lts amd64 Packages
```

如果 `Candidate` 还是 `8.0.x`（来自 Ubuntu 镜像），说明 MySQL 源没生效或被签名错误禁用了，回 2.1 检查。也可以用 pin 把 MySQL 源顶到最高优先级：

```bash
sudo tee /etc/apt/preferences.d/00-mysql.pref >/dev/null <<'EOF'
Package: mysql-server mysql-community-server mysql-client mysql-common mysql-community-client libmysqlclient24
Pin: origin repo.mysql.com
Pin-Priority: 1001
EOF
sudo apt-get update
```

## 3. 安装

先模拟一遍，确认装的是 8.4 而不是系统源的 8.0：

```bash
sudo apt-get install -s mysql-server | head -20
```

输出里应是 `Inst mysql-server (8.4.13.1-1ubuntu24.04 repo.mysql.com [amd64])`，且**不应出现** `mysql-server-8.0`。确认后：

```bash
sudo apt-get install -y mysql-server
```

安装过程会弹 debconf 窗口：

1. **New password for the MySQL "root" user** —— 设强密码，输两遍；
2. 若问认证插件，选 **Use Strong Password Encryption**（`caching_sha2_password`）。

> `-y` **不会跳过 debconf 弹窗**。想完全无人值守用 `DEBIAN_FRONTEND=noninteractive`，但这样 root 走 `auth_socket`、没有密码。

装完确认：

```bash
systemctl status mysql --no-pager | head -4
mysql -V
```

## 4. 安全初始化

```bash
sudo mysql_secure_installation
```

逐项回答：

| 提示 | 回答 | 说明 |
| --- | --- | --- |
| `Enter password for user root:` | 安装时设的密码 | 安装时留空则直接回车（auth_socket） |
| `VALIDATE PASSWORD COMPONENT...?` | `Y` | 启用密码强度组件 |
| `0 = LOW, 1 = MEDIUM, 2 = STRONG` | `1` | MEDIUM：≥8 位、含大小写+数字+符号 |
| `Change the password for root?` | `N` | 已设过就不要再改，改错会被策略卡住 |
| `Remove anonymous users?` | `Y` | |
| `Disallow root login remotely?` | `Y` | 只删除已有的 `root@'%'`，没建过就是空操作 |
| `Remove test database?` | `Y` | |
| `Reload privilege tables now?` | `Y` | |

### 4.1 root 远程登录到底关没关

判断依据是 `mysql.user` 里的 **host 字段**，不是某个开关：

```bash
sudo mysql -uroot -p -e "SELECT user, host, plugin FROM mysql.user;"
```

只有 `root | localhost`、没有 `root | %`，远程 root 就不可能登录成功。再加一层网络层的确认：

```bash
sudo ss -ltnp | grep 3306        # 期望 127.0.0.1:3306，不是 0.0.0.0:3306
```

Oracle 的包默认 `bind-address = 127.0.0.1`，两个条件同时成立才叫彻底关闭。

> 别为了「补上没答的那一问」再跑一次 `mysql_secure_installation`，它会重复删 test 库等操作，没有意义。

## 5. 按机器规格调参

### 5.1 先看默认配置吃掉多少内存

1C1G 机器上，默认参数下 `mysqld` 的实测值：

```bash
ps -o pid,rss,%mem,cmd -C mysqld
```

```text
  PID   RSS %MEM CMD
34516 467992 47.5 /usr/sbin/mysqld
```

468MB / 961Mi，可用内存只剩 230Mi，且 swap 已被使用——**风险不是"跑不起来"，而是应用一起来就被 OOM killer 干掉**。占大头的不是 buffer pool（默认才 128M），而是 `performance_schema`（约 150~200M）和 X Plugin（约 30M）。

### 5.2 配置 A：小内存 + 关 binlog / 慢日志（本文采用）

```bash
sudo tee /etc/mysql/mysql.conf.d/zz-custom.cnf >/dev/null <<'EOF'
[mysqld]
bind-address            = 127.0.0.1

character-set-server    = utf8mb4
collation-server        = utf8mb4_0900_ai_ci
default-time-zone       = '+08:00'

# 1C1G：关掉可观测性组件，省 150~200M
performance_schema      = OFF
# 不用 X Protocol / 33060
mysqlx                  = 0
# 不要 binlog（没有 PITR / 复制能力）
skip-log-bin
# 不要慢查询日志
slow_query_log          = OFF
EOF

sudo mysqld --validate-config && echo "配置 OK"
sudo systemctl restart mysql

# 清理残留的 binlog 文件（skip-log-bin 只是不再写）
sudo ls -lh /var/lib/mysql/ | grep -E 'binlog|mysql-bin'
sudo rm -f /var/lib/mysql/binlog.* /var/lib/mysql/binlog.index
```

> 删除前先确认路径（`SELECT @@log_bin_basename;`），**只删 `binlog.*` 和 `binlog.index`**，别碰 `ibdata1`、`ib_logfile*`、`mysql.ibd`。

验证：

```bash
sudo mysql -uroot -p -e "
  SELECT @@innodb_buffer_pool_size/1024/1024 AS buffer_pool_mb,
         @@performance_schema AS perf_schema,
         @@mysqlx AS mysqlx,
         @@character_set_server AS charset,
         @@system_time_zone AS sys_tz, @@time_zone AS tz, NOW();"

sudo mysql -uroot -p -e "SHOW VARIABLES LIKE 'log_bin';"
ps -o rss= -C mysqld | awk '{printf "mysqld RSS: %.0f MB\n", $1/1024}'
free -h
```

`performance_schema=OFF`、`mysqlx=0`、`log_bin=OFF` 生效后，RSS 通常从 ~468MB 降到 **300MB 左右**，可用内存回到 300Mi 以上。

### 5.3 配置 B：要 binlog / 慢日志的版本

```ini
[mysqld]
bind-address            = 127.0.0.1
character-set-server    = utf8mb4
collation-server        = utf8mb4_0900_ai_ci
default-time-zone       = '+08:00'

innodb_buffer_pool_size = 256M
innodb_log_buffer_size  = 16M
max_connections         = 100
table_open_cache        = 400
thread_cache_size       = 16
tmp_table_size          = 32M
max_heap_table_size     = 32M
sort_buffer_size        = 1M
join_buffer_size        = 1M
read_buffer_size        = 1M
read_rnd_buffer_size    = 1M

slow_query_log          = ON
long_query_time         = 1
slow_query_log_file     = /var/log/mysql/slow.log

mysqlx                  = 0
performance_schema      = OFF
```

同机还要跑应用时，把 `innodb_buffer_pool_size` 降到 `192M`。

### 5.4 两个开关的取舍

| 开关 | 关掉的好处 | 关掉的代价 | 建议 |
| --- | --- | --- | --- |
| `skip-log-bin` | 省磁盘、省写 IO | 没有 PITR、不能复制、CDC 工具不可用 | 单机开发库可关；生产**必须**配合每日全量备份 |
| `slow_query_log=OFF` | 几乎没有（默认就是关的） | 出问题没有 SQL 级证据 | 建议 **ON + `long_query_time=1`**，代价接近零 |
| `performance_schema=OFF` | 省 150~200M | 看不到细粒度性能指标 | 1G 机器建议关；要排查性能再开 |
| `mysqlx=0` | 省约 30M、少一个端口 | 不能用 X Protocol / MySQL Shell 的部分功能 | 用不到就关 |

> 好消息：调参没有不可逆风险。`zz-custom.cnf` 是独立文件，删掉重启即回默认。唯一不能事后改的是 `lower_case_table_names`（必须初始化时定），别乱动。

### 5.5 时区

```bash
sudo mysql -uroot -p -e "SELECT @@system_time_zone, @@time_zone, NOW();"
```

国内轻量镜像一般是 `CST` + `SYSTEM`，`NOW()` 与北京时间一致即可。想让它不随 OS 时区漂移，就在配置里显式写 `default-time-zone = '+08:00'`。

## 6. 建库建用户

```bash
# 生成合规密码（MEDIUM 策略要求大小写+数字+符号、≥8 位）
openssl rand -base64 18
```

```sql
CREATE DATABASE app
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

CREATE USER 'app'@'localhost' IDENTIFIED BY '<你的密码>';
GRANT ALL PRIVILEGES ON app.* TO 'app'@'localhost';
FLUSH PRIVILEGES;
```

```bash
mysql -uapp -p app -e "SELECT DATABASE(), CURRENT_USER();"
```

用 `'app'@'localhost'` 而不是 `'%'`：localhost 同时覆盖 socket 连接和 `127.0.0.1` 的 TCP（默认会反解），SSH 隧道从本机连也走这条。只有需要从**其它机器**直连时才建 `'app'@'10.x.%'`，并让云防火墙只放行固定 IP。

> MySQL 进程的系统用户（`mysql`）、数据目录 / socket / 备份目录权限与启动失败排查见 [Linux 权限系统](/foundation/permissions.html)。

### 6.1 字符集与排序规则怎么选

| | `utf8mb4_0900_ai_ci` | `utf8mb4_unicode_ci` |
| --- | --- | --- |
| 引入版本 | 8.0+ | 5.5+ |
| UCA 版本 | 9.0.0 | 4.0.0 |
| 比较/排序速度 | 更快 | 稍慢 |
| 尾随空格 | NO PAD（`'a'` ≠ `'a '`） | PAD SPACE（`'a'` = `'a '`） |
| MariaDB / 5.7 兼容 | 不支持 | 支持 |

- **新建库用 `utf8mb4_0900_ai_ci`**（也是 8.4 默认值）；
- 从 5.7 / 8.0 老库迁移、或要兼容 MariaDB，才用 `unicode_ci`；
- 需要区分大小写的列单独指定 `COLLATE utf8mb4_0900_as_cs`；
- 全库统一一种，否则跨表字符串比较会报 `Illegal mix of collations`；
- 别用 `utf8mb4_general_ci`（老一代实现，排序不严谨）。

## 7. 备份

没有 binlog 时，**全量 dump 就是唯一的恢复手段**，必须有。

### 7.1 单脚本方案（root 账号，无外部依赖）

```bash
sudo tee /usr/local/bin/mysql-backup.sh >/dev/null <<'EOF'
#!/bin/bash
# MySQL 全量备份（root 账号，单文件、无外部依赖）
set -euo pipefail

DB_USER="root"
DB_PASS="__ROOT_PASSWORD__"     # ← 改成真实密码
DIR=/data/mysql-backup
KEEP_DAYS=7

DATE=$(date +%Y%m%d-%H%M%S)
OUT="$DIR/all-$DATE.sql.gz"
TMP="$OUT.part"

mkdir -p "$DIR"
# 失败时删掉半截文件，避免留下"看着有、其实是空的"备份
trap 'rm -f "$TMP"' ERR INT TERM

# MYSQL_PWD 不会出现在 ps 的命令行里，比 -p密码 安全
export MYSQL_PWD="$DB_PASS"

mysqldump -u"$DB_USER" \
  --all-databases \
  --single-transaction --quick \
  --routines --events --triggers --hex-blob \
  | gzip > "$TMP"

mv "$TMP" "$OUT"
find "$DIR" -name 'all-*.sql.gz' -mtime +"$KEEP_DAYS" -delete

gzip -t "$OUT"
echo "backup ok: $OUT ($(du -h "$OUT" | cut -f1))"
EOF

sudo nano /usr/local/bin/mysql-backup.sh     # 填密码（含特殊字符就用单引号）
sudo chmod 700 /usr/local/bin/mysql-backup.sh
sudo chown root:root /usr/local/bin/mysql-backup.sh
bash -n /usr/local/bin/mysql-backup.sh        # 语法检查
```

跑一次：

```bash
sudo /usr/local/bin/mysql-backup.sh
ls -lh /data/mysql-backup/
gzip -t /data/mysql-backup/all-*.sql.gz && echo "gzip OK"
zcat /data/mysql-backup/all-*.sql.gz | grep -c 'CREATE TABLE'
```

> **不要照抄老教程用 `/etc/mysql/debian.cnf`**。那是 Debian/Ubuntu 的 `mysql-server` 包才有的文件，Oracle 的 `mysql-community-server` 不生成它，`mysqldump` 会直接报 `Failed to open required defaults file`。

定时任务：

```bash
echo "0 3 * * * root /usr/local/bin/mysql-backup.sh >> /var/log/mysql-backup.log 2>&1" \
  | sudo tee /etc/cron.d/mysql-backup
sudo chmod 644 /etc/cron.d/mysql-backup
```

### 7.2 恢复演练

备份没验证过等于没有。`--all-databases` 的 dump 不能直接导进一个库，演练时用**单库 dump**：

```bash
# 1. 导出一个库
mysqldump -uroot -p app > /tmp/app-drill.sql

# 2. 建临时库并导入
mysql -uroot -p -e "CREATE DATABASE app_restore"
mysql -uroot -p app_restore < /tmp/app-drill.sql

# 3. 核对行数（换成你自己的表）
mysql -uroot -p -e "SELECT COUNT(*) FROM app_restore.orders;"

# 4. 清理
mysql -uroot -p -e "DROP DATABASE app_restore"
rm -f /tmp/app-drill.sql
```

> 把恢复演练写进季度待办。敢删临时库，才算真的验证过备份。

## 8. 开机自启与崩溃自动重启

「开机自启」和「崩溃自动重启」是两件事：前者是重启机器后 MySQL 能不能自己起来，后者是进程被干掉（最典型的就是 OOM killer）后能不能自己回来。1C1G 机器上，后者比前者更重要。

### 8.1 开机自启

```bash
systemctl is-enabled mysql     # 期望 enabled
systemctl is-active mysql      # 期望 active
```

如果输出 `disabled`（个别镜像会这样）：

```bash
sudo systemctl enable mysql    # 只设置开机自启，不影响当前运行
```

### 8.2 先看默认重启策略

不同包里 unit 的默认值不一样，别假设：

```bash
systemctl cat mysql | grep -E 'Restart|StartLimit|Timeout'
systemctl show mysql -p Restart -p RestartUSec -p NRestarts
```

可能看到 `Restart=on-failure`，也可能压根没有 `Restart` 行（默认 `no`，即进程死了不拉）。`on-failure` 对 OOM kill（信号 `SIGKILL`）也算失败，会重启；但为了让行为确定、不依赖发行版默认值，建议统一改成 `always`。

### 8.3 用 drop-in 固定成「总是重启」

**不要**直接改 `/lib/systemd/system/mysql.service`——包升级会被覆盖。用 `systemctl edit` 生成覆盖文件：

```bash
sudo systemctl edit mysql
```

填入：

```ini
[Unit]
# 保留启动频率限制：10 秒内最多 5 次，避免配置写错时无限重启
StartLimitIntervalSec=10
StartLimitBurst=5

[Service]
Restart=always
RestartSec=5
# 默认 TimeoutSec=0 会无限等启动，卡住时无从感知
TimeoutStartSec=300
```

```bash
sudo systemctl daemon-reload
sudo systemctl restart mysql
systemctl show mysql -p Restart -p RestartUSec -p StartLimitBurst
```

期望 `Restart=always`、`RestartUSec=5s`。

> 想「永不放弃」可以把 `StartLimitIntervalSec=0`，但配置永久错误时会变成死循环重启，CPU 和 IO 都白烧，不建议默认这么干。

### 8.4 降低被 OOM killer 选中的概率（可选）

同样用 drop-in：

```bash
sudo systemctl edit mysql
```

```ini
[Service]
OOMScoreAdjust=-500
```

```bash
sudo systemctl daemon-reload && sudo systemctl restart mysql
systemctl show mysql -p OOMScoreAdjust
```

取值范围 `-1000`～`1000`，负值降低被 OOM killer 选中的概率。**这只是缓冲，不是解决办法**：真内存不够还是要降 `innodb_buffer_pool_size` 或加内存。

### 8.5 演练：杀掉 mysqld，看它能不能自己回来

`SIGKILL` 不会丢数据（InnoDB 有崩溃恢复），但**只在自己的机器上做**，生产库要挑低峰：

```bash
sudo systemctl kill -s KILL mysql
sleep 8

systemctl is-active mysql              # 期望 active
systemctl show mysql -p NRestarts      # 期望比刚才大 1
journalctl -u mysql -n 30 --no-pager | tail -12
sudo tail -20 /var/log/mysql/error.log
```

`journalctl` 里应该能看到 `Main process exited, code=killed, status=9/KILL` → `Scheduled restart job`；`error.log` 里是 crash recovery 之类的恢复信息。

### 8.6 重启之后检查什么

1. **服务和端口**：`systemctl is-active mysql`、`ss -ltnp | grep 3306`
2. **重启计数**：`systemctl show mysql -p NRestarts` 是否递增
3. **错误日志**：`sudo tail -50 /var/log/mysql/error.log`，确认是 crash recovery 而不是数据字典错误
4. **业务连通**：`mysql -uapp -p app -e "SELECT 1;"`
5. **反复重启时**：`dmesg -T | grep -i -E 'oom|killed process'` 判断是否被 OOM；`systemctl status mysql` 看退出码

### 8.7 边界（别把自动重启当高可用）

- 自动重启**不是高可用**：重启的 5 秒 + 恢复时间内，业务连接是断的。要真正不断连得主从/多实例。
- **重启循环**说明有硬故障（磁盘满、数据字典损坏、端口被占、配置写错），systemd 拉得越勤越糟。先看日志，必要时 `sudo systemctl stop mysql` 止血。
- 部分 unit 自带 `RestartPreventExitStatus=1`，会让「初始化失败」不触发重启——这是有意为之，配置错了重启也没用。

## 9. 验收清单

| 检查项 | 命令 | 期望 |
| --- | --- | --- |
| 版本 | `mysql -V` | `8.4.13` |
| 服务状态 | `systemctl is-active mysql` | `active` |
| 只监听本机 | `sudo ss -ltnp \| grep 3306` | `127.0.0.1:3306` |
| root 仅本机 | `SELECT user,host FROM mysql.user WHERE user='root';` | 只有 `root@localhost` |
| 字符集 | `SELECT @@character_set_server;` | `utf8mb4` |
| 排序规则 | `SELECT @@collation_server;` | `utf8mb4_0900_ai_ci` |
| 内存 | `ps -o rss= -C mysqld` | 1G 机器 ≤ 350MB |
| 备份可用 | `ls -lh /data/mysql-backup/` + `gzip -t` | 有文件且校验通过 |
| 定时备份 | `cat /etc/cron.d/mysql-backup` | 每天 03:00 |
| 开机自启 | `systemctl is-enabled mysql` | `enabled` |
| 崩溃自动重启 | `systemctl show mysql -p Restart` | `always` |
| 重启计数 | `systemctl show mysql -p NRestarts` | 演练后递增 |

## 10. 常见问题

**① `apt-get update` 报 `EXPKEYSIG B7B3B788A8D3785C`**
用了过期的 2023 密钥，换 `RPM-GPG-KEY-mysql-2025`，见 2.1。

**② `apt-cache policy mysql-server` 显示候选是 8.0**
MySQL 源没生效（签名失败被禁用 / 源写错）或候选被 Ubuntu 源抢了。先看 `apt-get update` 有没有 GPG 错，再考虑 2.3 的 pin。

**③ 老客户端报 `Authentication plugin 'caching_sha2_password' cannot be loaded`**
升级客户端，或连接时加 `--get-server-public-key` / `--ssl-mode=REQUIRED`。确实要兼容老程序才启用旧插件（不推荐）：

```ini
[mysqld]
mysql_native_password = ON
```

**④ `default_authentication_plugin` 变量不存在**
8.4 已移除，用 `authentication_policy` 或直接改用户 plugin。照抄 8.0 配置会启动失败。

**⑤ `mysql_upgrade` 命令不存在**
8.4 由服务启动时自动升级数据字典，不再需要手动执行。

**⑥ 忘记 root 密码**

```bash
sudo systemctl stop mysql
sudo mysqld_safe --skip-grant-tables --skip-networking &
mysql -uroot
```

```sql
FLUSH PRIVILEGES;
ALTER USER 'root'@'localhost' IDENTIFIED BY '<新密码>';
```

```bash
mysqladmin -uroot -p shutdown; sudo systemctl start mysql
```

**⑦ 内存吃紧 / 进程被 OOM killer 杀掉**
`dmesg -T | grep -i oom` 确认，然后降 `innodb_buffer_pool_size`、关 `performance_schema`、确认 `mysqlx=0`。

**⑧ 备份脚本报 `Failed to open required defaults file`**
用了不存在的 `/etc/mysql/debian.cnf`，改用 7.1 的 root 方案。

**⑨ MySQL 进程被杀/崩溃后没有自己起来**
先看 `systemctl show mysql -p Restart` 是不是 `always`，再按第 8 节配 drop-in；如果是反复重启，用 `dmesg -T | grep -i oom` 确认是不是内存被打爆。

## 11. 卸载 / 回滚

```bash
sudo systemctl stop mysql
sudo apt-get purge -y mysql-server mysql-community-server mysql-client \
  mysql-community-client mysql-common
sudo rm -rf /var/lib/mysql /etc/mysql /var/log/mysql
sudo rm -f /etc/apt/sources.list.d/mysql.list /etc/apt/keyrings/mysql.gpg
sudo apt-get update
```

## 参考

- [MySQL 8.4 官方文档：使用 APT 仓库安装](https://dev.mysql.com/doc/refman/8.4/en/linux-installation-apt-repo.html)
- [MySQL 8.4.13 Release Notes](https://dev.mysql.com/doc/relnotes/mysql/8.4/en/news-8-4-13.html)
- [MySQL 官方仓库目录（含各版本 GPG 密钥）](https://repo.mysql.com/)
- 同站：[MySQL 8.0 的几种安装方式](/dev/database/mysql.html)
