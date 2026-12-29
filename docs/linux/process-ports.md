# 进程与端口

查「端口被谁占用」「进程打开了哪些文件」「正在跑的程序到底是哪个文件」。

> 查看别的用户的进程（nginx worker、mysql 等）要 `sudo`；进程以谁的身份运行、权限怎么排错，见 [Linux 权限系统](/linux/permissions.html)。

```bash
# 按端口找进程（22 换成目标端口）
sudo lsof -i:22

# 看监听端口（推荐 ss，netstat 已逐步淘汰）
sudo ss -ltnp | grep ':22'

# 看非监听状态的连接
netstat -ntp | grep ":22"
netstat -ntpl | grep ":22"

# 先按名字找 pid，再看进程详情
ps aux | grep nginx
cd /proc/<pid>
```

`/proc/<pid>/` 里几个常用的文件：

| 文件 | 说明 | 怎么用 |
| --- | --- | --- |
| `cmdline` | 完整命令行 | `cat cmdline` |
| `comm` | 进程名 | `cat comm` |
| `cwd` | 工作目录（软链） | `readlink cwd` |
| `exe` | 实际可执行文件（软链） | `readlink exe` |
| `fd` | 进程打开的每个文件描述符（软链） | `ls -la fd/` |
| `io` | IO 统计 | `cat io` |
| `status` | 内存、进程状态等 | `cat status` |
| `oom_score` | OOM killer 评分，越高越容易被杀 | `cat oom_score` |
| `sessionid` | 会话 id | `cat sessionid` |
| `cgroup` | 进程属于哪些控制组 | `cat cgroup` |

## 查一个运行中软件的路径（recipe）

想找「正在运行的 nginx 到底是哪个文件」，**别只用 `which nginx`**（那只是 PATH 里的第一个，不一定是进程用的那个）。
套路是：先拿 PID，再看 `/proc/<pid>/`。

```bash
# 1) 拿 PID：nginx 有 master + worker，取 master
pgrep -a nginx
systemctl show -p MainPID --value nginx    # 如果是 systemd 服务

# 2) 可执行文件在哪儿
sudo readlink -f /proc/<pid>/exe            # → /usr/sbin/nginx

# 3) 启动命令行（配置文件路径常出现在参数里）
sudo tr '\0' ' ' < /proc/<pid>/cmdline; echo

# 4) 工作目录
sudo readlink -f /proc/<pid>/cwd

# 5) 它打开的全部文件（日志、socket、配置…）
sudo lsof -p <pid>
```

nginx 的一行版：

```bash
PID=$(systemctl show -p MainPID --value nginx); echo "PID=$PID"
sudo readlink -f /proc/$PID/exe
sudo tr '\0' ' ' < /proc/$PID/cmdline; echo
```

| 目的 | 命令 |
| --- | --- |
| 进程的可执行文件路径 | `sudo readlink -f /proc/<pid>/exe` |
| 启动命令行 | `sudo tr '\0' ' ' < /proc/<pid>/cmdline; echo` |
| 工作目录 | `sudo readlink -f /proc/<pid>/cwd` |
| 打开的文件 / 日志 / socket | `sudo lsof -p <pid>`、`ls -l /proc/<pid>/fd` |
| 端口被谁占用 | `sudo ss -ltnp \| grep ':80 '`、`sudo lsof -i :80` |
| 包安装的全部文件 | `dpkg -L nginx`（Debian 系）/ `rpm -ql nginx`（RHEL 系） |
| 文件属于哪个包 | `dpkg -S <path>` / `rpm -qf <path>` |
| nginx 的配置路径 | `sudo nginx -T \| head -5`、`nginx -V 2>&1 \| tr ' ' '\n' \| grep conf-path` |
| PATH 里的命令 | `command -v nginx`、`type -a nginx` |

几个坑：

- **`which nginx` 不一定是运行中的那个**——机器上可能同时有 `/usr/sbin/nginx`（apt 装的）和 `/usr/local/nginx/sbin/nginx`（自己编的）。以 `/proc/<pid>/exe` 为准。
- 查看其它用户（nginx worker 是 nginx 用户）的 `exe` / `cwd` / `fd` 要加 `sudo`，否则 `Permission denied`。
- 升级后没重启：`exe` 会显示 `... (deleted)`（跑的是旧 inode），`lsof -p <pid> | grep deleted` 能看到；`systemctl restart nginx` 即可。
- 脚本型程序（python / node / java）：`/proc/<pid>/exe` 是解释器路径，**真正的脚本路径在 cmdline 里**，例如 `python3 /opt/app/main.py`。
- `pgrep -a nginx` 会同时列出 master + worker；`ps -o pid,ppid,user,args -C nginx` 更清楚——PID 最小、PPID 是 1 或 systemd 的通常是 master。

## 信号与作业控制

进程之间用信号通知；`kill -l` 列出全部。日常只用得到这几个（编号以 x86/ARM Linux 为例，写脚本时用名字 `kill -TERM` 更通用）：

| 信号 | 编号 | 含义 | 常见用法 |
| --- | --- | --- | --- |
| `SIGTERM` | 15 | 请求终止，程序可捕获并清理后退出（`kill` 默认发的就是它） | `kill <pid>`、`systemctl stop` |
| `SIGKILL` | 9 | 强制杀死，程序无法捕获/清理 | `kill -9 <pid>`（最后手段） |
| `SIGINT` | 2 | 中断（Ctrl+C） | 停止前台命令 |
| `SIGHUP` | 1 | 终端挂断；守护进程约定用它重读配置 | `kill -HUP <pid>`、`systemctl reload nginx` |
| `SIGUSR1` / `SIGUSR2` | 10 / 12 | 用户自定义（各程序定义不同） | nginx：USR1 重开日志、USR2 热升级 |
| `SIGSTOP` / `SIGCONT` | 19 / 18 | 暂停 / 继续（不可捕获） | Ctrl+Z、`bg` / `fg` |

```bash
kill -l                       # 列出信号编号/名字
kill <pid>                    # 发 SIGTERM（默认）；进程没响应再 kill -9
kill -9 <pid>                 # 强杀：不给清理机会，可能留下临时文件/锁/不一致数据
pkill -f "python3 app.py"     # 按完整命令行匹配（小心匹配到脚本自己）
pgrep -a nginx                # 按名字找 PID（-a 显示命令行）
killall -u deploy myapp       # 按用户 + 名字
jobs                          # 当前 shell 的作业列表
fg %1 / bg %1                 # 把 1 号作业调到前台 / 放到后台继续
disown                        # 脱离当前 shell（之后关终端不再收到 SIGHUP）
setsid ./long-job.sh &        # 脱离终端会话运行（长期任务更推荐 systemd 或 tmux）
```

- 普通用户只能给**自己拥有的进程**发信号，root 可以给任何进程发（权限原理见 [Linux 权限系统](/linux/permissions.html)）；
- 优雅停止：先 `SIGTERM`（或 `systemctl stop`，等 `TimeoutStopSec` 后才 KILL）；进程卡死再 `kill -9`；
- 想“按名字杀”先用 `pgrep -a` 确认命中的进程，再 `pkill`（`-f` 匹配整条命令行，范围大，容易误杀）；
- Ctrl+Z 是**挂起**不是退出：`jobs` 查看、`bg` 继续在后台跑、`fg` 调回前台。

> 相关：[Linux 权限系统](/linux/permissions.html)（`/proc/<pid>/` 的权限与服务的运行用户）、[目录结构（FHS）](/linux/filesystem.html)（`/proc`、`/dev` 是什么）、[systemd 与系统启动](/linux/systemd.html)（服务管理）、[日志与性能排错](/linux/logs-debug.html)。
