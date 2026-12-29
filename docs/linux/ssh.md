# SSH 与远程操作

每天用 SSH 登录服务器、传文件、开隧道、跑长任务；把服务器加固（关密码登录、改端口、IP 白名单）见 [SSH 加固与动态 IP 白名单](/ops/security/ssh-hardening.html)，这里只讲客户端日常用法。

## 1. 登录与密钥

```bash
ssh user@<服务器IP>                 # 默认端口 22；用户名不写默认当前用户
ssh -p 2222 user@<服务器IP>         # 指定端口
ssh -i ~/.ssh/id_ed25519 user@host  # 指定私钥
ssh user@host 'df -h; uptime'       # 直接执行远程命令后退出（不交互；退出码是远程命令的）
```

首次登录会询问主机指纹（输入 `yes` 后写入 `~/.ssh/known_hosts`）；重装系统后提示 `REMOTE HOST IDENTIFICATION HAS CHANGED`，确认安全后用 `ssh-keygen -R <host>` 删掉旧记录再连。

**密钥登录**（生成 → 把公钥放到服务器）：

```bash
ssh-keygen -t ed25519 -C "you@example.com"     # 生成 ~/.ssh/id_ed25519（私钥）和 .pub（公钥）
ssh-copy-id user@<服务器IP>                     # 把公钥追加到远端 ~/.ssh/authorized_keys（首次需要密码登录）
# 手动版：
cat ~/.ssh/id_ed25519.pub | ssh user@host 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys'
```

- 私钥 `~/.ssh/id_*` 必须 `600`、`~/.ssh` 目录 `700`、`authorized_keys` `600`——权限过宽 ssh 客户端会拒绝使用私钥，服务器也会拒收（原理见 [Linux 权限系统](/linux/permissions.html)）；
- 私钥不要发给别人、不要提交到 git；`.pub` 是公钥可以公开；注意私钥是**没有 `.pub` 后缀**的那个文件。

## 2. `~/.ssh/config`：给服务器起别名

```sshconfig
Host prod
    HostName <服务器IP>
    User deploy
    Port 22
    IdentityFile ~/.ssh/id_ed25519
    ServerAliveInterval 60
    ServerAliveCountMax 3

Host github.com
    User git
    IdentityFile ~/.ssh/id_ed25519_github
```

之后 `ssh prod` 就等于完整的命令；`scp file prod:/tmp/`、`rsync` 也能直接用别名。`~/.ssh/config` 权限 `600`。`ServerAliveInterval` 用来防止空闲连接被 NAT/防火墙掐断。

Windows 同样支持 `~/.ssh/config`（`C:\Users\<你>\.ssh\config`），PowerShell 里直接用系统自带的 OpenSSH `ssh`。

## 3. 传文件：scp / rsync / sftp

```bash
scp file.txt user@host:/tmp/                      # 上传
scp user@host:/var/log/app.log ./                 # 下载
scp -r dir user@host:/tmp/                        # 递归目录（-P 端口；-i 私钥）
rsync -avz --progress src/ user@host:/opt/app/    # 同步目录（结尾的 / 很重要，见下）
rsync -avz --delete --exclude '.git' src/ user@host:/opt/app/   # 删除目标端多余文件 + 排除
rsync -avz -e 'ssh -p 2222' src/ user@host:/opt/app/            # 非默认端口
sftp user@host                                    # 交互式 sftp：put / get / ls / cd / bye
```

- **rsync 只传差异**，大量文件时比 scp 快很多；`-a` 归档（递归 + 保留权限/时间/软链）、`-v` 显示、`-z` 压缩传输、`-n --dry-run` 先看要做什么（带 `--delete` 时务必先 `-n`）；
- 源目录带不带结尾 `/` 含义不同：`src/` 同步目录**内容**到目标，`src` 会在目标里再建一层 `src/`；误用会出现 `app/app/...`；
- 服务器只允许密钥登录时，scp/rsync 同样自动用密钥（ssh config 的 `IdentityFile`，或 `-i`）。

## 4. 端口转发（隧道）

```bash
# 本地转发 -L：访问本机 8080 = 访问「远端能看到的」127.0.0.1:80
ssh -N -L 8080:127.0.0.1:80 user@host
# 典型用途：远端只监听 127.0.0.1 的 MySQL / Redis / 内部面板
ssh -N -L 3307:127.0.0.1:3306 user@host     # 本机 mysql -h127.0.0.1 -P3307 就能连远端数据库
# 远程转发 -R：远端访问 8080 = 访问你本机的 3000（让远端回调你本地服务）
ssh -N -R 8080:127.0.0.1:3000 user@host
# 动态转发 -D：在本机开 SOCKS5 代理，浏览器代理设为 socks5://127.0.0.1:1080
ssh -N -D 1080 user@host
```

- `-N` 不执行远程命令，只保持转发；`-L` 的 `host:port` 由**远端**去连接/解析，`127.0.0.1` 指远端本机；
- 隧道是 SSH 加密的；用完 `Ctrl+C` 关闭；别把敏感端口转给不可信的人。

## 5. 长时间任务：让任务在断开后继续跑

关掉终端/SSH 断开，前台命令会收到 SIGHUP 被杀掉。长期任务（编译、备份、爬数据）用 `tmux`（或 `screen`）在远端开会话：

```bash
sudo apt install -y tmux
tmux new -s work           # 新建会话（或直接 tmux）
# 会话内：按 Ctrl+b 松开，再按 d  → 分离，程序继续在后台跑
tmux ls                    # 列出会话
tmux attach -t work        # 重新接入
# tmux 内：Ctrl+b 然后 " 上下分屏 / % 左右分屏 / 方向键切 pane / x 关 pane / c 新窗口
```

- 简单的一次性后台：`nohup ./long-job.sh > job.log 2>&1 &`（关终端也能跑），但不如 tmux 好回看；
- `Ctrl+Z` 挂起当前命令不是退出：`jobs` 看作业，`bg` 让它在后台继续，`fg` 调回前台，`disown` 脱离当前 shell；
- 真正的长期服务用 systemd（见 [systemd 与系统启动](/linux/systemd.html)），tmux 适合交互式长任务。

## 6. 常见报错

| 报错 | 原因 / 解决 |
| --- | --- |
| `Permission denied (publickey)` | 私钥没带或没加到服务器 `authorized_keys`、用户名错、`~/.ssh` / `authorized_keys` 权限过宽、sshd 配置不允许该密钥（见 [SSH 加固](/ops/security/ssh-hardening.html)） |
| `Connection refused` | 端口没开 / sshd 没起 / 防火墙拒绝（见 [网络基础与排查](/linux/network.html)） |
| `Connection timed out` | 安全组 / 防火墙 DROP、IP 或端口错 |
| `Host key verification failed` | 主机密钥变了（重装/换机器）→ 确认安全后 `ssh-keygen -R host` |
| `WARNING: UNPROTECTED PRIVATE KEY FILE!` | 私钥权限太宽 → `chmod 600 ~/.ssh/id_*`、`chmod 700 ~/.ssh` |
| `subsystem request failed` / `sftp-server: not found` | 服务器没装 `openssh-sftp-server`；临时用 `scp -O`（旧 scp 协议）或 rsync |
| 连接空闲一会儿就断 | NAT / 防火墙超时 → config 里 `ServerAliveInterval 60` |
| `scp` 远端路径带空格 | 引号 + 转义：`scp user@host:'/tmp/my file.txt' ./`；或改用 `rsync` / `sftp` |

> 相关：[SSH 加固与动态 IP 白名单](/ops/security/ssh-hardening.html)（关密码登录、改端口、IP 白名单）、[Linux 权限系统](/linux/permissions.html)（密钥文件权限、用户与 `nologin`）、[网络基础与排查](/linux/network.html)、[定时任务](/linux/cron.html)。
