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

> 相关：[Linux 权限系统](/linux/permissions.html)（`/proc/<pid>/` 的权限与服务的运行用户）、[目录结构（FHS）](/linux/filesystem.html)（`/proc`、`/dev` 是什么）。
