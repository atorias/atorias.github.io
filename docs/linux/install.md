# 安装、发行版与初始化

目标：装好一台能长期用的 Linux（云主机、虚拟机或 WSL2 都行），完成首次登录后的安全与基础配置。日常开发用 WSL2/虚拟机，线上用云服务器，**安装方式不同，初始化动作基本一致**。

## 1. 安装方式怎么选

| 方式 | 适合 | 优点 | 注意 |
| --- | --- | --- | --- |
| **云服务器** | 线上部署、学习服务器操作 | 几分钟开机、有公网/内网、快照与镜像 | 安全组要放行端口；首次登录用密钥；按量计费 |
| **本地虚拟机**（VMware/VirtualBox/Hyper-V/KVM） | 想完整折腾、模拟多机/内网、测试发行版 | 快照随意回滚、不影响宿主机 | 需要内存/磁盘；网络模式要选对 |
| **WSL2** | Windows 上做开发/学命令 | 启动快、和 Windows 文件互通、能跑 Docker | 不是完整服务器（无独立内核/无 systemd 默认）；文件跨 `/mnt/c` 慢 |
| **双系统** | 主机是 Linux 桌面 | 性能最好 | 分区/引导有风险；先备份、先读发行版安装文档 |
| **Live USB** | 试用、装机、救援 | 不装到磁盘即可体验 | 默认不持久化（需持久化分区）；U 盘会被擦除 |

> 建议：**先开一台 WSL2 或虚拟机把命令练熟**，再碰云服务器；线上机器一律先配好 SSH 密钥和防火墙，再考虑改端口、关密码登录。

## 2. 云服务器初始化

以主流云平台为例，控制台步骤：

1. **选镜像**：Ubuntu 24.04 LTS / Debian 12 / Rocky Linux 9 等；生产选 LTS/稳定版；需要图形可忽略，服务器不用桌面；
2. **选规格**：学习 2 核 2G 够用；跑 MySQL/Java/Node 构建至少 2 核 4G；磁盘按数据量选，根盘 40G 起；
3. **网络与安全组**：只放行必要端口（如 22、80、443）；不要为了省事开 `0.0.0.0/0` 的 3306/6379；SSH 来源尽量限制为你的 IP（动态 IP 的白名单见 [SSH 加固](/ops/security/ssh-hardening.html)）；
4. **登录方式**：优先「密钥对」（创建/导入 SSH 密钥）；云平台注入公钥到默认用户的 `~/.ssh/authorized_keys`；
5. **开机后先核对**：`cat /etc/os-release`、`whoami`、`id`、`ip -br addr`、`df -hT`。

**cloud-init 初始化**（新建云主机时 `user-data`）：

```yaml
#cloud-config
hostname: myhost
timezone: Asia/Shanghai
users:
  - name: deploy
    groups: [sudo, wheel]
    shell: /bin/bash
    sudo: ALL=(ALL) NOPASSWD:ALL
    ssh_authorized_keys:
      - <你的公钥内容>
package_update: true
packages:
  - vim
  - curl
  - htop
runcmd:
  - [ systemctl, enable, --now, unattended-upgrades ]   # Ubuntu 示例，其他发行版换成对应服务
```

- `user-data` 和 `meta-data` 通常在云平台控制台的「初始化/自定义数据」填写；Ubuntu 镜像用 cloud-init，检查状态：`cloud-init status --long`、日志 `/var/log/cloud-init.log`；
- 修改 cloud-init 配置：`/etc/cloud/cloud.cfg`、`/etc/cloud/cloud.cfg.d/*.cfg`；
- 已开机的机器不建议重跑 cloud-init，直接手工改主机名/时区/用户更稳。

**首次登录后的初始化：**

```bash
hostnamectl set-hostname <主机名>                 # 改主机名（永久）
timedatectl set-timezone Asia/Shanghai            # 时区；timedatectl status 校验
sudo apt update && sudo apt full-upgrade -y       # Debian/Ubuntu；RHEL 系用 dnf upgrade --refresh -y
sudo systemctl status ssh --no-pager || sudo systemctl status sshd --no-pager
```

- 云服务器默认用户可能是 `ubuntu`/`root`/`ecs-user`/`opc`，用云平台登录页显示的用户；
- 先创建自己的日常用户并配好 sudo，再考虑禁用 root 登录（见第 8 节）；
- **安全组/防火墙有两层**：云平台安全组或 VPC 防火墙 + 机器内的 ufw/firewalld；只改一层不生效。

## 3. Ubuntu / Debian 最小安装与基础包

云镜像/VM 最小安装后，一般保留 ssh、包管理器、systemd 即可。装常用工具：

```bash
sudo apt update
sudo apt install -y \
  vim nano curl wget git ca-certificates \
  htop iproute2 iputils-ping dnsutils lsof rsync \
  unzip zip tar xz-utils jq tree tmux \
  build-essential pkg-config
```

> 上面只是示例，按需删减；`net-tools`（ifconfig/netstat）已不默认安装，新系统用 `ip`/`ss` 即可。

**基础包的作用：**

| 包 | 提供 |
| --- | --- |
| `build-essential` | gcc/g++/make 等编译工具（Debian 系） |
| `pkg-config` | 查询库的编译/链接参数 |
| `curl` / `wget` | 下载与调试 HTTP |
| `ca-certificates` | 根证书，HTTPS 必需 |
| `iproute2` / `iputils-ping` | `ip`、`ss`、`ping` |
| `dnsutils`（Ubuntu 24.04 是 `bind9-dnsutils`） | `dig`、`nslookup` |
| `lsof` / `rsync` | 端口/文件占用、同步 |
| `htop` / `tmux` | 进程查看、会话保持 |
| `vim` / `nano` | 编辑器；最小镜像可能只有 `vi`（或没有 nano） |

> Ubuntu 最小镜像可能需要 `apt install --no-install-recommends`；安装时注意 `apt` 的锁（另一个进程在装包时 `Waiting for cache lock`，等它结束或看 [软件包管理](/linux/package-management.html)）。

## 4. RHEL 系（Rocky / Alma / CentOS Stream / Fedora）差异

| 项 | Debian/Ubuntu | RHEL 系 |
| --- | --- | --- |
| 包工具 | `apt` / `dpkg` | `dnf`（旧版 `yum`）/ `rpm` |
| sudo 组 | `sudo` | `wheel` |
| 防火墙 | `ufw`（Debian 系常见） | `firewalld`（默认） |
| 强制访问控制 | AppArmor（Ubuntu 默认） | SELinux（默认 enforcing） |
| 软件源 | `/etc/apt/sources.list*` | `/etc/yum.repos.d/*.repo` |
| 更新 | `apt update && apt upgrade` | `dnf upgrade --refresh` / `dnf check-update` |
| 服务 | `systemctl status ssh` | `systemctl status sshd` |
| 日志 | `/var/log/syslog`（rsyslog） | `/var/log/messages` |

- **SELinux 导致“权限明明对却 403/不能写”**：先看 `getenforce`、`ausearch -m avc -ts recent`、`journalctl -t audit`；不要一上来 `setenforce 0`（见 [安全加固](/linux/security.html)）；
- **firewalld** 的 `--permanent` 规则要 `--reload` 才生效；默认区域与接口绑定用 `firewall-cmd --get-active-zones` 查；
- **`wheel` 组** 才有 sudo：`usermod -aG wheel <你>`，重新登录后 `id` 生效；
- **最小安装**可能没有 `vim`/`curl`/`tmux`：`dnf install -y vim-enhanced curl tmux`。

```bash
sudo dnf update -y
sudo dnf install -y vim-enhanced curl wget git tmux htop lsof rsync jq tree \
  net-tools bind-utils iproute procps-ng
getenforce
sudo firewall-cmd --state
```

## 5. WSL2

**Windows 侧（管理员 PowerShell）：**

```powershell
wsl --install -d Ubuntu-24.04        # 安装 WSL + 指定发行版（首次可能需重启）
wsl --list --verbose                 # 看已装发行版与 WSL 版本
wsl --set-version Ubuntu-24.04 2     # 已装旧版时切到 WSL2
wsl --update                         # 更新 WSL 本体/内核
wsl --shutdown                       # 关闭所有发行版（应用 wslconfig 改动）
```

- 装完后开始菜单打开 Ubuntu，首次设置 Linux 用户名和密码（与 Windows 账号无关）；
- 发行版从 Microsoft Store 或 `wsl --install` 获取；企业环境可能被策略拦；
- 文件位置：Linux 文件在 `\\wsl.localhost\<发行版>\home\<你>`（旧版可用 `\\wsl$\<发行版>`）；Windows 盘挂载到 `/mnt/c`、`/mnt/d`；
- **不要把项目放在 `/mnt/c` 下开发**：跨文件系统 I/O 很慢，权限/换行也易出问题；放到 Linux 家目录（`~/app`），Windows 用 VS Code 的 WSL 模式或 `code .` 打开；
- 想从 Windows 访问 Linux 服务：`curl http://localhost:<端口>`（WSL2 会端口转发，但需服务监听 `0.0.0.0` 或 `::`）。

**`/etc/wsl.conf`（Linux 内）与 `%USERPROFILE%\.wslconfig`（Windows 上）：**

```ini
# /etc/wsl.conf
[boot]
systemd=true                 # 新版本 WSL 支持 systemd（Ubuntu 22.04+ 镜像默认已开）
[automount]
enabled = true
options = "metadata,umask=22,fmask=11"   # 让 /mnt/c 有可用的 Linux 权限与元数据
[interop]
enabled = true
appendWindowsPath = true     # 可直接运行 code.exe 等 Windows 命令
[network]
generateHosts = true
generateResolvConf = true
```

```ini
# %USERPROFILE%\.wslconfig
[wsl2]
memory=8GB
processors=4
swap=2GB
```

改完 `.wslconfig` 后 `wsl --shutdown`，再重新打开发行版。

**与 Windows 互操作：**

```bash
explorer.exe .               # 在 Windows 资源管理器打开当前目录
notepad.exe file.txt         # 用 Windows 程序打开文件（注意编码/换行）
/mnt/c/Windows/System32/cmd.exe /c dir   # 调 Windows 命令
code .                       # 若 PATH 已带 Windows 的 VS Code，自动走 Remote-WSL
```

**Docker**：① Docker Desktop 设置里勾选该发行版的 WSL integration；② 或在 WSL 内直接装 Docker Engine（需要 `systemd=true` 或用官方 WSL 说明启动 `dockerd`），不要同时启动两套 Docker（端口冲突）。

**备份/迁移：**

```powershell
wsl --export Ubuntu-24.04 D:\backup\ubuntu-24.04.tar
wsl --import Ubuntu-24.04-copy D:\wsl\Ubuntu-24.04-copy D:\backup\ubuntu-24.04.tar --version 2
wsl --unregister Ubuntu-24.04   # 删除该发行版及其全部数据，先导出备份！
```

> WSL 开发细节（VS Code Remote-WSL、语言环境、Docker）见 [开发环境与常用工具](/linux/dev-env.html)。

## 6. 虚拟机要点

**网络模式：**

| 模式 | 虚拟机看到的 | 宿主/局域网访问虚拟机 | 典型用途 |
| --- | --- | --- | --- |
| NAT | 虚拟 NAT 网段（如 10.0.2.x） | 需要端口转发 | 默认、单机上外网 |
| 桥接（Bridged） | 和宿主同一局域网 | 能直接被访问（有独立 IP） | 模拟服务器、让别人/其他机访问 |
| 仅主机（Host-only） | 私有网段 | 仅宿主可访问 | 隔离实验环境 |
| 自定义/内部网络 | 你定义的网段 | 视配置 | 多台虚拟机组内网 |

**共享目录 / 剪贴板：** VMware 装 `open-vm-tools-desktop`（桌面）/`open-vm-tools`（服务器）；VirtualBox 共享文件夹需 `vboxsf` 组，普通用户重新登录生效，挂载点常在 `/media/sf_<名称>`；Hyper-V 用 PowerShell Direct/共享网络。

**其它：** ① 装完先 `apt update` 并装 `open-vm-tools` / `virtualbox-guest-utils`；② 服务器型 VM 用 host-only/桥接 + SSH 连接体验最佳；③ 虚拟磁盘扩容后要在系统内 `lsblk` → 扩分区 → `resize2fs`/`xfs_growfs`（见 [高级存储](/linux/storage-advanced.html)）；④ **快照不是备份**：快照占宿主磁盘、依赖宿主健康，重要数据仍要单独备份。

## 7. 换源与镜像（可选但常用）

**Ubuntu 24.04（deb822 格式）：** 配置文件是 `/etc/apt/sources.list.d/ubuntu.sources`，先备份再改。

```bash
sudo cp /etc/apt/sources.list.d/ubuntu.sources /etc/apt/sources.list.d/ubuntu.sources.bak
```

```text
# /etc/apt/sources.list.d/ubuntu.sources
Types: deb
URIs: https://<镜像站>/ubuntu
Suites: noble noble-updates noble-backports
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

Types: deb
URIs: https://<镜像站>/ubuntu
Suites: noble-security
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
```

- 镜像站可用阿里云、腾讯云、清华 TUNA、中科大 USTC 等；`<镜像站>` 换成对应镜像站域名；
- **Ubuntu 22.04 及更早、Debian** 仍是 `/etc/apt/sources.list` 一行一条：`deb https://<镜像站>/ubuntu jammy main restricted universe multiverse`；
- 改完 `sudo apt update`；报 `NO_PUBKEY` / `The following signatures couldn't be verified` 是 GPG 密钥问题，不要加 `[trusted=yes]` 绕过，见 [软件包管理](/linux/package-management.html)。

**RHEL 系：** 改 `/etc/yum.repos.d/*.repo` 的 `baseurl`，或先用 `dnf config-manager --dump` 看当前源；改完 `sudo dnf clean all && sudo dnf makecache`。不要把 `baseurl` 改成 HTTPS 自签地址却不配证书。

> 内网离线环境：搭本地仓库/镜像（apt mirror / Nginx 提供 Packages + Release 签名；或 `createrepo_c` 生成 rpm 仓库），见 [软件包管理](/linux/package-management.html)。不要求换源就不用折腾。

## 8. 首次登录安全清单

1. **建日常用户并给 sudo**：`adduser <你>`、`usermod -aG sudo <你>`（RHEL 系 `sed`/`usermod -aG wheel`）；验证能 `ssh <你>@<服务器IP>` 登录、能 `sudo -v`；
2. **配 SSH 密钥**：本地 `ssh-keygen -t ed25519`，`ssh-copy-id <你>@<服务器IP>`；测试密钥登录成功，再关闭密码登录；
3. **改 sshd 前先看有没有 cloud-init 覆盖文件**：`grep -rn "PasswordAuthentication" /etc/ssh/sshd_config /etc/ssh/sshd_config.d/`；`/etc/ssh/sshd_config.d/50-cloud-init.conf` 常把密码登录开回来；
4. **改完校验再重载**：`sudo sshd -t` 通过后 `sudo systemctl reload sshd`（Debian/Ubuntu 服务名可能是 `ssh`）；**保持当前会话不要退出**，另开一个窗口测试新登录，成功再关旧会话；
5. **防火墙 + 安全组**：只放行 22/80/443 等；`sudo ufw allow OpenSSH && sudo ufw enable`（或 firewalld/安全组）；
6. **更新系统并开安全自动更新**：`apt full-upgrade`；`unattended-upgrades`（Ubuntu）或 `dnf-automatic`；
7. **时间同步**：`timedatectl` 看 `NTP service: active`；`chronyc tracking`（见 [时间与时区](/linux/time.html)）；
8. **最小权限**：禁用 root 密码登录/不用 root 日常登录（`PermitRootLogin prohibit-password` 或 `no`）；不安装不必要的服务；不要给 `777`；
9. **可选**：`fail2ban` 防爆破（见 [安全加固](/linux/security.html)）、登录告警、备份计划（见 [备份恢复](/linux/backup.html)）；
10. **验收**：新开一个 SSH 会话能登录，再用另一条确认密码认证被拒：`ssh -o PreferredAuthentications=password <你>@<服务器IP>` 应被拒绝。

> 完整的 sshd 改动清单、动态 IP 白名单、回滚步骤见 [SSH 加固与动态 IP 白名单](/ops/security/ssh-hardening.html)；日常 SSH 客户端用法见 [SSH 与远程操作](/linux/ssh.html)。

## 9. 重装、卸载与快照

| 场景 | 做法 |
| --- | --- |
| 云主机重装系统 | 控制台「重装系统/更换镜像」，**会清空系统盘**；先给数据盘做快照/备份；重装后重新配 SSH/安全组 |
| 恢复快照 | 控制台用快照创建云盘/回滚实例；回滚会丢弃快照之后的数据 |
| 虚拟机回滚 | VMware/VirtualBox 快照恢复；回滚前确认要保留的改动 |
| WSL 删除重装 | `wsl --unregister <发行版>`（数据全删）→ 重新 `wsl --install -d ...`；或先 `wsl --export` 备份 |
| 卸载双系统 Linux | 先备份数据 → Windows 里删除 Linux 分区 → 修复 UEFI 启动项（`bcdedit /enum firmware`、`efibootmgr`）；**不要盲目删 EFI 分区** |
| 换发行版 | 云主机直接重装；本地保留 `/home` 数据盘并单独挂载 |
| 清理旧内核 | Debian/Ubuntu `apt autoremove --purge`；RHEL `dnf remove $(dnf repoquery --installonly --latest-limit=-1 -q)`（先确认命令与内核列表） |

> 相关：[Linux 是什么与发行版](/linux/intro.html)、[术语表](/linux/glossary.html)、[软件包管理](/linux/package-management.html)、[SSH 与远程操作](/linux/ssh.html)、[SSH 加固](/ops/security/ssh-hardening.html)、[开发环境与常用工具](/linux/dev-env.html)、[备份恢复与灾难演练](/linux/backup.html)。WSL2 官方文档：<https://learn.microsoft.com/windows/wsl/>
