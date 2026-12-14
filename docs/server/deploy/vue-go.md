# Vue + Go 同域名部署

前端 Vue 打包成静态文件由 Nginx 直接发，后端 Go 只监听 `127.0.0.1`，Nginx 把 `/api/` 反代过去。域名/端口只有一个 → **同源，不需要 CORS**，后端进程也不暴露到公网。

> 前置：[Nginx（APT 源）](/server/linux/nginx-apt.html) 已装好（1.30.x）、MySQL 已跑起来、SSH 用 `ubuntu` 登录。

## 0. 架构与目录

```text
浏览器 ──► Nginx :80/:443 ──► /var/www/august/admin       （Vue 构建产物）
                    └────────► 127.0.0.1:8080            （Go，仅回环）
```

| 角色 | 路径 | 属主 | 说明 |
| --- | --- | --- | --- |
| 前端 | `/var/www/august/admin/` | `ubuntu:nginx` 2775 | SFTP 上传，Nginx 读 |
| 后端 | `/var/www/august/server/` | `ubuntu:www-data` 2775 | Go 二进制 + 配置，**在文档根之外** |
| 日志 | Nginx 文件 + journald | — | 见第 9 节 |

关键点：**Nginx 的 `root` 必须指向 `admin` 子目录**。若指向 `/var/www/august`，`/server/august` 就会被当成静态文件下载（二进制泄露；配置里若有 `.env` 更糟）。

## 1. 一次性准备

### 1.1 目录与权限

```bash
sudo mkdir -p /var/www/august/admin /var/www/august/server

# 前端：Nginx 要读 → 组 nginx
sudo chown -R ubuntu:nginx /var/www/august/admin
sudo chmod -R 2775 /var/www/august/admin

# 后端：www-data 要执行 → 组 www-data
sudo chown -R ubuntu:www-data /var/www/august/server
sudo chmod -R 2775 /var/www/august/server

# 父目录只做遍历
sudo chown ubuntu:nginx /var/www/august
sudo chmod 2775 /var/www/august
```

`2775` 的 setgid 位让新上传的文件自动继承父目录的组，省掉每次 `chgrp`。

### 1.2 让 IDE（Remote-SSH）直接改 `/etc/nginx`

`/etc/nginx` 归 root，`ubuntu` 用 VS Code 保存会 `EACCES: permission denied`。两种解法：

**A. 用户级 ACL（立即生效，推荐）**

```bash
sudo apt-get install -y acl          # setfacl 在 acl 包里，默认没装
sudo setfacl -R -m u:ubuntu:rwX /etc/nginx
sudo find /etc/nginx -type d -exec setfacl -d -m u:ubuntu:rwX {} \;

# 验证
sudo -u ubuntu test -w /etc/nginx/nginx.conf && echo "可写"
```

**B. 组方案（适合多人协作）**

```bash
sudo groupadd -f nginxadmin
sudo usermod -aG nginxadmin ubuntu
sudo chgrp -R nginxadmin /etc/nginx
sudo chmod -R g+rwX /etc/nginx
```

> 组方案有个坑：`usermod` 只对**之后启动的进程**生效，而 VS Code 的 remote server 是改组之前启动的，会一直用旧分组。要么 `Remote-SSH: Kill VS Code Server on Host` 重连，要么直接用方案 A——用户级 ACL 是文件属性，内核每次 `open()` 按 uid 判断，不需要重连。
>
> 安全上不亏：`ubuntu` 本来就有完整 sudo，能改 nginx 配置是它已有的能力。

保存失败时 VS Code 通知里的 **Retry as Sudo / Save as Root** 也能救急，但每次都要输密码。

## 2. 本地构建

### 2.1 Vue

`.env.production`：

```ini
VITE_API_BASE=/api
```

`axios` 初始化：

```ts
const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE ?? '/api' })
```

开发环境用 Vite 代理，本地不需要 Nginx：

```ts
// vite.config.ts
export default defineConfig({
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:8080', changeOrigin: true } },
  },
})
```

```bash
pnpm install && pnpm build        # 产物在 dist/
```

### 2.2 Go

监听地址写死回环，**不要写 `:8080`**（那会监听 0.0.0.0，等于绕过 Nginx 把后端暴露出去）：

```go
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte("ok"))
	})

	srv := &http.Server{
		Addr:              "127.0.0.1:8080",
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		log.Printf("listening on %s", srv.Addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("listen: %v", err)
		}
	}()

	// systemd stop 发 SIGTERM，这里优雅退出，避免请求被硬砍
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("shutdown: %v", err)
	}
}
```

交叉编译（Windows 上执行）：

```powershell
$env:GOOS="linux"; $env:GOARCH="amd64"; $env:CGO_ENABLED="0"
go build -trimpath -ldflags "-s -w" -o august .
```

- `CGO_ENABLED=0` → 静态二进制，不依赖服务器 glibc 版本；
- `-s -w` → 去掉符号表和调试信息，体积更小。

## 3. 上传

### 3.1 前端

```bash
rsync -avz --delete -e "ssh -p 22019 -i C:\Users\<你>\.ssh\<你的密钥>.pem" \
  ./dist/ ubuntu@<服务器IP>:/var/www/august/admin/
```

- `--delete` 清掉上一版残留的 `assets/index-旧hash.js`，避免"页面加载到旧代码"；
- **必须限定到 `.../admin/`**，写成 `.../august/` 会把 `server/` 一起删掉。

### 3.2 后端

```bash
# 上传成新名字，不要直接覆盖运行中的二进制
scp -P 22019 -i key august ubuntu@IP:/var/www/august/server/august.new

ssh -p 22019 -i key ubuntu@IP '
  chmod 755 /var/www/august/server/august.new
  mv /var/www/august/server/august /var/www/august/server/august.prev
  mv /var/www/august/server/august.new /var/www/august/server/august
  sudo systemctl restart august'
```

直接覆盖运行中的二进制会报 `Text file busy`（Linux 不允许写正在执行的 inode）；`mv` 是同目录 rename，换 inode，正在跑的进程不受影响。

## 4. Go 用 systemd 管理

### 4.1 配置从哪来

三种方式，按敏感度选：

| 方式 | 写法 | 适合 |
| --- | --- | --- |
| 写死在代码或配置文件 | Go 里读 `./config.yaml` | 最简单，`WorkingDirectory` 下的相对路径能直接读到 |
| unit 里 `Environment=` | `Environment=APP_ENV=production` | 少量非敏感开关；`systemctl cat` 能看到 |
| `EnvironmentFile=` | 独立文件，`640 root:www-data` | 数据库密码等敏感值 |

最省事的是前两种。注意 **`WorkingDirectory` 决定相对路径的基准**，写 `./config.yaml` 就是相对它。

真需要密钥时再加 `EnvironmentFile`：

`/var/www/august/server/august.env`：

```ini
APP_ENV=production
APP_PORT=8080
DB_DSN=app:你的密码@tcp(127.0.0.1:3306)/app?charset=utf8mb4&parseTime=true&loc=Local
```

```bash
sudo chown root:www-data /var/www/august/server/august.env
sudo chmod 640 /var/www/august/server/august.env
```

### 4.2 unit 文件

`/etc/systemd/system/august.service`：

```ini
[Unit]
Description=august API (Go)
After=network.target
# 重启频率限制：必须写在 [Unit]。写到 [Service] 会被忽略并报
# "Unknown key name 'StartLimitIntervalSec' in section 'Service'"
StartLimitIntervalSec=8
StartLimitBurst=5

[Service]
Type=simple
# 用 www-data 跑；不要用 ubuntu（这个账号带 sudo，服务不需要）
User=www-data
Group=www-data
WorkingDirectory=/var/www/august/server
ExecStart=/var/www/august/server/august

# 崩溃 / OOM / panic 都自动拉起
Restart=always
RestartSec=3
# 停止时先发 SIGTERM，给 20 秒优雅退出
TimeoutStopSec=20
# 新建文件组可写，配合 ubuntu:www-data 的目录模型
UMask=0002

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now august
systemctl status august --no-pager | head -8
curl -s http://127.0.0.1:8080/api/healthz     # 期望 ok
journalctl -u august -n 30 --no-pager
```

### 4.3 启动失败排查

`systemctl status` 里的退出码基本能定位问题：

| 状态 | 原因 | 处理 |
| --- | --- | --- |
| `203/EXEC` | 文件不存在、没有执行位、或不是 Linux 可执行文件 | `file /path/august`：显示 `PE32+ ... MS Windows` 说明传成了 Windows 版，重新交叉编译 |
| `217/USER` | unit 里的 `User=` 不存在 | `id www-data` |
| `1/FAILURE` | 程序自己退出（配置/端口/DSN） | `journalctl -u august -n 50` |
| `address already in use` | 8080 被占，或起了两个实例 | `ss -ltnp \| grep 8080` |

最快的验证方式是**用最终运行身份手动跑一次**，能跑起来 systemd 就一定行：

```bash
sudo -u www-data /var/www/august/server/august
namei -l /var/www/august/server/august     # 逐级确认目录可穿过、文件可执行
```

改完 unit 或修完权限后，清掉累计的失败计数再启动：

```bash
sudo systemctl daemon-reload
sudo systemctl reset-failed august
sudo systemctl start august
```

### 4.4 运行数据目录：代码归 ubuntu，数据归 www-data

服务起来后最常见的一类报错：

```text
"resource/session/default" is not writable
```

原因是 `resource/` 由 root 或 ubuntu 以 755 创建，`www-data` 写不进去。推荐把**代码**和**运行数据**分层：

```bash
# 代码/二进制：ubuntu 管理（部署方便）
# 运行数据：www-data 可写
sudo mkdir -p /var/www/august/server/resource/session/default
sudo chown -R www-data:www-data /var/www/august/server/resource
sudo chmod -R 2775 /var/www/august/server/resource

sudo -u www-data test -w /var/www/august/server/resource/session/default && echo 可写
```

两个必须记住的坑：

1. **别用 root 手动跑二进制**。`sudo ./august` 会在 `resource/` 下创建 root 属主的文件，之后服务就起不来了；测试一律 `sudo -u www-data ./august`。
2. 程序要写的**每个**目录（上传、缓存、session）都要单独授权；如果开了 `ProtectSystem=strict`，还要把目录加进 `ReadWritePaths`。

## 5. Nginx 配置

### 5.1 主配置 `/etc/nginx/nginx.conf`

```nginx
user  nginx;                        # worker 运行用户；静态文件要对它可读
worker_processes  auto;             # 跟随 CPU 核数
worker_rlimit_nofile 65535;         # 每 worker 的 fd 上限，需 ≤ systemd LimitNOFILE

error_log  /var/log/nginx/error.log warn;   # 级别 notice/info 用于排障
pid        /run/nginx.pid;

events {
    worker_connections  4096;       # 单 worker 连接数；1024 偏小，4096 开销很小
    multi_accept        on;         # 一次 accept 多取连接
}

http {
    include       /etc/nginx/mime.types;      # 扩展名 → Content-Type
    default_type  application/octet-stream;   # 未知类型按二进制下载
    charset       utf-8;                      # 响应补 charset=utf-8，防中文乱码

    # 日志：rt=总耗时 uct=连上游耗时 urt=上游响应耗时
    log_format  main  '$remote_addr - $remote_user [$time_local] "$request" '
                      '$status $body_bytes_sent "$http_referer" '
                      '"$http_user_agent" "$http_x_forwarded_for" '
                      'rt=$request_time uct=$upstream_connect_time urt=$upstream_response_time';

    access_log  /var/log/nginx/access.log  main buffer=32k flush=5s;  # 缓冲写，最多延迟 5s 落盘

    sendfile        on;             # 零拷贝发文件
    tcp_nopush      on;             # 配合 sendfile 合并头与文件
    tcp_nodelay     on;             # 长连接小包立即发
    keepalive_timeout   65;         # 空闲长连接超时（秒）
    keepalive_requests  1000;       # 单连接最多处理多少请求

    server_tokens off;              # 不暴露版本号
    client_max_body_size 20m;       # 请求体上限，超了 413（默认 1m 太小）
    client_body_timeout 30s;        # 读 body 超时
    client_header_timeout 30s;      # 读 header 超时（防 slowloris）
    send_timeout 60s;               # 向客户端发送响应的超时

    gzip on;
    gzip_vary on;                   # 加 Vary: Accept-Encoding
    gzip_comp_level 5;              # 1~9，5 是体积/CPU 平衡点
    gzip_min_length 1024;           # 小于 1KB 不压
    gzip_proxied any;               # 经代理的请求也压
    gzip_types text/plain text/css text/xml application/javascript
               application/json application/xml image/svg+xml;

    open_file_cache max=10000 inactive=60s;   # 缓存打开的文件句柄/元数据
    open_file_cache_valid 120s;               # 最迟 120s 后重新校验
    open_file_cache_min_uses 2;               # 用到 2 次才进缓存
    open_file_cache_errors on;                # 连 404 也缓存，挡扫描

    ssl_protocols       TLSv1.2 TLSv1.3;      # 1.0/1.1 已不安全
    ssl_prefer_server_ciphers off;            # 由客户端选更优套件
    ssl_session_cache   shared:SSL:10m;       # 会话复用，10m ≈ 4 万会话
    ssl_session_timeout 1d;
    ssl_session_tickets off;                  # 更彻底的前向安全

    include /etc/nginx/conf.d/*.conf;
}
```

### 5.2 站点：最简可用（先跑通）

后台放在子域名根路径（`https://aaa.xxx.com/`）时，**Vue 不用改 `base`，目录也不用动**：

```nginx
server {
    listen 80;
    server_name aaa.xxx.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;
    server_name aaa.xxx.com;

    ssl_certificate     /etc/nginx/ssl/aaa.xxx.com/fullchain.pem;
    ssl_certificate_key /etc/nginx/ssl/aaa.xxx.com/privkey.pem;

    root  /var/www/august/admin;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:8080;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

`root` 已经指到 `admin`，`server/` 天然在文档根之外，不需要额外 deny；也没有根路径跳转。

先跑通这 20 行，再按 5.3 逐项加缓存、安全头、错误页——**一次只加一块，出问题好定位**。

### 5.3 完整版站点配置（可选增强）

```nginx
# 80：只做跳转 + 证书校验
server {
    listen       80;
    server_name  august.example.com;      # 没域名就写公网 IP

    # certbot 续期校验，必须在 301 之前
    location ^~ /.well-known/acme-challenge/ {
        root /var/www/letsencrypt;
        default_type text/plain;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

# 443：站点主体
server {
    listen       443 ssl;
    http2        on;                      # 1.25+ 写法，别再用 listen ... http2
    server_name  august.example.com;

    ssl_certificate     /etc/nginx/ssl/august.example.com/fullchain.pem;
    ssl_certificate_key /etc/nginx/ssl/august.example.com/privkey.pem;

    # 文档根只到 admin，server 目录天然在根之外
    root  /var/www/august/admin;
    index index.html;

    access_log /var/log/nginx/august.access.log main;
    error_log  /var/log/nginx/august.error.log warn;

    include /etc/nginx/snippets/security-headers.conf;

    # 拒绝 .env / .git / .htaccess 等隐藏文件
    location ~ /\.(?!well-known) {
        deny all;
    }

    # 带 hash 的静态资源，可长缓存
    location /assets/ {
        expires 30d;
        include /etc/nginx/snippets/security-headers.conf;   # add_header 不继承，必须重写
        add_header Cache-Control "public, immutable";
        try_files $uri =404;              # 找不到就 404，别回落成 HTML
    }

    # index.html 不缓存，保证发版立刻生效
    location = /index.html {
        include /etc/nginx/snippets/security-headers.conf;
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }

    # 反代到 Go
    location /api/ {
        proxy_pass http://127.0.0.1:8080;    # 末尾无 /：保留 /api 前缀
        proxy_http_version 1.1;              # 复用上游 keep-alive
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 5s;            # 连不上上游 5s 就 502
        proxy_read_timeout    60s;           # 慢接口调大，否则 504
        proxy_send_timeout    60s;
        # SSE / WebSocket 才需要：
        # proxy_set_header Upgrade $http_upgrade;
        # proxy_set_header Connection "upgrade";
        # proxy_buffering off;
    }

    # SPA 兜底：刷新任意前端路由回 index.html
    location / {
        try_files $uri $uri/ /index.html;
    }

    error_page 500 502 503 504 /50x.html;
    location = /50x.html {
        root /usr/share/nginx/html;
        internal;                            # 只允许内部跳转
    }
}
```

**`proxy_pass` 末尾带不带 `/`**：

| 写法 | 浏览器请求 | Go 收到的路径 |
| --- | --- | --- |
| `proxy_pass http://127.0.0.1:8080;` | `/api/login` | `/api/login`（推荐） |
| `proxy_pass http://127.0.0.1:8080/;` | `/api/login` | `/login`（剥前缀） |

选一种，别混用。

### 5.4 可选：安全头 snippet

`/etc/nginx/snippets/security-headers.conf`：

```nginx
# add_header 不继承：子 location 一旦自定义 header，父级全部失效，
# 所以凡是自己加了 header 的 location 都要 include 本文件。
add_header X-Content-Type-Options nosniff always;                                  # 防 MIME 猜测
add_header X-Frame-Options SAMEORIGIN always;                                      # 防 iframe 嵌套
add_header Referrer-Policy strict-origin-when-cross-origin always;                 # 只带 origin 级 Referer
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always; # HSTS，自签时务必注释
```

```bash
sudo mkdir -p /etc/nginx/snippets
sudo tee /etc/nginx/snippets/security-headers.conf   # 粘贴上面内容
sudo chmod 644 /etc/nginx/snippets/security-headers.conf
```

`always` 表示 4xx/5xx 也加这些头；不加则错误页没有防护头。

### 5.5 变体：后台挂在子路径（如 `/august`）

如果坚持 `https://aaa.xxx.com/august/`，要同时改三处，缺一处就白屏或 404：

1. **目录改名**，让 URL 和路径对齐（避免 `alias` + `try_files` 的坑）：

   ```bash
   sudo mv /var/www/august/admin /var/www/august/august
   ```

2. **Vue 两个 base**：`vite.config.ts` 里 `base: '/august/'`，router 用 `createWebHistory(import.meta.env.BASE_URL)`。

3. **Nginx**：`root` 上移到父目录，并挡住 `server/`（这时后端目录在文档根内了）：

   ```nginx
   root /var/www/august;

   # 根路径不引导到后台，直接 404
   location = / { return 404; }
   location = /august { return 301 /august/; }
   location /august/ { try_files $uri $uri/ /august/index.html; }
   location ^~ /server { return 404; }      # 关键：二进制/配置不可下载
   location /api/ { proxy_pass http://127.0.0.1:8080; }
   ```

> 路径隐蔽**不是安全措施**：`/august` 会出现在浏览器历史、前端 bundle 和 Nginx 访问日志里。后台必须做登录鉴权；需要更强再加 Basic Auth（`auth_basic`）或 IP 白名单（`allow` / `deny`），注意静态资源 location 也要覆盖，否则会被绕过。

## 6. HTTPS 证书

### 6.1 有域名（推荐）

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d august.example.com
# 证书：/etc/letsencrypt/live/august.example.com/{fullchain,privkey}.pem
sudo certbot renew --dry-run
```

certbot 会自动改你的 server 块并装续期 timer（续期后 `reload nginx`）。

### 6.2 没域名，用 IP 测（自签）

公网 CA 不为裸 IP 签证书（Let's Encrypt 明确不支持），只能自签，浏览器会报警告：

```bash
sudo mkdir -p /etc/nginx/ssl/self
sudo openssl req -x509 -nodes -days 3650 -newkey rsa:2048 \
  -keyout /etc/nginx/ssl/self/privkey.pem \
  -out    /etc/nginx/ssl/self/fullchain.pem \
  -subj "/CN=<服务器IP>"
```

站点里 `server_name <服务器IP>;`、证书指向这两个文件，并且**去掉 HSTS 那行**。

国内轻量服务器绑域名需要 **ICP 备案**，没备案时 80/443 可能被拦；先用 IP 验证功能。

## 7. 验收清单

```bash
sudo nginx -t && sudo systemctl reload nginx

curl -I  http://你的域名/                 # 301 → https
curl -kI https://你的域名/                # 200（自签才需要 -k）
curl -i  https://你的域名/api/healthz     # ok
curl -I  https://你的域名/some/route      # 200（SPA 兜底）
curl -I  http://你的域名/server/august     # 404（二进制不可下载）

systemctl is-enabled august && systemctl is-active august
sudo ss -ltnp | grep -E ':80\b|:443\b|:8080\b'   # 8080 必须是 127.0.0.1
sudo tail -20 /var/log/nginx/august.error.log
```

安全头验证：

```bash
curl -sI https://你的域名/ | grep -iE 'x-content-type|x-frame|referrer|strict-transport'
```

## 8. 日常发布与回滚

```bash
# 前端
pnpm build
rsync -avz --delete -e "ssh -p 22019 -i key" ./dist/ ubuntu@IP:/var/www/august/admin/

# 后端
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o august .
scp -P 22019 -i key august ubuntu@IP:/var/www/august/server/august.new
ssh -p 22019 -i key ubuntu@IP '
  chmod 755 /var/www/august/server/august.new &&
  mv /var/www/august/server/august /var/www/august/server/august.prev &&
  mv /var/www/august/server/august.new /var/www/august/server/august &&
  sudo systemctl restart august'
```

回滚：

```bash
mv /var/www/august/server/august.prev /var/www/august/server/august
sudo systemctl restart august
```

## 9. 日志管理

### 9.1 Nginx 日志不会自己清理

Nginx 只追加，轮转靠 `logrotate`。先确认配置存在：

```bash
ls -l /etc/logrotate.d/nginx
```

没有就补一份 `/etc/logrotate.d/nginx`：

```conf
/var/log/nginx/*.log {
    daily                 # 每天轮转（logrotate.timer 默认每天跑）
    rotate 14             # 保留 14 份
    notifempty            # 空文件不轮转
    compress              # 压缩旧文件
    delaycompress         # 当天的 .1 先不压
    sharedscripts         # 通配符只跑一次 postrotate
    create 0640 nginx nginx   # 新文件属主必须和 worker 用户一致
    maxsize 100M          # 超过 100M 提前轮转
    dateext               # 用日期后缀，便于查找
    postrotate
        # 关键：让 nginx 重新打开日志文件，否则它会继续写已被 rename 的旧 inode
        [ -f /run/nginx.pid ] && kill -USR1 $(cat /run/nginx.pid)
    endscript
}
```

> 从 Ubuntu 包换成 nginx.org 包时，`create` 可能还是 `www-data adm`，而 worker 是 `nginx` → 轮转后写不进新文件。改成 `create 0640 nginx nginx`。

验证：

```bash
sudo logrotate -d /etc/logrotate.d/nginx    # 只打印，不执行
sudo logrotate -f /etc/logrotate.d/nginx    # 强制轮转一次
ls -lh /var/log/nginx/
```

### 9.2 Go 日志走 journald

systemd 捕获 stdout，由 journald 控制总量：

```bash
journalctl --disk-usage
sudo journalctl --vacuum-size=200M
sudo journalctl --vacuum-time=14d
```

永久生效改 `/etc/systemd/journald.conf`：

```ini
[Journal]
SystemMaxUse=200M
SystemMaxFileSize=50M
MaxRetentionSec=14day
```

```bash
sudo systemctl restart systemd-journald
```

## 10. 故障排查

| 现象 | 排查 |
| --- | --- |
| 502 Bad Gateway | `systemctl status august`、`ss -ltnp \| grep 8080`、`journalctl -u august -n 50` |
| 403 Forbidden | `namei -l /var/www/august/admin/index.html`，组必须是 `nginx` |
| 刷新路由 404 | 缺 `try_files $uri $uri/ /index.html`，或 root 指错 |
| 接口 404 但直连正常 | `proxy_pass` 尾部 `/` 与 Go 路由前缀不一致 |
| 请求打到旧接口地址 | 构建时没设 `VITE_API_BASE=/api` |
| 上传 413 | `client_max_body_size` |
| 接口 504 | `proxy_read_timeout` 太小 |
| 安全头在 `/assets/` 丢失 | `add_header` 不继承，见 5.4 |
| 保存 `/etc/nginx` 报 EACCES | 见 1.2，用户级 ACL 或重启 VS Code remote server |
| 日志磁盘持续增长 | logrotate 缺 `postrotate` 的 `USR1`，或 `create` 属主不对 |
| `Text file busy` | 直接覆盖了运行中的二进制，改用新名 + `mv` |
| 服务 203/EXEC | 不是 Linux 可执行文件（传成 Windows 版）、没有执行位、或路径错；`file` + `sudo -u www-data` 各测一次 |
| 服务一直重启，日志有 `not writable` | 运行数据目录属主不对，见 4.4 |
| `Unknown key name 'StartLimitIntervalSec'` | 它属于 `[Unit]`，写进 `[Service]` 会被忽略 |
| 改完 unit 不起作用 | 少了 `systemctl daemon-reload`；失败计数没清就 `systemctl reset-failed august` |

## 11. 1C1G 小贴士

- 构建全在本地，服务器上**不装 Node、不跑 `go build`**；
- Go 日志走 stdout → journald，不要自己写文件再轮转；
- `journalctl --vacuum-size=200M` 放 cron 每周跑一次；
- `ps -o rss= -C august` 应在 30–60MB，超过说明有泄漏；
- Nginx 只监听 80/443，Go 只监听 `127.0.0.1`，云防火墙不要放 8080/3306。

## 参考

- 同站：[Nginx（APT 源）](/server/linux/nginx-apt.html)、[systemd / systemctl](/server/linux/systemctl.html)、[SSH 加固与动态 IP 白名单](/server/security/ssh-hardening.html)、[MySQL 8.4 on Ubuntu 24.04](/database/mysql-8.4-ubuntu.html)
