# 磁盘、分区与文件系统

日常要会：看磁盘/分区、挂载/卸载、格式化、看 inode、软硬链接，以及排查“磁盘满 / 挂载没生效 / 空间没释放”。清理文件的命令见 [磁盘与文件清理](/linux/disk-cleanup.html)。

## 1. 先认识设备名

| 名字 | 说明 |
| --- | --- |
| `/dev/sda`、`/dev/sdb` | SATA/SAS/USB 磁盘，字母按识别顺序 |
| `/dev/nvme0n1` | NVMe SSD；分区是 `nvme0n1p1`、`nvme0n1p2` |
| `/dev/vda` | 虚拟磁盘（KVM/QEMU 等） |
| `/dev/sr0` | 光驱；`/dev/loopN` 回环设备（ISO/squashfs） |
| `/dev/mapper/xxx`、`/dev/dm-N` | LVM / 加密（LUKS）映射出的逻辑设备；`/dev/mdN` 软件 RAID |

```bash
lsblk -fp                          # 树状看磁盘、分区、文件系统、UUID、挂载点（最常用）
lsblk -o NAME,SIZE,FSTYPE,UUID,MOUNTPOINTS   # 老系统没有 MOUNTPOINTS 用 MOUNTPOINT
sudo fdisk -l                      # 分区表（只读查看）；parted -l 也可以
sudo blkid                         # 设备 UUID、类型（写 /etc/fstab 用）
df -hT                             # 已挂载文件系统的空间使用
df -i                              # inode 使用（空间够但 inode 满也写不进）
findmnt                            # 树状看挂载及来源；findmnt -T /path 看某路径属于哪个文件系统
```

## 2. 分区 → 格式化 → 挂载（新盘流程，务必确认设备名！）

> **危险操作**：`fdisk` / `mkfs` 会擦除数据。先 `lsblk` 三遍确认目标盘（是 `/dev/sdb` 而不是 `/dev/sda`）；云上还要在控制台确认这块盘没有在用。GPT 分区用 `gdisk` 或 `parted`，2TB 以上或 UEFI 机器推荐 GPT。

```bash
# 1) 分区（交互）：n 新建 → 默认选项 → w 写入
sudo fdisk /dev/sdb

# 2) 格式化（选一种）
sudo mkfs.ext4 /dev/sdb1
sudo mkfs.xfs /dev/sdb1          # RHEL 默认；xfs 不能缩容，只能扩

# 3) 挂载
sudo mkdir -p /data
sudo mount /dev/sdb1 /data

# 4) 开机自动挂载：写 /etc/fstab（用 UUID 更稳，设备名可能变）
sudo blkid /dev/sdb1
# 在 /etc/fstab 加一行：
# UUID=xxxx-xxxx /data ext4 defaults,noatime 0 2
sudo mount -a     # 测试 fstab（改坏 fstab 可能开不了机：先备份、先 mount -a 验证）
```

- fstab 字段：`设备(UUID=… 或 /dev/…) 挂载点 类型 选项 dump fsck顺序`；
- 常用选项：`defaults`（rw,suid,dev,exec,auto,nouser,async）、`nofail`（挂载失败不阻塞开机）、`noatime`（不写访问时间，SSD/性能）、`noexec`、`nosuid`、`nodev`；
- 卸载：`sudo umount /data`（或设备名）；提示 `target is busy` 用 `sudo lsof +f -- /data` 或 `sudo fuser -vm /data` 找占用进程（退出该目录、停服务）；
- 扩容后：ext4 用 `sudo resize2fs /dev/sdb1`，xfs 用 `sudo xfs_growfs /data`（在线可扩）；xfs 不支持缩容；
- 格式化是重建文件系统，不是“清空目录”；往已有数据的挂载点下面挂新盘会把原来的文件“盖住”（数据还在，但看不到），所以要小心；
- 新盘在云控制台挂载后，`lsblk` 能看到设备但没文件系统、没挂载点——这是正常的“裸盘”。

## 3. 文件系统类型怎么选

| 文件系统 | 特点 | 适用 |
| --- | --- | --- |
| ext4 | 稳定、通用、可缩容（先卸载）、工具成熟 | 通用 / 云盘 / 系统盘 |
| xfs | RHEL 默认、大文件与并发好、不能缩容 | 数据盘、日志 / 大文件 |
| btrfs | 快照、子卷、压缩、校验（COW） | 需要快照 / 高级特性 |
| tmpfs | 内存文件系统，重启即失 | `/run`、`/tmp`（部分）、临时数据 |
| overlay | 联合挂载 | 容器镜像层（容器里的根就是 overlay） |
| vfat/exfat/NTFS | 跨平台，权限模型不同（不支持完整 Linux rwx） | U 盘 / 移动硬盘 |
| NFS / CIFS | 网络文件系统；NFS 的 `root_squash`、uid/gid 对齐问题 | 挂载 NAS / 共享存储 |

## 4. 空间去哪了：df 和 du 不一致？

- `df -h` 看的是文件系统的分配，`du` 按目录递归统计**可见文件**；
  - **已删除但未释放**：文件被进程打开着时 `rm`，`df` 仍占用，直到进程关闭句柄；`sudo lsof +L1`（或 `lsof | grep deleted`）找进程，重启 / 重载服务释放；
  - **挂载覆盖**：挂载前底层目录里有文件，挂载后看不到（`umount` 后才见），df/du 不一致；
  - **稀疏文件 / 硬链接**：du 按块、硬链接只算一次；`du -sh` 与 `ls -l` 大小不同；
  - **保留空间**：ext4 默认给 root 保留 5%（`tune2fs -m` 可调），df 的 Avail 比 Size-Used 少；
  - **inode 满**：`df -i` 显示 IUse% 100% 而 `df -h` 还有空间 → 小文件太多（session、缓存、邮件队列等），用 `find / -xdev -type f | wc -l` 或 `du --inodes` 找目录；
  - `du` 报权限错误 / 漏算：加 `sudo`；`du -x` 只统计同一文件系统。

```bash
du -sh /var/* 2>/dev/null | sort -hr | head
sudo lsof +L1 | head          # 已删除但仍在占用的文件
df -i
findmnt -T /var/lib/mysql     # 这个路径到底落在哪个文件系统/挂载点
```

## 5. 软链接与硬链接

```bash
ln -s /opt/app/current/app /usr/local/bin/app    # 软链接（符号链接；可跨文件系统、可指向不存在的目标）
ln file1 file2                                  # 硬链接（同一 inode 的另一个名字；不能跨文件系统、不能链目录）
ls -li file1 file2                              # 看 inode 号是否相同
stat file; readlink -f /usr/local/bin/app       # 软链接的真实路径
```

- 软链接是一条“路径记录”，权限看目标（链接自身的权限位无意义）；`ls -l` 第一列是 `l`；
- 硬链接只是目录项指向同一 inode：删除其中一个名字不会删数据，直到链接计数为 0 且无进程打开；
- 删除软链接用 `rm 链接名`，不要加尾斜杠（`rm -rf link/` 在不少实现里会跟随到目标目录）；`cp -a`/`rsync -a` 保留软链接，`cp -L` 复制目标文件。

## 6. 文件系统检查与挂载选项

```bash
sudo fsck /dev/sdb1                # ext 类：先 umount 再 fsck；xfs 用 xfs_repair（先卸载）
sudo tune2fs -l /dev/sdb1 | head   # ext 文件系统信息
findmnt -no OPTIONS /var           # 某挂载点的选项（ro / noexec / nosuid 等）
```

- ext4 异常断电后可能进入只读挂载（`dmesg` 有 EXT4-fs error、系统提示）→ 按提示 `fsck`（卸载 / 救援模式）；
- 安全相关挂载选项：`nosuid`、`noexec`、`nodev`（`/tmp`、`/var/tmp`、`/home` 可加，减少 SUID / 执行风险）；加上后即使权限是 755 也不能执行——排错时 `findmnt` 看一眼；
- `cat /proc/mounts` / `findmnt` 看所有挂载。

## 7. LVM / RAID / 加密（知道是什么即可）

- **LVM**：`pvcreate /dev/sdb` → `vgcreate vg0 /dev/sdb` → `lvcreate -L 50G -n data vg0` → 格式化 `/dev/vg0/data` → 挂载。好处：可在线扩逻辑卷（`lvextend -r`）与跨盘拼卷；
- **RAID**：硬件 RAID（云控制台/服务器 RAID 卡）或 `mdadm` 软件 RAID；`cat /proc/mdstat` 看状态；
- **加密**：LUKS（`cryptsetup luksFormat` / `cryptsetup open`）用于系统盘/数据盘加密；忘密码/丢 header 数据就没了；
- **云硬盘**：挂载裸盘后先 `lsblk` / `blkid` 确认没有数据再 `mkfs`。

> 相关：[磁盘与文件清理](/linux/disk-cleanup.html)、[目录结构（FHS）](/linux/filesystem.html)、[Linux 权限系统](/linux/permissions.html)（挂载选项、`/tmp`、文件权限）、[压缩与归档](/linux/compress.html)。
