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

## 参考

- 同站：[Linux 基础](/foundation/linux.html)、[Nginx（APT 源）](/ops/linux/nginx-apt.html)、[MySQL 8.4 on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)、[PHP / Laravel](/dev/languages/php.html)
- [阿里云镜像站](https://developer.aliyun.com/mirror/)
