# 高级存储：LVM、RAID、LUKS、网络文件系统与扩容

基础看 [磁盘、分区与文件系统](/linux/filesystems.html)。这一页是常用存储操作的实操：LVM 扩卷/快照、软 RAID、整盘加密、NFS/CIFS/SSHFS、配额、云盘扩容与数据迁移。**都涉及数据，先快照/备份，再确认设备名。**

## 1. LVM：扩卷、快照与删除

LVM 三层：物理卷 **PV**（`/dev/sdb`）→ 卷组 **VG**（`vgdata`，把多块盘/分区拼成一个池）→ 逻辑卷 **LV**（`/dev/vgdata/data`，真正格式化挂载的块设备）。

```bash
# 1) 准备一块空盘（确认 /dev/sdb 没有在用数据！）
sudo pvcreate /dev/sdb
sudo vgcreate vgdata /dev/sdb
sudo lvcreate -L 100G -n data vgdata
sudo mkfs.ext4 /dev/vgdata/data
sudo mkdir -p /data && sudo mount /dev/vgdata/data /data
# fstab：/dev/mapper/vgdata-data 或 UUID；推荐用 blkid 取 UUID

# 2) 查看
sudo pvs; sudo vgs; sudo lvs
lsblk
sudo lvdisplay /dev/vgdata/data

# 3) 加盘/扩 LV（ext4/xfs 都可以用 -r 自动扩文件系统）
sudo pvcreate /dev/sdc
sudo vgextend vgdata /dev/sdc
sudo lvextend -r -l +100%FREE /dev/vgdata/data
df -h /data

# 4) 剩余空间建新 LV
sudo lvcreate -l 100%FREE -n logs vgdata
sudo mkfs.xfs /dev/vgdata/logs
```

- `-r`（`--resizefs`）让 LVM 调 `resize2fs`/`xfs_growfs`；若没用 `-r`，扩 LV 后要手动 `sudo resize2fs /dev/vgdata/data` 或 `sudo xfs_growfs /data`（xfs 必须挂载着扩）；
- **缩容有风险**：ext4 要先卸载 `umount /data`、`sudo e2fsck -f /dev/vgdata/data`，再 `sudo lvreduce -r -L 50G /dev/vgdata/data`；**xfs 不支持缩容**，只能备份重建；
- **快照**（写时复制，需要 VG 有空闲空间；快照满了会失效，**不是备份**）：

```bash
sudo lvcreate -s -n data-snap -L 10G /dev/vgdata/data
sudo mkdir -p /mnt/data-snap
sudo mount -o ro /dev/vgdata/data-snap /mnt/data-snap   # 只读挂载看/拷贝数据
# 用完卸载并删除
sudo umount /mnt/data-snap
sudo lvremove /dev/vgdata/data-snap
```

- 删除顺序：先卸载 LV（`umount`），再 `lvremove`；从 VG 移除盘前 `pvmove` 迁走数据；`vgreduce` 后 `pvremove`；
- 云主机/虚拟机里的 LVM 盘根目录扩容：扩云盘后 `sudo pvresize /dev/vda2` → `lvextend -r -l +100%FREE /dev/ubuntu-vg/ubuntu-lv`，先 `sudo vgdisplay` 看 VG 名与空闲 PE；
- 不要直接对 PV 做 `mkfs`（会覆盖 LVM 元数据）；`/etc/fstab` 用 `/dev/mapper/vgdata-data` 或 UUID。

## 2. 软件 RAID（mdadm）

| 级别 | 最少盘 | 可坏 | 容量 | 说明 |
| --- | --- | --- | --- | --- |
| RAID 0 | 2 | 0 | 全部 | 条带提速、无冗余，坏一块全丢 |
| RAID 1 | 2 | 1 | 一半 | 镜像，系统盘/小数据常用 |
| RAID 5 | 3 | 1 | n-1 | 奇偶校验，写有惩罚；重建风险高 |
| RAID 6 | 4 | 2 | n-2 | 双校验，大容量盘更稳 |
| RAID 10 | 4 | 每镜像 1 | 一半 | 性能+冗余，数据库常用 |

```bash
sudo apt install mdadm              # RHEL: dnf install mdadm
# 危险：会清掉目标盘分区数据！先用 lsblk/fdisk -l 确认
sudo mdadm --create /dev/md0 --level=1 --raid-devices=2 /dev/sdb1 /dev/sdc1
cat /proc/mdstat                    # 看状态/同步进度
sudo mdadm --detail /dev/md0
sudo mkfs.ext4 /dev/md0
sudo mkdir -p /data && sudo mount /dev/md0 /data
sudo mdadm --detail --scan | sudo tee -a /etc/mdadm/mdadm.conf   # RHEL 路径可能是 /etc/mdadm.conf
sudo update-initramfs -u            # Debian/Ubuntu；RHEL 用 dracut -f
# fstab 用 UUID=...（blkid /dev/md0）
```

**换盘/重建：**

```bash
sudo mdadm /dev/md0 --fail /dev/sdb1        # 标记故障（或模拟测试）
sudo mdadm /dev/md0 --remove /dev/sdb1      # 移除
# 换新盘并分区（同样大小的分区），然后：
sudo mdadm /dev/md0 --add /dev/sdb1         # 加入并自动重建
watch -n 5 cat /proc/mdstat                 # 看恢复进度；期间性能会下降
```

- `mdadm --detail --scan` 的输出写进配置文件，否则重启后可能不识别阵列；不要 `--assemble --scan` 乱扫；
- 硬件 RAID 由 RAID 卡/云平台管理，系统里只看到一块逻辑盘（如 `/dev/sda`），状态看厂商工具/IPMI/云控制台；
- **RAID 不是备份**：误删、加密勒索、整机故障都会同步到所有盘；备份见 [备份恢复与灾难演练](/linux/backup.html)。

## 3. LUKS 磁盘加密

```bash
# 危险：luksFormat 会清空设备！确认 /dev/sdb1 是空盘/已备份
sudo cryptsetup luksFormat /dev/sdb1          # 交互输入密码（LUKS2 默认）
sudo cryptsetup open /dev/sdb1 data_crypt     # 解锁，生成 /dev/mapper/data_crypt
sudo mkfs.ext4 /dev/mapper/data_crypt
sudo mkdir -p /data && sudo mount /dev/mapper/data_crypt /data

# 卸载/锁定
sudo umount /data
sudo cryptsetup close data_crypt

# 查看
sudo cryptsetup isLuks /dev/sdb1 && echo "是 LUKS"
sudo cryptsetup luksDump /dev/sdb1 | head -30
sudo blkid /dev/sdb1
```

**开机自动解锁**（`/etc/crypttab`）：

```text
# <映射名>  <设备>                 <密钥文件>  <选项>
data_crypt  UUID=<LUKS设备UUID>    none        luks,discard
```

- `none` 表示开机时交互输入密码（云服务器无人值守/远程重启不适合，可能卡在启动）；用密钥文件：`sudo dd if=/dev/urandom of=/root/data.key bs=512 count=1`（`chmod 600`，并**离线备份**），`crypttab` 写 `/root/data.key`——密钥文件在未加密的根盘上会降低安全性，重要场景用 TPM/TPM2 或云 KMS；
- `crypttab` 改完 `sudo update-initramfs -u`（若 initramfs 需要）；`/etc/fstab` 写 `/dev/mapper/data_crypt` 或 UUID；
- **备份 LUKS header**：`sudo cryptsetup luksHeaderBackup /dev/sdb1 --header-backup-file /root/luks-header.img`（`chmod 600`，离线保存）；header 损坏/丢失且没有备份 = 数据永久不可恢复；
- 加/删密钥：`sudo cryptsetup luksAddKey /dev/sdb1`、`luksRemoveKey`；改密码用 `luksChangeKey`；忘记所有密钥无法恢复；
- 系统盘加密（安装时选 LUKS + LVM）需要 initramfs 里的解锁；远程服务器重启后要能进控制台输密码。加密盘被 `cryptsetup open` 后就是普通块设备，**磁盘层加密不影响文件权限**，权限仍按 [Linux 权限系统](/linux/permissions.html) 配置。

## 4. NFS（类 Unix 之间共享目录）

**服务端**：

```bash
sudo apt install nfs-kernel-server            # RHEL: sudo dnf install nfs-utils
sudo mkdir -p /srv/nfs/share
sudo chown nobody:nogroup /srv/nfs/share      # 仅示例：按客户端 uid/gid 需求调整
```

```text
# /etc/exports
/srv/nfs/share  192.168.0.0/24(rw,sync,no_subtree_check,no_root_squash)
```

```bash
sudo exportfs -ra
sudo exportfs -v
sudo systemctl enable --now nfs-server        # 服务名可用 systemctl list-unit-files | grep nfs 确认
sudo firewall-cmd --permanent --add-service=nfs && sudo firewall-cmd --reload   # 若用 firewalld
```

- `no_root_squash` 让客户端 root 保持 root 权限，**高风险**，只在受控网络用；默认 `root_squash` 会把客户端 root 映射成 nobody；`all_squash` 所有用户都映射；
- `sync` 更安全但慢；`async` 快但崩溃可能丢写；NFSv4 只开 2049/TCP + UDP（部分实现）；NFSv3 还要 rpcbind(111)、mountd 等，防火墙更麻烦，优先 NFSv4；
- `exportfs -ra` 重新加载 exports；修改共享目录权限/属主要让客户端能写，注意 `uid/gid` 在两端一致（或配 LDAP/同 UID 用户）。

**客户端**：

```bash
sudo apt install nfs-common                     # RHEL: dnf install nfs-utils
showmount -e <服务器IP>                          # 看服务器导出了什么（NFSv3 用，可能被防火墙拦）
sudo mkdir -p /mnt/share
sudo mount -t nfs4 <服务器IP>:/srv/nfs/share /mnt/share
findmnt -T /mnt/share
```

```text
# /etc/fstab
<服务器IP>:/srv/nfs/share  /mnt/share  nfs4  defaults,_netdev,nofail,noatime  0  0
```

- 挂载卡住：`mount` 用 `hard,timeo=600,retrans=2`（默认）会在服务器失联时卡 IO，`soft` 返回错误但可能丢数据；网络盘不适合放数据库/关键写入；
- `mount.nfs: access denied by server`：exports 网段/主机名、`/etc/exports` 后没 `exportfs -ra`、NFSv4 客户端用 `showmount` 看到的 pseudo root 路径不对；看服务端 `/var/log/syslog`/`messages`；
- 权限映射：客户端文件属主由服务端 uid/gid 决定，可用 `id` 对照；写不进去查目录权限 + `root_squash`；
- 无需时先 `umount /mnt/share` 再停服务；`lsof +f -- /mnt/share` 看谁占用（`umount: target is busy`）。

## 5. CIFS/SMB 与 SSHFS

**SMB/CIFS（Windows 共享 / NAS）**：

```bash
sudo apt install cifs-utils                     # RHEL: dnf install cifs-utils
```

```text
# /root/.smbcred（chmod 600，只有 root 能读）
username=<你的共享用户>
password=<你的密码>
domain=<可选域名>
```

```bash
sudo chmod 600 /root/.smbcred
sudo mkdir -p /mnt/share
sudo mount -t cifs //<服务器IP>/share /mnt/share \
  -o credentials=/root/.smbcred,uid=1000,gid=1000,iocharset=utf8,vers=3.0
findmnt -T /mnt/share
```

```text
# /etc/fstab（不要把账号密码直接写进 fstab）
//<服务器IP>/share  /mnt/share  cifs  credentials=/root/.smbcred,uid=1000,gid=1000,iocharset=utf8,vers=3.0,_netdev,nofail  0  0
```

- `vers=` 按服务器支持选 `3.1.1` / `3.0` / `2.1`（旧设备可能要 `1.0`，但 SMB1 不安全且常被禁用）；`uid`/`gid` 填 Linux 侧想要的属主；
- 连不上：`smbclient -L //<服务器IP> -U <你的共享用户>` 测试；看 `dmesg`/`mount -v` 报错；`-13 Permission denied` 是账号/权限，`-2 No such file` 是共享名/路径，`-112 Host is down` 是网络/445 被封；
- Windows 服务器要求 SMB 签名/加密时加 `seal`/`sign`；NAS 的 `uid/gid` 映射不匹配会导致写权限问题；
- 卸载 `sudo umount //<服务器IP>/share`；`umount: target is busy` 用 `lsof +f -- /mnt/share`（或 `fuser -m /mnt/share`）找占用进程。

**SSHFS（通过 SSH 挂载远端目录，不需要 root 开 NFS）**：

```bash
sudo apt install sshfs
mkdir -p ~/mnt/remote
sshfs <你>@<服务器IP>:/srv/data ~/mnt/remote
ls ~/mnt/remote
fusermount3 -u ~/mnt/remote       # 卸载；没有 fusermount3 用 fusermount -u 或 umount
```

- 常用选项：`-o reconnect,ServerAliveInterval=15,ServerAliveCountMax=3,IdentityFile=~/.ssh/id_ed25519`；写 `~/.ssh/config` 别名后 `sshfs prod:/srv/data ~/mnt/remote`；
- 性能比 NFS 差，适合临时查看/小文件，不适合数据库/构建缓存；断线后要重新挂载；
- 需要服务端 `sshd` 与 SFTP 子系统；权限仍按远端用户；挂载点受 FUSE 限制（`allow_other` 需配置 `user_allow_other`，一般不用）。

## 6. 磁盘配额 quota

限制用户/组/项目的容量（块数）与文件数（inode）。**ext4 与 xfs 配置方式不同**。

**ext4：**

```bash
# 1) 挂载选项启用配额（fstab 或重挂载）
sudo mount -o remount,usrquota,grpquota /data
findmnt -no OPTIONS /data | tr ',' '\n' | grep quota
# fstab 的 options 里加 usrquota,grpquota，然后 mount -a

# 2) 初始化/开启配额（需先卸载再 quotacheck 较稳；在线也行但可能慢）
sudo quotacheck -cum /data
sudo quotaon -v /data
# 3) 设限额（单位为 KB 与 inode 数）
sudo edquota -u alice
sudo setquota -u alice 102400 204800 500 1000 /data    # 软块 100M / 硬块 200M / 软文件 500 / 硬文件 1000
# 4) 查看
sudo repquota -s /data
quota -s -u alice
```

**xfs：**

```bash
sudo mount -o remount,uquota /data                # fstab 加 uquota（或 usrquota）
sudo xfs_quota -x -c 'report -h' /data
sudo xfs_quota -x -c 'limit bsoft=100m bhard=200m isoft=500 ihard=1000 alice' /data
sudo xfs_quota -x -c 'timer -v' /data             # 查看宽限期
```

- 软限制可临时超过（默认宽限 7 天），硬限制绝不能超过；`edquota -t` / `xfs_quota 'timer'` 改宽限期；
- 配额只对启用了配额的文件系统生效；不启用的盘超了也不拦；项目配额（XFS project quota）用于多租户目录；
- 超配额时应用会看到 `Disk quota exceeded`（EDQUOT）；`df`（按文件系统总量）不一定反映单用户配额；
- 配额是“事后限制”，不是容量规划：配合 [磁盘与文件清理](/linux/disk-cleanup.html) 与备份；配额目录在 NFS 上要服务端启用配额并通过 rpc 生效，较复杂。

## 7. 云盘扩容与数据盘迁移

**云盘扩容（根盘/数据盘）完整顺序：**

```bash
# 0) 云控制台先把云盘扩到更大（或挂载一块新盘）；确认实例内看到新容量
lsblk
# 1) 扩分区（若有分区表）
sudo apt install cloud-guest-utils    # RHEL: dnf install cloud-utils-growpart
sudo growpart /dev/vda 1              # 设备与分区号按 lsblk 看：nvme0n1p1 → /dev/nvme0n1 1
# 2) 扩文件系统
sudo resize2fs /dev/vda1              # ext4；xfs 用 sudo xfs_growfs /（挂载点）
# 3) LVM 上的根盘：先扩 PV，再扩 LV + 文件系统
sudo pvresize /dev/vda3
sudo lvextend -r -l +100%FREE /dev/ubuntu-vg/ubuntu-lv
# 4) 验证
df -h /; lsblk
```

- GPT 磁盘扩容后分区表备份头位置可能不对：`sudo sgdisk -e /dev/vda`（先备份/确认）；`growpart` 报 `NOCHANGE` 说明分区已占满/设备没扩成功；
- 只扩了云盘、没扩分区 → `lsblk` 里盘大小变了但分区没变，`df` 不变；只扩分区没扩文件系统 → `df` 仍不变；
- 先把数据盘/实例快照，扩容操作本身大多在线可做，但出错回滚靠快照。

**数据盘迁移到新盘（同机）：**

```bash
# 1) 新盘分区/格式化/挂载到 /mnt/new（见 [磁盘与文件系统](/linux/filesystems.html)）
sudo mount /dev/sdb1 /mnt/new
# 2) 停写服务后同步（保留权限/属主/ACL/扩展属性/软硬链）
sudo rsync -aHAX --numeric-ids --info=progress2 /data/ /mnt/new/
# 3) 校验：对比文件数与大小/抽查关键文件
sudo find /data -type f | wc -l; sudo find /mnt/new -type f | wc -l
sudo du -sh /data /mnt/new
# 4) 切换：停服务 → umount /data → 更新 fstab（新 UUID）→ mount /data → 起服务验证
sudo blkid /dev/sdb1
# 5) 稳定运行一段时间后再回收旧盘/快照
```

- `rsync -a` 保留权限/时间/软链；`-H` 硬链接、`-A` ACL、`-X` xattr（SELinux 上下文）；`--numeric-ids` 避免 uid/gid 映射变化；有数据库要先停库或按数据库工具备份恢复，**不要直接 rsync 正在写的数据库目录**；
- 不要直接改原盘 UUID 来“强迫”挂载；fstab 错误会导致启动进 emergency（见 [启动、内核与硬件](/linux/boot-kernel.html)）；
- 跨机迁移：先传快照/备份，再同步、切换 DNS/入口；带宽有限时用 `rsync` 增量跑两轮缩短停写时间。

## 8. swap 与 tmpfs 进阶

**swap 文件/分区：**

```bash
swapon --show
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
# fstab: /swapfile none swap sw 0 0
sudo sysctl vm.swappiness=10                    # 临时；默认值因内核/发行版而异（常见 60）
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf
sudo sysctl -p /etc/sysctl.d/99-swap.conf
# 删掉 swapfile
sudo swapoff /swapfile && sudo rm /swapfile
```

- btrfs 用 `sudo btrfs filesystem mkswapfile --size 2g /swapfile`（不要 `fallocate`）；某些文件系统上 `fallocate` 的 swapfile 可能不被 `swapon` 接受，改用 `dd if=/dev/zero of=/swapfile bs=1M count=2048`；
- `vm.swappiness=10` 减少匿名页换出；0 不是禁用 swap（仍可能换出），禁用只能 `swapoff`；服务器内存足够时可留少量 swap + 低 swappiness；桌面/小内存可设高一些；
- `zram`（内存压缩 swap，`zramctl`）可提升低内存桌面体验；服务器上要实测 CPU 开销；
- 判断是否换页压力：`vmstat 1` 的 `si`/`so`、`sar -r -S 1`、`/proc/vmstat` 的 `pgmajfault`/`pgscan`；OOM 见 [性能监控与调优](/linux/performance.html)。

**tmpfs：**

```bash
sudo mount -t tmpfs -o size=1G,mode=1777 tmpfs /mnt/tmp
findmnt /tmp /dev/shm /run
df -hT /tmp /dev/shm
```

- fstab 示例：`tmpfs /tmp tmpfs defaults,noatime,nodev,nosuid,noexec,mode=1777,size=2G 0 0`；是否把 `/tmp` 放 tmpfs 看内存与需求（大文件临时目录/打包会吃内存导致 OOM）；
- `/dev/shm` 是共享内存文件系统，容器默认 64M（`docker run --shm-size=1g` 调整）；数据库/浏览器/ML 框架可能用到；
- tmpfs 不支持持久化，重启/卸载即丢；不要放 swapfile/数据库数据目录。

> 相关：[磁盘、分区与文件系统](/linux/filesystems.html)、[磁盘与文件清理](/linux/disk-cleanup.html)、[备份恢复与灾难演练](/linux/backup.html)、[Linux 权限系统](/linux/permissions.html)（挂载选项、目录权限）、[启动、内核与硬件](/linux/boot-kernel.html)（救援与 initramfs）、[服务专题：Linux 系统侧](/linux/services.html)。