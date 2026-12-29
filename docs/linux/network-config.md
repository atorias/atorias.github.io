# 网络配置、防火墙与代理

基础排查（ip/ss/dig/curl/tcpdump）见 [网络基础与排查](/linux/network.html)。这一页讲**持久化配置网卡、防火墙规则、代理**，以及端口速查和 WireGuard 简介。改网络配置可能把自己关在外面：**保留一个已登录的会话/控制台，改完先用另一个窗口验证**。

## 1. Netplan（Ubuntu 18.04+ 默认）

配置文件在 `/etc/netplan/*.yaml`（常见 `50-cloud-init.yaml`、`01-netcfg.yaml`），由 cloud-init/安装器生成；**不要直接覆盖 cloud-init 生成的文件**，新增一个编号更大的 YAML（如 `/etc/netplan/99-custom.yaml`）并检查合并/优先级（文件名顺序、`network:` 下同名字段会覆盖）。

```yaml
# /etc/netplan/99-custom.yaml
network:
  version: 2
  renderer: networkd          # 或 NetworkManager（桌面版/需要 nmcli 管理时）
  ethernets:
    eth0:
      dhcp4: false
      addresses:
        - 192.168.0.10/24
      routes:
        - to: default
          via: 192.168.0.1
      nameservers:
        addresses: [192.168.0.1, 192.168.0.2]   # 示例 DNS；按你的网络改
```

```bash
sudo chmod 600 /etc/netplan/*.yaml        # 权限过宽 netplan 会警告
sudo netplan try                          # 应用并等 120 秒确认；不确认自动回滚（推荐）
sudo netplan apply                        # 直接应用（不确认）
sudo netplan generate                     # 只生成后端配置（networkd/NM）
sudo netplan status                       # 新版显示接口/IP/路由（旧版用 ip/networkctl）
```

- YAML 缩进只能用空格；桥接/绑定示例：

```yaml
network:
  version: 2
  ethernets:
    eth0: { dhcp4: false }
    eth1: { dhcp4: false }
  bonds:
    bond0:
      interfaces: [eth0, eth1]
      parameters: { mode: active-backup, primary: eth0 }
      addresses: [192.168.0.10/24]
      routes: [{ to: default, via: 192.168.0.1 }]
  vlans:
    vlan100:
      id: 100
      link: bond0
      addresses: [192.168.0.11/24]
```

- 云主机改静态 IP 前先确认云平台分配的内网 IP/网关/掩码（控制台网络信息），**不要照抄网上示例**；
- `netplan` 只是生成器：`networkd` 后端看 `networkctl status eth0`、`journalctl -u systemd-networkd`；NetworkManager 后端看 `nmcli`；
- 改错后进不去：云控制台 VNC/串口，或用 `netplan try` 的回滚机制（不要在没有控制台时直接 `netplan apply` 改 SSH 所在网卡）。

## 2. NetworkManager / nmcli（RHEL 系默认、Ubuntu 桌面）

```bash
nmcli general status
nmcli device status                        # 设备是否 managed/connected
nmcli connection show                      # 连接配置列表
nmcli connection show "<连接名>" | head -30
nmcli connection up "<连接名>"              # 应用/重连
nmcli connection down "<连接名>"
nmcli device show eth0 | head -30          # 当前 IP/路由/DNS
nmcli general hostname <新主机名>           # 改主机名（长期看 /etc/hostname）
```

**新建/修改静态 IPv4 连接：**

```bash
sudo nmcli connection add type ethernet ifname eth0 con-name eth0-static \
  ipv4.method manual ipv4.addresses 192.168.0.10/24 ipv4.gateway 192.168.0.1 \
  ipv4.dns "192.168.0.1 192.168.0.2" ipv6.method ignore
sudo nmcli connection up eth0-static
```

```bash
# 修改现有连接的 IP/DNS，再 up 生效
sudo nmcli connection modify "<连接名>" ipv4.addresses 192.168.0.10/24 ipv4.gateway 192.168.0.1
sudo nmcli connection modify "<连接名>" ipv4.dns "192.168.0.1 192.168.0.2" ipv4.ignore-auto-dns yes
sudo nmcli connection up "<连接名>"
```

```bash
# WiFi
nmcli radio wifi
nmcli device wifi list
sudo nmcli device wifi connect "<SSID>" password "<WiFi密码>"
nmcli connection show
sudo nmcli connection delete "<连接名>"
# 交互式界面（无桌面也可用）
sudo nmtui
```

- 连接配置在 `/etc/NetworkManager/system-connections/*.nmconnection`（权限 600）；改文件后 `sudo nmcli connection reload`，再 `up`；
- `ipv4.method auto` 是 DHCP；静态一定要 `manual`；`ipv4.never-default yes` 让该连接不接管默认路由（多网卡常见）；
- 多网卡/双默认路由用 `ipv4.route-metric` 或 `ip route` 调优先级；**不要把管理网卡的默认路由弄丢**；
- `nmcli connection modify` 后必须 `up`（或 `nmcli connection reload`）才生效；`ONBOOT` 对应 `connection.autoconnect yes`；
- NetworkManager 写的 `/etc/resolv.conf` 可能指向本地 stub 解析器（systemd-resolved），`dig` 排查见 [网络基础](/linux/network.html)。

## 3. 老式配置：ifcfg 与 /etc/network/interfaces

| 系统 | 文件 | 重启 |
| --- | --- | --- |
| RHEL/CentOS 7 及更早（部分 8/9 兼容） | `/etc/sysconfig/network-scripts/ifcfg-eth0` | `systemctl restart network`（NetworkManager 管理时用 `nmcli`/`systemctl restart NetworkManager`） |
| Debian/Ubuntu 旧版（netplan 之前） | `/etc/network/interfaces` | `systemctl restart networking` 或 `ifdown eth0 && ifup eth0` |

```text
# /etc/sysconfig/network-scripts/ifcfg-eth0（旧 RHEL 风格）
TYPE=Ethernet
BOOTPROTO=none
NAME=eth0
DEVICE=eth0
ONBOOT=yes
IPADDR=192.168.0.10
PREFIX=24
GATEWAY=192.168.0.1
DNS1=192.168.0.1
```

```text
# /etc/network/interfaces（旧 Debian 风格）
auto lo
iface lo inet loopback

auto eth0
iface eth0 inet static
  address 192.168.0.10
  netmask 255.255.255.0
  gateway 192.168.0.1
  dns-nameservers 192.168.0.1 192.168.0.2
```

- 识别当前谁在管网络：`nmcli device status`（`unmanaged` 可能是 netplan networkd 或配置冲突）、`systemctl status NetworkManager systemd-networkd`；**同一网卡别让两个管理器同时写**；
- 现代系统优先用 netplan/nmcli；老配置文件只在旧系统或特定云镜像里用，先看发行版版本与现有文件，不要混着改。

## 4. 防火墙：ufw / firewalld / nftables

**原则**：默认拒绝入站、放行已建立连接、只开必要端口；先允许 SSH 再启用；改完 **另开会话验证**；云平台安全组/网络 ACL 是第二层，别只改一层。**一台机器只保留一套主防火墙管理器**（ufw 和 firewalld 同时启用容易互相覆盖）。

### ufw（Ubuntu/Debian 常用）

```bash
sudo ufw status verbose
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH                 # 等价 sudo ufw allow 22/tcp；先放行 SSH！
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow from 192.168.0.0/24 to any port 3306 proto tcp   # 只允许内网段访问 DB
sudo ufw deny 3306
sudo ufw delete allow 80/tcp
sudo ufw enable
sudo ufw reload
sudo ufw app list                      # 应用预设（如 Nginx Full）
sudo ufw allow 'Nginx Full'
```

- `ufw status numbered` 配合 `ufw delete <编号>`；规则顺序很重要，先匹配先生效；
- `ufw enable` 前确认 SSH 已放行；云主机还要放行云安全组；
- `ufw` 底层是 nftables（新版本）或 iptables；`ufw disable` 会清空自己的规则；不要与手写 iptables/nft 规则混用到无法排错；
- 容器/网桥（Docker）会自己插 iptables/nft 规则，ufw 不一定能限制 Docker 发布的端口（见 [容器与虚拟化](/linux/containers.html) 的安全部分）。

### firewalld（RHEL/Rocky/Alma 默认）

```bash
sudo firewall-cmd --state
sudo firewall-cmd --get-active-zones
sudo firewall-cmd --get-default-zone
sudo firewall-cmd --list-all                        # 当前区域的运行时规则
sudo firewall-cmd --list-all --permanent
sudo firewall-cmd --add-service=http --permanent    # 或者 --add-port=8080/tcp
sudo firewall-cmd --add-service=https --permanent
sudo firewall-cmd --add-port=3306/tcp --permanent
sudo firewall-cmd --reload                          # --permanent 的改动要 reload 才生效
sudo firewall-cmd --add-source=192.168.0.0/24 --zone=trusted --permanent
sudo firewall-cmd --add-rich-rule='rule family="ipv4" source address="192.168.0.10" port port="3306" protocol="tcp" accept' --permanent
sudo firewall-cmd --runtime-to-permanent             # 把运行时规则保存为永久
```

- 区域（zone）绑定网卡：`--get-active-zones` 看 eth0 在哪个 zone；默认 `public`；`trusted` 全放行，慎用；
- `--permanent` 只写永久配置不改运行时，`--reload` 后生效；**别改完不 reload 就以为生效**；
- 服务名列表：`firewall-cmd --get-services`；`--add-service=ssh` 在一般 zone 默认已开；`--add-port` 临时开放；
- 与 Docker：Docker 会直接改 iptables/nft，firewalld 的 zone 可能拦截不到已发布端口，需要 `firewall-cmd --zone=... --add-interface=docker0` 或使用 Docker 的绑定 `-p 127.0.0.1:...`/`--iptables=false` 等方案，按实际测试（见容器页）。

### nftables / iptables（底层）

```bash
sudo nft list ruleset                   # 全部规则（新内核默认 nftables）
sudo nft list tables
sudo nft add table inet filter
# 在表里建链/加规则示例（实际用配置更清晰）：
sudo nft add chain inet filter input '{ type filter hook input priority 0; policy drop; }'
sudo nft add rule inet filter input ct state established,related accept
sudo nft add rule inet filter input iif lo accept
sudo nft add rule inet filter input tcp dport 22 accept
sudo nft list ruleset
sudo nft -f /etc/nftables.conf          # 加载持久化规则；systemctl enable --now nftables
```

```bash
# iptables（传统/兼容层；很多系统实际由 iptables-nft 转成 nft 规则）
sudo iptables -L -n -v --line-numbers
sudo iptables -S
sudo iptables -t nat -L -n -v
sudo iptables -I INPUT 1 -p tcp --dport 80 -j ACCEPT
sudo iptables -D INPUT 1
# 持久化：Debian/Ubuntu 安装 iptables-persistent 后 netfilter-persistent save；RHEL 用 iptables-services 或转用 firewalld/nftables
```

- **不要在生产随便 `iptables -F`/`nft flush ruleset`**：Docker/K8s、fail2ban、libvirt 等都可能依赖规则；清空后可能断网/容器网络异常；
- 排查：`nft list ruleset | grep -n <端口>`、`iptables -L -n -v`、`iptables -t nat -L -n`；连接跟踪 `conntrack -L`、`conntrack -S`；日志里的 DROP 需要显式 `log` 规则（否则静默丢弃难查）；
- 安全组（云）> 主机防火墙 > 应用监听地址（`127.0.0.1` vs `0.0.0.0`）三层都要看；只监听 127.0.0.1 的服务外部本来就连不上，Nginx 反代在本机访问即可。

## 5. 代理设置

```bash
export http_proxy="http://<代理地址>:8080"
export https_proxy="$http_proxy"
export no_proxy="localhost,127.0.0.1,192.168.0.0/24,.example.com"
# 也可以小写；部分程序只认小写/大写其一
curl -x http://<代理地址>:8080 -I https://example.com
curl --noproxy '*' -I https://example.com
```

| 工具 | 配置方式 |
| --- | --- |
| `curl` | `-x`/`--proxy`、`--noproxy`、环境变量 |
| `wget` | 环境变量 / `~/.wgetrc` 的 `use_proxy`、`https_proxy` |
| **APT** | `/etc/apt/apt.conf.d/95proxies`：`Acquire::http::Proxy "http://<代理地址>:8080";`（HTTPS 同理 `Acquire::https::Proxy`） |
| **dnf/yum** | `/etc/dnf/dnf.conf` 或 `/etc/yum.conf` 的 `[main]` 下 `proxy=http://<代理地址>:8080`，凭据用 `proxy_username`/`proxy_password` 配（尽量放受限文件/凭据管理） |
| **Git** | `git config --global http.proxy http://...`、`git config --global --unset http.proxy` |
| **systemd 服务** | drop-in：`systemctl edit <service>` 里 `[Service] Environment="HTTPS_PROXY=http://..."`；或 `/etc/systemd/system.conf` 全局（不推荐） |
| **Docker daemon** | `/etc/systemd/system/docker.service.d/http-proxy.conf`：`[Service] Environment="HTTP_PROXY=..." "NO_PROXY=..."`，`daemon-reload` + 重启 docker；容器内 `~/.docker/config.json` 的 `proxies` |
| **SSH** | 走 `ProxyJump`/`ProxyCommand`（见 [SSH](/linux/ssh.html)），不是 http_proxy |
| **sudo** | 默认会清环境；`sudo -E` 保留（谨慎），或把代理写进 `/etc/environment`/对应服务配置 |

- 代理只在需要的环境/命令上设，别全局写死；**不要把含口令的代理 URL 提交到仓库**；
- 测试顺序：`curl -v` 看是否走代理（`Connected to <proxy>`）、DNS 由本地还是代理解析、`no_proxy` 是否误伤内网地址；
- SOCKS5：`curl --socks5-hostname 127.0.0.1:1080`、SSH `-D 1080` 动态转发（见 [SSH](/linux/ssh.html)）；系统级透明代理/分流复杂，服务器一般不需要。

## 6. 常见协议与端口速查

| 端口/协议 | 服务 | 说明 |
| --- | --- | --- |
| 22/tcp | SSH | 改端口后记得防火墙/安全组同步 |
| 80/tcp、443/tcp | HTTP / HTTPS | 443 也承载 HTTP/3（UDP 443） |
| 53/udp、53/tcp | DNS | 区域传送用 TCP；对外暴露 DNS 解析器要防放大/限制来源 |
| 25/587/465、110/995、143/993 | SMTP / POP3 / IMAP | 邮件服务；服务器上通常只出站 25/587 |
| 123/udp | NTP | 时间同步（chrony/ntpd） |
| 161/udp | SNMP | 监控；限制来源/改团体字 |
| 389/636、88 | LDAP / LDAPS、Kerberos | 目录/认证 |
| 3306、5432、6379、27017、11211 | MySQL/MariaDB、PostgreSQL、Redis、MongoDB、Memcached | **不要对公网开放**；只让应用本机/内网访问 |
| 5672/15672、9092、2181、9200/9300 | RabbitMQ、Kafka、ZooKeeper、Elasticsearch | 中间件端口，按需限制来源；ES 9200 暴露 = 数据泄露风险 |
| 2049、111、445、139 | NFS、rpcbind、SMB/CIFS | 文件共享，内网使用；NFSv4 主要是 2049 |
| 3389/tcp、5900/tcp | RDP、VNC | 远程桌面，不建议暴露公网；走隧道/跳板 |
| 2375/2376、6443、10250 | Docker API、Kubernetes API、kubelet | 2375 明文 Docker API 极危险，绝不暴露公网 |
| 8080、8443、9000 | 应用/面板常见端口 | 看实际服务；尽量放 Nginx 反代后只开 80/443 |

- `/etc/services` 是常见服务名到端口的本地映射（不是实际监听）；实际以 `ss -ltnpu` 为准；
- 端口安全：只开业务端口；管理端口只允许堡垒机/固定 IP；改默认端口不是安全措施，密钥/最小权限/补丁才是；
- 查某个端口对应什么服务：`sudo ss -ltnp | grep ':端口 '`、`sudo lsof -i :端口`，再查进程配置/包归属。

## 7. WireGuard / VPN 简介

WireGuard 是现代内核 VPN（UDP，配置简单、性能好），适合服务器间组网、远程访问内网。**VPN 不能替代 SSH 加固**：只是换了条加密通道。

```bash
sudo apt install wireguard                 # RHEL: dnf install wireguard-tools
# 服务端生成密钥（私钥不要泄露/不要提交）
umask 077
wg genkey | tee server.key | wg pubkey > server.pub
```

```ini
# /etc/wireguard/wg0.conf（服务端示例）
[Interface]
PrivateKey = <服务端私钥>
Address = 10.0.0.1/24
ListenPort = 51820
# 让 VPN 客户端访问内网/出网需按需开启转发并配 iptables/nft MASQUERADE（见下）
[Peer]
PublicKey = <客户端公钥>
AllowedIPs = 10.0.0.2/32
```

```ini
# 客户端 wg0.conf（示例）
[Interface]
PrivateKey = <客户端私钥>
Address = 10.0.0.2/24
DNS = 10.0.0.1

[Peer]
PublicKey = <服务端公钥>
Endpoint = <服务器IP>:51820
AllowedIPs = 0.0.0.0/0        # 全部流量走 VPN；只访问内网就写内网网段
PersistentKeepalive = 25
```

```bash
sudo wg-quick up wg0
sudo wg show
sudo systemctl enable --now wg-quick@wg0     # 开机启动
# 客户端同理 wg-quick up wg0
```

- 防火墙：安全组/主机防火墙放行 `51820/udp`；`wg show` 看 `latest handshake`/`transfer` 判断通不通；
- 路由：`AllowedIPs = 10.0.0.0/24` 只路由 VPN 网段；`0.0.0.0/0` 是全局出口；服务端要转发时开 `net.ipv4.ip_forward=1` 并配 NAT/`FORWARD` 规则，否则客户端出不了网；
- 密钥管理：私钥 `600`/权限受限、`umask 077` 生成、每个客户端一对独立密钥；不要把私钥贴到文档/仓库；`AllowedIPs` 冲突/重复会出问题；
- 其它 VPN：OpenVPN（成熟、配置多）、IPsec/strongSwan、企业 VPN/零信任；云上还可通过私有网络/安全组/VPN 网关互通。WireGuard 只是入门示例，生产按组织要求评估与审计。

> 相关：[网络基础与排查](/linux/network.html)、[常用命令速查](/linux/commands.html)、[SSH 与远程操作](/linux/ssh.html)（端口转发/跳板机）、[容器与虚拟化](/linux/containers.html)（namespace/veth/bridge、Docker 防火墙）、[安全加固与审计](/linux/security.html)、[网络与 WiFi](/ops/linux/network.html)、[FirewallD](/ops/linux/firewalld.html)。