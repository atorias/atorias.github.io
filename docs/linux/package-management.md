# 软件包管理（apt / yum / dnf）

Linux 发行版分两大阵营，包管理器的命令也分两套：

| 家族 | 常见发行版 | 包格式 | 工具 |
| --- | --- | --- | --- |
| Debian 系 | Debian、Ubuntu、UOS、深度 | `.deb` | `apt`（底层 `dpkg`） |
| RHEL 系 | RHEL、CentOS、Rocky、AlmaLinux、Fedora、openEuler、银河麒麟 | `.rpm` | `dnf`（新）/ `yum`（老） |

> 判断当前系统：`cat /etc/os-release`；看看有哪些命令：`command -v apt dnf yum`。
> Debian 系不是只有 `apt`：`apt-get`、`apt-cache`、`dpkg` 也都还在，`apt` 是给人看的、`apt-get` 是给脚本用的。

## 常用操作对照

| 操作 | Debian / Ubuntu（apt） | RHEL 系（dnf / yum） |
| --- | --- | --- |
| 刷新软件源索引 | `sudo apt update` | `sudo dnf makecache` |
| 安装 | `sudo apt install <pkg>` | `sudo dnf install <pkg>` |
| 卸载（保留配置） | `sudo apt remove <pkg>` | `sudo dnf remove <pkg>` |
| 卸载并删配置 | `sudo apt purge <pkg>` | `sudo dnf remove <pkg>`（rpm 不细分） |
| 升级全部 | `sudo apt upgrade`（或 `full-upgrade`） | `sudo dnf upgrade` |
| 只升级某个包 | `sudo apt install --only-upgrade <pkg>` | `sudo dnf upgrade <pkg>` |
| 列出可升级的包 | `apt list --upgradeable` | `dnf check-update` |
| 列出已安装的包 | `apt list --installed` | `dnf list installed` |
| 搜索 | `apt search <kw>` | `dnf search <kw>` |
| 包详情 | `apt show <pkg>` | `dnf info <pkg>` |
| 哪个包提供了这个文件 | `dpkg -S <path>`（已安装） | `dnf provides <path>` |
| 列出包里的文件 | `dpkg -L <pkg>` | `rpm -ql <pkg>` |
| 清缓存 | `sudo apt clean` | `sudo dnf clean all` |
| 清理无用依赖 | `sudo apt autoremove` | `sudo dnf autoremove` |
| 看已启用的源 | `apt policy` | `dnf repolist` |
| 本地包安装 | `sudo apt install ./x.deb` | `sudo dnf install ./x.rpm` |
| 锁定版本 | `sudo apt-mark hold <pkg>` | `sudo dnf versionlock add <pkg>`（需 dnf-plugins-core） |
| 查看操作历史 | `/var/log/apt/history.log` | `dnf history` |

> dnf 兼容大部分 yum 用法：RHEL 8+ / Rocky / Fedora 上 `yum` 通常就是 `dnf` 的软链；CentOS 7 那种老系统只有 yum。

## APT（Debian / Ubuntu）

### 源配置

配置文件在这几处：

| 位置 | 说明 |
| --- | --- |
| `/etc/apt/sources.list` | 传统的一行一条格式 |
| `/etc/apt/sources.list.d/*.list` | 同样格式，第三方源常放这里 |
| `/etc/apt/sources.list.d/*.sources` | deb822 新格式；Ubuntu 24.04 默认是 `ubuntu.sources` |

一行 `.list` 的格式（例）：

```text
deb [signed-by=/usr/share/keyrings/example.gpg] https://example.com/apt/ noble main
```

| 字段 | 含义 |
| --- | --- |
| `deb` / `deb-src` | 二进制包 / 源码包 |
| `[signed-by=...]` | 用哪个 keyring 验证签名（第三方源建议带上） |
| 网址后的 `noble` | **发行版代号**，不是版本号 |
| `main` 等 | 软件仓库组件（Ubuntu：main / restricted / universe / multiverse） |

Ubuntu 版本代号：

| 版本 | 代号 |
| --- | --- |
| 24.04 LTS | noble |
| 22.04 LTS | jammy |
| 20.04 LTS | focal |
| 18.04 LTS | bionic |
| 16.04 LTS | xenial |

取当前代号：`lsb_release -cs` 或 `. /etc/os-release; echo "$VERSION_CODENAME"`。

改完源一定要执行：

```bash
sudo apt update
```

国内镜像站（按里面的说明替换源即可）：[阿里云镜像站](https://developer.aliyun.com/mirror/)、[腾讯云镜像站](https://mirrors.cloud.tencent.com/)。

#### 第三方源的 GPG key

`apt-key add` 已废弃，现在建议把 key 放进 `/etc/apt/keyrings/`（或 `/usr/share/keyrings/`），并在源里 `signed-by=` 引用：

```bash
sudo install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://example.com/key.asc | sudo gpg --dearmor -o /etc/apt/keyrings/example.gpg
sudo chmod 644 /etc/apt/keyrings/example.gpg
```

本站的两个实际例子（都踩过 key 过期的坑）：

- [Nginx（APT 源）](/ops/linux/nginx-apt.html)
- [MySQL 8.4 on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)

### 常用操作

```bash
sudo apt update                         # 1) 先刷新索引
sudo apt install nginx                  # 安装
sudo apt install -y nginx               # 不询问，直接装（脚本里用）
sudo apt install --only-upgrade nginx   # 只升级已安装的这个包
sudo apt upgrade                        # 升级全部——不会删除包
sudo apt full-upgrade                   # 升级全部——允许为升级卸载/换依赖（以前叫 dist-upgrade）

sudo apt remove nginx                   # 卸载，保留配置
sudo apt purge nginx                    # 卸载并删配置
sudo apt autoremove                     # 清理不再需要的依赖

apt list --installed                    # 已安装的包
apt list --upgradeable                  # 可升级的包
apt list -a nginx                       # 某包的所有可用版本
apt search redis                        # 搜索
apt show nginx                          # 包详情
apt policy nginx                        # 候选版本、来自哪个源

sudo apt-mark hold nginx                # 锁定版本，不再被升级
sudo apt-mark unhold nginx              # 解锁
```

> 写脚本时用 `apt-get` / `apt-cache`：`apt` 明确说明自己的输出格式不做稳定性承诺；`apt-get` 的输出更稳定。

### 本地 `.deb` 安装

```bash
sudo apt install ./包名.deb        # 推荐：会自动处理依赖
# 或者
sudo dpkg -i 包名.deb
sudo apt --fix-broken install      # 有依赖没装上时修复
```

### 排错

| 现象 | 处理 |
| --- | --- |
| `NO_PUBKEY` / `is not signed` / `EXPKEYSIG` | 缺公钥或 key 已过期：重新导入 key、确认 `signed-by` 路径正确（见 Nginx / MySQL 两篇） |
| 候选版本不是想要的版本 | `apt policy <pkg>` 看候选来自哪个源；用 pin 指定优先级：`/etc/apt/preferences.d/xxx` 里写 `Package: nginx` / `Pin: origin nginx.org` / `Pin-Priority: 900` |
| 依赖坏了 / 半装状态 | `sudo apt --fix-broken install`、`sudo dpkg --configure -a` |
| 想知道装过什么、什么时候装的 | `less /var/log/apt/history.log` |

## yum / dnf（RHEL 系）

### 源配置

位置：`/etc/yum.repos.d/*.repo`。一个 repo 的大致样子：

```ini
[nginx-stable]
name=nginx stable repo
baseurl=https://nginx.org/packages/centos/$releasever/$basearch/
gpgcheck=1
enabled=1
gpgkey=https://nginx.org/keys/nginx_signing.key
```

| 字段 | 含义 |
| --- | --- |
| `baseurl` | 仓库地址；`$releasever` 是发行版版本，`$basearch` 是架构 |
| `gpgcheck=1` | 校验包签名；首次会提示接受 key |
| `enabled=0` | 暂时禁用这个源 |
| `gpgkey` | 签名公钥地址 |

```bash
# 改完源，清缓存并重建
sudo yum clean all && sudo yum makecache
# dnf 同理
sudo dnf clean all && sudo dnf makecache

# 手动导入 key
sudo rpm --import https://example.com/key.asc

# 看当前启用的源
sudo dnf repolist        # 或 yum repolist

# 启用 / 禁用某个源（yum-utils）
sudo yum-config-manager --disable 'remi-php*'
```

- **EPEL**（企业 Linux 的额外软件包）：多数系可 `sudo dnf install epel-release`（或 `sudo yum install epel-release`）启用。
- 国内镜像同样有 Rocky / EPEL 等的换源说明：[阿里云镜像站](https://developer.aliyun.com/mirror/)。

### 常用操作

```bash
sudo dnf makecache                   # 刷新元数据缓存
sudo dnf install nginx               # 安装
sudo dnf install -y nginx            # 不询问直接装
sudo dnf upgrade                     # 升级全部
sudo dnf upgrade nginx               # 升级单个
sudo dnf remove nginx                # 卸载

sudo dnf search nginx                # 搜索
sudo dnf info nginx                  # 详情
sudo dnf provides /usr/sbin/nginx    # 哪个包提供了这个文件
sudo dnf repolist                    # 已启用的源

sudo dnf history                     # 事务历史
sudo dnf history undo <id>           # 回滚某个事务（能撤销的部分）
sudo dnf autoremove                  # 清理无用依赖
sudo dnf clean all                   # 清缓存
```

> 上面的 `dnf` 换成 `yum` 基本都能直接用（老系统上就是 `yum`）。

### 本地 `.rpm` 安装

```bash
sudo dnf install ./包名.rpm     # 推荐：自动处理依赖
# 或者
sudo rpm -ivh 包名.rpm          # 不处理依赖
sudo rpm -Uvh 包名.rpm          # 升级
```

### 常用查询（rpm）

```bash
rpm -qa                       # 所有已安装的包
rpm -q nginx                  # 某个包是否已安装
rpm -ql nginx                 # 包里的文件列表
rpm -qi nginx                 # 包的详细信息
rpm -qf /etc/nginx/nginx.conf # 这个文件属于哪个包
```

### 排错

| 现象 | 处理 |
| --- | --- |
| GPG 校验失败 / key 过期 | 更新或重新导入 `gpgkey` 指向的 key：`sudo rpm --import <url>` |
| `yum-config-manager: command not found` | `sudo yum install -y yum-utils`（dnf 用 `sudo dnf install -y dnf-plugins-core`） |
| 装错了想回退 | `dnf history list` → `sudo dnf history undo <id>` |
| 找不到某个文件属于哪个包 | `rpm -qf <path>` 或 `dnf provides <path>` |

## 换源、内网镜像与企业源

- 换源步骤与 deb822 示例见 [安装与初始化](/linux/install.html)；这里只强调原则：**只替换官方源的地址，保留套件/组件/签名配置**；
- Ubuntu 用 `signed-by=` 指向对应的 keyring 文件；RHEL 系 `.repo` 里 `gpgcheck=1` + `gpgkey=`；**不要用 `[trusted=yes]`/`gpgcheck=0` 绕过验签**（内网临时实验除外，且要有记录）；
- 多源优先级：APT 可用 `apt-cache policy` 看候选版本，`/etc/apt/preferences.d/` 固定版本/优先级（Pin）；dnf 用 `--enablerepo`/`--disablerepo`、`priority=`（dnf-plugins-core）；
- 内网/离线：搭一套镜像或本地仓库（Nginx 提供文件即可），客户端指向它；外网不通时 `apt update`/`dnf makecache` 失败会让后续安装全挂；
- **企业仓库**常带订阅/证书/代理：确认 `.repo` 的 `sslverify`、`proxy=`、CA 证书；不要随意 `--nogpgcheck`。

## 源码包安装与卸载（源码包 ≠ 包管理器）

```bash
# 老式 Autotools 三步
./configure --prefix=/usr/local --help | less
make -j"$(nproc)"
sudo make install

# CMake
cmake -S . -B build -DCMAKE_INSTALL_PREFIX=/usr/local
cmake --build build -j4
sudo cmake --install build
```

- **安装到 `/usr/local`**（默认前缀）避免覆盖发行版包管理的文件；`/usr/local/bin` 通常已在 PATH；库在 `/usr/local/lib` 时执行 `sudo ldconfig`（并在 `/etc/ld.so.conf.d/` 配路径）；
- **卸载**：很多源码包不提供 `make uninstall`，读 README；保留源码与构建目录才能卸载/升级；`DESTDIR=/tmp/pkg make install` 可先把文件装到临时目录再用 `stow`/脚本管理；
- 也可用 `checkinstall`（把 `make install` 打成 deb/rpm，需装）或写发行版包；生产首选官方包/发行版仓库，源码安装只作为最后手段；
- 源码依赖：`-dev`/`-devel` 包（头文件）、`pkg-config`、`PKG_CONFIG_PATH`，见 [编译、动态库与依赖](/linux/compile.html)；装完 `ldd`/`ldconfig -p | grep` 验证；
- 不要手动删 `/usr/local/lib` 里的 `.so` 猜名字——用安装清单（`make install` 输出的路径）或 `stow` 记录。

## snap / flatpak / AppImage（桌面/跨发行版打包）

| 方式 | 安装来源 | 特点 | 服务器上 |
| --- | --- | --- | --- |
| **snap** | Snap Store | 自带依赖（base/snapd）、自动更新、沙箱；Ubuntu 预装 snapd | 可装（如 `snap install k9s`），但常驻 snapd、磁盘占用大；服务器慎用 |
| **flatpak** | Flathub 等远端 | 桌面应用为主，运行时共享；需 `flatpak` + 桌面 portal | 纯服务器一般不需要 |
| **AppImage** | 单文件 | 下载即用、无需安装；需 FUSE/libfuse2，可 `--appimage-extract` 解开 | 便携工具可以，注意执行权限与来源 |

```bash
# snap
snap list
sudo snap install <包> --classic      # --classic 放宽沙箱（仅信任来源）
snap refresh                         # 手动更新全部
snap refresh <包> --channel=stable
sudo snap remove <包>

# flatpak（Ubuntu: sudo apt install flatpak；重启后）
flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install flathub <应用ID>
flatpak list
flatpak run <应用ID>
flatpak uninstall <应用ID>
flatpak update

# AppImage
chmod +x ./Tool-*.AppImage
./Tool-*.AppImage
./Tool-*.AppImage --appimage-extract   # 解不开时报 FUSE 错，解到 squashfs-root/
```

- 桌面软件用 snap/flatpak 省依赖冲突；**服务器/生产脚本不要依赖它们**（无桌面、自动更新不可控、路径不在常规位置）；
- 沙箱导致访问文件/端口受限：snap 用 `snap connections`、`snap interface`；flatpak 用 `flatpak override --filesystem=...`（Flathub 文档为准）。

## 私有/本地仓库（了解）

**APT 本地仓库（目录即仓库，Nginx/file 都能提供）：**

```bash
sudo mkdir -p /srv/repo
sudo cp *.deb /srv/repo/ && cd /srv/repo
dpkg-scanpackages . /dev/null | gzip -9 > Packages.gz
# 客户端 /etc/apt/sources.list.d/local.list：
# deb [trusted=yes] file:/srv/repo ./
sudo apt update
```

- `[trusted=yes]` 仅内网实验/临时用；正式仓库要生成 `Release` 并用 GPG 签名（`apt-ftparchive packages . > Packages`、`apt-ftparchive release . > Release`、`gpg --clearsign -o InRelease Release`，客户端配 `signed-by=` 公钥）；
- 多个 `.deb` 的依赖不会自动补全，仓库里放齐或用上游源；`dpkg-scanpackages` 需 `dpkg-dev`。

**RPM 本地仓库：**

```bash
sudo dnf install -y createrepo_c
sudo createrepo_c /srv/repo
# /etc/yum.repos.d/local.repo
# [local]
# name=Local repo
# baseurl=file:///srv/repo
# enabled=1
# gpgcheck=0        # 仅内网实验；正式用 rpm --addsign + gpgcheck=1 + gpgkey=
sudo dnf makecache
```

- 局域网共享：`baseurl=http://<服务器IP>/repo/`（Nginx/Apache 指向 `/srv/repo`）；HTTP 仓库必须有正确的 `repodata/` 且 `createrepo_c` 重新运行后客户端 `dnf clean all && dnf makecache`；
- 私有源也要有权限/网络访问控制，不要把公司内部包暴露到公网；签名密钥单独保管。

## 包管理器锁与缓存

**APT 锁**（通常出现在 `Waiting for cache lock: Could not get lock /var/lib/dpkg/lock-frontend`）：

```bash
ps -eo pid,user,args | grep -E 'apt|dpkg|unattended' | grep -v grep
sudo lsof /var/lib/dpkg/lock-frontend /var/lib/dpkg/lock /var/lib/apt/lists/lock 2>/dev/null
sudo systemctl status unattended-upgrades --no-pager      # 自动更新正在跑？
```

- 正确做法：**等它结束**（`unattended-upgrades` 可能几分钟），或 `sudo apt-get -o DPkg::Lock::Timeout=120 install ...` 等锁；
- 进程异常中断后：`sudo dpkg --configure -a`、`sudo apt --fix-broken install`；确认**没有 apt/dpkg 进程**后才考虑删锁文件（`rm /var/lib/dpkg/lock*` 只是最后手段，删了也解决不了损坏状态）；
- 定时自动更新与手工 `apt` 打架：把自动更新窗口设到低峰，或用 `systemctl stop unattended-upgrades` 暂停（别忘了再开）；RHEL 系检查 `dnf-automatic.timer`。

**RHEL 系锁**（`Another app is currently holding the yum lock`）：

```bash
ps -eo pid,user,args | grep -E 'dnf|yum|packagekitd|rpm' | grep -v grep
sudo systemctl status packagekit --no-pager      # 桌面/云镜像可能有 PackageKit 自动更新
```

- 等它退出；不要在进程仍在跑时 `rm /var/lib/rpm/.rpm.lock` 或 `/var/cache/dnf/*`；异常退出后用 `sudo dnf clean all && sudo dnf makecache` 重建缓存；
- dnf 事务中断：`dnf history` 看事务，`dnf history undo <ID>` 只会撤销能撤销的；`dnf distro-sync` 修依赖不一致（先看输出）。

**缓存清理：**

```bash
sudo apt clean                   # 清空 /var/cache/apt/archives
sudo apt autoclean               # 只删过时的 .deb
du -sh /var/cache/apt/archives   # 看缓存大小
sudo dnf clean all               # 清 dnf 元数据+缓存
du -sh /var/cache/dnf
```

- 磁盘满时的常见来源之一；清理缓存不影响已安装软件，但下次安装会重新下载；
- 改源后不清缓存可能一直报旧索引错：`apt update`/`dnf clean all && dnf makecache`；
- 固定/暂停升级：APT `sudo apt-mark hold <包>`、`unhold`；dnf `sudo dnf versionlock add <包>`（`dnf-plugins-core`）。

## 包安装日志与回滚线索

```bash
# Debian/Ubuntu
less /var/log/apt/history.log        # 什么时候装/删了什么（命令/参数）
less /var/log/apt/term.log           # 安装时终端的输出
less /var/log/dpkg.log               # 每个包 install/upgrade/remove 记录
dpkg -l | grep '^ii' | wc -l         # 已安装包数
apt list --installed 2>/dev/null | head
apt-mark showmanual                  # 手动安装（非自动依赖）的包
dpkg -S /usr/bin/nginx               # 该文件属于哪个包
apt-cache policy nginx               # 已装/候选/来源

# RHEL 系
dnf history                          # 事务列表
dnf history info <ID>                # 某次事务明细
dnf history undo <ID>                # 撤销事务（尽量不用在生产）
rpm -qa --last | head -20            # 最近安装的包
rpm -V nginx                         # 校验包文件是否被改（S=大小、M=权限、5=校验和…）
less /var/log/dnf.log
less /var/log/dnf.rpm.log
```

- 升级前记录当前版本/事务 ID，方便回滚；重要服务器先做快照再批量升级；
- 找不到文件属于哪个包：`dpkg -S <path>` / `rpm -qf <path>`；找不到某命令：`apt-file search`（先 `apt-file update`）或 `dnf provides`；
- 包日志只记录包事务，**不会记录配置文件被手工改了什么**；配置变更用 Git/配置管理/备份。

## 参考

- 同站：[目录结构（FHS）](/linux/filesystem.html)、[Linux 权限系统](/linux/permissions.html)、[Nginx（APT 源）](/ops/linux/nginx-apt.html)、[MySQL 8.4 on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)
- [阿里云镜像站](https://developer.aliyun.com/mirror/)
