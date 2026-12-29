# 网络基础与排查

程序员日常排查：服务为什么连不上、端口通不通、DNS 对不对、证书/超时、防火墙或容器拦截。这一页是基础命令与排查顺序；WiFi、FirewallD 的具体配置见 [网络与 WiFi](/ops/linux/network.html) 与 [FirewallD](/ops/linux/firewalld.html)。

## 1. 几个概念

- **IP 地址**（IPv4 如 `192.168.0.10`、IPv6 `fe80::…`）、子网掩码 / CIDR（`192.168.0.0/24`）、网关；回环 `127.0.0.1` / `::1`；
- **端口**：0–65535；常见 22(SSH)、80(HTTP)、443(HTTPS)、3306(MySQL)、6379(Redis)；1024 以下普通用户不能绑定（见 [权限系统](/linux/permissions.html)）；
- **TCP vs UDP**：TCP 面向连接、可靠（三次握手/四次挥手），UDP 无连接、快；HTTP/1.1、HTTP/2 走 TCP，HTTP/3（QUIC）走 UDP 443；
- **DNS**：域名 → IP；`/etc/hosts` 优先于 DNS；`/etc/resolv.conf` 是 DNS 服务器配置（可能被 NetworkManager / systemd-resolved / netplan 覆盖）；
- **NAT / 端口映射**：云服务器常有内网 IP，公网 IP 由云网关做 NAT；`docker -p 8080:80` 也是端口映射；
- **代理**：`http_proxy` / `https_proxy` 环境变量，或 `curl -x`；`no_proxy` / `NO_PROXY` 排除的域名。

## 2. 看本机地址、路由、网卡

```bash
ip addr show            # 所有网卡与 IP（ip a 简写；ifconfig 已淘汰，新系统不一定有）
ip -br addr             # 一行一个网卡，简洁
ip route                # 路由表（默认路由 default via 网关）
ip link                 # 网卡状态（UP/DOWN、mtu、mac）
hostname -I             # 本机 IP（不含 IPv6）
cat /etc/resolv.conf    # DNS 服务器
cat /etc/hosts          # 本机 hosts 映射
```

## 3. 端口与连接

```bash
ss -tunlp                         # TCP/UDP 监听及进程（-t tcp -u udp -n 数字 -l 监听 -p 进程）
sudo ss -ltnp | grep ':80'        # 80 端口监听
sudo lsof -i :3306                # 某端口被谁占用（进程名 / PID / 用户）
sudo lsof -i -P -n | grep LISTEN  # 所有监听
ss -tn state established '( sport = :22 )'   # 已建立的 SSH 连接
```

`ss` 输出里 `Local Address:Port`、`Peer Address:Port`、`Process`；`0.0.0.0:80` 表示所有 IPv4 网卡，`127.0.0.1:8080` 只有本机能连，`[::]:80` 是 IPv6 所有地址。

## 4. 连通性测试：ping / nc / traceroute / curl

```bash
ping -c 3 example.com          # ICMP 通不通（云上常禁 ping，不代表端口不通）
ping -c 3 192.168.0.10
traceroute example.com         # 路由跳数（mtr 更好）；Windows 是 tracert；Linux 可能需装 traceroute
nc -vz example.com 443         # TCP 端口是否可连；UDP 用 nc -vzu
nc -l 8000                     # 本机监听 8000 做测试（部分版本是 nc -l -p 8000）；另开一个终端 nc 127.0.0.1 8000
curl -v https://example.com    # 看 DNS、TCP、TLS 握手、请求/响应头全过程
curl -I https://example.com    # 只看响应头
curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' https://example.com   # 状态码与耗时
curl --resolve example.com:443:127.0.0.1 https://example.com   # 不改 DNS，临时把域名指到某 IP 测站点/证书
```

- `ping` 走 ICMP，被禁不代表服务不通；测端口用 `nc -vz` / `curl`；
- `Connection refused` = 到达主机但端口没服务 / 被拒（防火墙 REJECT 也会）；`timeout` = 包被丢 / 没回（安全组、防火墙 DROP、路由不通、NAT 映射错）；`No route to host` = 路由 / 二层不通；
- `curl` 会读代理环境变量（`curl -v` 里能看到 CONNECT 到代理），不想用代理加 `--noproxy '*'`；`curl -k` 忽略证书只用于测试。

## 5. DNS 排查

```bash
dig example.com +short               # A 记录（没 dig 用 nslookup 或 getent hosts）
dig example.com MX; dig @<DNS服务器IP> example.com   # 指定 DNS 服务器查询
getent hosts example.com             # 走系统解析（包括 /etc/hosts）——和程序行为一致
resolvectl status                    # systemd-resolved 时看每个网卡的 DNS
```

- 域名解析结果不对：先看 `/etc/hosts` 有没有写死，再看 `/etc/resolv.conf` 的 DNS；容器里的 `/etc/resolv.conf` 通常由 Docker 注入（`127.0.0.11` 之类）；
- `Name or service not known` / `Temporary failure in name resolution` → DNS 没配 / 网络不通 / 域名拼错。

## 6. 抓包入门

```bash
sudo tcpdump -i any -nn port 80 -c 20        # 抓 80 端口 20 个包（-i any 所有网卡；-w cap.pcap 保存）
sudo tcpdump -i eth0 -nn host 192.168.0.10   # 指定主机
# 保存的 pcap 可以用 Wireshark 打开
ss -s                                        # socket 汇总统计
```

## 7. 防火墙与监听地址

- 服务只监听 `127.0.0.1` 时外网连不上（正常，前面用 nginx 反代即可）；`0.0.0.0` / `::` 表示所有网卡；
- 云服务器有两层：**云控制台安全组** + **系统内防火墙**（`ufw` / `firewalld` / `nftables` / `iptables`）：

```bash
sudo ufw status verbose            # Ubuntu（如果用了 ufw）
sudo firewall-cmd --list-all       # RHEL 系（如果用了 firewalld）；加端口见 firewalld 文档
sudo nft list ruleset 2>/dev/null | head
```

- 配法见 [FirewallD](/ops/linux/firewalld.html)；`firewall-cmd` 加端口后要 `--reload`（或 `--permanent` 再 reload）；
- 常见坑：服务监听在 `127.0.0.1` 却从公网访问；安全组没放行；监听端口和放行端口不一致；容器发布端口可能绕过 ufw（Docker 直接写 iptables）→ 敏感服务用 `-p 127.0.0.1:8080:80` 只绑本机，别把数据库端口暴露到公网。

## 8. 排查顺序（由下往上）

```text
1. 本机在不在网上？      ip -br addr / ip route / ping 网关
2. DNS 对不对？          dig / getent hosts
3. 端口通不通？          nc -vz host port / curl -v
4. 服务在不在听？        ss -ltnp / lsof -i :port
5. 防火墙 / 安全组拦没？ ufw / firewall-cmd / 云安全组
6. TLS / 证书 / HTTP 层  curl -v、openssl s_client -connect host:443 -servername name
7. 上游 / 应用日志        journalctl -u xxx、应用日志、nginx error.log
8. 抓包确认              tcpdump（前几步都通但应用还不行时）
```

| 现象 | 常见原因 |
| --- | --- |
| `Connection refused` | 服务没监听该端口 / 只听 `127.0.0.1` / 防火墙 REJECT / 端口写错 |
| 连接超时 | 安全组或防火墙 DROP、路由不通、目标没开机、NAT 映射错 |
| `Name or service not known` | DNS 没配、域名拼错、`/etc/hosts` 被改 |
| `curl: (60) SSL certificate problem` | 证书过期 / 自签 / 域名不匹配 / 系统时间不对（见 [时间与时区](/linux/time.html)） |
| `curl` 能到但浏览器不行 | 浏览器代理、CORS、HSTS、混合内容（https 页面里的 http 资源） |
| `too many open files` | `ulimit -n` 太小或程序泄漏 fd（见 [日志与性能排错](/linux/logs-debug.html)） |

> 相关：[进程与端口](/linux/process-ports.html)、[SSH 与远程操作](/linux/ssh.html)、[网络与 WiFi](/ops/linux/network.html)（netplan / NetworkManager 配置）、[FirewallD](/ops/linux/firewalld.html)、[Nginx（APT 源）](/ops/linux/nginx-apt.html)、[时间与时区](/linux/time.html)。
