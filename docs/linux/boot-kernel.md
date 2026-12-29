# 启动、内核与硬件

这一页覆盖从按下电源到登录的链路，以及内核参数、模块、GRUB、硬件信息和启动失败救援。日常不一定天天用，但机器起不来、内核升级、加新硬盘/网卡、需要开转发或调参数时都用得上。

## 1. BIOS/UEFI 与 Secure Boot

| | 传统 BIOS + MBR | UEFI + GPT |
| --- | --- | --- |
| 分区表 | MBR（≤2TB，主分区最多 4 个） | GPT（大容量、多分区、有备份表） |
| 引导方式 | 读磁盘 MBR 里的引导代码（GRUB stage1） | 读 EFI 系统分区里的 `.efi` 程序（如 `grubx64.efi`） |
| 启动项 | 由引导代码决定 | 固件里的启动项（`efibootmgr` 看/改） |
| 必备分区 | 无 | ESP（FAT32，通常 `/boot/efi`，约 512MB） |
| 现代机器 | 兼容/CSM 模式 | 默认；Secure Boot 常见 |

```bash
[ -d /sys/firmware/efi ] && echo "UEFI 启动" || echo "Legacy BIOS 启动"
sudo efibootmgr -v                    # UEFI 启动项（顺序、路径）
mokutil --sb-state                    # Secure Boot 状态（mokutil 包；没有命令就装）
sudo lsblk -o NAME,SIZE,FSTYPE,MOUNTPOINTS /boot/efi
```

**Secure Boot** 只加载签名的引导程序/内核/模块。Ubuntu、RHEL/Fedora 的官方内核已签名，通常开箱可用；问题多来自**第三方驱动**（NVIDIA、VirtualBox、无线网卡）：

- 看 `dmesg | grep -i -E 'secure boot|lockdown|module verification'`；
- **自己签模块**：生成 MOK（Machine Owner Key）→ `sudo mokutil --import MOK.der` → 重启在 MOK Manager 里录入 → 再 `modprobe`；DKMS 驱动（NVIDIA）会提示配置 MOK；
- 临时关 Secure Boot 在固件设置里（会影响 BitLocker/双系统启动，谨慎）；服务器上不要为了装一个驱动长期关掉安全启动。

## 2. GRUB2

GRUB 读 `/boot/grub/grub.cfg`（RHEL 系多在 `/boot/grub2/grub.cfg`，UEFI 下 `/boot/efi/EFI/*/grub.cfg`），**不要手改 grub.cfg**，改 `/etc/default/grub` 和 `/etc/grub.d/` 后重新生成。

```bash
# Debian / Ubuntu
sudoedit /etc/default/grub
sudo update-grub                  # 等价于 grub-mkconfig -o /boot/grub/grub.cfg
# RHEL / Rocky / Alma
sudoedit /etc/default/grub
sudo grub2-mkconfig -o /boot/grub2/grub.cfg      # UEFI 常见路径 /boot/efi/EFI/rocky/grub.cfg
# RHEL 系临时改内核参数（会同步到默认启动项）
sudo grubby --update-kernel=ALL --args="quiet console=ttyS0,115200"
sudo grubby --default-kernel
```

`/etc/default/grub` 常用项：

```text
GRUB_DEFAULT=0                       # 默认启动项（子菜单用 "1>2" 语法）
GRUB_TIMEOUT=5                       # 等待秒数；0 不等待
GRUB_CMDLINE_LINUX_DEFAULT="quiet splash"   # 默认参数（如加上 nomodeset 排查显卡）
GRUB_CMDLINE_LINUX="crashkernel=auto"       # 始终传入（常见于 RHEL）
```

- 改内核参数也可在开机 GRUB 菜单按 `e` 编辑 `linux`/`linuxefi` 行末尾，`Ctrl+X`/`F10` 启动——**只对本次生效**，适合临时救援；改错了重启即可恢复；
- 常见启动参数：`ro`/`rw`、`quiet`、`splash`、`nomodeset`（禁用显卡模式设置，装 NVIDIA/黑屏时排查）、`console=ttyS0`（串口控制台）、`systemd.unit=rescue.target`、`init=/bin/bash`、`rd.break`；
- 重装/迁移后引导项丢失：`sudo grub-install --target=x86_64-efi --efi-directory=/boot/efi --bootloader-id=<名字>`（UEFI）或 `grub-install /dev/sda`（Legacy，确认盘）；再 `update-grub`。UEFI 下还可 `efibootmgr -c` 新建启动项/`-o` 调顺序；
- 双系统时间问题：Windows 用本地时间，Linux 默认 RTC 用 UTC；`timedatectl set-local-rtc 0` 让 Linux 用 UTC，或按 [时间与时区](/linux/time.html) 处理，详见 [桌面 Linux](/linux/desktop.html)。

## 3. 内核、initramfs 与启动参数

```bash
uname -r                                    # 正在运行的内核
ls -lh /boot/vmlinuz-* /boot/initrd.img-*   # Ubuntu/Debian 内核与 initramfs
ls -lh /boot/vmlinuz-* /boot/initramfs-*.img # RHEL 系
cat /proc/cmdline                           # 实际生效的内核启动参数
ls /lib/modules/                            # 每个内核一套模块
dmesg -T | head -50                         # 内核启动日志（带人类时间）
journalctl -k -b                            # 本次启动的内核日志
```

- **内核**（`vmlinuz-*`）负责驱动/调度/文件系统；**initramfs**（`initrd.img-*`/`initramfs-*.img`）是一个临时根，里面装着挂载真正根文件系统所需的驱动（NVMe/RAID/LVM/LUKS/网卡等），挂载完切换根再启动 `systemd`；
- 内核自带/加载的模块在 `/lib/modules/$(uname -r)/`；改 `/etc/modprobe.d/`、重新生成 initramfs 时需要 `update-initramfs`/`dracut`；
- 参数在 GRUB 的 `linux` 行（`ro quiet ...`）；`/proc/cmdline` 是最终结果，不要只看 `/etc/default/grub`；
- 装新内核后**必须重启**才生效（`uname -r` 看当前运行值）；容器里的 `uname -r` 是宿主内核（容器不能换内核）。

## 4. 内核模块：lsmod / modprobe / blacklist

```bash
lsmod                                 # 已加载模块（名字/大小/被谁用）
modinfo <模块名>                       # 描述、参数、依赖、文件路径
sudo modprobe <模块名>                 # 加载（自动处理依赖）
sudo modprobe -r <模块名>              # 卸载（若没人用）
sudo rmmod <模块名>                    # 直接卸载（不处理依赖）
lspci -k | grep -A3 -i 'vga\|network'  # 设备当前用的内核驱动
```

**持久化配置**（`/etc/modprobe.d/*.conf`）：

```text
blacklist nouveau                      # 禁止 udev/modprobe 自动加载（如装 NVIDIA 闭源驱动时）
options <模块名> 参数=值                # 模块参数
# 注意 blacklist 只阻止自动加载（别名触发），不能阻止被别的模块依赖时加载；
# 要彻底阻止：install <模块名> /bin/false
```

```bash
# 开机自动加载模块（非设备触发）
echo "<模块名>" | sudo tee /etc/modules-load.d/<名字>.conf
# RHEL 系也可 /etc/modules-load.d/，老旧写 /etc/rc.local 的方式不推荐
sudo depmod -a                        # 重建模块依赖索引（手动放模块后）
```

- 模块文件 `.ko`（或压缩 `.ko.xz/.ko.zst`）在 `/lib/modules/$(uname -r)/kernel/...`；自己编译的模块要放对版本目录并 `depmod`；
- 模块加载失败：`dmesg | tail` 看 `unknown symbol`/`Invalid module format`/`Operation not permitted`（后者可能是 Secure Boot 拒签）；
- 不要随便卸载正在用的模块（网卡/存储/文件系统），先 `lsmod | grep <模块>` 看 `Used by` 是否非 0。

## 5. sysctl 与 `/proc/sys`

内核参数运行时接口在 `/proc/sys/...`，`sysctl` 是读写它的工具。**持久化用 `/etc/sysctl.d/99-*.conf`**（不要只写 `/etc/sysctl.conf`，有些发行版已拆到 `sysctl.d`）。

```bash
sysctl -a | less                       # 全部参数（很多）
sysctl net.ipv4.ip_forward             # 查一个
sudo sysctl -w net.ipv4.ip_forward=1   # 临时改（重启/重载后失效）
echo 'net.ipv4.ip_forward = 1' | sudo tee /etc/sysctl.d/99-net.conf
sudo sysctl -p /etc/sysctl.d/99-net.conf   # 只加载这个文件；sudo sysctl --system 加载全部
```

| 参数 | 作用 | 备注 |
| --- | --- | --- |
| `net.ipv4.ip_forward=1` | 开启 IPv4 转发（路由器/容器/NAT/网关） | 需要时打开；安全上限制来源 |
| `net.core.somaxconn=4096` | 监听队列上限 | 高并发服务配合应用 backlog |
| `net.ipv4.tcp_tw_reuse=1` | 复用 TIME_WAIT 端口（出站连接多时） | 不要用已废弃的 `tcp_tw_recycle` |
| `net.ipv4.tcp_max_syn_backlog` | SYN 队列 | 防 SYN 洪水还要配合防火墙 |
| `net.ipv4.ip_local_port_range` | 客户端临时端口范围 | 高并发出站连接可调大 |
| `fs.file-max=1000000` | 系统级文件句柄上限 | 进程级还是看 ulimit/`LimitNOFILE` |
| `vm.swappiness=10` | 换出倾向 | 见 [高级存储](/linux/storage-advanced.html) |
| `kernel.pid_max=4194304` | 最大 PID | 一般不用动；容器密集时注意 |
| `net.ipv6.conf.all.disable_ipv6=1` | 禁用 IPv6 | 只在确实不需要时；可能影响一些服务 |
| `net.bridge.bridge-nf-call-iptables=1` | 桥接流量走 iptables | 容器/网桥场景；现代 nft 环境先看文档 |

- 改网络参数前 `sysctl -a > /root/sysctl-before.txt` 留快照；**不要复制来历不明的一整段“性能调优”**；
- `/proc/sys` 与 `sysctl` 是同一个东西；容器里能改的参数取决于命名空间/只读挂载（`/proc/sys` 常为只读）；
- 有些参数重启后由 systemd/云镜像重新设置（`/usr/lib/sysctl.d/`、`/run/sysctl.d/`），优先级：`/etc/sysctl.d/` 覆盖 `/usr/lib/sysctl.d/`；`sysctl --system` 按文件名顺序加载。

## 6. `/proc`、`/sys` 与 dmesg

`/proc` 偏进程与内核状态，`/sys` 偏设备/驱动/电源/总线（sysfs）。常看：

```bash
cat /proc/cpuinfo | grep -m1 'model name'
nproc
cat /proc/meminfo | head
cat /proc/loadavg; uptime
cat /sys/class/net/eth0/operstate       # 网卡 up/down（名字按 ip link 看）
ls /sys/class/net/
cat /sys/block/sda/queue/scheduler      # IO 调度器（sda 按 lsblk）
ls /sys/fs/cgroup/                      # cgroup v2 根
cat /sys/fs/cgroup/.../memory.max
dmesg -T --level=err,warn | tail -50    # 只看错误/警告
dmesg -w                                # 实时跟踪内核消息（Ctrl+C 退出）
```

- `dmesg` 内容环形缓冲区有限，开机早的消息可能被冲掉；`journalctl -k -b` 通常更全；
- `/proc/sys` 见上；`/proc/interrupts`、`/proc/softirqs` 看中断，`/proc/meminfo`、`/proc/vmstat` 看内存，`/proc/net/*` 看网络栈；
- 云主机上部分 `/sys`/dmidecode 信息是虚拟化的假数据，属正常。

## 7. udev 规则

udev 监听内核设备事件，创建 `/dev` 节点、设置权限/属组、触发规则（重命名网卡、挂载、设权限）。

```bash
udevadm info --query=all --name=/dev/sdb        # 看设备属性（ID_*、SUBSYSTEM、ATTRS）
udevadm monitor --udev                          # 实时看设备事件（插拔 U 盘/网卡）
# 规则放 /etc/udev/rules.d/99-<名字>.rules；文件名数字越小越早
sudo udevadm control --reload-rules
sudo udevadm trigger --action=add /sys/class/net/eth0   # 重新触发（谨慎：会重复执行 add 规则）
```

```text
# /etc/udev/rules.d/99-usb-serial.rules
# 给所有 USB 串口设备 dialout 组、0660 权限（不用 root 也能访问）
SUBSYSTEM=="tty", KERNEL=="ttyUSB*", GROUP="dialout", MODE="0660"
```

- 规则语法：`==` 匹配、`=` 赋值、`+=`/`-=` 追加/移除；用 `ATTRS{}` 匹配父设备属性（如 `idVendor`/`idProduct`），`ATTR{}` 匹配当前设备；用 `lsusb` 查 VID:PID；
- 常见用途：串口/烧录器权限、网卡命名（`NAME=`）、自动挂载（更推荐 udisks/systemd）、屏蔽设备；网卡改名规则是 `SUBSYSTEM=="net", ACTION=="add", ATTR{address}=="<MAC>", NAME="eth0"`（MAC 用 `ip link` 查，别写错）；
- 改完必须 `reload-rules` + 重新触发或重插设备；规则写错可能让设备没权限——先在测试机试；不要给整个 `/dev` 777。

## 8. 硬件信息速查

```bash
lscpu                                   # CPU 型号/核数/线程/架构/虚拟化支持
lscpu | grep -E 'Model name|^CPU\(s\)|Thread|Core|Socket|Virtualization'
lspci -nnk                              # PCI 设备 + 驱动（显卡/网卡/存储控制器）
lspci -k | grep -A3 -i 'vga\|3d\|audio\|network'
lsusb                                   # USB 设备；lsusb -t 树状看速率
lsusb -tv
sudo dmidecode -t system                # 厂商/型号/序列号（云主机可能不可信）
sudo dmidecode -t memory | grep -E 'Size|Speed|Type:|Manufacturer' | head -20
lsmem                                   # 内存地址范围/在线状态（部分环境不支持）
lsblk -fp                               # 磁盘/分区/文件系统/UUID/挂载
free -h                                 # 内存与 swap
sudo lshw -short                        # 总览（需 lshw 包）
inxi -Fxxxz                             # 一键系统信息（可选；apt install inxi）
```

- 服务器/云主机看 CPU/内存/磁盘规格以控制台为准，系统内可能被虚拟化截断（如 `dmidecode` 显示 QEMU）；`lscpu` 的 `Hypervisor vendor` 说明是虚拟机；
- 换硬件/加盘后 `lsblk` 不出现：查 `dmesg`（是否识别、是否有 I/O 错误）、`/sys/block`、RAID/云控制台是否挂载；
- 显卡/网卡驱动/固件问题见下一节；`lspci -k` 的 `Kernel driver in use` 为空通常是没驱动/被 blacklist/模块没加载。

## 9. 内核升级与旧内核清理

```bash
# Debian/Ubuntu
sudo apt update
sudo apt full-upgrade -y                  # 或 apt install linux-image-generic linux-headers-generic
dpkg -l 'linux-image-*' | grep '^ii'
apt list --installed | grep '^linux-image'
# RHEL 系
sudo dnf upgrade --refresh -y             # 或 dnf update kernel
rpm -qa kernel kernel-core | sort
```

- 升级内核后重启，再 `uname -r` 确认；`ubuntu` 默认保留当前与上一版内核，`sudo apt autoremove --purge` 清理**不再被依赖**的旧内核（**确认不会删掉正在运行的内核与必要的 headers**；不确定先 `apt-get autoremove --dry-run`）；
- 内核 headers 是 DKMS 驱动/模块编译所需：`linux-headers-$(uname -r)`（RHEL 的 `kernel-devel`/`kernel-headers`）；只删旧 `linux-image-*` 别误删 headers 导致下次驱动编译失败；
- **`/boot` 单独分区且空间小**是升级失败常见原因（`No space left on device`）：先 `df -h /boot`，清理旧内核，或扩容 `/boot`；
- RHEL：`grubby --default-kernel` 看默认启动内核、`grubby --set-default /boot/vmlinuz-<版本>` 切换；`dnf remove kernel-core-<旧版本>` 或 `dnf repoquery --installonly` 查可清理项；
- 不想自动升级内核：`apt-mark hold linux-image-generic linux-headers-generic`（记得以后手动 `unhold` 更新安全补丁）；RHEL `dnf versionlock kernel`；
- **不要在运行中手工替换 `/boot/vmlinuz-$(uname -r)`**；内核升级异常时从 GRUB 的 `Advanced options` 选上一版启动排查。

## 10. 启动失败与救援

**按顺序定位：**

1. 能否到 GRUB 菜单？不能 → 固件/启动顺序/ESP/GRUB 问题；
2. 选内核后卡住/黑屏？在 GRUB 里去掉 `quiet splash` 看日志，加 `nomodeset` 排查显卡；串口/云控制台看输出；
3. 到 `emergency mode` / `rescue`：按屏幕提示输入 root 密码，看 `journalctl -b -p err`，常见是 `/etc/fstab` 写错、根文件系统损坏、LVM/LUKS 未解锁；
4. 能登录但服务挂：见 [systemd](/linux/systemd.html) 的启动失败排查。

**GRUB 命令行/恢复 shell 常用操作：**

```bash
# 进入 shell 后先看根是否只读
findmnt -no OPTIONS /
sudo mount -o remount,rw /          # 只读时尝试重新读写挂载
journalctl -b -p err --no-pager | tail -50
cat /etc/fstab
systemctl --failed --no-pager
# 修 fstab：注释错误行，或加 nofail；然后
systemctl daemon-reload
mount -a
reboot
```

- `init=/bin/bash`：没有 systemd、没有网络、没有登录服务，只有 shell；通常要先 `mount -o remount,rw /`，改完 `exec /sbin/init` 或 `reboot -f`；
- `rd.break`（RHEL 系）：initramfs 里停住，`mount -o remount,rw /sysroot`、`chroot /sysroot`，改 root 密码/修 fstab；改完 `touch /.autorelabel`（SELinux 开启时改密码要重打标签）、`exit` 两次重启；
- 忘了 root 密码（物理/控制台可进 GRUB）：`init=/bin/bash` 或 `rd.break` 后 `passwd root`；这只有在能碰控制台时才可行——**云主机一定要保留密钥登录**，不要只靠 root 密码；
- 进不了系统但数据重要：用 Live CD/U 盘或云的救援模式启动，挂载原系统盘**只读**先拷数据，再修；
- 从 Live 环境修 GRUB（示例路径按 `lsblk` 调整）：

```bash
sudo mount /dev/vda2 /mnt                # 根分区
sudo mount /dev/vda1 /mnt/boot/efi       # ESP（UEFI）；Legacy 可能单独挂 /boot
sudo mount --bind /dev /mnt/dev
sudo mount --bind /proc /mnt/proc
sudo mount --bind /sys /mnt/sys
sudo mount --bind /run /mnt/run
sudo chroot /mnt
# 在 chroot 里：
update-grub            # 或 grub2-mkconfig -o /boot/grub2/grub.cfg
grub-install --target=x86_64-efi --efi-directory=/boot/efi --bootloader-id=ubuntu
update-initramfs -u -k all
exit
```

- 引导项修复工具 `boot-repair`（Ubuntu 桌面/PPA）可一键排查，但先理解它在改什么；服务器/生产优先手工修；
- **云主机**：控制台 VNC/串口、云平台的救援模式/挂载系统盘修复；先快照；不要在没有控制台访问的情况下做会进救援模式的 fstab 改动。

## 11. 内核编译与模块开发

自己编译内核/写内核模块通常用于驱动适配、学习内核、特定补丁，日常运维不需要。要点：

```bash
sudo apt install build-essential libncurses-dev bison flex libssl-dev libelf-dev dwarves
# 或 RHEL: dnf install gcc make ncurses-devel bison flex elfutils-libelf-devel openssl-devel dwarves
zcat /proc/config.gz 2>/dev/null | head    # 有些内核提供当前配置；也可 /boot/config-$(uname -r)
cp /boot/config-$(uname -r) .config
make olddefconfig
make menuconfig
make -j"$(nproc)"
sudo make modules_install
sudo make install
sudo update-initramfs -u -k all             # Debian/Ubuntu；RHEL 用 dracut
sudo update-grub                            # 或 grub2-mkconfig
```

- 编译前备份/确认有可回退的旧内核；Secure Boot 下自编译内核需签名（否则无法启动/加载模块）；
- 内核模块：`obj-m += hello.o` 的 Makefile + `make -C /lib/modules/$(uname -r)/build M=$(pwd) modules`；加载 `sudo insmod hello.ko` / `modprobe`；卸载 `rmmod`；
- 学习顺序：先会看文档/调参数/装发行版内核，再学模块；内核机制与 eBPF 等见 [内核与底层进阶](/linux/kernel.html)。

## 12. 显卡/无线驱动与微码（桌面相关）

```bash
lspci -nnk | grep -A3 -Ei 'vga|3d|network'
dmesg -T | grep -iE 'firmware|microcode|i915|amdgpu|nouveau|iwlwifi' | head -30
sudo apt install linux-firmware intel-microcode amd64-microcode   # 按 CPU/网卡需要装
ubuntu-drivers devices                      # Ubuntu 推荐驱动
sudo ubuntu-drivers autoinstall             # 或安装指定版本 nvidia-driver-<版本>
nvidia-smi                                  # 装好 NVIDIA 驱动后验证
rfkill list                                 # 无线/蓝牙是否被硬/软禁用
nmcli device wifi list                      # NetworkManager 扫描
```

- NVIDIA：Ubuntu 可用 `ubuntu-drivers`；RHEL 需要 `epel-release` + NVIDIA 官方 repo 或 RPM Fusion；Secure Boot 下 DKMS 模块要注册 MOK；装驱动/切换显卡后重启；
- 无线：`lspci -k` 看驱动是否加载；缺少固件看 `dmesg | grep -i firmware`；`rfkill unblock wifi` 解软禁用；NetworkManager 未管理设备时 `nmcli device status` 看是否 `unmanaged`（`/etc/NetworkManager/NetworkManager.conf` 的 `managed`）；
- 微码（CPU 漏洞修复/稳定性）：Debian/Ubuntu 装 `intel-microcode`/`amd64-microcode` 并重启；RHEL 用 `microcode_ctl`；`dmesg | grep -i microcode` 验证；
- 桌面常见黑屏/发热/显卡切换等见 [桌面 Linux](/linux/desktop.html)；服务器一般不需要显卡驱动（除 GPU 计算/直通）。

> 相关：[systemd 与系统启动](/linux/systemd.html)、[目录结构（FHS）](/linux/filesystem.html)（`/proc`、`/sys`）、[高级存储与网络文件系统](/linux/storage-advanced.html)（LUKS/initramfs 解锁）、[性能监控与调优](/linux/performance.html)（sysctl）、[内核与底层进阶](/linux/kernel.html)、[桌面 Linux](/linux/desktop.html)。