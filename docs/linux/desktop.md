# 桌面 Linux（可选）

只在用 Linux 当桌面时看：桌面环境选择、Wayland/X11 与显卡驱动、中文环境、蓝牙/打印/摄像头、桌面软件安装、主题美化、常见桌面问题、双系统时间。服务器不需要这些（除了部分 GPU 驱动/中文显示）。

## 1. 桌面环境怎么选

| 桌面环境 | 特点 | 资源 | 适合 |
| --- | --- | --- | --- |
| **GNOME** | Ubuntu/Fedora 默认；现代、扩展生态；Wayland 默认 | 中高 | 大多数人、想要简洁/扩展 |
| **KDE Plasma** | 可定制性极强、功能全；Wayland 成熟中 | 中 | 想调外观/行为、多显示器/高级设置 |
| **XFCE** | 轻量、稳定、传统布局 | 低 | 老机器、虚拟机、远程桌面 |
| **Cinnamon / MATE** | 传统桌面布局（类 Windows/旧 GNOME） | 中/低 | 从 Windows 迁移、喜欢经典菜单/面板 |
| **Sway / Hyprland** | 平铺/Wayland 合成器、键盘流 | 低~中 | 愿意手写配置、追效率；学习曲线陡 |
| **无桌面/最小** | 只有 TTY | 极低 | 服务器；需要时再装桌面 |

```bash
echo "$XDG_CURRENT_DESKTOP"; echo "$XDG_SESSION_TYPE"   # 当前桌面/会话类型（wayland/x11）
cat /etc/os-release
# 安装桌面（示例，包名按发行版）：sudo apt install ubuntu-desktop / kubuntu-desktop / xubuntu-desktop
# 显示管理器：GDM（GNOME）/SDDM（KDE）/LightDM（XFCE 等）：/etc/X11/default-display-manager、systemctl status display-manager
# 切换默认显示管理器：sudo dpkg-reconfigure gdm3（Ubuntu）；或 lightdm/sddm
```

- 同一台机可以装多个桌面（登录界面选会话），但混装会带入大量依赖/主题冲突；**别在服务器上装桌面**（攻击面/资源/更新量）；
- 虚拟机里跑桌面：装 guest tools（`open-vm-tools-desktop`/`virtualbox-guest-x11`）、分配足够显存/内存、开 3D 加速按 hypervisor 支持；
- 远程桌面：xrdp/vnc 需要桌面环境与 X/会话支持；服务器优先 SSH/远程 IDE。

## 2. Wayland / X11 与显卡驱动

- **会话类型**：`echo $XDG_SESSION_TYPE`（`wayland`/`x11`）；登录界面（GDM/SDDM）可选会话；远程桌面/屏幕共享/全局快捷键/录屏在 Wayland 上依赖 portal，部分工具/老应用只支持 X11（用 XWayland 兼容）；
- **判定/切换**：GDM 登录时齿轮选 “Ubuntu on Xorg” 等；不要同时改 Xorg/Wayland 配置引发黑屏，改前备份、准备 TTY（`Ctrl+Alt+F3`）；
- **GPU 驱动**：
  - Intel/AMD 开源驱动在 `linux-firmware`/mesa 中，一般开箱可用；AMD 需较新内核/mesa 支持新卡；
  - NVIDIA 闭源驱动：Ubuntu 用 `ubuntu-drivers devices` 看推荐、`sudo ubuntu-drivers autoinstall` 或 `sudo apt install nvidia-driver-<版本>`；RHEL/Fedora 用 RPM Fusion/EL 仓库按官方文档；装完重启 `nvidia-smi` 验证；
  - NVIDIA + Secure Boot：DKMS 模块要注册 MOK（`mokutil`）；未签名会加载失败/驱动回退到 nouveau；
  - 双显卡笔记本：`prime-select query`/`prime-select nvidia|intel|on-demand`（Ubuntu）、`envycontrol`（第三方）、`__NV_PRIME_RENDER_OFFLOAD`；黑屏/发热常见是驱动/PRIME/挂起问题；
- **排错**：黑屏/无显示先加 `nomodeset` 进系统（GRUB 临时参数，见 [启动、内核与硬件](/linux/boot-kernel.html)），再查 `lspci -k`（`Kernel driver in use`）、`dmesg -T | grep -iE 'i915|amdgpu|nouveau|nvidia|firmware'`、`lsmod`、`nvidia-smi`；Wayland 下 NVIDIA 需驱动版本/内核参数配合，问题多时先用 Xorg 会话验证；
- `xrandr`（X11）看/设分辨率/多屏；Wayland 用 GNOME Display/`wlr-randr`（Sway/wlroots）/`kscreen-doctor`（KDE）；`xrandr --dpi`/桌面缩放解决 HiDPI；
- 不要随便从源码/未知 PPA 装闭源显卡驱动；使用发行版推荐版本；记录驱动/内核版本，升级内核后 DKMS 重建可能需重启。

## 3. 中文环境：locale、字体、输入法

```bash
locale                               # 当前 LANG/LC_*
locale -a | grep -i zh_CN            # 已生成的 locale
localectl list-locales | grep -i zh_CN
sudo locale-gen zh_CN.UTF-8          # Debian/Ubuntu 生成
# RHEL: sudo localedef -i zh_CN -f UTF-8 zh_CN.UTF-8
sudo localectl set-locale LANG=zh_CN.UTF-8    # 系统默认；或只在自己的 shell 设置 LC_CTYPE/LANG
fc-list :lang=zh | head              # 已安装中文字体
sudo apt install fonts-noto-cjk fonts-wqy-zenhei fonts-wqy-microhei
fc-cache -fv                         # 刷新字体缓存
```

- `LANG` 影响界面/提示语言/排序/日期；`LC_CTYPE`/`LC_MESSAGES` 等可单项覆盖；服务器/脚本常设 `LC_ALL=C` 或 `C.UTF-8` 保证输出稳定（不要用 `zh_CN.GBK`）；
- 中文显示成方块/乱码：先看 `locale`（是否 UTF-8）、字体（`fc-list :lang=zh`）、应用是否用 Xft/GTK/Qt 字体设置；终端字体也要支持中文；
- **输入法**：
  - 推荐 `fcitx5`（Wayland/X11 都支持较好）：`sudo apt install fcitx5 fcitx5-chinese-addons fcitx5-config-qt`（包名按发行版），`im-config -n fcitx5`（Ubuntu/Debian）或设置环境变量；
  - 环境变量（X11/部分应用需要）：`GTK_IM_MODULE=fcitx`、`QT_IM_MODULE=fcitx`、`XMODIFIERS=@im=fcitx`（`~/.xprofile`/`~/.profile`/`/etc/environment` 按桌面/发行版处理；Wayland 下 GTK/Qt 通常由 Wayland 输入法协议/应用支持，变量有时不需要/反而影响）；
  - 启动：`fcitx5 -d`（登录自启放桌面自启目录），`fcitx5-diagnose` 排查；添加拼音/双拼：`fcitx5-configtool`；
  - 老系统/软件用 `ibus`（Ubuntu GNOME 默认）：`ibus-setup`、`im-config -n ibus`；不要同时跑 fcitx 与 ibus；
- 中文文件名/挂载盘乱码：文件系统/挂载 `iocharset=utf8`、locale 为 UTF-8；Windows 拷贝的 GBK 文本用 `iconv`（见 [查找与文本处理](/linux/find-text.html)）。

## 4. 蓝牙、打印、摄像头、外设

**蓝牙：**

```bash
systemctl status bluetooth --no-pager
rfkill list                        # 是否被硬件/软件禁用
bluetoothctl                       # 交互：power on / scan on / devices / pair <MAC> / trust <MAC> / connect <MAC> / info
# 非交互示例
bluetoothctl power on
bluetoothctl scan on
bluetoothctl devices
bluetoothctl pair <设备MAC>
bluetoothctl trust <设备MAC>
bluetoothctl connect <设备MAC>
```

- `bluetoothctl` 里 `agent on`/`default-agent` 涉及配对码输入；`pair` 失败看 `journalctl -u bluetooth -n 50`、`dmesg` 固件错误；耳机音频需要 PipeWire/PulseAudio 的蓝牙模块（`pipewire-pulse`/`pulseaudio-module-bluetooth`）；
- 蓝牙/无线被 `rfkill` 软禁：`sudo rfkill unblock bluetooth`；飞行模式/WiFi 共存问题看内核/驱动。

**打印/扫描：**

```bash
systemctl status cups --no-pager
lpstat -p -d                       # 打印机/默认打印机
lp -d <打印机名> file.pdf          # 打印
# 添加网络打印机（IPP/AirPrint/驱动的 URI 以 lpinfo -v 看）
lpadmin -p <打印机名> -E -v ipp://<打印机地址>/ipp/print -m everywhere
# 扫描
sudo apt install sane-utils simple-scan
scanimage -L                       # 扫描仪
```

- 桌面可用 `system-config-printer`/设置界面；驱动缺失时 `lpinfo -v`、`lpinfo -m`、打印机厂商驱动（PPD）；`cups` 用户组（`lp`/`lpadmin`）权限；
- 摄像头：`v4l2-ctl --list-devices`（`v4l-utils`）、`ls -l /dev/video*`、`cheese`/浏览器测试；权限/组（`video`）、内核驱动（uvcvideo）；`dmesg` 看设备识别；Wayland 下浏览器/会议软件需要 portal 权限；
- 其它外设：USB 串口 `dialout` 组、`udev` 规则（见 [启动、内核与硬件](/linux/boot-kernel.html)）；不要随意把用户加入 `disk`/`docker`/`input` 等特权组（`input` 可读键盘记录）；`groups`/`id` 查看。

## 5. 桌面软件安装：deb / Flatpak / Snap / AppImage

| 方式 | 命令/入口 | 说明 |
| --- | --- | --- |
| **发行版仓库** | `apt`/`dnf`/`zypper`、图形“软件” | 最推荐；依赖一致、更新/安全补丁随系统 |
| **.deb 本地包** | `sudo apt install ./xxx.deb`（推荐，自动解依赖） | `dpkg -i xxx.deb` 后 `apt --fix-broken install` 补依赖；只用可信来源 |
| **PPA/第三方仓库** | `add-apt-repository ppa:...`（Ubuntu） | 软件新但脱离发行版审核，谨慎/可卸载；GPG key/版本兼容 |
| **Snap** | `snap install <包>`、`snap list` | Ubuntu 默认；自动更新/沙箱、体积大、启动略慢；`--classic` 放宽沙箱（信任来源） |
| **Flatpak** | `flatpak install flathub <应用ID>`、`flatpak run` | 桌面应用多、运行时共享；需 `flatpak` 包与 Flathub；权限 `flatpak override` |
| **AppImage** | `chmod +x`、直接运行 | 便携单文件；需 FUSE/libfuse2，可 `--appimage-extract` 解包；注意来源 |
| **源码** | `./configure && make && sudo make install` | 系统级安装易与包管理冲突；优先用户前缀或发行版包（见 [编译](/linux/compile.html)） |

```bash
flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install flathub <应用ID>
flatpak list --app
flatpak update
flatpak uninstall <应用ID>
flatpak uninstall --unused             # 清理不再需要的运行时
flatpak override --user --filesystem=home <应用ID>   # 桌面沙箱权限（按需）
sudo apt install ./app.deb             # 本地 deb
sudo dpkg -i app.deb; sudo apt --fix-broken install   # dpkg 方式（可能缺依赖）
snap list; sudo snap refresh; sudo snap remove <包>
```

- 同一软件可能同时有 apt/snap/flatpak 版本：`which -a`/应用菜单可能重复，卸载旧版避免占用/更新冲突；Flatpak/Snap 存储占用大（`flatpak list`/`du -sh /var/lib/snapd`）；
- 来源安全：只从官网/官方仓库/Flathub 验证发布者安装；不要盲目 `curl | bash`/第三方 PPA；需要 Wine/Bottles 跑 Windows 软件时同样只用来历可信的安装包；
- 升级：桌面软件与系统安全更新同样重要；Flatpak/Snap 自动更新可能影响兼容性（固定版本/关闭自动按需）；更新前备份重要数据/配置。

## 6. 主题、扩展与美化

- **GNOME**：`gnome-tweaks`（GNOME Tweaks）、`gnome-shell-extensions`、`Extension Manager`（Flathub）管理扩展；`gnome-extensions list/enable/disable`；扩展从 extensions.gnome.org 安装时注意版本兼容（GNOME 大版本升级常导致扩展失效/桌面异常）；
- 主题：GTK 主题放 `~/.themes`、图标 `~/.icons`、光标 `~/.icons`；Tweaks/系统设置选择；KDE 在系统设置里换全局主题/配色/窗口装饰；
- 配置备份：`dconf dump / > ~/dconf-backup.txt`、`dconf load / < ...`（GNOME）；KDE 配置在 `~/.config/`；不建议全量拷贝 `~/.config` 到不同版本桌面；
- 字体/终端配色/提示符：`fonts-noto` 系列、Nerd Fonts；终端（GNOME Terminal/Kitty/Alacritty）配色/字体在各自配置；改完检查中文/Emoji/图标是否正常；
- 美化风险：来源不明的脚本/主题（尤其 `curl | sh`、要求 root 的）会破坏系统/带后门；先用虚拟机/备份，记录改动、可回滚；
- 壁纸/锁屏/扩展/输入法扩展/系统监视器扩展按需；扩展导致卡顿/崩溃时逐个禁用排查（`gnome-extensions disable` 或安全模式）。

## 7. 常见桌面问题

| 现象 | 排查 | 处理 |
| --- | --- | --- |
| 登录后黑屏/卡在登录界面 | `Ctrl+Alt+F3` 进 TTY；`journalctl -b -p err`、`journalctl -u gdm`/`sddm`、`~/.xsession-errors`、`dmesg` 显卡驱动/固件 | 换 Xorg 会话、`nomodeset`、重装/回退 NVIDIA 驱动、查磁盘满/权限；先备份 |
| 登录循环 | `~/.Xauthority`/`~/.ICEauthority` 属主不对（曾用 sudo 启动 GUI）；家目录权限；PAM/磁盘满 | 修属主/权限（`chown -R 用户:用户 ~/.Xauthority ~/.ICEauthority` 仅文件按需）、清 `.xsession-errors` 看原因、TTY 登录排查 |
| 休眠/挂起失败、唤醒异常 | `cat /proc/swaps`/`free -h`（休眠需足够 swap 或 swapfile 支持）；`journalctl -b -1 -p err`；BIOS/内核参数 `mem_sleep_default`；NVIDIA/网卡/蓝牙驱动 | 更新内核/驱动/BIOS，禁用问题设备唤醒源，按发行版休眠文档；桌面可先禁用自动休眠 |
| 发热/风扇狂转/续航差 | `top`/`powertop`/`sensors`（`lm-sensors`）；GPU/CPU 频率；`tlp`（笔记本）/`power-profiles-daemon`/`tuned`；`nvidia-smi` 进程 | 选节能 profile、限制后台、更新驱动/微码、查合盖/独显常驻；不要乱装多个电源管理工具 |
| 无声音/声音设备不对 | `pactl info`、`wpctl status`（PipeWire）、`systemctl --user status pipewire wireplumber pulseaudio`；`alsamixer`；静音/输出设备 | 选正确输出设备、装 `firmware-sof`/厂商驱动、重启用户音频服务；`dmesg` 声卡错误 |
| 屏幕撕裂/卡顿/多屏异常 | `echo $XDG_SESSION_TYPE`；X11 `xrandr`、Wayland 合成器设置；NVIDIA/PRIME；刷新率 | 切换会话类型/刷新率、更新驱动、关闭 compositor 特效对比；Wayland/X11 各有取舍 |
| HiDPI 字体/界面太小/太大 | GNOME 缩放/字体缩放、KDE 缩放、`xrandr --dpi`、应用自身缩放 | 系统缩放 + 应用分别调；X11 旧应用不支持分数缩放 |
| WiFi/网络托盘不显示 | `nmcli device status`、`rfkill`、NetworkManager 服务、`dmesg` 固件 | 启用 NetworkManager、装固件/驱动、`rfkill unblock`；服务器用 nmcli/网络配置页面 |
| 桌面卡顿/内存高 | `free -h`、`top`、`gnome-shell`/扩展/浏览器/Electron 内存、swap/THP、`dmesg` OOM | 关扩展/标签/Electron 应用、加内存、修泄漏；别把桌面 OOM 当硬件坏 |
| 更新后桌面异常 | `journalctl -b -p err`、`apt policy`/`dnf history`、GPU/内核/扩展变化 | 回滚包/内核（GRUB 选旧内核）、禁扩展、等修复；平时保留旧内核 |

- 进不了图形界面时先 `Ctrl+Alt+F3` 进 TTY（或 SSH/救援），在文本界面查日志/修配置；不要反复强制断电；
- 桌面问题先怀疑**最近更新/驱动/扩展/配置/磁盘满**；`~/.xsession-errors`、`journalctl -b`、`dmesg` 是主要证据；服务器不需要桌面时优先最小安装；
- 远程桌面/屏幕共享：Wayland 使用 portal/桌面环境自带（GNOME Remote Desktop），xrdp 需要 Xorg 会话；安全上不要暴露 RDP/VNC 到公网。

## 8. Windows 双系统时间不对（UTC/RTC）

**原因**：Linux 默认把硬件时钟（RTC）当 UTC（`timedatectl` 的 `RTC in local TZ: no`）；Windows 默认把 RTC 当本地时间，于是两个系统切换后差一个时区（如 8 小时）。也可能同时有 NTP/时区设置不一致、Windows Fast Startup 导致的文件系统/时间问题。

**方案一（推荐）：Linux 继续用 UTC，让 Windows 也把 RTC 当 UTC**（Linux 不动）：

```powershell
# Windows 管理员 PowerShell/CMD：把 RealTimeIsUniversal 设为 1，然后同步时间
reg add "HKLM\SYSTEM\CurrentControlSet\Control\TimeZoneInformation" /v RealTimeIsUniversal /t REG_DWORD /d 1 /f
w32tm /resync
```

```bash
# Linux 侧确认（普通终端）
timedatectl                      # 看 RTC in local TZ: no；时区正确；NTP 同步状态
timedatectl set-local-rtc 0       # 若之前为 yes，改回 UTC（改完重启双系统验证）
timedatectl set-ntp true          # 开启自动同步（chrony/systemd-timesyncd 按发行版）
```

**方案二：让 Linux 把 RTC 当本地时间**（以 Windows 为准；不推荐但有需要时）：

```bash
timedatectl set-local-rtc 1 --adjust-system-clock
timedatectl                      # RTC in local TZ: yes
```

- 方案二在夏令时切换、远程登录/日志时间上更易混乱；服务器/生产不要用本地 RTC；双系统优先方案一；
- Windows 侧还需关掉 **Fast Startup（快速启动）**，否则关机后 NTFS 可能处于“未干净关闭”状态，Linux 挂载时可能只读/有风险：管理员 PowerShell `powercfg /h off`（会同时关闭休眠，若需要休眠另行权衡）；Windows 更新/关机后先让 Windows 正常关机再进 Linux；
- NTFS 分区在 Linux 下用 `ntfs3`（内核 5.15+）/`ntfs-3g` 读写，挂载前确认 Windows 完全关机；重要数据不要只存一份在 NTFS 上，双系统共享分区用 exFAT/NTFS 注意权限/换行；
- BIOS/UEFI 时间基准、时区、NTP：确认 `timedatectl` 的 `NTP service: active`、时区 `Asia/Shanghai`；换电池后时间错乱也会出现；Windows 与 Linux 都开网络时间同步（`w32tm`/`timedatectl`）；
- 双系统/安全启动：Secure Boot 下 Linux 发行版内核/驱动要兼容；BitLocker 可能在换启动项/更新固件后要求恢复密钥——改固件/启动顺序前先备份 BitLocker 恢复密钥；GRUB 时间/时区问题修复不影响数据，但改分区/引导前备份。

> 相关：[安装、发行版与初始化](/linux/install.html)、[启动、内核与硬件](/linux/boot-kernel.html)（GRUB/内核参数/救援）、[时间与时区](/linux/time.html)、[高级存储与网络文件系统](/linux/storage-advanced.html)（NTFS/挂载）、[网络配置、防火墙与代理](/linux/network-config.html)、[开发环境与常用工具](/linux/dev-env.html)、[软件包管理](/linux/package-management.html)。