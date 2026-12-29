# Nginx：官方 APT 源安装与站点配置

在 Ubuntu 24.04 上装**稳定分支的最新版** Nginx，并给 Vue 静态站 + Go 后端配好反向代理。

> 实测环境：Ubuntu 24.04（noble）、nginx **1.30.9**（nginx.org stable 分支）。
> 本文讲 **apt 安装**；需要自定义模块或安装路径时看 [Nginx（源码编译）](/ops/linux/nginx.html)。

## 0. 版本与路线

| 来源 | 版本 | 说明 |
| --- | --- | --- |
| Ubuntu 24.04 官方源 | 1.24.0 | 稳定，但停在 2023 年，不再进新特性 |
| **nginx.org stable 源** | **1.30.x（现 1.30.9）** | 当前稳定分支，只收 bugfix / 安全修复 → **推荐** |
| nginx.org mainline 源 | 1.31.x | 主线，更新快、含新特性，也不算不稳定 |
| 源码编译 | 任意 | 只在需要定制模块、定制路径时用 |

「最新且稳定」= **stable 分支**，不是 mainline，也不是发行版自带的老版本。

### 0.1 要不要开 UFW

先明确：**云防火墙（腾讯云轻量控制台的防火墙）和系统内的 UFW 是两层，不是二选一。**

| 你的情况 | 建议 |
| --- | --- |
| 云防火墙已收紧（只放行 22019 + 80/443，来源限 IP） | **可以不开 UFW**，少一层规则就少一处排障点 |
| 想再叠一层，防同机其它进程误开端口 | 开，但注意下面的顺序 |
| 以后会装 Docker | UFW 基本管不住容器端口（Docker 直接写 iptables），别指望它 |

要开就**必须先放行 SSH 端口再 enable**，否则当场断连：

```bash
sudo ufw allow 22019/tcp      # 先放行你的 SSH 端口（不是 22！）
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw enable
sudo ufw status verbose
```

兜底：万一锁在门外，用腾讯云控制台的 **VNC 登录**进去 `sudo ufw disable`。

## 1. 前置检查

```bash
dpkg -l | grep -E '^ii\s+nginx'     # 有没有 Ubuntu 包的 nginx
command -v nginx                     # 可执行文件路径
nginx -v 2>/dev/null                 # 旧版本
ss -ltnp | grep -E ':80\b|:443\b'   # 端口占用
```

三种情况：

- 没装过 → 直接第 3 步；
- 装过 Ubuntu 的 nginx → 先做第 2 步清理（两套包不能共存）；
- 只有源码编译的 `/usr/local/nginx` → 不冲突，但 `nginx` 命令可能指向旧的那个，验证时用 `/usr/sbin/nginx -v`。

## 2. 清理 Ubuntu 自带的 nginx（装过才做）

```bash
sudo cp -r /etc/nginx /root/nginx-$(date +%F).bak

sudo systemctl stop nginx
sudo apt-get purge -y nginx nginx-common nginx-core
sudo rm -rf /etc/nginx /var/log/nginx /var/www/html
```

> `purge` 会删配置。旧的 `sites-available/*.conf` 需要改写成 `conf.d/*.conf`（官方包没有 sites-* 目录，见第 5 节）。

## 3. 添加 nginx.org 稳定源

```bash
sudo apt-get update
sudo apt-get install -y curl gnupg2 ca-certificates lsb-release ubuntu-keyring

# 1) 导入官方签名 key
curl -fsSL https://nginx.org/keys/nginx_signing.key \
  | gpg --dearmor \
  | sudo tee /usr/share/keyrings/nginx-archive-keyring.gpg >/dev/null

# 2) 校验指纹（三个都要出现）
gpg --dry-run --quiet --no-keyring --import --import-options import-show \
  /usr/share/keyrings/nginx-archive-keyring.gpg
```

期望看到：

```text
8540A6F18833A80E9C1653A42FD21310B49F6B46  nginx signing key <signing-key-2@nginx.com>
573BFD6B3D8FBC641079A6ABABF5BD827BD9BF62  nginx signing key <signing-key@nginx.com>
9E9BE90EACBCDE69FE9B204CBCDCD8A38D88A2B3  nginx signing key <signing-key-3@nginx.com>
```

```bash
# 3) 写 stable 源（要 mainline 就把 nginx 换成 nginx-mainline）
echo "deb [signed-by=/usr/share/keyrings/nginx-archive-keyring.gpg] https://nginx.org/packages/ubuntu noble nginx" \
  | sudo tee /etc/apt/sources.list.d/nginx.list

# 4) 让 nginx.org 的包优先于 Ubuntu 源
echo -e "Package: *\nPin: origin nginx.org\nPin: release o=nginx\nPin-Priority: 900" \
  | sudo tee /etc/apt/preferences.d/99nginx

sudo apt-get update
apt-cache policy nginx
```

期望：

```text
nginx:
  Installed: (none)
  Candidate: 1.30.9-1~noble
     1.30.9-1~noble 900
        900 https://nginx.org/packages/ubuntu noble/nginx amd64 Packages
```

`Candidate` 还是 `1.24.0-…ubuntu` 说明 pin 或源没生效，先别装。

## 4. 安装与验证

```bash
sudo apt-get install -y nginx

nginx -v
nginx -V 2>&1 | tr ' ' '\n' | grep -E 'ssl|v2|v3|realip|gzip_static'
sudo nginx -t
systemctl status nginx --no-pager | head -5
```

官方包默认已带 `http_ssl`、`http_v2`、`http_v3`、`realip`、`gzip_static`，一般不需要自己加模块。要额外模块时用动态模块包，例如：

```bash
sudo apt-get install -y nginx-module-njs      # 依需选择
```

## 5. 和 Ubuntu 包的差异（装完必须知道）

| 项目 | Ubuntu 的 nginx | **nginx.org 的包** |
| --- | --- | --- |
| 运行用户 | `www-data` | **`nginx`**（默认 `user nginx;`） |
| 站点配置 | `sites-available` + `sites-enabled` | **只有 `conf.d/*.conf`** |
| 默认站点 | `/var/www/html` | `/usr/share/nginx/html` + `conf.d/default.conf` |
| 主配置 | `/etc/nginx/nginx.conf` | 同左，但 `include` 只有 `conf.d/*.conf` |
| 日志 | `/var/log/nginx/` | 同左 |

所以静态目录的**组要是 `nginx`**，不是 `www-data`。

## 6. 目录与权限

前端产物放 `/var/www/<app>`（Debian 生态默认位置，也避开 AppArmor 对自定义路径的限制）：

```bash
sudo mkdir -p /var/www/august
sudo chown -R ubuntu:nginx /var/www/august
sudo chmod -R 2775 /var/www/august
```

- 属主 `ubuntu` → 你用 SFTP 直接传，不需要 sudo；
- 组 `nginx` → worker 进程能读；
- `2775` 的 setgid 位让新上传的文件自动继承 `nginx` 组。

> 权限原理（r/w/x、setgid、umask、ACL）和 nginx 403 的排查步骤见 [Linux 权限系统](/foundation/permissions.html)。

后端二进制放 `/opt/<app>/bin`，由 systemd 以 `www-data` 或专用用户运行，完整流程见 [Vue + Go 同域名部署](/ops/deploy/vue-go.html)。

## 7. 站点配置

先移走默认站点，避免它占着 `default_server`：

```bash
sudo mv /etc/nginx/conf.d/default.conf /etc/nginx/conf.d/default.conf.disabled
```

`/etc/nginx/conf.d/august.conf`：

```nginx
server {
    listen 80;
    server_name <你的域名或IP>;      # 有域名写域名，多个用空格分隔

    root /var/www/august;
    index index.html;

    access_log /var/log/nginx/august.access.log;
    error_log  /var/log/nginx/august.error.log warn;

    client_max_body_size 20m;

    # Vue history 模式
    location / {
        try_files $uri $uri/ /index.html;
    }

    # 带 hash 的静态资源长缓存
    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    # 反代到本机 Go（Go 监听 127.0.0.1:8080）
    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 5s;
        proxy_read_timeout    60s;
    }
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

> `reload` 是热加载，不中断连接；只有改 `listen`、模块这类才需要 `restart`。

## 8. 防火墙

- **云端**：腾讯云轻量控制台 → 防火墙，放行 `TCP:80`（要 HTTPS 再放 `443`）。**不要**放 8080。
- **系统内**：见 0.1，UFW 可开可不开；开了记得 80/443。

## 9. 验收清单

| 检查项 | 命令 | 期望 |
| --- | --- | --- |
| 版本 | `nginx -v` | `nginx/1.30.9` |
| 配置语法 | `sudo nginx -t` | `syntax is ok` |
| 开机自启 | `systemctl is-enabled nginx` | `enabled` |
| 运行状态 | `systemctl is-active nginx` | `active` |
| 本机访问 | `curl -I http://127.0.0.1/` | `200`（页面未部署时 403/404 也算链路通） |
| 外网访问 | 本机浏览器打开 `http://<公网IP>/` | 能打开 |
| 错误日志 | `sudo tail -20 /var/log/nginx/error.log` | 无 `permission denied` |
| 反代可用 | `curl -I http://127.0.0.1/api/` | 不是 502（后端没起会 502，属正常） |

## 10. 升级 / 回滚 / 卸载

```bash
# 升级到稳定分支最新补丁
sudo apt-get update && sudo apt-get install --only-upgrade nginx

# 看有哪些版本可选
apt-cache madison nginx

# 回滚到指定版本
sudo apt-get install nginx=<版本号>
```

卸载：

```bash
sudo systemctl stop nginx
sudo apt-get purge -y nginx
sudo rm -rf /etc/nginx /var/log/nginx \
  /etc/apt/sources.list.d/nginx.list \
  /etc/apt/preferences.d/99nginx \
  /usr/share/keyrings/nginx-archive-keyring.gpg
sudo apt-get update
```

## 11. 常见问题

**① `apt update` 报 `NO_PUBKEY` / `is not signed`**
key 没导对或权限不对。确认 `/usr/share/keyrings/nginx-archive-keyring.gpg` 存在且 `644`，再 `apt-get update`。

**② `Candidate` 还是 1.24**
pin 文件缺失、写成 `nginx-mainline`、或 `lsb_release -cs` 不是 `noble`。检查三个文件后重新 `apt-get update`。

**③ `nginx -v` 显示的是旧版本**
`PATH` 里 `/usr/local/nginx/sbin/nginx` 抢先。`command -v nginx` 确认路径，用 `/usr/sbin/nginx -v` 核对。

**④ `bind() to 0.0.0.0:80 failed (98: Address already in use)`**
80 被占：`sudo ss -ltnp | grep :80`，停掉占用者（常见是以前编译的 nginx 或另一个 web 服务）。

**⑤ 访问 403**
权限问题。`namei -l /var/www/august/index.html` 逐级看；确认组是 `nginx`、目录 `o+x`、文件 `644`。

**⑥ 访问 502**
Nginx 通了，Go 没起：`systemctl status august`、`ss -ltnp | grep 8080`、`journalctl -u august -n 50`。

**⑦ 配置改了没生效**
`sudo nginx -t && sudo systemctl reload nginx`；`sudo nginx -T | grep -n august` 可以打印合并后的最终配置，确认你改的文件真的被 include 了。

## 参考

- [nginx.org 官方 Linux 包安装说明](https://nginx.org/en/linux_packages.html)
- [nginx 下载页（stable / mainline 版本）](https://nginx.org/en/download.html)
- 同站：[Nginx（源码编译）](/ops/linux/nginx.html)、[SSH 加固与动态 IP 白名单](/ops/security/ssh-hardening.html)
