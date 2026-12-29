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

## 7. ssh-agent 与多密钥管理

```bash
eval "$(ssh-agent -s)"                 # 启动 agent（输出是 shell 代码，所以用 eval）
ssh-add ~/.ssh/id_ed25519              # 加入 agent；有 passphrase 时输入一次
ssh-add -l                             # 已加载的密钥
ssh-add -t 3600 ~/.ssh/id_ed25519      # 1 小时后自动过期（秒/时间格式）
ssh-add -D                             # 清空 agent
ssh-add -k ~/.ssh/id_ed25519           # macOS 可存 keychain（Linux 不需要）
```

- 给密钥设 passphrase：`ssh-keygen -p -f ~/.ssh/id_ed25519`；agent 记住后不用每次输；**不要把无口令私钥当唯一保护**；
- 多密钥/多账号（如个人 GitHub + 公司 GitLab）：

```sshconfig
Host github-me
    HostName github.com
    User git
    IdentityFile ~/.ssh/id_ed25519_me
    IdentitiesOnly yes

Host gitlab-work
    HostName gitlab.example.com
    User git
    IdentityFile ~/.ssh/id_ed25519_work
    IdentitiesOnly yes
```

  克隆时用别名：`git@github-me:me/repo.git`（`HostName` 仍是 github.com，只是 SSH 别名）；`IdentitiesOnly yes` 只试指定密钥，避免把别的 key 递给服务器；
- `ForwardAgent yes`（`ssh -A`）把本机 agent 带到远端，方便在跳板/目标机上 git 拉取；**只对可信主机用**——远端 root 可以借你的 agent 登录其他机器；更安全的替代是 `ProxyJump` 或把 deploy key 放目标机；
- `~/.ssh` 权限：目录 700、私钥 600、config 600、authorized_keys 600；权限不对 ssh 会直接拒绝（`UNPROTECTED PRIVATE KEY FILE`），见 [Linux 权限系统](/linux/permissions.html)；
- Windows 的 `ssh-agent` 服务可用：管理员 PowerShell `Set-Service ssh-agent -StartupType Automatic; Start-Service ssh-agent`，再 `ssh-add`。

## 8. 跳板机与 ProxyJump

```bash
# 经跳板机登录内网主机（-J 等价于 ProxyJump）
ssh -J <你>@<跳板机IP> <你>@<内网主机IP>
# 多级跳板
ssh -J <你>@<跳板1>,<你>@<跳板2> <你>@<内网主机IP>
# 跳板机端口不是 22
ssh -J <你>@<跳板机IP>:2222 <你>@<内网主机IP>
```

```sshconfig
Host jump
    HostName <跳板机IP>
    User <你>
    Port 22
    IdentityFile ~/.ssh/id_ed25519

Host internal-app
    HostName <内网主机IP>
    User deploy
    IdentityFile ~/.ssh/id_ed25519
    ProxyJump jump
```

- `ssh internal-app`、`scp file internal-app:/tmp/`、`rsync`、VS Code Remote-SSH 都能用这个别名，无需手工开隧道；
- 旧写法 `ProxyCommand ssh -W %h:%p jump`（不支持 `-W` 的环境用 `ssh -q jump nc %h %p`）；现在优先 `ProxyJump`；
- 跳板机只做转发：它必须能连到内网目标，并允许你的账号登录；`-J` 时认证会让你分别输入跳板与目标的口令/密钥；
- **安全**：跳板机是最小权限、只做跳转的堡垒（`AllowUsers`、禁 root、记录审计、及时打补丁）；目标机只允许来自跳板机的 SSH；关闭 agent forwarding；`sshd` 的 `AllowTcpForwarding`/`PermitOpen` 可按需限制转发范围。

## 9. 连接复用：ControlMaster

```bash
mkdir -p ~/.ssh/cm
```

```sshconfig
Host *
    ControlMaster auto
    ControlPath ~/.ssh/cm/%r@%h:%p
    ControlPersist 10m
```

```bash
ssh -O check prod                # 检查主连接
ssh -O exit prod                 # 关闭主连接
```

- 首次 `ssh prod` 建立主连接，后续 `scp`/`rsync`/`git` 复用同一 TCP 连接，省握手时间（批量拉文件/跑多次 ssh）；
- **Windows 原生 OpenSSH 客户端对 ControlMaster 支持不好**（通常不可用）；WSL 里的 ssh 可用；
- `ControlPersist 10m` 表示主连接空闲 10 分钟才关闭；`ControlPath` 过长可能报 `unix_listener: path too long`，用 `%C`（哈希）或短目录；
- 连接复用是加速/复用，不是并行传输；`rsync`/`scp` 仍然单连接传输；跳板机复用同样适用。

## 10. 远程开发：VS Code Remote-SSH 与 JetBrains Gateway

**VS Code Remote-SSH：**

1. 本机装 VS Code 与 `Remote - SSH` 扩展；
2. 本机 `~/.ssh/config` 配好 Host 别名（可直接被扩展读取）；
3. VS Code 左下角「打开远程窗口」→ 选主机；或在终端 `code --remote ssh-remote+prod /srv/app`；
4. 扩展会在远端安装/启动 VS Code Server（`~/.vscode-server`），需要远端有 shell、足够权限/空间，以及能访问下载源的网络；连接失败看 `Remote-SSH: Show Log`；
5. 终端、调试、端口转发都在 VS Code 里用；扩展装远端（不是本机），语言工具链（Go/Node/Python）装在远端；
6. 远端 CPU 架构（x86_64/aarch64）/glibc 版本与 Server 下载包需匹配；老系统可能需设置 `remote.SSH.useLocalServer` 或手工下载。

**JetBrains Gateway：** 本机装 Gateway（或从 IDEA/PyCharm/GoLand 启动远程开发），通过 SSH 连接远端，远端下载 IDE 后端（或提前部署），本机只做界面；需要远端内存/磁盘足够、能联网下载后端；许可证与本地 IDE 相同；适合大型项目、本机资源有限时。

**tmux + Vim/Neovim：** 本机 ssh 进远端 tmux，再在会话里用 Vim；断线重连 `tmux attach`，不依赖远端 IDE 服务，最稳；但补全/调试体验不如 IDE。三者怎么选见 [开发环境与常用工具](/linux/dev-env.html)。

- 远程开发要用的端口（SSH 22 等）由网络/防火墙放行；**不要为了远程 IDE 把 8080/3000 等业务端口暴露公网**；
- 远端 IDE 会跑在用户权限下，项目目录/缓存目录权限要正确；团队机器上注意别把 `.vscode-server`/构建缓存写满磁盘（`du -sh ~/.vscode-server`）；
- 断线后远端 `code`/IDE 后端可能继续占资源：看 `ps -u <你>`、必要时结束/清理。

## 11. Mosh 与其他远程工具

```bash
sudo apt install mosh            # 服务端和客户端都要装；RHEL: dnf install mosh
mosh <你>@<服务器IP>              # 首次经 SSH 登录后切到 UDP 会话
mosh --ssh="ssh -p 2222" <你>@<服务器IP>
mosh --ssh="ssh -J jump" <你>@<内网主机IP>
```

- Mosh 适合高延迟/会断线的移动网络：断线自动重连、输入本地回显、漫游换网络；它依赖 SSH 认证，但会话走 UDP（通常 60000–61000，防火墙/安全组要放行 UDP 范围或按文档限定）；
- Mosh 不传文件（配合 `scp`/`rsync`）；不保留滚动回看/某些终端特性；服务端未装时会回退/报错；
- 其它：`Teleport`/`Teleconsole`、`Chrome Remote Desktop`、`RustDesk`、`tmate`（临时共享会话）、`guacamole`（网页 SSH/RDP）；按需评估安全与合规，不要随意暴露管理入口；
- 无论哪种工具，**服务器侧仍要按 SSH 加固**；Mosh 不能替代 sshd 的安全配置。

## 12. 主机指纹与 known_hosts

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub    # 在服务器上查看并核对指纹
ssh-keygen -F <服务器IP>                             # 查 known_hosts 里的记录
ssh-keygen -R <服务器IP>                             # 删除旧记录（重装系统/换 IP 后）
ssh-keyscan -t ed25519 <服务器IP>                    # 获取主机公钥（首次可用来预装；无法防中间人）
```

- 首次连接提示 `Are you sure you want to continue connecting`：对比云控制台/管理员提供的指纹再输 `yes`；
- `REMOTE HOST IDENTIFICATION HAS CHANGED`：**先确认是否真的重装/换机**；无变更可能是 MITM/端口转发到别的机器，不要直接删 known_hosts 了事；确认后用 `ssh-keygen -R` 删除旧记录再连；
- 自动化：`ssh -o StrictHostKeyChecking=accept-new`（只接受新主机，已变更仍拒绝）；`StrictHostKeyChecking=no` 不安全，偶尔测试用也别长期；
- `known_hosts` 可记录哈希主机名（默认 HashKnownHosts），不能直接 grep，`ssh-keygen -F` 查；团队可用 `@cert-authority` 信任 CA；
- 服务器换密钥后要更新所有客户端的 known_hosts；云主机重装/换 IP 同理会触发变更提示。

## 13. SSH CA / 证书登录（进阶）

适合机器多、要集中授权的环境：由 CA 给主机/用户密钥签名，服务器只信任 CA 公钥，不用每台机维护 authorized_keys。

```bash
# 1) 建 CA（私钥离线保管！）
ssh-keygen -t ed25519 -f ca -C "ssh-ca"
# 2) 给用户公钥签证书（principals = 登录用户名）
ssh-keygen -s ca -I "deploy@2026" -n deploy -V +52w ~/.ssh/id_ed25519.pub
# 生成 ~/.ssh/id_ed25519-cert.pub；服务器 sshd_config：
#   TrustedUserCAKeys /etc/ssh/ca.pub
# 3) 给主机密钥签证书（客户端用 @cert-authority 验证主机）
ssh-keygen -s ca -I "host:web1" -h -n web1.example.com,192.168.0.10 -V +52w /etc/ssh/ssh_host_ed25519_key.pub
# 客户端 known_hosts：@cert-authority *.example.com ssh-ed25519 AAAA...（CA 公钥）
```

- 用户证书的 `-n` principals 必须包含登录用户名；`-V` 设有效期；`ssh-keygen -L -f cert.pub` 查看证书字段；
- 主机证书放在 `/etc/ssh/ssh_host_ed25519_key-cert.pub`，`sshd_config` 的 `HostCertificate` 指定；客户端用 `@cert-authority`（或 `HostCertificate` 配 known_hosts）；
- 吊销：CA 生成 KRL（`ssh-keygen -k -f revoke.krl -s ca <被吊销公钥>`），`RevokedKeys /etc/ssh/revoke.krl`；CA 私钥泄露必须全部更换；
- 小团队用 `authorized_keys` + 配置管理就够；证书适合大规模/短生命周期（结合 Vault/Teleport 等）；
- CA 私钥绝不能放服务器上；`ssh-keygen -s` 时需要 CA 私钥，签完移除/离线保管。

## 14. 非交互 SSH 与脚本中的 ssh

```bash
ssh -o BatchMode=yes -o ConnectTimeout=5 -o StrictHostKeyChecking=accept-new \
  -i ~/.ssh/id_ed25519 deploy@<服务器IP> 'hostname; uptime'
# -n 不读 stdin；-T 不分配 tty（需要 tty 的 sudo/交互程序用 -t）
ssh -T -o BatchMode=yes deploy@host 'systemctl is-active nginx'
ssh -t deploy@host 'sudo systemctl restart nginx'   # sudo 需要密码/tty 时
```

- `BatchMode=yes`：禁用密码/口令交互，只用密钥/agent，适合脚本（不会卡在输入密码）；`ConnectTimeout` 防卡死；
- 退出码是远程命令的退出码；`set -e` 下失败会退出，需要容忍就 `if ssh ...; then ...`；stderr 与 stdout 分开处理；
- 循环批量执行要加超时/并发控制（`xargs -P` 或后台 + wait），并给每次输出加主机名前缀避免混淆；
- **不要用 `sshpass`/把密码写进脚本**；需要在脚本里登录就配密钥（可限制 `authorized_keys` 的 `from=`、`command=`、`restrict`）；
- 远程 `sudo` 无密码时在 sudoers 精确授权（见 [权限系统](/linux/permissions.html)）；别把整个脚本用 root 跑；
- Windows 上 `ssh` 自带 OpenSSH 客户端；计划任务/CI 里用专用部署密钥（单独账号、最小权限、可吊销）；
- `authorized_keys` 选项示例：`from="192.168.0.0/24",command="/usr/local/bin/backup.sh",restrict ssh-ed25519 AAAA... <你的公钥>`（强制命令/限制来源/关闭转发等，写前先在测试机验证）。

## 15. 常见 SSH 加固（速览，详细见 ops 文档）

- 关密码登录：`PasswordAuthentication no`、`KbdInteractiveAuthentication no`（旧版 `ChallengeResponseAuthentication no`）；注意 `/etc/ssh/sshd_config.d/50-cloud-init.conf` 可能覆盖；
- `PermitRootLogin no` 或 `prohibit-password`；用普通用户 + sudo；
- `AllowUsers`/`AllowGroups` 白名单；不用默认用户（如 `ubuntu`）长期登录；
- 改端口只是降噪音，不是安全边界；限制来源 IP/安全组更有效；动态 IP 白名单见 [SSH 加固与动态 IP 白名单](/ops/security/ssh-hardening.html)；
- `sshd -t` 校验后再 `reload`，**保留当前会话并新开窗口验证**；改坏被锁需云控制台/救援；
- `fail2ban`、登录告警、`nftables`/安全组限源、定期审计 `authorized_keys`/`sshd_config` 变更；
- 定期更新 OpenSSH，注意 `ssh-rsa`（SHA-1）被弃用/禁用带来的老客户端兼容问题，及时升级客户端/改用 ed25519/rsa-sha2。

> 相关：[SSH 加固与动态 IP 白名单](/ops/security/ssh-hardening.html)（关密码登录、改端口、IP 白名单）、[Linux 权限系统](/linux/permissions.html)（密钥文件权限、用户与 `nologin`）、[网络基础与排查](/linux/network.html)、[定时任务](/linux/cron.html)、[开发环境与常用工具](/linux/dev-env.html)（远程开发/VS Code）、[安全加固与审计](/linux/security.html)。
