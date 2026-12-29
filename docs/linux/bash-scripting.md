# Bash 脚本基础

写一个能用的脚本不需要学完 bash 全部语法：把「变量、判断、循环、函数、参数、退出码、错误处理、日志」这几样练熟就够了。下面模板可以直接拿去改。

## 1. 最小脚本

```bash
#!/usr/bin/env bash
# 文件名：hello.sh
set -euo pipefail

name="${1:-world}"       # 第 1 个参数，没有就用 world
echo "hello, $name"
```

```bash
chmod +x hello.sh     # 加执行权限
./hello.sh            # 或 bash hello.sh（不要求执行位）
./hello.sh alice      # 输出 hello, alice
```

- 第一行 `#!/usr/bin/env bash`（shebang）告诉内核用哪个解释器；用 `bash` 要比 `sh` 少踩 POSIX 兼容坑（Ubuntu 的 `sh` 是 dash）；
- `bash -n script.sh` 只做语法检查；`bash -x script.sh` 打印每行展开后的命令（排错神器）。

## 2. 变量、参数、命令替换

```bash
name="world"            # 等号两边不能有空格
echo "$name"            # 用的时候加双引号
readonly VERSION="1.0"  # 只读
unset name              # 删除

# 默认值 / 必须设置
: "${PORT:=8080}"              # 空或未设置则设为 8080
: "${PORT:?PORT is required}"  # 空或未设置则报错退出
echo "${#name}"                # 字符串长度

# 位置参数（脚本和函数里都一样）
echo "$0"               # 脚本名
echo "$1 $2"            # 第 1、2 个参数
echo "$#"               # 参数个数
echo "$@"               # 所有参数（每个保持独立；推荐 "$@"）
echo "$*"               # 所有参数拼成一个串

# 命令替换 / 算术
now=$(date +%F)         # 或 $(date '+%F %T')
echo "today=$now"
n=$((1 + 2 * 3))        # 7
(( n++ ))
if (( n > 5 )); then echo "big"; fi

# 数组
names=("alice" "bob" "carol")
for n in "${names[@]}"; do echo "$n"; done
echo "${#names[@]}"     # 元素个数
```

- **变量用双引号**：`"$var"`；否则带空格的路径会拆成多个参数；
- `"$@"` 保留每个参数原本的边界，`"$*"` 会拼成一个；
- 数字比较用 `(( ))` 或 `[ "$a" -gt "$b" ]`；`[` / `[[` 里的 `>` 是**字符串**按字典序比较，不要拿它比数字；
- 命令替换用 `$(...)`；输出末尾的换行会被去掉。

## 3. 判断

`[ ... ]` 是 POSIX 写法，`[[ ... ]]` 是 bash 扩展（更强、更安全，推荐）。

```bash
# 文件 / 目录
[[ -e "$p" ]]     # 存在
[[ -f "$p" ]]     # 常规文件
[[ -d "$p" ]]     # 目录
[[ -s "$p" ]]     # 存在且非空
[[ -r "$p" ]]     # 可读
[[ -w "$p" ]]     # 可写
[[ -x "$p" ]]     # 可执行 / 目录可进入（按当前用户判断）
[[ -L "$p" ]]     # 符号链接
[[ "$a" -nt "$b" ]]   # a 比 b 新

# 字符串
[[ -z "$s" ]]      # 空
[[ -n "$s" ]]      # 非空
[[ "$a" == "$b" ]] # 相等
[[ "$a" != "$b" ]]
[[ $s == *.log ]]  # 通配匹配（右侧不要加引号）

# 数字
[[ "$a" -eq "$b" ]]  # -ne -lt -le -gt -ge
(( a > b ))          # 算术上下文，直接写变量名不用 $

# 组合
if [[ -f "$f" && -r "$f" ]]; then ...; fi
if [[ -d "$dir" || -L "$dir" ]]; then ...; fi
```

```bash
if [[ -f config.env ]]; then
  echo "found"
elif [[ -d config ]]; then
  echo "dir"
else
  echo "missing"
  exit 1
fi

case "$1" in
  start|run) echo "start" ;;
  stop)      echo "stop" ;;
  *)         echo "usage: $0 {start|stop}" >&2; exit 2 ;;
esac
```

## 4. 循环

```bash
# 对列表 / 文件 / 参数
for f in *.log; do
  [[ -e "$f" ]] || continue      # 没匹配到通配符时是字面量 *.log，跳过
  echo "file: $f"
done
for u in "$@"; do echo "$u"; done

# C 风格
for ((i = 1; i <= 5; i++)); do echo "$i"; done

# 按行读文件（read -r + 重定向；不要用 for x in $(cat ...)）
while IFS= read -r line; do
  echo "line: $line"
done < hosts.txt

# 读命令输出（bash 进程替换，不建临时文件）
while IFS= read -r line; do
  echo "$line"
done < <(find . -name '*.log')

# until：条件为假时循环
# n=0; until (( n >= 3 )); do echo "$n"; (( n++ )); done
```

## 5. 函数与返回码

```bash
log() {
  printf '[%s] %s\n' "$(date '+%F %T')" "$*" >&2
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || { log "缺少命令: $1"; return 1; }
}

die() { log "ERROR: $*"; exit 1; }

main() {
  need_cmd tar || exit 1
  # ...
}

main "$@"
```

- 函数里的 `$1` 是函数自己的参数；透传脚本参数就 `main "$@"`；
- 函数的“返回值”用 `return N`（0–255，0 表示成功）；要用函数输出字符串就 `echo` 到 stdout，由调用方 `out=$(fn)` 接；
- `local var=...` 声明函数内局部变量；`$FUNCNAME` 是当前函数名（日志里用）。

## 6. 错误处理：`set -euo pipefail` 与 trap

```bash
set -e          # 任一命令失败（非 0 且没被 if/||/&&/! 测试）立即退出
set -u          # 用未定义变量报错（避免拼错变量名静默成空）
set -o pipefail # 管道中任意一段失败，整条管道算失败（默认只看最后一段）
```

为什么三个都要：没有 `-u`，拼错变量名会静默成空（`rm -rf "$DIR/"` 时 `DIR` 忘了定义很危险）；没有 `pipefail`，`find ... | tar` 里 find 失败但 tar 成功，脚本还以为成功。

```bash
set -euo pipefail
trap 'echo "失败于第 $LINENO 行: $BASH_COMMAND" >&2' ERR
```

- 临时文件清理用 `trap`：

```bash
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
# ... 用 $tmp ...（无论正常退出、出错还是 Ctrl+C 都会清理）
```

- 期望某个命令可以失败（比如 `grep` 没匹配到返回 1）时，用 `if` / `|| true` 显式处理：

```bash
if grep -q "ready" app.log; then echo yes; else echo no; fi
count=$(grep -c "error" app.log || true)
```

## 7. 输入输出

```bash
printf '%s\n' "hello"        # 输出一行（比 echo 可移植）
printf '%s\t%s\n' "a" "b"    # 需要转义时用 printf
read -r -p "继续? [y/N] " ans   # -r：不把反斜杠当转义
if [[ "${ans,,}" != "y" ]]; then exit 1; fi    # ${ans,,} 转小写（bash 4+）

# 日志/报错写到 stderr，不要混进 stdout（stdout 可能被管道/$(...) 接走）
echo "error" >&2
```

## 8. 一个可以直接抄的模板

```bash
#!/usr/bin/env bash
# 列出（确认后再删除）N 天前的日志
set -euo pipefail

LOG_DIR="${1:-/var/log/myapp}"
DAYS="${2:-14}"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*" >&2; }

[[ -d "$LOG_DIR" ]] || { log "目录不存在: $LOG_DIR"; exit 1; }
log "扫描 $LOG_DIR 下 ${DAYS} 天前的 .log 文件"

# 先只列出清单（确认无误后把 -print 换成 -delete）
find "$LOG_DIR" -type f -name '*.log' -mtime +"$DAYS" -print
```

带锁的定时脚本完整例子见 [定时任务](/linux/cron.html)；`sudo` 与文件权限见 [Linux 权限系统](/linux/permissions.html)。

## 9. 常见坑

| 坑 | 说明 / 解决 |
| --- | --- |
| `for f in $(ls)` | 文件名有空格/换行会被拆开；用 `for f in *.log` / `while IFS= read -r` / `find -print0 \| xargs -0` |
| `cat file \| grep x` | 多余的一层 cat；直接 `grep x file` |
| 变量不加引号 | 始终 `"$var"` |
| `cd` 失败还继续 | `set -e`，或 `cd "$dir" \|\| exit 1` |
| 预期失败的命令被 `set -e` 杀掉 | 放进 `if`/`\|\|` 里，或 `\|\| true` |
| Ubuntu 上用 `sh script.sh` | sh 是 dash，少了 bash 特性（`[[`、数组、`${var,,}`）；用 `bash script.sh` 或 shebang `#!/usr/bin/env bash` |
| 从 Windows 拷来的脚本 | 行尾 `\r\n` 让 shebang 变成 `bash\r`；`sed -i 's/\r$//' script.sh` 或 `dos2unix` |
| 路径含空格/通配符 | 加引号；`"$@"`；`rm -- "$file"`（`--` 结束选项） |
| 没加执行权限 | `chmod +x script.sh`；或 `bash script.sh` |
| 写到一半出错留下半成品 | `trap ... EXIT` 清理；`set -e` |
| 检查“某用户能否写/读某个文件” | 不要用 `[ -w file ]` 在 root 下判断普通用户，用 `sudo -u user test -w file` |

## 10. 调试与检查

```bash
bash -n script.sh          # 只查语法
bash -x script.sh          # 打印执行的每条命令及展开结果
shellcheck script.sh       # 静态检查（apt install shellcheck），强烈推荐
```

- 脚本里局部开 `set -x` / `set +x`；`PS4='+ ${BASH_SOURCE##*/}:$LINENO: '` 让 `-x` 输出带文件名和行号；
- 常见风格：开头 `set -euo pipefail`，逻辑放进 `main "$@"`，日志走 stderr，临时文件 `mktemp` + `trap`。

> 相关：[Shell 与命令行基础](/linux/shell.html)、[查找与文本处理](/linux/find-text.html)、[定时任务](/linux/cron.html)、[Linux 权限系统](/linux/permissions.html)（`sudo`、脚本权限）、[systemd 与系统启动](/linux/systemd.html)（把脚本作为服务/timer 跑）。
