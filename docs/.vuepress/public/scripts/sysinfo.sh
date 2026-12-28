#!/usr/bin/env bash
# ==============================================================
# sysinfo.sh —— Linux 服务器信息一键采集
# 兼容：Ubuntu / Debian / CentOS / RHEL / 银河麒麟 / 中标麒麟 /
#       openEuler / UOS / SUSE 等
# 用法：
#   bash sysinfo.sh                # 屏幕输出
#   bash sysinfo.sh > info.txt     # 保存到文件
#   chmod +x sysinfo.sh && ./sysinfo.sh
#
# 在线执行（不落盘）：
#   bash <(curl -fsSL https://atorias.github.io/scripts/sysinfo.sh)
#
# 说明：只读采集，不需要 root；所有命令缺失时都会降级显示，不会中断。
# ==============================================================
set -u
export LC_ALL=C

# ---------- 颜色 ----------
if [ -t 1 ]; then
  C_TITLE=$'\033[1;36m'
  C_KEY=$'\033[1;33m'
  C_RESET=$'\033[0m'
else
  C_TITLE=""; C_KEY=""; C_RESET=""
fi

section() {
  printf "\n%s==============================================================%s\n" "$C_TITLE" "$C_RESET"
  printf "%s %s%s\n" "$C_TITLE" "$1" "$C_RESET"
  printf "%s==============================================================%s\n" "$C_TITLE" "$C_RESET"
}
# 计算字符串在终端里的显示宽度：ASCII 1 列，中文等多字节字符按 2 列算。
# 脚本开头设置了 LC_ALL=C，awk 的 length/substr 按字节处理：
# UTF-8 的中文/全角符号是 3 字节 -> 2 列，所以 宽 = ascii + (字节 - ascii)*2/3
display_width() {
  printf '%s' "$1" | awk '{
    n = length($0); a = 0
    for (i = 1; i <= n; i++) { c = substr($0, i, 1); if (c ~ /[ -~]/) a++ }
    printf "%d", a + (n - a) * 2 / 3
  }'
}

# 按显示宽度补齐到 22 列。原来用 printf %-22s 是按字节补的，
# 中文键（每个汉字 3 字节）会补得不够，导致冒号对不齐。
kv() {
  local key="$1" val="$2" w pad
  w=$(display_width "$key")
  pad=$(( 22 - w ))
  [ "$pad" -lt 1 ] && pad=1
  printf "  %s%s%s%*s : %s\n" "$C_KEY" "$key" "$C_RESET" "$pad" "" "$val"
}

human_kb() {
  local kb="${1:-0}"
  awk -v kb="$kb" 'BEGIN{printf "%.2f GiB", kb/1024/1024}'
}

# 公网出口 IPv4：按顺序试多个源，任一成功就返回；都失败返回空。
# 只认纯 IPv4 文本（各家接口返回的格式不一，有的会带提示文字）。
get_public_ip() {
  local url ip
  for url in https://myip.ipip.net/s https://api.ipify.org https://icanhazip.com https://ifconfig.me/ip; do
    ip=$(curl -fsS --max-time 3 "$url" 2>/dev/null | tr -d ' \r\n')
    if printf '%s' "$ip" | grep -Eq '^([0-9]{1,3}\.){3}[0-9]{1,3}$'; then
      printf '%s' "$ip"
      return 0
    fi
  done
  return 1
}

# 取 lscpu 某一行冒号后的值（对行首缩进、行尾空白都容错）
# pat 会被锚定到行首（忽略前导空白），括号请写成 [(] [)] 避免 awk 转义告警
lscpu_field() {
  local pat="$1"
  lscpu 2>/dev/null | awk -F: -v pat="^[ \t]*$pat" '
    $0 ~ pat {
      v = $2
      gsub(/^[ \t]+|[ \t]+$/, "", v)
      print v
      exit
    }'
}

# ==============================================================
# 1. 操作系统
# ==============================================================
section "1. 操作系统"
OS_PRETTY="unknown"; OS_ID="unknown"; OS_VERSION_ID="unknown"
OS_CODENAME=""; OS_ID_LIKE=""

if [ -r /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  OS_PRETTY="${PRETTY_NAME:-${NAME:-unknown}}"
  OS_ID="${ID:-unknown}"
  OS_VERSION_ID="${VERSION_ID:-unknown}"
  OS_CODENAME="${VERSION_CODENAME:-}"
  OS_ID_LIKE="${ID_LIKE:-}"
fi

kv "发行版名称" "$OS_PRETTY"
kv "发行版 ID" "$OS_ID"
kv "ID_LIKE(家族)" "${OS_ID_LIKE:-（无）}"
kv "版本号" "$OS_VERSION_ID"
[ -n "$OS_CODENAME" ] && kv "版本代号" "$OS_CODENAME"

# 国产系统 / 额外标识
for f in /etc/kylin-release /etc/neokylin-release /etc/kylin-version /etc/system-release; do
  if [ -r "$f" ]; then
    kv "额外标识($(basename "$f"))" "$(head -n1 "$f" 2>/dev/null)"
  fi
done

kv "主机名" "$(hostname 2>/dev/null || uname -n)"
kv "采集时间" "$(date '+%Y-%m-%d %H:%M:%S %Z')"
kv "执行用户" "$(id -un 2>/dev/null) (uid=$(id -u))"

# ==============================================================
# 2. 内核与架构
# ==============================================================
section "2. 内核与架构"
kv "内核版本" "$(uname -r)"
kv "内核完整标识" "$(uname -srvm)"
kv "CPU 架构(uname -m)" "$(uname -m)"
kv "处理器平台(uname -p)" "$(uname -p 2>/dev/null || echo N/A)"

# 包管理器判定
PM="未知"
if command -v dnf >/dev/null 2>&1; then PM="dnf (RPM 系)"
elif command -v yum >/dev/null 2>&1; then PM="yum (RPM 系)"
elif command -v apt-get >/dev/null 2>&1; then PM="apt (DEB 系)"
elif command -v zypper >/dev/null 2>&1; then PM="zypper (RPM 系)"
fi
kv "包管理器" "$PM"

# 虚拟化：注意 systemd-detect-virt 在「无虚拟化」时会打印 none 且返回 1，
# 所以不能用 `|| echo none`，否则会输出两行 none。
VIRT="none"
if command -v systemd-detect-virt >/dev/null 2>&1; then
  VIRT=$(systemd-detect-virt 2>/dev/null | head -n1)
  [ -z "$VIRT" ] && VIRT="none"
fi
kv "虚拟化类型" "$VIRT"

if command -v systemctl >/dev/null 2>&1; then
  kv "init 系统" "systemd"
else
  kv "init 系统" "SysV/其他"
fi

# ==============================================================
# 3. CPU
# ==============================================================
section "3. CPU"
if command -v lscpu >/dev/null 2>&1; then
  # 注意：不同 util-linux 版本的 lscpu 输出里有的行带缩进（如 "  Model name:"），
  # 所以匹配不能锚定行首，用 lscpu_field 统一处理。
  CPU_MODEL=$(lscpu_field 'Model name')
  CPU_VENDOR=$(lscpu_field 'Vendor ID')
  CPU_ARCH=$(lscpu_field 'Architecture')
  CPU_CPUS=$(lscpu_field 'CPU[(]s[)]')
  CPU_SOCKETS=$(lscpu_field 'Socket[(]s[)]')
  CPU_CORES=$(lscpu_field 'Core[(]s[)] per socket')
  kv "型号" "${CPU_MODEL:-N/A}"
  kv "厂商" "${CPU_VENDOR:-N/A}"
  kv "架构(lscpu)" "${CPU_ARCH:-N/A}"
  kv "逻辑 CPU 总数" "${CPU_CPUS:-N/A}"
  kv "物理插槽数" "${CPU_SOCKETS:-N/A}"
  kv "每插槽核心数" "${CPU_CORES:-N/A}"
else
  kv "型号" "$(awk -F: '/^model name/{sub(/^[ \t]+/,"",$2); print $2; exit}' /proc/cpuinfo)"
  kv "逻辑 CPU 总数" "$(nproc 2>/dev/null || grep -c '^processor' /proc/cpuinfo)"
fi

# ==============================================================
# 4. 内存
# ==============================================================
section "4. 内存"
MEM_TOTAL_KB=$(awk '/^MemTotal:/{print $2}' /proc/meminfo)
MEM_AVAIL_KB=$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)
[ -z "${MEM_AVAIL_KB:-}" ] && MEM_AVAIL_KB=$(awk '/^MemFree:/{print $2}' /proc/meminfo)
SWAP_TOTAL_KB=$(awk '/^SwapTotal:/{print $2}' /proc/meminfo)
SWAP_FREE_KB=$(awk '/^SwapFree:/{print $2}' /proc/meminfo)

kv "物理内存总量" "$(human_kb "${MEM_TOTAL_KB:-0}")"
kv "可用内存" "$(human_kb "${MEM_AVAIL_KB:-0}")"
kv "Swap 总量" "$(human_kb "${SWAP_TOTAL_KB:-0}")"
kv "Swap 空闲" "$(human_kb "${SWAP_FREE_KB:-0}")"

# ==============================================================
# 5. 磁盘
# ==============================================================
section "5. 磁盘(仅列真实文件系统)"
if command -v df >/dev/null 2>&1; then
  # $2 是 Type 列。tmpfs/devtmpfs/squashfs 是内存盘或 snap 挂载，噪音大；
  # overlay 在容器里是根文件系统，会被这一行过滤掉——容器内请改用 `df -h` 看。
  df -hT 2>/dev/null | awk 'NR==1 || $2 !~ /^(tmpfs|devtmpfs|squashfs|overlay|none)$/' | sed 's/^/  /'
else
  echo "  (df 命令不存在)"
fi

# ==============================================================
# 6. 网络
# ==============================================================
section "6. 网络"
kv "所有 IPv4(hostname -I)" "$(hostname -I 2>/dev/null || echo N/A)"

# 公网出口 IP：需要外网访问；没有 curl / 全部源超时只影响这一行，不影响其它采集
if command -v curl >/dev/null 2>&1; then
  PUBLIC_IP=$(get_public_ip) || PUBLIC_IP=""
  kv "公网出口 IPv4" "${PUBLIC_IP:-获取失败（无外网/超时）}"
else
  kv "公网出口 IPv4" "获取失败（未安装 curl）"
fi

if command -v ip >/dev/null 2>&1; then
  echo "  --- 网卡与地址 ---"
  if ip -br addr >/dev/null 2>&1; then
    ip -br addr show 2>/dev/null | sed 's/^/    /'
  else
    ip addr show 2>/dev/null | sed 's/^/    /'
  fi
  echo "  --- 默认路由 ---"
  DEFAULT_ROUTE=$(ip route show default 2>/dev/null)
  if [ -n "$DEFAULT_ROUTE" ]; then
    printf '%s\n' "$DEFAULT_ROUTE" | sed 's/^/    /'
  else
    echo "    (无默认路由)"
  fi
elif command -v ifconfig >/dev/null 2>&1; then
  ifconfig -a 2>/dev/null | sed 's/^/    /'
else
  echo "  (未找到 ip/ifconfig 命令)"
fi

# ==============================================================
# 7. 运行状态
# ==============================================================
section "7. 运行状态"
UP_PRETTY=$(uptime -p 2>/dev/null || uptime 2>/dev/null | sed 's/.*up //; s/,.*//')
kv "运行时长" "${UP_PRETTY:-N/A}"
kv "已登录用户数" "$(who 2>/dev/null | wc -l | tr -d ' ')"

# ==============================================================
# 8. 编译 Nginx 相关依赖检查
# ==============================================================
section "8. 编译 Nginx 相关依赖检查"
kv "gcc"    "$(command -v gcc >/dev/null 2>&1 && gcc --version 2>/dev/null | head -n1 || echo '未安装')"
kv "make"   "$(command -v make >/dev/null 2>&1 && make --version 2>/dev/null | head -n1 || echo '未安装')"
kv "openssl" "$(command -v openssl >/dev/null 2>&1 && openssl version 2>/dev/null || echo '未安装')"

echo "  --- 开发包(头文件)状态 ---"
if command -v rpm >/dev/null 2>&1; then
  for pkg in gcc gcc-c++ make pcre-devel pcre2-devel zlib-devel openssl-devel; do
    if rpm -q "$pkg" >/dev/null 2>&1; then
      printf "    [OK] %s\n" "$pkg"
    else
      printf "    [--] %s\n" "$pkg"
    fi
  done
elif command -v dpkg >/dev/null 2>&1; then
  for pkg in build-essential gcc make libpcre3-dev libpcre2-dev zlib1g-dev libssl-dev; do
    if dpkg -s "$pkg" >/dev/null 2>&1; then
      printf "    [OK] %s\n" "$pkg"
    else
      printf "    [--] %s\n" "$pkg"
    fi
  done
else
  echo "    (未检测到 rpm/dpkg，无法列出包状态)"
fi

printf "\n%s=========================== 采集结束 ===========================%s\n" "$C_TITLE" "$C_RESET"
