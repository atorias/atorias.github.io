# Shell 与命令行基础

Shell 是用户和内核之间的命令解释器，Linux 上默认多为 bash（也有 zsh、dash、fish）。这一页只讲日常敲命令一定会用到的语法；写脚本看 [Bash 脚本基础](/linux/bash-scripting.html)。

## 1. 登录后读了哪些配置

- **登录 shell**（ssh 登录、`su -`、`bash -l`）：先 `/etc/profile`（它会 source `/etc/profile.d/*.sh`），再依次找 `~/.bash_profile`、`~/.bash_login`、`~/.profile`（第一个存在且可读的生效；Ubuntu 默认是 `~/.profile`，里面会 source `~/.bashrc`）；
- **交互式非登录 shell**（新开终端、`bash`）：读 `~/.bashrc`（Ubuntu 还会读 `/etc/bash.bashrc`）；
- **非交互**（脚本、`ssh host cmd`、cron）：不读 `~/.bashrc`，环境变量要自己写全（cron 的坑见 [定时任务](/linux/cron.html)）。

```bash
source ~/.bashrc        # 或 . ~/.bashrc：让改动立即在当前 shell 生效
```

| 文件 | 放什么 |
| --- | --- |
| `~/.bashrc` | 交互 shell 的 alias、提示符、PATH、补全 |
| `~/.profile` | 登录时的环境变量（PATH 等）；Ubuntu 上它 source `~/.bashrc` |
| `/etc/profile`、`/etc/profile.d/*.sh` | 全系统登录 shell 的环境 |
| `~/.bash_logout` | 退出登录时执行 |
| `/root/.bashrc` | root 的 `~/.bashrc`（不是你的！`sudo` 后环境不同常是这个原因） |

> `source` 在当前 shell 执行（能修改当前环境，比如 `source venv/bin/activate`）；`./script.sh` 或 `bash script.sh` 是开一个子 shell，不会改当前环境。

## 2. 环境变量与 PATH

```bash
echo "$HOME" "$USER" "$SHELL" "$PWD" "$OLDPWD" "$LANG"
printenv | sort | less                 # 所有环境变量
export PATH="$HOME/.local/bin:$PATH"   # 临时把目录加到 PATH 前面
echo "$PATH" | tr ':' '\n'             # 一条条看 PATH
type -a python3                        # 这个命令实际是 alias/函数/内建/哪个文件
command -v python3                     # 只找命令（脚本里用）
```

- `VAR=value` 是 shell 变量（当前 shell 有效）；`export VAR=value` 后子进程才能继承；
- 常见配置（写进 `~/.bashrc`）：`export PATH="$HOME/.local/bin:$PATH"`、`alias ll='ls -alF'`、`export EDITOR=vim`、`export LANG=en_US.UTF-8`；
- `command not found` 往往就是 PATH 没包含所在目录：用绝对路径、`$HOME/.local/bin` 没加到 PATH、或换了个用户（root 下没有你的 `~/.local/bin`）；
- 临时对某条命令设环境变量：`HTTP_PROXY=http://127.0.0.1:8080 curl ...`；`env -i` 可以清空环境运行（模拟 cron）。

## 3. 引号与转义（最容易出错）

| 写法 | 行为 |
| --- | --- |
| 不加引号 | 按空格分词、`$VAR` 展开、通配符 `*` 展开、`\|` `;` `&` `>` 等是特殊语法 |
| 双引号 `"..."` | `$VAR`、`$(cmd)`、反引号会展开；空格不分词；`'` 文本里的变量不展开 |
| 单引号 `'...'` | **全部按字面量**，任何东西都不展开（最安全） |
| `$'...'` | bash 的 ANSI-C 转义：`$'a\tb\n'`（\t、\n 生效） |
| `$(cmd)` / `` `cmd` `` | 命令替换（推荐 `$()`，可嵌套、引号更清楚） |
| `$((...))` | 算术展开：`$((1+2*3))` → 7 |
| `\` | 转义下一个字符；行尾 `\` 是续行 |

```bash
name="hello world"
echo $name          # 拆成两个参数 hello / world
echo "$name"        # 一个参数：hello world
echo 'echo $HOME'   # 原样输出 echo $HOME
echo "HOME=$HOME"   # 展开
```

**规则：变量和命令替换永远加双引号**（`"$var"`、`"$(cmd)"`），否则路径带空格就会出错。

通配符由 shell 展开成文件名列表：`*`（任意多字符）、`?`（一个字符）、`[abc]`（集合）、`[!0-9]`（排除）；不想展开就加引号。`~` 展开为家目录（在引号里不展开）。

## 4. 重定向与管道

| 写法 | 作用 |
| --- | --- |
| `cmd > file` | stdout 覆盖写入文件（文件被截断） |
| `cmd >> file` | stdout 追加 |
| `cmd < file` | 从文件读 stdin |
| `cmd 2> err.log` | stderr 重定向到文件（`2>>` 追加） |
| `cmd > out.log 2>&1` | stdout 和 stderr 都进 out.log（顺序：先重定向 stdout，再把 stderr 指向 stdout） |
| `cmd &> out.log` | bash 简写，同上 |
| `cmd 2>/dev/null` | 丢弃错误输出 |
| `a \| b` | 管道：a 的 stdout 作为 b 的 stdin（并发执行） |
| `a \| tee file \| b` | tee：一边看/传给管道，一边写文件 |

```bash
# 日志里只看错误，同时把完整输出存下来
./job.sh > job.log 2>&1
find /etc -name "*.conf" 2>/dev/null | head
# 同时看屏幕并写文件（写 root 文件时用 tee）
echo "127.0.0.1 dev.local" | sudo tee -a /etc/hosts > /dev/null
```

> `sudo echo x > /etc/xxx` **不行**：`>` 是当前 shell 做的，不是 sudo 做的；用 `sudo tee` 或 `sudo sh -c 'echo x > /etc/xxx'`（原理见 [权限系统](/linux/permissions.html)）。

## 5. 命令串联、后台、退出码

```bash
cmd1 ; cmd2        # 依次执行，不管前一个成败
cmd1 && cmd2       # cmd1 成功才执行 cmd2
cmd1 || cmd2       # cmd1 失败才执行 cmd2（常见：cmd1 || exit 1）
cmd &              # 后台运行
echo $?            # 上一条命令的退出码：0=成功，非 0=失败（含义由命令定义）
cmd1 | cmd2        # 退出码默认是最后一条命令的（set -o pipefail 才看整条管道）
```

- 脚本里用 `$?` 检查；交互时用 `cmd && echo ok || echo fail` 快速判断；
- `cmd &` 放进后台后，关终端仍可能被 SIGHUP 杀掉：用 `nohup cmd > log 2>&1 &`，或 `tmux`/`systemd`（见 [SSH 与远程操作](/linux/ssh.html)）。

## 6. 花括号、历史与快捷键

```bash
ls log-{1,2,3}.txt        # 花括号展开 → log-1.txt log-2.txt log-3.txt
cp file{,.bak}            # → cp file file.bak
mkdir -p app/{bin,src,log}   # 一次建多个目录
!!                        # 上一条命令
!$                        # 上一条命令的最后一个参数
!grep                     # 最近一条以 grep 开头的命令
history | grep ssh        # 搜历史命令
```

| 快捷键 | 作用 |
| --- | --- |
| `Tab` | 补全命令 / 路径（连按两次列出候选） |
| `Ctrl+C` | 中断前台命令（发 SIGINT） |
| `Ctrl+D` | 结束输入（EOF）/ 退出 shell |
| `Ctrl+Z` | 挂起当前命令（`jobs` 查看，`fg` 调回前台，`bg` 后台继续） |
| `Ctrl+R` | 反向搜索历史（再按 Ctrl+R 继续往前找，回车执行、Ctrl+C 取消） |
| `Ctrl+A` / `Ctrl+E` | 光标到行首 / 行尾 |
| `Ctrl+U` / `Ctrl+K` | 删光标到行首 / 行尾 |
| `Ctrl+W` | 删光标前一个词 |
| `Ctrl+L` | 清屏（保留当前已输入的命令） |
| `Alt+.` / `Esc .` | 插入上一条命令的最后一个参数（等同 `!$` 但不执行） |
| `Ctrl+X Ctrl+E` | 用编辑器编辑当前命令行 |

## 7. 看大文件 / 日志的常用套路

```bash
less -S file              # 分页看；-S 不自动换行
# less 里：/ 搜索、n/N 下一个/上一个、g/G 首尾、F 进入 tail -f 模式（Ctrl+C 退出）、q 退出
head -n 20 file; tail -n 20 file
tail -f app.log           # 实时跟踪（Ctrl+C 退出）
tail -F app.log           # 文件被 logrotate 轮转后自动重新打开（推荐）
grep -n "error" app.log | less
```

## 8. 常见报错的含义

| 报错 | 常见原因 |
| --- | --- |
| `command not found` | 没装；PATH 不含它的目录；拼写；换了个用户（root/服务） |
| `Permission denied` | 文件/目录权限或路径某级缺 `x`；脚本没执行权限。见 [权限系统](/linux/permissions.html) |
| `No such file or directory`（文件明明存在） | shebang 的解释器不存在（如 `#!/bin/bash\r`、`/usr/bin/env python3` 但没装 python3）；或者路径某级没权限；或者它其实是软链接指向了不存在的目标 |
| `Not a directory` / `Is a directory` | 路径中间是普通文件 / 把目录当文件操作 |
| `Argument list too long` | 通配符展开的参数太多 → `find ... -exec` / `xargs` |
| `Text file busy` | 可执行文件正在运行，不能覆盖写它 → 先停进程再替换 |
| `Broken pipe` | 管道下游提前退出（如 `head` 读完就关） |
| `No space left on device` | 磁盘满（`df -h`）或 inode 满（`df -i`） |

## 9. 子 shell、花括号、eval 与 `bash -c`

**`( ... )` 子 shell vs `{ ...; }` 当前 shell：**

```bash
user=deploy
(cd /tmp && echo "子 shell 里: $PWD")     # 子 shell 里: /tmp
echo "当前还在: $PWD"                      # 当前目录没变

(cd /tmp && export FOO=bar)               # 子 shell 里 export
echo "${FOO:-未设置}"                      # 未设置（子 shell 的环境带不出来）

{ cd /tmp; echo "花括号里: $PWD"; }        # 当前 shell 执行，目录真的变了
```

| 写法 | 在哪个 shell 执行 | 环境变量/目录变化 | 注意 |
| --- | --- | --- | --- |
| `( cmd )` | 子 shell（新进程） | 不影响当前 shell | 适合临时 `cd`、临时改环境；子 shell 会继承当前变量 |
| `{ cmd; }` | 当前 shell | 会保留 | `{` 后要有空格，`}` 前要有分号/换行；`{`、`}` 是保留字 |
| `bash -c 'cmd'` | 新的 bash 进程 | 不影响当前 shell | 常用于 `su -c`、`sudo -u x bash -c`、`xargs -I{} bash -c` |

```bash
bash -c 'echo "0=$0 1=$1"' _ a b       # 0=_ 1=a b；第一个参数是 $0
sudo -u deploy bash -c 'cd /srv/app && ./run.sh'
# 注意：bash -c 的字符串在“外层”先被双引号展开；要避免这点就用单引号
```

- **`eval`** 让 shell 再解析一次字符串（相当于多过一遍引号/变量展开）。常见于 `eval "$(ssh-agent -s)"`、`eval "$(direnv export bash)"` 这类“让命令输出 shell 语法”的场景；
- 不要对不可信输入用 `eval`（命令注入）；能用数组/函数就别用 eval：`args=(a "b c"); cmd "${args[@]}"`；
- `exec cmd`：用新命令替换当前 shell 进程（之后不再是原来的 shell）；`exec >app.log 2>&1`：当前 shell 后续输出全部重定向到文件；
- `command cmd` 强制忽略同名函数/alias 去执行外部命令；`builtin cd` 执行 shell 内建；
- 写脚本时 `set -euo pipefail` 的行为见 [Bash 脚本基础](/linux/bash-scripting.html)。

## 10. 效率与交互小技巧

- `!$` 上一条命令的最后一个参数，`!!` 上一条命令，`!nginx` 最近一条以 nginx 开头的历史命令；`Ctrl+R` 反向搜索历史，`Ctrl+G` 取消；
- `Alt+.`（或 `Esc .`）插入上一条命令的最后一个参数；`cd -` 回到上一个目录；
- `Tab` 补全；`Tab Tab` 列出候选；`Ctrl+X Ctrl+E` 在编辑器里编辑当前长命令；
- `history | grep ssh`、`fc -l -10`；
- `alias ll='ls -lah'` 只对交互 shell 有效；写进 `~/.bashrc` 持久化；脚本里不要依赖 alias（默认不展开）；
- 更现代的工具：`fzf`（模糊搜索）、`ripgrep`、`fd`、`bat`、`zoxide`、`tldr`，见 [开发环境与常用工具](/linux/dev-env.html)；
- `watch -n 2 'ss -ltn'`、`timeout 5 curl ...`、`time cmd` 见 [常用命令速查](/linux/commands.html)。

> 相关：[常用命令速查](/linux/commands.html)（忘了命令先翻这里）、[Bash 脚本基础](/linux/bash-scripting.html)（把命令组织成脚本）、[查找与文本处理](/linux/find-text.html)、[Linux 权限系统](/linux/permissions.html)、[SSH 与远程操作](/linux/ssh.html)、[Vim 速查](/linux/vim.html)、[开发环境与常用工具](/linux/dev-env.html)。
