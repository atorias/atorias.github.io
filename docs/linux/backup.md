# 备份、恢复与灾难演练

备份的目标不是“有备份文件”，而是**在需要时能用它把服务/数据恢复出来**。这一页给策略（3-2-1、RPO/RTO、保留）、工具（tar/rsync/restic/borg、数据库、云快照）、恢复演练、误删恢复、备份加密/权限、调度与监控、脚本模板。

## 1. 策略：先定 RPO/RTO，再选工具

| 概念 | 含义 | 影响 |
| --- | --- | --- |
| **RPO**（恢复点目标） | 最多能接受丢多少数据（时间） | 决定了备份频率、是否要 binlog/实时复制 |
| **RTO**（恢复时间目标） | 最多能接受多久恢复服务 | 决定了是全量恢复、冷备、热备，还是需要高可用 |
| **全量** | 每次完整复制 | 恢复简单、占空间/时间长 |
| **增量** | 只备份上次备份后的变化 | 省空间；恢复需全量+多个增量，链越长越复杂 |
| **差异** | 只备份上次全量后的变化 | 折中 |
| **快照** | 存储层/云盘的时间点副本 | 回滚快；**不等于异地备份**，可能随原盘/账号一起丢 |
| **复制/HA** | 实时同步到另一台/另一区 | 防单机故障；**不能防误删/勒索/逻辑错误**（会同步过去） |

**3-2-1 原则：** 至少 3 份数据、2 种不同介质/存储、1 份异地/离线。重要数据还应加**不可变/离线副本**（防勒索）、**加密**、**定期恢复演练**。

**保留策略（示例，按合规/成本调整）：**

| 频率 | 保留 | 用途 |
| --- | --- | --- |
| 每小时/每 6 小时 | 24–48 份 | 误删/逻辑错误短时间回滚 |
| 每天 | 7–14 天 | 日常恢复 |
| 每周 | 4–8 周 | 周级版本 |
| 每月 | 6–12 个月 | 月度归档 |
| 每年 | 1–3 年（按法规） | 合规/历史 |

**哪些东西要备份：**

- 配置：`/etc`（或选定配置）、systemd unit/drop-in、证书（**私钥另行安全保管**）、Nginx/应用配置、dotfiles；
- 数据：数据库（逻辑/物理）、上传文件、对象存储、Redis 持久化文件（若存关键数据）、消息队列；
- 系统/镜像：云盘镜像/快照（能快速重建）、安装包/镜像源信息；容器镜像 tag；
- **不要**备份：`/proc`、`/sys`、`/dev`、`/run`、`/tmp`、缓存（`/var/cache` 按需）、swap、可重建的构建产物（缓存可选）；
- 记录：备份清单、位置、凭据（走密钥管理）、负责人、保留期、最近恢复演练时间。

## 2. 文件备份：tar / rsync / restic / borg

**tar 全量/增量：**

```bash
# 全量（-g 保存增量快照文件；-p 保权限、--numeric-owner 保数值 uid/gid、-a 自动选压缩）
sudo tar -cazpf /backup/etc-$(date +%F).tar.gz -g /backup/etc.snar /etc
# 后续增量（-g 指向同一个 snar；只打包变化的文件）
sudo tar -cazpf /backup/etc-$(date +%F).incr.tar.gz -g /backup/etc.snar /etc
# 排除/查看/恢复
sudo tar -cazpf /backup/app.tar.gz --exclude='*.log' --exclude='node_modules' -C /opt app
tar -tzf /backup/app.tar.gz | head
sudo tar -xazpf /backup/app.tar.gz -C /              # 恢复（会覆盖目标）
# 恢复时先解到空目录核对，再替换，避免覆盖当前线上文件
```

- 恢复增量需要：首次全量 + 按顺序的增量，`snar` 快照文件要与归档一起保存；**tar 增量不是去重备份**，删除的文件/重命名处理也有限，长期版本化建议用 restic/borg；
- 对正在写的文件做 tar 可能不一致：数据库用专用备份，文件用快照/停写/一致性窗口；
- `--numeric-owner` 恢复时保留数字属主，避免目标系统无同名用户导致权限错误；SELinux 环境加 `--selinux`/`--xattrs`（`-a` 含 xattr/ACL，GNU tar 较新版本）；跨系统恢复核对 `getfacl`。

**rsync（同步/拷贝，不是版本化备份）：**

```bash
# 先 dry-run 看会删/改什么！
sudo rsync -aHAX --numeric-ids --delete --dry-run /data/ /mnt/backup/data/
sudo rsync -aHAX --numeric-ids --delete /data/ /mnt/backup/data/
# 排除
sudo rsync -aHAX --exclude='*.log' --exclude='cache/' /data/ /mnt/backup/data/
# 增量版本化（硬链接快照，类似 rsnapshot 的核心技巧）
sudo rsync -aHAX --link-dest=/mnt/backup/data/current /data/ /mnt/backup/data/$(date +%F)/
# 完成后移动软链：ln -sfn /mnt/backup/data/<日期> /mnt/backup/data/current
```

- `--delete` 让目标与源完全一致，**会删目标里源没有的文件**，先 `--dry-run`；源路径结尾 `/` 表示同步目录内容（不带 `/` 会多一层目录）；
- 远端：`rsync -aHAX --numeric-ids -e 'ssh -p 2222' /data/ <你>@<服务器IP>:/backup/data/`；SSH 端口/密钥走 `~/.ssh/config`；带宽/时间窗用 `--bwlimit`；
- `--link-dest` 硬链接快照：每天目录看似全量，未变化的文件用硬链接节省空间；需同一文件系统支持硬链接；恢复时直接拷某天目录；
- rsync 不是加密备份、不是版本保留（除非自己做 `--link-dest` 目录）、同步中源被改仍可能不一致（数据库停写/快照）；定期校验（`rsync -c` 较慢，或比对文件数/校验和）。

**restic（加密、去重、增量、跨平台）：**

```bash
# 安装：apt install restic / dnf install restic；仓库可在本地磁盘、SFTP、S3 兼容对象存储、B2 等
export RESTIC_REPOSITORY=/mnt/backup/restic      # 或 s3:... / sftp:...
export RESTIC_PASSWORD_FILE=/etc/restic/secret   # 文件 600；密码/密钥另外妥善保管，丢失无法恢复
restic init
restic backup /etc /opt/app/data --exclude-caches --tag daily
restic snapshots
restic check
restic restore <snapshot-id> --target /restore
restic mount /mnt/restic                         # 按快照浏览（FUSE）；或 restore 单个路径
restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 12 --prune
```

- restic 仓库本身加密（密码/密钥文件）；**务必离线保存仓库密码/密钥**，并把配置/凭据备份；仓库放对象存储/异地；`forget --prune` 才会真正释放空间；
- 备份数据库仍要先逻辑备份/停写/快照；restic 对文件做一致性快照，不保证跨文件/数据库事务一致；
- `restic backup` 可加 `--files-from`/`--exclude-file`、`--verbose`；`restic diff`、`restic ls`；恢复先恢复到临时目录核对再上线；
- 计划任务/systemd timer 跑，配日志/告警和锁（避免并发 `prune`）。

**borg（去重、压缩、加密、版本化）：**

```bash
export BORG_REPO=/mnt/backup/borg
export BORG_UNKNOWN_UNENCRYPTED_REPO_ACCESS_IS_OK=no
borg init --encryption=repokey /mnt/backup/borg
borg create --stats --compression zstd,10 ::etc-{now:%Y-%m-%d} /etc /opt/app/data
borg list
borg info ::etc-$(date +%F)
borg extract ::etc-$(date +%F)                 # 解到当前目录；或 --target /restore
borg mount :: /mnt/borg                          # FUSE 浏览
borg prune --keep-daily=14 --keep-weekly=8 --keep-monthly=12
borg compact
```

- `repokey` 把密钥存在仓库里（受密码保护）；`keyfile` 密钥不在仓库里（需单独备份 keyfile）；`authenticated` 只校验不加密（不推荐用于敏感数据）；**密码/密钥丢失无法恢复**；
- `borg create --exclude '*.log'`、`--exclude-from`；`borg check`；`borg delete`/`prune` 后 `compact`；仓库放异地/对象存储（rclone 集成或直接 SSH/SFTP）；
- 与 restic 类似：适合文件/目录版本化；数据库要先做一致备份。

## 3. 数据库备份与恢复

**MySQL/MariaDB：**

```bash
# 备份账号凭据放受限文件（600）：/etc/mysql/backup.cnf
# [client]
# user=<备份账号>
# 在该文件中填写 password 项（用实际凭据；不要把凭据写进本脚本/命令行）
# host=127.0.0.1
# 备份（InnoDB 一致性快照，不锁表；含存储过程/触发器/事件；指定库或 --all-databases）
mysqldump --defaults-extra-file=/etc/mysql/backup.cnf --single-transaction --routines --triggers --events --databases <库名> | gzip > /backup/mysql-$(date +%F).sql.gz
# 校验
gzip -t /backup/mysql-$(date +%F).sql.gz
# 恢复（先建空库/或按备份里的 CREATE DATABASE；确认目标！）
gunzip -c /backup/mysql-$(date +%F).sql.gz | mysql --defaults-extra-file=/etc/mysql/backup.cnf <目标库>
```

- `--single-transaction` 对 InnoDB 有效（一致性快照、不锁表）；MyISAM 需要锁表/停写；`--source-data=2`（旧版 `--master-data`）记录 binlog 位点用于 PITR；大库用 **Percona XtraBackup**/MySQL Enterprise Backup 物理热备；
- **binlog 时间点恢复（PITR）**：全量备份 + 之后的 binlog；`mysqlbinlog --start-position=... --stop-position=...` 或 `--start-datetime`/`--stop-datetime`，要开启 `log_bin`（RHEL/MySQL 8 默认开启，确认 `SHOW VARIABLES LIKE 'log_bin'`），保留 binlog 到足够天数；
- **恢复演练**：每天 `gunzip -c ... | mysql` 到测试实例（或用容器起临时 MySQL）验证能恢复、数据行数/关键表正确；不要只 `gzip -t`；
- 不要用 `cp /var/lib/mysql` 当在线备份（不一致）；停库拷贝前先确认；`mysqldump` 备份账号给 `SELECT, LOCK TABLES, SHOW VIEW, TRIGGER, EVENT, PROCESS, RELOAD` 等最小权限按需；备份文件权限 `600`，加密/异地；
- 备份命令中的密码**不要写在命令行**（`ps`/history 泄露）；用 `--defaults-extra-file` 或受保护的 option file。

**Redis：**

- 若只当缓存可快速重建，可降低备份等级（但仍备份配置/必要时 AOF/RDB）；
- RDB：`redis-cli BGSAVE`、`LASTSAVE`、数据文件 `dbfilename`（`dir` 下 `dump.rdb`）；AOF：`appendonly yes`、`appendfsync everysec`（性能/持久性权衡）；`redis-cli --rdb backup.rdb` 在线导出 RDB；
- 备份文件拷贝前确认写入完成（`INFO persistence` 的 `rdb_bgsave_in_progress`/`aof_rewrite_in_progress`）；恢复时停服务/替换文件并设好属主权限（属 `redis`）；**RDB/AOF 不是异地备份**，定期复制到备份存储；
- 有密码时用 `REDISCLI_AUTH` 环境变量或 `--askpass`（不要 `-a 密码` 进 history/ps）。

**PostgreSQL（若站内有 PG，方法通用）：** `pg_dump`（逻辑，单库）、`pg_dumpall`（全局/角色）、`pg_basebackup`（物理，配合 WAL 归档 PITR）；备份文件异地 + 恢复演练。

**其它：** MongoDB `mongodump`/`mongorestore`（或快照+oplog）；消息队列/对象存储用其快照/复制/导出工具；二进制/文件类服务确保目录级一致性（停写或 LVM/云快照）。

## 4. 云盘快照、镜像与跨区复制

- **快照**：某块云盘的时间点副本；回滚快照会丢失快照之后的数据；快照通常增量存储、有保留上限/费用；**先确认应用一致性**（数据库最好先 `FLUSH TABLES WITH READ LOCK`/停写/使用云备份工具的应用一致性快照，或做逻辑备份）；
- **镜像**：系统盘模板，用于快速新建同配置实例/扩缩容；不含数据盘（按云平台定义）；镜像更新要重建；
- **跨区/跨账号复制**：把快照/镜像复制到另一地域/账号，防区域级故障/误删/账号被入侵；这是“异地”的一种；注意加密/KMS 权限与费用；
- **自动快照策略**：按天/周保留 N 份，覆盖误删/勒索；快照不会替代“导出到对象存储/离线”的备份（快照与原盘同一账号/权限体系，被删账号就一起没了）；
- **云盘扩容/迁移前**：先快照；恢复演练（用快照创建临时盘/实例挂载验证）；记录快照 ID/时间；
- 自建虚拟化/存储：LVM 快照（见 [高级存储](/linux/storage-advanced.html)）、ZFS/Btrfs 快照、`qemu-img` 快照/外部快照；快照链/合并要有文档；
- 数据导出：`rclone` 同步到对象存储/S3 兼容（`rclone sync --dry-run` 先看），或 `restic`/`borg` 直接写对象存储/SFTP；加密后再上传，注意对象存储的版本控制/生命周期/不可变性（Object Lock/WORM）防勒索。

## 5. 恢复演练与校验（最关键的一步）

**要演练的场景（至少每季度一次，线上变更后加练）：**

| 场景 | 演练 | 验收 |
| --- | --- | --- |
| 误删文件/上传目录 | 从最近备份恢复到临时目录，对比文件数/大小/哈希/权限 | 恢复时间、文件完整 |
| 数据库逻辑损坏/误删表 | 全量备份恢复到临时实例 + binlog 到故障前 | 数据行数/关键业务查询正确 |
| 数据库实例丢失 | 新实例 + 备份 + 连接串切换 | RTO 内恢复服务 |
| 整机/云盘故障 | 快照/镜像新建实例启动 | 服务可用、配置正确 |
| 勒索/被入侵 | 从离线/不可变备份恢复到隔离网络 | 备份没被加密/删除，凭据已轮换 |
| 配置错误 | 从配置备份/git 恢复 | 回滚步骤可执行 |

**恢复测试步骤（模板）：**

1. 选**最近一次**和**关键时间点**的备份（不要只测很早的）；
2. 在隔离环境（独立网络/临时实例/临时目录）恢复，避免影响生产数据/端口；
3. 记录开始/完成时间（实际 RTO），核对：文件数/大小、`sha256sum`、数据库表/行数/关键查询、应用健康检查/登录；
4. 记录失败点（缺哪个密钥/工具/文档/权限）并修复备份流程；
5. 更新备份清单/恢复 Runbook（谁执行、依赖、命令、验证项、回滚）；
6. 演练日志归档，留下证据；备份系统本身也要监控（任务失败、备份大小突变/为 0、超过 N 小时没有新备份）。

**校验：**

```bash
# 归档完整性
gzip -t /backup/db.sql.gz; tar -tzf /backup/etc.tar.gz >/dev/null
# 备份仓库
restic check; restic snapshots --latest 1
borg check --verify-data /mnt/backup/borg
# 校验和
sha256sum /backup/app.tar.gz > /backup/app.tar.gz.sha256
sha256sum -c /backup/app.tar.gz.sha256
# 复制到异地后比对（远端执行）
ssh <你>@<备份服务器> 'sha256sum /backup/app.tar.gz'   # 与本地比对
```

- 备份文件/仓库要有**独立凭据**（备份账号只有写/读备份的权限，不能改生产）；防勒索还需要 WORM/离线/不可变存储，且备份账号权限与生产隔离；
- 定期检查**备份是否真的在更新**（时间戳、大小、逻辑备份里的数据日期），监控告警；“备份成功”日志不等于可恢复。

## 6. 误删数据后的处理（先停手）

**第一时间：停止一切写入该文件系统的操作**——不要在该盘安装恢复工具、不要大量写日志、不要重建分区/格式化。删除后的数据块可能被新写入覆盖；能停服务/卸载/只读挂载更好。云盘/快照有备份就优先回滚/新建盘挂载取数据。

- ext4 误删：`extundelete`（旧工具）、`debugfs`（只读查看/`undel` 效果有限）、`testdisk`/`photorec`（分区/文件恢复）；**把恢复工具装到别的盘/USB，恢复输出写到另一块盘**；已打开但被删的文件（进程还持有 fd）可从 `/proc/<pid>/fd/<N>` 拷贝（`lsof +L1` 找）；
- 文件系统损坏/盘坏：先做镜像 `ddrescue -f -n /dev/sdb /backup/sdb.img /backup/sdb.map`，再对镜像用 testdisk/photorec/fsck；**不要反复 fsck 已经损坏的盘**，fsck 可能进一步破坏数据（先镜像/快照）；
- XFS 的误删恢复没有通用可靠工具（`xfs_undelete` 等第三方工具有限/未必成功）；Btrfs/ZFS 有快照/`btrfs restore`；**备份/快照是唯一可靠方案**；
- 数据库误删：MySQL 用 binlog/PITR（停写、截取到误操作前的位置，恢复到临时实例再导出需要的表）；没有 binlog 只能靠备份；不要在原库上直接试验恢复语句；
- 版本控制/Git 误删：`git reflog`/`git fsck --lost-found`/重新 checkout（未提交的文件不在 Git 里）；先备份 `.git` 和工作区；
- 误删后写恢复文档：不要慌、不要反复试；联系有经验的人；保留现状（截图/日志）；如果涉及生产数据，先止血再恢复并验证。

## 7. 系统救援与恢复环境（Live CD/chroot）

- **控制台/救援模式优先**：云主机用 VNC/串口或云平台救援模式挂载系统盘；物理机用发行版 Live USB；`rescue.target`/`emergency.target`/`init=/bin/bash`/`rd.break` 见 [启动、内核与硬件](/linux/boot-kernel.html)；
- **从 Live 环境访问原系统**：`lsblk` 找到根分区 → `sudo mount /dev/vda2 /mnt` → 需要时 `mount --bind /dev /mnt/dev`、`/proc`、`/sys`、`/run` → `chroot /mnt`；只读挂载用于取数据（`mount -o ro`）更安全；
- **修 fstab**：`nano /mnt/etc/fstab` 注释错误行/加 `nofail`；**修 GRUB**：chroot 后 `update-grub`/`grub-install`（见 boot-kernel）；**修 initramfs**：`update-initramfs -u -k all`/`dracut -f`；**fsck**：先卸载/只读，再 `e2fsck`/`xfs_repair`（见 [磁盘文件系统](/linux/filesystems.html)）；
- **数据抢救**：能进系统（哪怕只读）就先 `rsync`/`tar` 出重要数据到外部盘；不能进就 Live 挂载/`ddrescue` 做镜像；不要在原盘上 `mkfs` 或“修复”到数据没了；
- **备份验证**：恢复系统后立刻验证数据、服务、权限、SELinux 上下文、证书、cron/timer、监控；把恢复时间/问题记入 Runbook；
- **演练工具/脚本**：准备一个可启动的救援 U 盘/镜像、文档化的救援命令（mount/chroot/grub/fsck）、云快照操作权限；定期演练“整机从快照+备份恢复”。

## 8. 备份加密、权限与密钥管理

```bash
# GPG 对称加密归档（口令只交互输入/放受限文件，不要在命令行写明文）
gpg --symmetric --cipher-algo AES256 --output /backup/app.tar.gz.gpg /backup/app.tar.gz
gpg --decrypt /backup/app.tar.gz.gpg > /backup/app.tar.gz
# 非对称（用接收者公钥加密、对应私钥解密）
gpg --encrypt --recipient <备份接收者> --output /backup/app.tar.gz.gpg /backup/app.tar.gz
# 解密验证（放隔离环境；不要直接解到生产目录）
gpg --decrypt /backup/app.tar.gz.gpg | tar -tzf - | head
```

- restic/borg 自带加密，**不要只把密码写在同一台机器的脚本里**；至少把恢复所需密钥/口令做离线/密码管理器保管；定期验证能解密恢复；
- 备份目录/仓库权限：`700`，文件 `600`，只允许备份用户读写；备份账号与生产账号分离；云对象存储用专用 AK/最小权限、生命周期/版本控制/Object Lock（若可用）；
- 传输加密：`rsync`/`scp` 走 SSH；对象存储 HTTPS；不要把备份放在公开 HTTP 目录/公共网盘；`restic`/`borg` 仓库使用 SFTP/S3 等加密通道；
- 泄露处理：备份中包含密钥/证书/数据库，泄露等于数据泄露；按密钥/凭据泄露流程轮换/吊销；
- **不要把备份密码、私钥、数据库口令写进文档/仓库/公开脚本**；示例用占位符，实际使用 secret 管理/环境文件（600）/密钥管理器。

## 9. 备份任务调度、监控与告警

```bash
# systemd timer（示例：/etc/systemd/system/backup.timer + backup.service）
# [Timer]
# OnCalendar=*-*-* 02:30:00
# Persistent=true          # 关机错过时间，开机后补跑
# RandomizedDelaySec=600  # 加随机延迟错峰
# [Install]
# WantedBy=timers.target
systemctl enable --now backup.timer
systemctl list-timers --all --no-pager | grep backup
journalctl -u backup.service -n 50 --no-pager
```

- 脚本加 `flock` 防重入、`set -euo pipefail`、`trap` 清理、日志带时间/耗时/大小/结果；退出非 0 触发告警；失败重试要有限度并记录；
- **监控备份本身**：最近一次成功时间/文件大小/仓库快照数；文件太小/太大（比如数据库备份突然只有几百字节）也告警；监控备份存储空间（满了之后静默失败很常见）；
- 告警要能到人（IM/邮件/电话），别只写日志；至少每周检查一次备份任务/容量/恢复演练记录；
- 异地/离线备份的“恢复凭据”不要只放在生产机/同账号；把恢复 Runbook 给至少两人知道并能操作；
- 备份不是一次性项目：系统/应用变更（新增数据库、上传目录、存储位置）后要更新备份范围并演练；删除旧备份要按保留策略并验证，不要提前删掉唯一的全量/密钥。

## 10. 备份脚本模板（可直接改项目名/路径）

```bash
#!/usr/bin/env bash
# /usr/local/bin/backup-job.sh
set -euo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export LC_ALL=C
readonly NAME="backup-job"
readonly ROOT="/backup"
readonly STAMP="$(date +%F_%H%M%S)"
readonly LOG="$ROOT/logs/$NAME.log"
mkdir -p "$ROOT/logs"
log() { printf '%s [%s] %s\n' "$(date '+%F %T')" "$1" "${*:2}" >>"$LOG" 2>&1; }

# 1) 防重入
exec 9>/var/lock/backup-job.lock
if ! flock -n 9; then log WARN "another instance is running, skip"; exit 0; fi

# 2) 备份数据库（凭据放 600 的 option 文件，不要写命令行）
log INFO "dump mysql"
mysqldump --defaults-extra-file=/etc/mysql/backup.cnf \
  --single-transaction --routines --triggers --events \
  --all-databases | gzip -9 > "$ROOT/mysql-$STAMP.sql.gz"

# 3) 备份文件（应用/配置；数据库不建议直接 cp 正在写的数据目录）
log INFO "tar app data"
tar -cazpf "$ROOT/app-$STAMP.tar.gz" \
  --exclude='*.log' --exclude='node_modules' \
  -C /opt app

# 4) 校验归档
gzip -t "$ROOT/mysql-$STAMP.sql.gz"
tar -tzf "$ROOT/app-$STAMP.tar.gz" >/dev/null
log INFO "archives ok: $(du -sh "$ROOT/mysql-$STAMP.sql.gz" "$ROOT/app-$STAMP.tar.gz" | tr '\n' ' ')"

# 5) 同步到异地备份机（密钥登录；先确保目标可用）
rsync -az --delete "$ROOT/mysql-$STAMP.sql.gz" "$ROOT/app-$STAMP.tar.gz" \
  backup@<备份服务器IP>:/backup/$(hostname)/

# 6) 保留最近 14 天本地文件（按需调整/用 restic forget 更好）
find "$ROOT" -maxdepth 1 -type f -name '*.gz' -mtime +14 -delete

# 7) 清理旧日志（logrotate 也可以）
find "$ROOT/logs" -type f -name '*.log' -mtime +30 -delete
log INFO "done"
```

- 该模板是**演示结构**：真实项目要加数据库恢复演练验证、异地校验、失败告警（`trap`/`ERR` 钩子或外部监控检查日志/退出码/最近成功时间）、保留策略与加密；`rsync --delete` 同步两个文件时只删目标目录里同名模式之外的文件？**注意**：这里 `rsync -az --delete file1 file2 target/` 会把目标目录中不在源参数里的文件删掉（可能删掉其他备份）；多文件同步建议先用 `--dry-run`，或去掉 `--delete`、按日期目录/restic 管理保留；
- 备份脚本/凭据/日志权限：root 所有，脚本 755（不可被非 root 写）、option 文件 600、备份目录 700/750；**不要把 `backup.cnf`、密钥提交到 Git**。

> 相关：[服务专题：Linux 系统侧](/linux/services.html)（MySQL/Redis/备份建议）、[MySQL 8.4 on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)、[磁盘、分区与文件系统](/linux/filesystems.html)（df/inode/只读）、[高级存储与网络文件系统](/linux/storage-advanced.html)（LVM 快照/RAID）、[启动、内核与硬件](/linux/boot-kernel.html)（GRUB/救援）、[安全加固与审计](/linux/security.html)（密钥/证书/应急）、[模板与速查](/linux/templates.html)。