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

## 11. 进阶：getopts、数组、flock 与并发

### getopts 解析短选项

```bash
#!/usr/bin/env bash
set -euo pipefail
usage() { echo "用法: $0 [-f 文件] [-n 次数] [-v] [--] 其它参数..." >&2; exit 2; }

file=""; count=1; verbose=0
while getopts ":f:n:vh" opt; do
  case "$opt" in
    f) file=$OPTARG ;;
    n) count=$OPTARG ;;
    v) verbose=1 ;;
    h) usage ;;
    :) echo "选项 -$OPTARG 需要参数" >&2; usage ;;
    \?) echo "未知选项 -$OPTARG" >&2; usage ;;
  esac
done
shift $((OPTIND - 1))          # 去掉已解析的选项，剩下的是位置参数 "$@"
echo "file=${file:-<无>} count=$count verbose=$verbose 剩余: $*"
```

- `getopts` 只支持短选项，`-f file` 或 `-ffile`；冒号规则：开头 `:` 表示静默错误（由我们自己输出），选项后 `:` 表示要参数；
- **长选项**（`--file`）`getopts` 不支持：要么手写 `while (($#)); do case "$1" in --file) ...`，要么用 GNU `getopt` 的 `getopt -o f:n:v -l file:,count:,verbose -- "$@"`（解析后 `eval set --`，需注意引号）；
- 简单脚本用位置参数 `$1`/`$2` 加默认值就够了，选项多了再上 `getopts`。

### 数组与关联数组

```bash
files=()                                    # 空数组
while IFS= read -r line; do
  files+=("$line")                          # 逐个追加，保留空格
done < list.txt
echo "共 ${#files[@]} 项"
printf '%s\n' "${files[@]}"                 # 每项一个参数（记得引号）

declare -A port=([prod]=8080 [dev]=8081)    # 关联数组（bash 4+）
for k in "${!port[@]}"; do echo "$k=${port[$k]}"; done
```

- `"${arr[@]}"` 保留边界，`"${arr[*]}"` 会拼成一个串；遍历下标用 `"${!arr[@]}"`；
- `mapfile -t lines < file` 一次读入成数组（比 `$(cat file)` 安全，不丢行尾、不拆空格）；
- 数组元素本身不能是空字节；用 `IFS= read -r` 按行读文件，别用 `for x in $(cat file)`。

### flock：防止同一个任务并发跑两份

```bash
#!/usr/bin/env bash
set -euo pipefail
exec 9>/var/lock/mybackup.lock          # 用 fd 9 打开锁文件（需要对该目录有写权限）
if ! flock -n 9; then                    # -n 不等待；拿不到锁直接退出
  echo "另一个备份任务正在运行，跳过" >&2
  exit 0
fi

# ... 从这里到脚本结束，锁一直由 fd 9 持有；进程退出锁自动释放
```

- `flock -n 9`（非阻塞）、`flock -w 60 9`（等 60 秒）、`flock /path/lock -c 'cmd'`（直接包命令）；
- 锁文件路径放在**固定、可写、同一文件系统**的位置：定时任务里常用 `/var/lock/<name>.lock` 或 `/tmp/<name>.lock`（`/tmp` 重启清空，但锁文件本身不需要持久）；
- 只在**同一台机器**有效；多机互斥要用数据库/Redis/云锁；容器里的 `/tmp` 是各自命名空间，锁要在共享卷上；
- 配合 cron 防止「上一次没跑完，下一次又启动」：见 [定时任务](/linux/cron.html)。

### 后台并发与等待

```bash
pids=()
for host in host1 host2 host3; do
  ssh "$host" 'uptime' > "up-$host.log" 2>&1 &
  pids+=("$!")                            # 记录后台 PID
done
failed=0
for pid in "${pids[@]}"; do
  if ! wait "$pid"; then                  # wait 拿到每个任务的退出码
    failed=1
  fi
done
exit "$failed"
```

- 简单并行优先 `xargs -P`（例如 `printf '%s\n' host1 host2 host3 | xargs -P 4 -I{} ssh {} uptime`）；需要复杂控制再用后台 + `wait`；
- `wait -n`（bash 4.3+）等**任意一个**任务结束；`jobs -p` 列出当前后台作业 PID；并发数要控制，避免打满 CPU/内存/连接数；
- 后台任务的输出要各自重定向，否则会交错；子 shell 里的变量改动带不回主脚本（把结果写到临时文件/管道）；
- `set -e` 下 `wait "$pid"` 失败会直接退出，若想汇总所有失败，设为 `if ! wait` 或临时 `set +e` 并记录状态。

### 期望中的「失败」

`grep` 没匹配（退出码 1）、`diff` 发现差异（1）、`read` 到文件尾（1）都是**正常语义**，但在 `set -e` 下会中止脚本。处理方式：

```bash
# 1) 放在 if 条件里（条件位置的失败不触发 set -e）
if grep -q "ERROR" app.log; then
  echo "有错误"
fi

# 2) 预期可能失败且想忽略：显式 || true（别全局 set +e）
count=$(grep -c "ERROR" app.log || true)
exists=$(diff -q a b >/dev/null 2>&1 || true)

# 3) 保留退出码
rc=0
cmd || rc=$?
if (( rc != 0 )); then echo "cmd 失败: $rc" >&2; fi
```

- 命令替换失败会让 `set -e` 退出：`out=$(cmd)`，`cmd` 失败即退出；若要容忍，包在 `if` 里或用 `|| true`；
- `pipefail` 下管道中任意一段失败都算失败；如果预期前段可能失败（如 `grep | head`），用 `if` 包住整个管道或显式处理；
- 不要用 `set +e` 包一大段代码然后忘记恢复；更不要用 `|| true` 掩盖真正的错误（至少记录日志）。

## 12. 工程化：日志、目录结构、bats 测试与 CI

**日志与退出码约定：**

```bash
#!/usr/bin/env bash
set -euo pipefail
readonly PROG=${0##*/}
log()  { printf '%s [%s] %s\n' "$(date '+%F %T')" "$1" "${*:2}" >&2; }
info() { log INFO "$@"; }
warn() { log WARN "$@"; }
die()  { log ERROR "$@"; exit 1; }

info "开始处理"
# stdout 留给“数据”（可被管道/重定向），日志走 stderr（> /var/log/x.log 2>&1 时二者都进文件）
```

| 约定 | 建议 |
| --- | --- |
| 退出码 | 0 成功；1 一般错误；2 用法错误；其它按脚本自定义并在文档说明 |
| 日志 | 带时间戳、脚本名、级别；写 stderr 或日志文件（目录 750/640）；轮转交给 logrotate |
| 配置 | 环境变量/配置文件读取，给默认值：`PORT=${PORT:-8080}`；密钥从文件/环境读，**不要写进脚本或提交到 git** |
| 定位自身 | `SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)`，配置文件用 `$SCRIPT_DIR/../conf` 定位 |
| 临时文件 | `tmp=$(mktemp -d)`；`trap 'rm -rf -- "$tmp"' EXIT`；不要用固定 `/tmp/xxx`（并发会撞） |
| 互斥 | `flock`（见上一节）；锁文件放固定路径 |
| 参数 | 必填参数校验，错误时打印 usage 到 stderr 并 `exit 2` |
| 结构 | `main "$@"` 入口；函数按职责拆；关键分支加注释说明“为什么” |

**测试（bats-core）：**

```bash
# 安装：apt install bats / dnf install bats（或按 bats-core 官方文档用源码/包管理）
mkdir -p tests
cat > tests/usage.bats <<'EOF'
#!/usr/bin/env bats
BIN="${BATS_TEST_DIRNAME}/../hello.sh"

@test "无参数时使用默认名字" {
  run "$BIN"
  [ "$status" -eq 0 ]
  [ "$output" = "hello, world" ]
}

@test "传入名字" {
  run "$BIN" alice
  [ "$status" -eq 0 ]
  [ "$output" = "hello, alice" ]
}
EOF
bats tests/usage.bats
```

- `bats` 每个 `@test` 独立运行；`run` 捕获 `$status`/`$output`；`load test_helper` 复用准备逻辑；测试里用 `mktemp -d` 建隔离目录，`teardown` 清理；
- **静态检查**：`shellcheck script.sh`（`apt install shellcheck` / `dnf install ShellCheck`）；`shfmt -d -i 2 script.sh` 检查格式；
- **CI**（以 GitHub Actions 为例）：

```yaml
name: shell
on: [push, pull_request]
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: shellcheck
        run: shellcheck -S warning scripts/*.sh
      - name: bats
        run: |
          sudo apt-get update && sudo apt-get install -y bats
          bats tests/
```

- `shellcheck` 有误报时不要整文件关闭，最小范围注释：`# shellcheck disable=SC2086`（并写原因）；
- 脚本库/工具集建议单独仓库或目录，配合 README、CHANGELOG、版本号；常用模板见 [模板与速查](/linux/templates.html)；Makefile 基础见 [编译、动态库与依赖](/linux/compile.html)。

> 相关：[Shell 与命令行基础](/linux/shell.html)、[查找与文本处理](/linux/find-text.html)、[定时任务](/linux/cron.html)、[Linux 权限系统](/linux/permissions.html)（`sudo`、脚本权限）、[systemd 与系统启动](/linux/systemd.html)（把脚本作为服务/timer 跑）、[模板与速查](/linux/templates.html)、[编译、动态库与依赖](/linux/compile.html)。
