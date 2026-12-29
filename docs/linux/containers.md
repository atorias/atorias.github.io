# 容器与虚拟化（Linux 视角）

这一页讲 Linux 系统侧的容器：namespace/cgroup 原理、Docker/Podman 的权限/网络/数据卷、镜像与 Compose、排错，以及 KVM/LXC/cloud-init/Kubernetes 的定位。Docker 命令实例与安装见 [Docker](/tools/docker.html)；权限原理见 [Linux 权限系统](/linux/permissions.html)（含 nginx/MySQL/Docker 权限实验）；服务侧见 [服务专题](/linux/services.html)。

## 1. 虚拟化 vs 容器、namespace 与 cgroups

| | 虚拟机（KVM/VMware/云主机） | 容器（Docker/Podman） |
| --- | --- | --- |
| 隔离对象 | 虚拟硬件 + 独立内核 | 共享宿主内核，隔离进程视图/资源 |
| 启动/资源 | 启动慢、每种 OS 一个内核、占用大 | 秒级启动、镜像分层、资源开销小 |
| 隔离强度 | 强（硬件虚拟化） | 较弱（内核共享；受内核漏洞/配置影响） |
| 迁移/模板 | 镜像/快照/模板 | 镜像仓库/Compose/K8s |
| 典型 | 云主机、完整系统、Windows、异构内核 | 微服务、CI、打包交付 |

**Linux 内核提供的两大基石：**

- **namespace（命名空间）**：隔离“看到的世界”。`mnt`（挂载）、`pid`（进程号）、`net`（网络栈/端口）、`uts`（主机名）、`ipc`、`user`（uid 映射，rootless）、`cgroup`、`time`；
- **cgroups（控制组 v2）**：限制/统计“能用多少资源”（CPU、内存、IO、PID）；见 [进程与端口](/linux/process-ports.html) 和 [性能监控](/linux/performance.html)。

```bash
# 看当前进程的 namespace / cgroup
ls -l /proc/self/ns/
cat /proc/self/cgroup
# 手动体验隔离（无 Docker 也能理解原理）
unshare --user --map-root-user --pid --fork --mount-proc ps -ef   # user+pid+mount 命名空间
sudo ip netns add demo && sudo ip netns list && sudo ip netns delete demo
# 容器 = 镜像(文件系统) + namespaces + cgroups + 安全配置 + 网络/卷
```

- **镜像/层**：镜像由只读层叠加（overlay），容器启动时在顶层加可写层；容器删除后**可写层的数据就没了**（除非在卷/绑定挂载里）；
- **OCI**：镜像格式/运行时标准；Docker 用 containerd + runc，Podman 用 conmon/crun/runc；镜像可互通；
- **Docker vs Podman**：Docker 有守护进程 `dockerd`（root 运行），Podman 无守护进程、默认 rootless、命令大体兼容；Docker Desktop 的 WSL2 集成见 [安装与初始化](/linux/install.html)。

## 2. 安装与基础

```bash
# Docker（发行版官方文档为准；Ubuntu 也可装 docker.io 包）
docker version
docker info | head -30
sudo systemctl status docker --no-pager
# Podman
sudo apt install podman          # RHEL: dnf install podman
podman version
```

- Docker 官方安装走 Docker 的 apt/yum 仓库（不要随手用来源不明的脚本）；`docker.io`（Ubuntu 仓库）版本旧些但兼容；安装后默认 `docker` 服务；把用户加入 `docker` 组见安全部分；
- 国内/公司环境可能需要镜像加速/代理：配置 `/etc/docker/daemon.json` 的 `registry-mirrors`/`proxies`，改后 `sudo systemctl daemon-reload && sudo systemctl restart docker`；确保配置合法（JSON，不要注释）；
- `docker info` 看 Storage Driver（overlay2）、Cgroup Driver、日志驱动、数据目录；存储驱动/内核不支持会启动失败；
- rootless Podman/Docker 不需要 root 守护进程，但端口 <1024、卷权限、网络性能有差异；服务器上 Podman rootless 更安全，Docker 生态/Compose 更成熟。

## 3. 镜像、容器、卷、网络基础命令

```bash
docker pull nginx:stable                     # 拉镜像（固定 tag，生产别用 latest）
docker images                                 # 本地镜像
docker run -d --name web -p 127.0.0.1:8080:80 nginx:stable
docker ps                                     # 运行中；-a 含已退出
docker logs -f web                            # 跟踪日志；--tail 100
docker exec -it web sh                        # 进入容器（镜像里要有 shell；distroless 没有）
docker inspect web                            # 全部配置/状态（JSON）
docker stats                                  # 实时资源
docker stop web && docker rm web              # 停/删容器（可写层数据丢失）
docker rm -f web                              # 强制删除（危险）
docker image rm nginx:stable                  # 删镜像（有容器依赖时需先删容器）
docker cp web:/etc/nginx/nginx.conf ./nginx.conf   # 拷贝文件进出容器
docker system df                              # 镜像/容器/卷/缓存占用
docker system prune -a                         # 清理停止容器/未用镜像/缓存（危险：确认没有要保留的）
```

- `-d` 后台、`--name` 命名、`-p 宿主机:容器`、`-v`/`--mount` 数据卷、`-e` 环境变量、`--restart unless-stopped`、`--network`、`--user`、`--memory`/`--cpus`/`--pids-limit`、`--read-only`、`--cap-drop=ALL`、`--security-opt no-new-privileges`；
- 容器主进程退出容器就退出；不要用 `docker run` 起系统服务再 `exec` 当长期方案（用 systemd/Compose/K8s 托管）；容器内不要同时跑多个进程/不要 init 缺失导致僵尸（PID 1 需处理信号；`--init` 可加 tini）；
- **数据必须在卷/绑定挂载里**：容器重建后 `/var/lib/mysql` 在容器可写层里就丢了；备份卷/数据库见 [备份恢复](/linux/backup.html)；
- 容器名/别名在同一 network 内可互相 DNS 解析；`localhost` 在容器里是容器自己，不是宿主（访问宿主用 `host.docker.internal`（Docker Desktop）或宿主网桥 IP/`--network host`）。

## 4. 容器权限（重点）

**容器里的 root 是什么？**

- 默认容器以镜像的 `USER` 运行（没指定则 root）；**没有 user namespace 时容器 root 就是宿主 root（UID 0）**——区别只是受 namespaces/cgroups/capabilities/seccomp 限制；容器 root 逃逸/挂载宿主目录等于宿主 root；
- 因此：**不要 `--privileged`**、不要挂 `/var/run/docker.sock`、不要 `-v /:/host`、不要无脑 `--cap-add=ALL`；不在容器里跑 root 应用（Dockerfile 用 `USER`，`docker run --user <uid>:<gid>`）；
- **rootless 容器**（Podman 默认、Docker rootless 模式）用 user namespace 把容器内 root 映射到宿主普通用户，更安全，但端口/卷/网络依赖用户态工具。

**绑定挂载的 uid/gid 问题（高频坑）：**

- `-v /host/data:/data` 是直接按宿主 uid/gid 映射文件；容器内用户（如 uid 101/999）没有对应宿主用户时，权限检查按数字 uid；宿主目录属主 `root:root 755`，容器内非 root 用户通常**不能写**；
- 解决：换宿主目录属主为容器运行 uid/gid（`sudo chown -R 101:101 /host/data`）、或用命名卷（首次由镜像目录属主初始化）、或调整进程用户/组 + ACL；不要简单 `chmod 777`；
- Docker Desktop（macOS/Windows）的 bind mount 由虚拟机共享层处理，权限可能与 Linux 不同（常见“桌面能写、服务器不能”）；以 Linux 生产为准；
- **命名卷**：`docker volume create appdata`、`-v appdata:/data`；卷存在 `/var/lib/docker/volumes/`，生命周期独立于容器，更适合数据；`docker volume ls/inspect/rm`；备份卷用临时容器 tar/cp 或数据库逻辑备份。

```bash
# 实验：非 root 用户在容器内写绑定挂载
mkdir -p /tmp/vol-test && sudo chown 1000:1000 /tmp/vol-test
docker run --rm --user 1000:1000 -v /tmp/vol-test:/data busybox:stable \
  sh -c 'id && touch /data/ok && ls -l /data'
# 换 --user 0:0 或把宿主目录 chown 给 1000 后对比；理解宿主机 uid 与容器 uid 是同一套数字
```

**安全选项速查：**

| 选项 | 作用 | 备注 |
| --- | --- | --- |
| `--user 1000:1000` | 进程以指定 uid/gid 运行 | 需目录可写/端口可不低；镜像内无该用户也能按数字运行 |
| `--read-only` | 根文件系统只读 | 需要可写目录用 `--tmpfs /tmp`/卷；加固常用 |
| `--cap-drop=ALL` + 按需 `--cap-add` | 去掉 Linux capabilities | 大多数应用不需要任何 capability；绑低端口需要 `NET_BIND_SERVICE`（或反代） |
| `--security-opt no-new-privileges` | 禁止 setuid 提权 | 防止容器内 SUID 提权 |
| `--privileged` | 几乎全部宿主机能力 + 设备 | **尽量不用**；等于放手 |
| `--pid=host`/`--network=host` | 共享宿主 PID/网络 | 削弱隔离；host 网络时端口直接占用宿主 |
| `--device` | 暴露设备 | 最小化；GPU/串口按需 |
| `--userns-remap`（dockerd） | 用户命名空间重映射 | 需重新初始化数据/卷；rootless 更常见 |
| 挂载 `docker.sock` | 容器内可控制宿主 Docker | 等价 root，**不要给不可信容器** |
| `seccomp`/`AppArmor`/`SELinux` | 系统调用/路径/标签限制 | 默认已开部分；理解后再调 |
| `--memory`/`--cpus`/`--pids-limit` | cgroup 限额 | 防一个容器打满宿主；`docker stats` 观察 |

- 看到容器里 `root` 不是“安全”；对镜像/应用/宿主都按最小权限设计；
- 镜像里的 setuid 程序（`su`/`passwd`/`sudo`）在容器内可能无用，可移除/用非 root 运行；`chmod u-s` 在镜像构建里处理；
- **特权/挂载宿主目录的容器 + 可写宿主目录** 是最常见逃逸/提权场景；评估第三方镜像/Compose 时先看 `privileged`、`volumes`、`pid`/`network`、`user`、`cap_*`。

## 5. 容器网络

| 模式 | 说明 | 典型 |
| --- | --- | --- |
| `bridge`（默认） | 每个容器独立网络命名空间，用 veth 连到 `docker0`/自定义网桥；容器间默认隔离，同一自定义 bridge 内可按名字解析 | 默认；单机多容器 |
| `host` | 容器共享宿主网络栈（无隔离）；端口就是宿主端口 | 性能敏感/需要宿主网络；注意端口冲突与暴露 |
| `none` | 只有 loopback，无网络 | 离线任务/完全隔离 |
| 自定义 bridge | `docker network create appnet`，容器加入后按名字/别名访问 | Compose 默认创建；推荐 |
| `macvlan`/`ipvlan` | 容器在物理网络上有独立 MAC/IP | 需要局域网直连；云环境常受限 |
| overlay | 跨主机覆盖网络（Swarm/K8s CNI 概念） | 多机编排；Docker Swarm/K8s |

```bash
docker network ls
docker network create appnet
docker run -d --name app --network appnet myapp:1.0
docker run -d --name redis --network appnet redis:7
docker exec app sh -c 'getent hosts redis'      # 自定义网络里按名字解析
docker network inspect appnet
docker port web                                  # 发布的端口
ip -br addr                                       # 宿主看 docker0/网桥/veth（容器运行时）
sudo iptables -t nat -L -n -v | grep -i docker    # Docker 的端口映射规则（nft 系统可能需 nft list ruleset）
```

- **端口发布**：`-p 8080:8080` 默认绑 `0.0.0.0`（公网可达！）；只让本机访问用 `-p 127.0.0.1:8080:8080`；`-p 8080:8080/udp` 指定协议；`EXPOSE` 只是元数据，真正暴露靠 `-p`/`--network host`；
- **Docker 与防火墙**：Docker 直接写 nat/filter 规则，发布的端口可绕过 ufw/firewalld 的某些限制（取决于版本/后端）；不要把“宿主机 ufw 开了”当作 Docker 端口安全；用 `127.0.0.1` 绑定 + Nginx 反代，或云安全组限制，必要时用 `DOCKER-USER` 链/`--iptables=false` + 自己管理（复杂）；
- 容器 DNS：`/etc/resolv.conf` 由 Docker 生成（用户自定义网络有内置 DNS 解析容器名/别名；默认 bridge 只能靠 IP/link）；宿主使用 systemd-resolved 的本地 stub 解析器时容器内也会看到对应解析器；容器内无法解析外网：查 `--dns`、宿主 DNS、防火墙出站；
- 与宿主机通信：Docker Desktop `host.docker.internal`；Linux 默认用网桥网关 IP（`docker network inspect` 的 Gateway，常见 `172.x.0.1`）或 `--network host`；**云主机内网 IP 不要硬编码**；
- 排错：`docker exec <容器> ip addr`（镜像可能没 ip 命令）、`nsenter -t <pid> -n ip addr`、`docker network inspect`、`tcpdump -i docker0`、`iptables/nft` 规则、`docker events`；`-p` 冲突报 `port is already allocated` 用 `ss -ltnp` 找占用；
- Compose 会自动创建一个网络，服务名即 DNS 名；跨 compose 项目通信需 `external` 网络；不要用 `--link`（已废弃）。

## 6. Dockerfile 与镜像构建

```dockerfile
# 多阶段：构建用 golang，运行用小镜像（无编译器）
FROM golang:1.23 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/app ./cmd/app

FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=build /out/app /app/app
USER nonroot:nonroot
EXPOSE 8080
ENTRYPOINT ["/app/app"]
```

- 指令：`FROM`（基础镜像，固定 tag/digest）、`WORKDIR`、`COPY`/`ADD`（ADD 会解压/下载，一般用 COPY）、`RUN`（构建时执行，尽量合并减少层、清理缓存）、`ENV`/`ARG`（ENV 会留在镜像，**不要放密钥**）、`EXPOSE`、`USER`（最后切非 root）、`CMD`/`ENTRYPOINT`（运行入口；exec 形式能接收信号）、`HEALTHCHECK`、`VOLUME`（声明卷，数据仍要持久化）；
- `.dockerignore` 排除 `.git`、构建产物、`.env`、测试文件、大目录，减小上下文/加速构建/防泄露；
- 构建：`docker build -t myapp:1.0 .`；`docker build --target build ...`；`docker buildx build --platform linux/amd64,linux/arm64 -t ... --push .`（多架构）；缓存失效顺序：先 COPY 依赖清单再 COPY 源码；
- 镜像瘦身：多阶段、`distroless`/`alpine`（注意 musl/证书/时区/shell 缺失）、`-ldflags="-s -w"`/strip、删构建工具/缓存、合并 RUN 层；不要为了小把调试工具全删光（排错可用临时 debug 容器）；
- **不在镜像里硬编码密钥**（`ENV`/`COPY .env`）；运行时注入环境/secret；不要在 Dockerfile `RUN` 里下载未经校验的脚本；
- 构建缓存凭证：Docker BuildKit 的 `--secret` 挂载密钥，不要用 ARG 传密码（会进构建历史）；
- 镜像扫描：`trivy image myapp:1.0`（或 `docker scout`/云镜像扫描）；基础镜像定期重建打补丁。

## 7. Compose 编排

```yaml
# compose.yaml
services:
  app:
    build: .
    image: myapp:1.0
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    environment:
      APP_ENV: production
      REDIS_ADDR: redis:6379
    env_file:
      - ./app.env            # 不要提交含密钥的 env 文件
    depends_on:
      redis:
        condition: service_healthy
    volumes:
      - appdata:/app/data
    networks: [appnet]

  redis:
    image: redis:7
    restart: unless-stopped
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - redisdata:/data
    networks: [appnet]
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 3s
      retries: 5

volumes:
  appdata:
  redisdata:

networks:
  appnet:
```

```bash
docker compose up -d
docker compose ps
docker compose logs -f app
docker compose config                 # 展开后的最终配置（检查变量/端口/卷）
docker compose build --pull
docker compose up -d --force-recreate app
docker compose down                   # 停止并删容器/网络；卷保留
docker compose down -v                # 连卷一起删（数据清空，慎用）
```

- `env_file`/`environment` 里的密钥不要提交；`docker compose config` 会显示变量（注意别把输出贴到公开渠道）；
- `depends_on` 默认只保证启动顺序，不保证健康；用 `condition: service_healthy` 或应用重试；
- 生产不一定要用 Compose：单机 systemd 托管二进制/或 Compose（由 systemd 拉起 `docker compose up -d` 或用 Podman Quadlet）；多机用 K8s/Nomad/Swarm；用哪种都要备份卷/数据库和日志轮转；
- Compose 项目目录名/容器名/网络名/卷名按项目隔离（`COMPOSE_PROJECT_NAME`）；多个项目端口冲突要规划；
- Docker 日志驱动默认 `json-file` 会无限增大：Compose 里 `logging: options: max-size: "10m", max-file: "3"`，或 daemon.json 全局配。

## 8. 容器排错

```bash
docker ps -a                          # 看退出状态/时间
docker logs --tail 200 <容器>          # 应用日志（stderr/stdout）
docker inspect <容器> | jq '.[0].State, .[0].Config'
docker exec -it <容器> sh             # 可写容器里调试；distroless 用 debug 容器/nsenter
docker top <容器>                      # 查看容器内进程
docker events --since 1h --filter container=<容器>
docker system df; df -h /var/lib/docker; df -i
docker stats --no-stream
docker run --rm -it --network container:<容器> nicolaka/netshoot   # 网络调试（需拉镜像）
```

| 现象/退出码 | 常见原因 |
| --- | --- |
| `Exited (0)` | 主进程正常结束；短命令本来就会退出；要常驻需前台进程/服务模式 |
| `Exited (1)` | 应用错误；看 `docker logs` |
| `Exited (137)` / OOMKilled | 被 SIGKILL：内存超 `--memory` 限额被 OOM、`docker kill`、宿主 OOM；`docker inspect` 的 `OOMKilled`/`State.ExitCode`；查 `dmesg`、cgroup `memory.events` |
| `Exited (143)` | SIGTERM：正常停止/超时；应用没处理信号可能强制被杀 |
| `Exited (126/127)` | 126 不可执行/权限；127 命令不存在（ENTRYPOINT/CMD、shebang、镜像里没该二进制、架构不符） |
| `Exited (125)` | 守护进程/启动配置错误（如端口/参数） |
| `port is already allocated` | 宿主端口被占用：`ss -ltnp`；改 `-p` 或停占用进程 |
| `no space left on device` | `/var/lib/docker` 满、inode 满、镜像/容器日志/构建缓存太多：`docker system df`、`du -sh /var/lib/docker/*`、`docker builder prune`；先清理停止容器/无用镜像，别删正在用的卷 |
| `permission denied` 写卷 | uid/gid 不匹配、SELinux 标签（`:Z`）、目录只读（`--read-only`）、文件系统只读 |
| 容器 DNS/网络不通 | 自定义网络/别名、`--network`、宿主 DNS/防火墙、出站安全组；`docker run --rm busybox nslookup <域名>` |
| 容器启动了但访问不到 | 应用监听 `127.0.0.1`（容器内）而非 `0.0.0.0`、`-p` 绑定错、Nginx 反代地址、安全组/防火墙 |
| `exec` 失败 `container is not running`/没有 sh | 容器已退出或 distroless；用 `docker run --rm -it --entrypoint sh <镜像>`（若镜像有 sh）；debug 容器/nsenter |

- **数据丢了**：容器可写层在 `docker rm` 后不可恢复；排查是否挂到卷/宿主目录、Compose `down -v` 是否删卷、是否用 `--rm`；从备份恢复；
- **磁盘满**：容器日志未轮转、镜像/构建缓存堆积、卷里数据增长；`docker system prune` 不等于清卷（`--volumes` 才会删匿名卷，务必确认）；清理前看 `docker system df -v`；
- **OOM**：容器限额太小/应用内存泄漏/并发过高；`docker inspect` 的 `State.OOMKilled`、宿主 `dmesg`、应用 GC/堆；先把 `--memory` 作为保护而不是唯一解决；
- **权限**：先看容器内 `id`、卷宿主 `ls -ln`、`docker inspect` 的 `User`/`Mounts`、SELinux `ls -Z`；不要靠 `--privileged` 解决权限问题。

## 9. Docker 安全

- **`docker` 组与 docker.sock 等价 root**：能访问 `/var/run/docker.sock` 就能启动特权容器挂载宿主根目录；只给需要的人；不要把 socket 挂给不可信容器；更高要求用 rootless Podman/Docker 或专用构建机；
- **镜像信任**：只用可信 registry 的官方/组织镜像，固定 tag + digest；审核第三方镜像的 Dockerfile/入口/网络；不要 `curl | sh` 安装来源不明的脚本；镜像扫描漏洞，最小基础镜像；
- **运行时**：非 root、`--read-only`、`--cap-drop=ALL`、`no-new-privileges`、seccomp/AppArmor/SELinux 默认策略；不挂宿主 `/`、`/etc`、docker.sock；资源限制；日志驱动与轮转；关闭不需要的端口，只绑 `127.0.0.1` 给反代；
- **构建**：不在镜像/层里留下密钥（BuildKit secret、清理临时文件、`.dockerignore`）；不要把 `.env`/私钥 COPY 进去；镜像不要在构建时从不可信源下载；
- **编排/集群**：K8s 的 `privileged`/`hostPath`/`hostNetwork`/`hostPID`、过宽 RBAC、缺失 NetworkPolicy 是高风险；Secrets 默认 base64 不是加密，配 KMS/加密存储/RBAC 最小化；
- **更新**：基础镜像/依赖漏洞要重建镜像（CVE 扫描），不要进容器手动升级后不固化；Docker/容器运行时本身要及时打补丁（内核/runC/containerd 逃逸漏洞）；
- **审计/监控**：`docker events`、容器日志集中、镜像/运行时审计、异常特权容器告警；AWS/GCP/Azure 的容器安全中心/云原生安全服务可用。

## 10. Podman、rootless 与 WSL2

```bash
podman run -d --name web -p 127.0.0.1:8080:8080 nginx:stable
podman ps
podman images
podman logs web
podman generate systemd --new --name web > ~/.config/systemd/user/web.service   # 生成 systemd unit（旧方式）
# 新版本 Podman 用 Quadlet（/etc/containers/systemd/*.container 或 ~/.config/containers/systemd/）
# [Unit] Description=My web
# [Container] Image=nginx:stable, PublishPort=127.0.0.1:8080:8080, Volume=webdata:/usr/share/nginx/html
# [Install] WantedBy=default.target
systemctl --user daemon-reload && systemctl --user enable --now web
```

- Podman 默认 rootless（user namespace），容器内 root 映射为宿主普通用户；卷/绑定挂载权限按映射后的 uid；低端口需要 `sysctl net.ipv4.ip_unprivileged_port_start` 或端口转发（`rootlessport`）；`--network host`/`pasta`/`slirp4netns` 网络实现不同，性能/行为有差异；
- `alias docker=podman` 或 `podman-docker` 包可替换常用命令，但 Compose 用 `podman compose`/`docker-compose` 需配置 provider；不是所有 Docker 功能都等价（Docker Desktop 集成、BuildKit、插件）；
- WSL2 里：Docker Desktop 勾选集成（最简单）或在发行版内装 Docker Engine（需 systemd，WSL2 新版本支持 `/etc/wsl.conf` `systemd=true`）；不要同时跑两套；WSL2 的端口转发/`localhost` 访问从 Windows 侧通常可用，但服务要监听 `0.0.0.0`/`::`（见 [安装与初始化](/linux/install.html)）；
- WSL2 的 Docker 数据在发行版内（`/var/lib/docker`）或 Docker Desktop 的虚拟盘中，注意磁盘占用与迁移/备份。

## 11. KVM / QEMU、LXC、cloud-init 简介

**KVM/QEMU（虚拟化）：**

```bash
grep -Ec '(vmx|svm)' /proc/cpuinfo       # CPU 支持硬件虚拟化；>0 且 BIOS 开启
ls -l /dev/kvm                           # KVM 设备（没有则不能在系统内跑 KVM；云主机可能需嵌套虚拟化）
systemd-detect-virt                      # 当前是否在虚拟机/容器
sudo apt install qemu-system-x86 libvirt-daemon-system virtinst   # 或 dnf 对应包
virt-host-validate                        # 检查宿主配置
virsh list --all; virsh net-list --all
```

- KVM 是 Linux 内核虚拟化，QEMU 提供设备模拟；libvirt 是管理 API（`virsh`/virt-manager）；云主机底层就是 KVM/Xen/Hyper-V 等；云主机里再跑 KVM 需要云平台开启嵌套虚拟化（CPU 透传）；
- 虚拟机镜像：qcow2/raw；cloud 镜像用 **cloud-init** 初始化（`user-data`/`meta-data`/网络配置/SSH 密钥），见 [安装与初始化](/linux/install.html)；`cloud-localds`（cloud-image-utils）可生成 seed ISO；
- 快照/备份：`virsh snapshot-create-as`、镜像文件快照；hypervisor 主机的安全（升级/隔离/权限）比单机更关键。

**LXC/LXD（系统容器）：**

```bash
sudo snap install lxd && lxd init --auto   # 或发行版包
lxc launch ubuntu:24.04 c1
lxc list
lxc exec c1 -- bash
lxc stop c1
```

- LXC 容器跑完整用户态（像轻量 VM，共享内核），与 Docker 应用容器侧重不同；LXD 提供镜像、网络、存储、快照；权限上同样共享内核，需注意内核/容器逃逸与 privileged 配置；
- 与 Docker 不要在同一台机器随意混用网络/存储（网桥/iptables/存储冲突），先规划。

## 12. Kubernetes 基础（入门定位）

Kubernetes 是大规模容器编排：控制面（API Server、etcd、Scheduler、Controller Manager）+ 工作节点（kubelet、容器运行时、kube-proxy/CNI）；**Pod**（最小调度单位，一个或多个共享网络/存储的容器）、**Deployment**（副本/滚动更新）、**Service**（稳定 IP/DNS 与负载均衡）、**Ingress**（HTTP 入口）、**ConfigMap/Secret**（配置/凭据，Secret 默认非加密）、**PVC**（持久卷声明）、Namespace/RBAC/NetworkPolicy。

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 2
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web } }
    spec:
      containers:
        - name: web
          image: myapp:1.0
          ports: [{ containerPort: 8080 }]
          resources:
            requests: { cpu: 100m, memory: 128Mi }
            limits: { cpu: 500m, memory: 512Mi }
          readinessProbe:
            httpGet: { path: /healthz, port: 8080 }
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector: { app: web }
  ports: [{ port: 80, targetPort: 8080 }]
```

```bash
kubectl get nodes,pods,svc,deploy -A
kubectl describe pod <pod>                  # Events 是最重要的排错信息
kubectl logs -f <pod> [-c <容器>] [--previous]   # --previous 看崩溃前的容器日志
kubectl exec -it <pod> -- sh
kubectl apply -f app.yaml
kubectl rollout status deploy/web
kubectl rollout undo deploy/web
kubectl get events --sort-by=.lastTimestamp | tail
```

- 入门先懂 Pod/Deployment/Service/Ingress/ConfigMap/Secret/PVC 和 `kubectl get/describe/logs/apply`；多集群/生产用托管服务（EKS/GKE/AKS/ACK 等）或 kubeadm/发行版方案；
- 排错：`describe` 看 Events（调度失败/镜像拉取失败/探针失败）、`logs --previous` 看崩溃前日志、`get pods -o wide` 看节点/IP、`exec` 进容器检查网络/DNS（CoreDNS）、`kubectl top`（需 metrics-server）、节点 `journalctl -u kubelet`/`containerd`；
- 安全：RBAC 最小权限、Namespace 隔离、NetworkPolicy、Pod Security Standards（别用 privileged/hostPath）、镜像扫描/签名、Secret 加密与轮换、审计日志；不要把 kubeconfig 泄露（`~/.kube/config` 权限 600）；集群端口（6443、10250、etcd 2379/2380）不要暴露公网；
- 本节只是定位，完整 K8s 运维超出本站范围；具体部署/故障处理以官方文档与云厂商文档为准。

> 相关：[Docker](/tools/docker.html)、[Linux 权限系统](/linux/permissions.html)（Docker 权限实验）、[服务专题：Linux 系统侧](/linux/services.html)、[备份恢复与灾难演练](/linux/backup.html)、[安全加固与审计](/linux/security.html)、[日志与性能排错](/linux/logs-debug.html)、[性能监控与调优](/linux/performance.html)（cgroups）、[内核与底层进阶](/linux/kernel.html)（namespace/cgroup 深入）、[安装与初始化](/linux/install.html)（WSL2）。