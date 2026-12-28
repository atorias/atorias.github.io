# 服务器信息采集（sysinfo.sh）

给任意一台 Linux 服务器一键采集基础信息：发行版、内核、CPU、内存、磁盘、网络、运行状态、Nginx 编译依赖。**只读**，不需要 root，不改任何配置。

脚本源文件放在站点的 public 目录里，发布后可以直接 `curl`：

```text
https://atorias.github.io/scripts/sysinfo.sh
```

## 用法

### 一条命令直接跑（不落盘）

```bash
bash <(curl -fsSL https://atorias.github.io/scripts/sysinfo.sh)
```

> 需要 `bash`（Ubuntu / Debian / CentOS / RHEL 都自带）。脚本用了 `local`、`$'\033'` 等 bash 语法，`sh` 跑不了。
> `curl -fsSL` 里的 `-f` 很关键：404 时不会把错误页当脚本执行。

### 落地成文件，再执行（可重复使用）

```bash
curl -fsSL https://atorias.github.io/scripts/sysinfo.sh -o /tmp/sysinfo.sh
bash /tmp/sysinfo.sh

# 存一份采集结果，文件名带主机名和日期
bash /tmp/sysinfo.sh > "sysinfo-$(hostname)-$(date +%F).txt"

# 或者一边看一边存
bash /tmp/sysinfo.sh | tee "sysinfo-$(hostname)-$(date +%F).txt"
```

没有 curl 的机器用 wget：

```bash
wget -qO /tmp/sysinfo.sh https://atorias.github.io/scripts/sysinfo.sh && bash /tmp/sysinfo.sh
```

### 从本地 SSH 到远程机器执行

```bash
ssh -p 22019 ubuntu@<服务器IP> \
  'curl -fsSL https://atorias.github.io/scripts/sysinfo.sh -o /tmp/sysinfo.sh && bash /tmp/sysinfo.sh'
```

想把结果留在本地：

```bash
ssh -p 22019 ubuntu@<服务器IP> \
  'curl -fsSL https://atorias.github.io/scripts/sysinfo.sh -o /tmp/sysinfo.sh && bash /tmp/sysinfo.sh' \
  > "sysinfo-$(date +%F).txt"
```

也可以直接在仓库里跑（克隆后）：

```bash
bash docs/.vuepress/public/scripts/sysinfo.sh
```

## 采集内容

| 区块 | 采集什么 |
| --- | --- |
| 1. 操作系统 | 发行版 / ID / 家族 / 版本 / 代号，国产系统额外标识，主机名，采集时间，执行用户 |
| 2. 内核与架构 | 内核版本、完整标识、`uname -m/-p`、包管理器、虚拟化类型、init 系统 |
| 3. CPU | 型号、厂商、架构、逻辑 CPU 数、插槽数、每插槽核心数 |
| 4. 内存 | 物理内存总量 / 可用，Swap 总量 / 空闲（GiB） |
| 5. 磁盘 | `df -hT`，过滤掉 tmpfs / devtmpfs / squashfs / overlay |
| 6. 网络 | 所有 IPv4、**公网出口 IPv4**（多个源自动回退）、网卡与地址、默认路由 |
| 7. 运行状态 | 运行时长、已登录用户数 |
| 8. Nginx 编译依赖 | gcc / make / openssl 版本；rpm 系（pcre-devel、pcre2-devel、zlib-devel、openssl-devel…）或 dpkg 系（build-essential、libpcre3-dev、libpcre2-dev、zlib1g-dev、libssl-dev）开发包是否已装 |

## 设计约定

- **只读**：不装包、不改配置、不写文件（除非你把输出重定向）。
- **不需要 root**：全程读 `/proc`、`/etc`、`command -v`。
- `set -u` 但不 `set -e`：某条命令失败也要继续把剩下的采完，缺什么显示 `N/A` / `未安装`，不会半途退出。
- `LC_ALL=C`：固定英文输出，方便不同机器之间对比。
- **公网 IP 会发起网络请求**：依次尝试 `myip.ipip.net/s`、`api.ipify.org`、`icanhazip.com`、`ifconfig.me/ip`，每个最多 3 秒，任一成功即停；没有 curl 或全部超时就显示「获取失败（无外网/超时）」，不影响其它采集。
- 兼容 Ubuntu / Debian / CentOS / RHEL / 银河麒麟 / 中标麒麟 / openEuler / UOS / SUSE；包名和命令缺失时会自动降级。

## ⚠️ 输出里带敏感信息

采集结果包含**主机名、全部 IPv4（含公网出口 IP）、默认路由、登录用户名**。贴到 issue / 群里之前先打码：

```bash
# 把 IPv4 换成 <IP>（主机名、用户名请自己确认是否保留）
bash sysinfo.sh | sed -E 's/([0-9]{1,3}\.){3}[0-9]{1,3}/<IP>/g' > info-redacted.txt
```

内网地址、路由信息同样会暴露网络结构，外发前请按需删除。

## 代码评审：修过的 5 个问题

| # | 原写法 | 问题 | 现在 |
| --- | --- | --- | --- |
| 1 | `awk -F: '/^Model name/'` | 部分 util-linux 的 `lscpu` 输出里 `Model name` 前面有缩进（`  Model name:`），锚定行首匹配不到 → CPU 型号显示 `N/A` | 统一走 `lscpu_field()`：不锚行首，取出值后再 trim |
| 2 | `VIRT=$(systemd-detect-virt 2>/dev/null \|\| echo "none")` | 无虚拟化时该命令**已经输出 `none` 且返回 1**，`\|\|` 会再输出一个 `none` → 显示两行 | 去掉 `\|\|`，取第一行，空才补 `none` |
| 3 | `ip route show default \| sed … \|\| echo "(无默认路由)"` | 管道退出码是 sed 的（恒为 0），`\|\|` 永不触发 → 没有默认路由时静默无输出 | 先存到变量，再判断是否为空 |
| 4 | `gsub(/ /,"",$2)` | 只删空格不删 tab，值尾可能带空白 | 统一 `gsub(/^[ \t]+\|[ \t]+$/, "", v)` trim |
| 5 | `printf "%-22s"` 补键名 | `printf` 按**字节**补宽度，中文键一个字 3 字节，补出来冒号对不齐（"发行版名称 :" 比 "ID_LIKE(家族) :" 短一截） | 新增 `display_width()`：ASCII 记 1 列、多字节按 2 列算（C locale 下 `ascii + (bytes-ascii)*2/3`），按显示宽度补到 22 列 |

顺带把 CPU 小节 6 处重复的 `lscpu | awk …` 合并成一个 `lscpu_field` helper，行为不变、更好改。

## 已知限制（有意保留）

| 限制 | 说明 |
| --- | --- |
| `df -hT` 过滤了 `overlay` | 容器里根文件系统就是 overlay，会被过滤掉 → 容器内请直接 `df -h` 看 |
| 没有 `set -e` | 有意的：best-effort 采集，单条命令失败不影响整体 |
| 没有 `lscpu` 时 | 回退到 `/proc/cpuinfo`，只输出型号和逻辑核数 |
| 内存统一 GiB | 961Mi 会显示成 `0.94 GiB` |

## 仓库位置与修改

```text
docs/.vuepress/public/scripts/sysinfo.sh     ← 源文件
```

VuePress 会把 `public/` 原样拷进构建产物，所以改完脚本 `git push`，Actions 发布完成后

```text
https://atorias.github.io/scripts/sysinfo.sh
```

即是新版本（CDN 可能有几分钟缓存，可加 `?v=$(date +%s)` 绕过）。
