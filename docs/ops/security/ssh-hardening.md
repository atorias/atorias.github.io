# 服务器安全加固与动态 IP 白名单

> 日常 SSH 用法（密钥生成、`~/.ssh/config`、scp/rsync、端口转发、tmux）见 [SSH 与远程操作](/linux/ssh.html)；本文只讲服务器加固与 IP 白名单。

从「密码登录」到「只允许我的 IP 连 SSH」的完整流程：

1. 用云平台生成的密钥对登录，关掉密码认证；
2. 把 SSH 端口从 22 改成自定义端口，减少无差别扫描；
3. 用 [`lhfw`](https://github.com/star-plan/tencent-lighthouse-fw)（`lighthouse-fw`）通过腾讯云 API，把防火墙白名单自动同步成你当前的公网 IP。

> 适用环境：**Ubuntu 24.04** 服务器（腾讯云轻量应用服务器）+ **Windows** 本地终端。
> 全程大约 20 分钟，其中第 1 步必须**先验证成功再关旧窗口**。

## 零、开始之前

- 确认你手上有腾讯云控制台权限（万一锁死，可以用控制台的 **VNC 登录** 救回来）。
- 记录服务器公网 IP、实例 ID（`lhins-` 开头）、所在地域（如 `ap-shanghai`）。
- 确认实例已经绑定密钥对，私钥文件在本地（第 1 节会先说清楚这件事）。
- 全程**保持当前 SSH 会话不要关**，另开新窗口做验证。如果走**离线绑定密钥**，实例会先关机再开机，原会话必然断，先确保控制台 VNC 能兜底。

---

## 一、密钥登录，关掉密码认证

### 1. 直接用云平台的密钥对，不本地生成

腾讯云、阿里云的控制台都能直接生成密钥对：**公钥留在云端、由平台写进实例的 `~/.ssh/authorized_keys`，私钥只给你下载一次**。所以本地既不用 `ssh-keygen`，也不用 `ssh-copy-id`，把下载到的私钥放好就能登录。

选一个时间点完成绑定：

- **建实例时**（推荐）：创建轻量应用服务器 → 登录方式选「密钥对」→ 新建密钥对 → 提交后浏览器**自动下载私钥**（`.pem`）。没有弹窗就翻浏览器的下载记录，可能被拦截了。
- **实例已经在跑**：控制台 → **SSH 密钥** → 创建密钥（选「创建新密钥」）→ 下载私钥 → **绑定实例**。

> 私钥**只有一次下载机会**，腾讯云不保存私钥。文件丢了只能重新创建密钥对再绑一次。
> 云端生成的密钥对固定是 **RSA 2048**。想要 ed25519 的话，只能本地生成后用「使用已有公钥」把公钥导进控制台——公钥、私钥的保管方式不变，仍由云端下发公钥。

绑定时的几个约定：

- 密钥和实例必须**同地域**，跨地域绑不上；单地域最多 10 个密钥。
- 用户名看镜像：**Ubuntu 是 `ubuntu`，其余系统默认 `root`**（阿里云的 Ubuntu 镜像默认就是 `root`）。
- **在线绑定**要求实例和「自动化助手」都是运行中；不满足就走**离线绑定**，它会先关机再开机，挑业务低谷做。
- 腾讯云文档写明：Linux 实例绑定密钥后**默认禁止 root 用密码登录**。也就是说密码通道可能已经被平台关掉一部分，后面改 `sshd_config` 只是把剩下的补齐。

### 2. 私钥落地：放对位置、收权限

Windows 上统一放到 `%USERPROFILE%\.ssh\`，文件名自己起：

```text
C:\Users\<你>\.ssh\tencent-ap-shanghai.pem
```

OpenSSH 会检查私钥的 ACL，只要「其他用户或组也能读」就直接拒绝登录，报 `UNPROTECTED PRIVATE KEY FILE` 或 `bad permissions`。两种修法：

```powershell
icacls "$env:USERPROFILE\.ssh\tencent-ap-shanghai.pem" /inheritance:r /grant:r "$($env:USERNAME):(R)"
```

`/inheritance:r` 去掉从父目录继承来的权限，`/grant:r` 只给当前用户读权限。用 Git Bash 或 WSL 的话，顺手 `chmod 600` 效果一样。

### 3. 配 `~/.ssh/config`，省掉每次都写 `-i`

```text
Host tencent
    HostName <服务器IP>
    User ubuntu
    IdentityFile ~/.ssh/tencent-ap-shanghai.pem
    IdentitiesOnly yes
```

之后 `ssh tencent` 就是密钥登录。`IdentitiesOnly yes` 会让 ssh 只交这一把钥匙，否则它会把 `~/.ssh` 下的密钥挨个试一遍，而服务器默认 `MaxAuthTries 6`，试错的次数多了直接被断开，看起来像「密钥登录失败」。

### 4. 验证免密登录

```bash
ssh tencent "echo ok"
```

输出 `ok` 且全程没问密码，才能继续往下走。第一次连接会问 `Are you sure you want to continue connecting`，输 `yes` 把主机指纹记进 `known_hosts`。

### 5. 处理 Ubuntu 24.04 的配置覆盖

Ubuntu 的云镜像里，`/etc/ssh/sshd_config.d/` 下的文件会**覆盖**主配置，最常见的是 cloud-init 生成的 `50-cloud-init.conf` 里写着 `PasswordAuthentication yes`。只改主配置等于没改。

```bash
# 找出所有设置过 PasswordAuthentication 的地方
sudo grep -rE "PasswordAuthentication" /etc/ssh/sshd_config /etc/ssh/sshd_config.d/

# 关掉 cloud-init 那份的密码登录
sudo sed -i 's/^PasswordAuthentication yes/PasswordAuthentication no/' \
  /etc/ssh/sshd_config.d/50-cloud-init.conf

# 再改主配置
sudo nano /etc/ssh/sshd_config
```

主配置里确保是这三行（不是注释状态）：

```text
PasswordAuthentication no
PermitRootLogin no
PubkeyAuthentication yes
```

保存后**先检查语法再重启**：

```bash
sudo sshd -t
sudo systemctl restart ssh
```

### 6. 验证密码已经关掉

另开一个终端，强制用密码方式登录（不走公钥）：

```bash
ssh -o PreferredAuthentications=password -o PubkeyAuthentication=no ubuntu@<服务器IP>
```

预期输出：

```text
ubuntu@<IP>: Permission denied (publickey).
```

看到 `publickey` 就说明密码通道已经关了。此时再用 `ssh tencent` 确认还能进，然后才可以关掉最开始那个旧窗口。

---

## 二、修改 SSH 端口

换端口不能防住有备而来的攻击者，但能过滤掉绝大部分只扫 22 端口的自动化脚本。

### 1. 改 `sshd_config`

```bash
sudo nano /etc/ssh/sshd_config
```

把 `#Port 22` 改成（去掉 `#`）：

```text
Port 22019
```

### 2. 重启服务（24.04 的 socket 激活是坑）

Ubuntu 22.10 之后 `ssh` 默认由 **systemd socket 激活**：真正监听端口的是 `ssh.socket`，`sshd` 只是从 socket 接管已经建立好的连接。因此只 `systemctl restart ssh` 不会换端口。

Ubuntu 24.04 里有一个 systemd generator，会把 `sshd_config` 中的 `Port` 映射成 socket 的 `ListenStream`，但它只在 **`daemon-reload`** 时重新生成：

```bash
sudo systemctl daemon-reload
sudo systemctl restart ssh.socket
sudo systemctl restart ssh
```

> 如果换了端口却还是只监听 22，说明 generator 没生效，直接给 socket 写一份 drop-in：
>
> ```bash
> sudo systemctl edit ssh.socket
> ```
>
> ```ini
> [Socket]
> ListenStream=
> ListenStream=22019
> ```
>
> ```bash
> sudo systemctl daemon-reload
> sudo systemctl restart ssh.socket
> ```

### 3. 验证监听

```bash
# 看端口有没有起来
sudo ss -tulpn | grep 22019

# 看 socket 实际监听地址（比 ss 更直观）
systemctl show ssh.socket -p Listen
```

`ss` 里有 `LISTEN`、`systemctl show` 里出现 `ListenStream=0.0.0.0:22019`（或 `[::]:22019`）就算成功。

### 4. 放行新端口

- **云端**：腾讯云轻量控制台 → 实例 → 防火墙，添加 `TCP:22019`，允许来源先写 `0.0.0.0/0`（下一步再收紧），并删除原来的 `TCP:22` 规则。
- **系统内**：如果开了 UFW，`sudo ufw allow 22019/tcp`，再 `sudo ufw delete allow 22/tcp`。

### 5. 测试新端口

```bash
ssh -p 22019 ubuntu@<服务器IP>
```

能连上之后，再回控制台把 22019 的来源从 `0.0.0.0/0` 收紧——这一步交给下面的 `lhfw` 自动做。

---

## 三、动态 IP 白名单（lhfw）

家庭宽带重新拨号、换 Wi-Fi、去外地，公网出口 IP 都会变。`lhfw` 会探测当前公网 IP，然后只更新**你声明管理的那几条规则**（增量 diff，不会动其他规则）。

> 下面的命令以 **lighthouse-fw 0.3.0** 为准（2026-12，Windows）。旧版教程里的 `lhfw init`、`lhfw credential set`、`lhfw server set` 在当前版本已不存在，先执行 `lhfw --help` 看当前命令。

### 1. 准备腾讯云 CAM 权限

登录腾讯云控制台 → **访问管理 CAM** → 用户 → 新建子用户：

- 访问方式勾选 **编程访问**，不要勾选控制台登录；
- 权限策略选 **自定义策略**，策略名如 `OnlyLighthouseFirewall`，内容：

```json
{
  "version": "2.0",
  "statement": [
    {
      "effect": "allow",
      "action": [
        "lighthouse:DescribeInstances",
        "lighthouse:DescribeFirewallRules",
        "lighthouse:CreateFirewallRules",
        "lighthouse:DeleteFirewallRules"
      ],
      "resource": ["*"]
    }
  ]
}
```

把策略关联到子用户，然后创建 API 密钥，记下 `SecretId` / `SecretKey`。

> 这套权限只够读写轻量服务器防火墙，拿不到 CVM、对象存储等其他资源。密钥**只填进工具**，不要写进任何入库的配置文件。

### 2. 安装 lhfw（Windows，uv）

```cmd
pip install uv -i https://pypi.tuna.tsinghua.edu.cn/simple
uv tool install lighthouse-fw
lhfw version
```

`uv tool install` 会把可执行文件放到 `%USERPROFILE%\.local\bin`（用 `uv tool dir --bin` 可以确认）。如果安装成功但 `lhfw` 仍提示“不是内部或外部命令”，通常是这个目录不在 PATH：

```cmd
uv tool update-shell
```

然后**关闭当前终端、重新打开**。临时验证可以：

```cmd
set PATH=%PATH%;%USERPROFILE%\.local\bin
lhfw doctor
```

PowerShell 临时加：

```powershell
$env:PATH += ";$env:USERPROFILE\.local\bin"
lhfw doctor
```

`uv tool list` 应能看到 `lighthouse-fw`，以及它提供的 `lhfw` / `lighthouse-fw` 两个可执行文件。

> `pip install uv` 时可能看到 `WARNING: Error parsing dependencies of torchsde ...`。那是环境里另一个包 `torchsde` 的依赖声明不规范（`numpy (>=1.19.*)`），和 `uv` / `lhfw` 无关，可以忽略。

> 不想安装成命令，也可以用 `uvx lighthouse-fw ...` 临时运行；但计划任务里建议用安装后的 `lhfw.exe` 完整路径。

`lhfw doctor` 用于检查 Python 版本、配置文件、密钥存储后端（Windows 上是系统凭据管理器）和账号；没有配置账号时 `accounts` 显示 `skip` 是正常的，不是报错。

### 3. 添加账号与录入凭据

```cmd
lhfw account add --name my-tencent
```

`account` 是命令组，只执行 `lhfw account` 会报 `Missing command`，必须带 `add`。

按提示输入：

- 账号名（`--name` 指定后可跳过）；
- `SecretId` / `SecretKey`（输入不可见）；
- 扫描全部地域后，勾选要导入的轻量实例；
- 勾选要托管的 SSH 类规则；
- 最后询问「现在更新防火墙白名单？」。**第一次建议选否**，先执行 `lhfw run` 看清预览，再决定是否 `--apply`。

密钥默认存进系统钥匙串（Windows 凭据管理器），配置文件里只有账号名和元信息，不保存 SecretKey。已有账号要更新密钥/覆盖时，同样执行这个命令，在提示覆盖时确认即可。

`lhfw config show` 检查：

- 账号密钥显示 `已保存` 才能调 API；
- 显示 `缺失` 说明密钥没录入成功，重新执行 `lhfw account add --name <账号名>`；
- 同时会列出服务器、地域、启用状态和托管规则数量。

### 4. 导入服务器与规则

`account add` 已经自动导入服务器和识别到的 SSH 类规则；以后云端新增实例/规则时：

```cmd
lhfw sync --account my-tencent --all
```

只有一个账号时 `--account` 可以省略。`--all` 表示不用交互勾选，导入全部尚未导入的实例和 SSH 类规则。

自定义端口（本文用 22019）不一定能自动识别。0.3.0 没有 `lhfw server set` / `rule-add` 这类子命令，先看 `lhfw config show` 或直接看配置文件，没有对应规则就手工补：

```toml
[[servers]]
name = "august"
instance_id = "lhins-xxxxxx"
credential = "my-tencent"
enabled = true
region = "ap-shanghai"

  [[servers.managed_rules]]
  protocol = "TCP"
  port = "22019"
  cidr = "AUTO"
  description = "SSH dynamic whitelist"
  action = "ACCEPT"
  replace_existing_same_port = true
```

`cidr = "AUTO"` 会在运行时替换成当前公网 IP 的 `/32`。`managed_rules` 里没有的端口/规则，工具不会动。

### 5. 预览、应用与 IP 校验

```cmd
:: 预览，只打印 diff，不写入云端
lhfw run

:: 只看某一台服务器 / 某个账号
lhfw run --server lhins-xxxxxx
lhfw run --account my-tencent

:: 确认无误后真正写入
lhfw run --apply
```

预览会先打印：

```text
当前公网 IPv4: <公网IP>
```

**执行 `--apply` 前先确认这个 IP 就是 SSH 使用的出口 IP。** 再看 diff：

```text
- TCP:22019 ACCEPT <旧IP>/32 SSH dynamic whitelist
+ TCP:22019 ACCEPT <新IP>/32 SSH dynamic whitelist
```

`run` 默认只是预览，带 `--apply` 才调用腾讯云 API；`--apply` 仍会让你确认，`--yes` 可跳过确认（只建议在自动化中使用）。还支持 `--tag` 过滤、`--sleep` 控制串行间隔；出口 IP 不唯一或 IP 查询源不准时，用 `--ip <公网IP>` 显式指定。

### 6. 日常使用与自动化

换网络后本地执行：

```cmd
lhfw run --apply
```

每 10 分钟自动同步的计划任务（`--yes` 跳过确认，建议先手动验证过一次再启用）：

```cmd
schtasks /create /tn "lhfw-sync" /sc minute /mo 10 ^
  /tr "lhfw run --apply --yes"
```

计划任务可能拿不到用户 PATH，把 `lhfw` 换成完整路径更稳：

```text
C:\Users\<你>\.local\bin\lhfw.exe run --apply --yes
```

如果机器开着系统代理、或者 IP 查询源不准，见下面两节；自动化里用 `--ip` 或显式设置 `NO_PROXY` 更可靠。

### 7. IP 查询源（`defaults.ip_sources`）

`lhfw` 通过 `ip_sources` 查当前公网 IPv4。默认源在部分网络下会失败：

- `https://myip.ipip.net/s` 可能只返回 IPv6，工具提取不到 IPv4；
- `http://whois.pconline.com.cn/ipJson.jsp` 可能返回 `403 Forbidden`。

报错类似：

```text
RuntimeError: 未能从任何查询源组获取到公网 IPv4。各组错误：
...
403 Client Error: Forbidden
```

`lhfw config show` 会打印配置文件路径，Windows 一般是：

```text
C:\Users\<你>\AppData\Local\lighthouse-fw\lighthouse-fw\config.toml
```

> 路径里有两层 `lighthouse-fw`，不同版本/系统可能不同，以 `lhfw config show` 为准。

改之前先备份：

```powershell
$cfg = "$env:LOCALAPPDATA\lighthouse-fw\lighthouse-fw\config.toml"
Copy-Item $cfg "$cfg.bak-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
```

把 `[defaults]` 的 `ip_sources` 换成 IPv4 查询源，例如（2026-12 实测可用）：

```toml
[defaults]
ip_sources = [
    [
        "https://ip.3322.net",
        "https://ipv4.icanhazip.com",
        "https://api-ipv4.ip.sb/ip",
        "https://checkip.amazonaws.com",
        "https://ipv4.ident.me",
        "https://ipinfo.io/ip",
    ],
]
request_timeout_seconds = 3.0
history_limit = 20
```

结构说明：

- 外层数组是「查询源组」，组内按顺序尝试，拿到第一个合法 IPv4 就停止；
- 通常一个组就够，得到一个当前出口 IP；
- 写多个组会得到多个 IP，`AUTO` 规则会为每个 IP 各生成一条 `/32`；多出口场景要确认这些 IP 都是你需要的；
- 优先使用 `ipv4.*` 这种明确只返回 IPv4 的地址，避免只拿到 IPv6；
- 改完用 `lhfw run` 预览确认「当前公网 IPv4」，不需要重启服务。

### 8. 系统代理：查到的 IP 可能不是 SSH 的 IP

Windows 的系统代理（WinINET）会被 Python 的 `requests` 读取，而 `lhfw` 正是用 `requests` 查 IP。开着代理时可能出现：

- `curl https://ip.3322.net` 返回直连出口 IP；
- `lhfw run` 却打印代理出口 IP。

SSH 一般不走 HTTP 系统代理。如果你要白名单的是 SSH 直连 IP，把代理出口 IP 加进去并不能放行 SSH，还可能把自己锁在外面。

处理方式：

```cmd
:: 只让当前终端会话的 requests 不走代理
set NO_PROXY=*
lhfw run
```

```powershell
$env:NO_PROXY = '*'
lhfw run
```

或直接指定 IP：

```cmd
lhfw run --ip <SSH 的实际公网出口 IP>
lhfw run --ip <SSH 的实际公网出口 IP> --apply
```

也可以临时关闭系统代理。注意不要把 `NO_PROXY=*` 写进系统环境变量，否则其他依赖代理的工具也会全部直连；如果腾讯云 API 必须走代理才能访问，就不要用 `NO_PROXY=*`（它会让 API 请求也直连），改用 `--ip` 手动指定出口 IP。

判断方法：先 `curl https://ip.3322.net` 看直连出口，再 `lhfw run` 看「当前公网 IPv4」，两者一致且确实是 SSH 出口时再 `--apply`。如果 SSH 本身走代理/VPN，就以那条路径的出口 IP 为准。

---

## 四、验收清单

| 检查项 | 命令 / 位置 | 期望结果 |
| --- | --- | --- |
| 密钥对已绑定 | 控制台 → **SSH 密钥** → 实例列表 | 实例出现在该密钥下 |
| 私钥权限已收紧 | `icacls %USERPROFILE%\.ssh\*.pem` | 只有当前用户一条有效权限 |
| 密码登录已关闭 | `ssh -o PreferredAuthentications=password -o PubkeyAuthentication=no ubuntu@<IP>` | `Permission denied (publickey).` |
| root 不能直接登录 | `ssh root@<IP>` | 被拒绝（或提示用普通用户） |
| 新端口在监听 | `sudo ss -tulpn \| grep 22019`、`systemctl show ssh.socket -p Listen` | `LISTEN` / `ListenStream=…:22019` |
| 云端防火墙 | 轻量控制台 → 防火墙 | 只有 `TCP:22019`，来源是你的 IP `/32` |
| IP 变了能自动恢复 | 换网络后执行 `lhfw run --apply` | diff 显示删除旧 IP、新增新 IP |
| lhfw 识别的 IP 正确 | `lhfw run` 的「当前公网 IPv4」对比 `curl https://ip.3322.net` | 两者一致，且是 SSH 的实际出口 IP |
| 审计留有记录 | `sudo ausearch -k ssh_config`（配置了 [audit 规则](/ops/security/audit.html) 时） | 能看到本次改动 |

## 五、常见问题

**Q：私钥当时没存，现在下载不到了。**
腾讯云不保存私钥，控制台也没有二次下载入口。去 **SSH 密钥** 重新创建一把、下载 `.pem`，再「绑定实例」——在线绑定要求自动化助手在跑，否则走离线绑定（会关机再开机）。绑新的不影响旧的，确认新钥匙能进之后再解绑旧的那把。

**Q：`ssh` 报 `UNPROTECTED PRIVATE KEY FILE` / `bad permissions`。**
Windows 上私钥的 ACL 没收紧，按第一节第 2 小节用 `icacls` 去掉继承，只留当前用户。

**Q：私钥能放 Git 仓库或网盘同步吗？**
不能。私钥等价于服务器密码，且没有二次下载；跟着仓库或网盘泄露一次，就等于长期给别人留了门。多台设备各自绑定各自下载的密钥对，不要共用同一个私钥。

**Q：改完端口，`ss` 里还是只有 22。**
`sshd_config` 的 `Port` 没有进入 socket。先 `sudo systemctl daemon-reload && sudo systemctl restart ssh.socket`；仍然不行就用第二节里的 `systemctl edit ssh.socket` drop-in。用 `systemctl show ssh.socket -p Listen` 确认最终监听地址。

**Q：防火墙收紧后，人在外面连不上。**
用腾讯云控制台的 **VNC 登录**（或云助手）进系统，执行 `lhfw run --apply` 把 IP 刷新成当前的，或者临时在控制台加一条你所在网络的 IP 规则。别把自己锁在门外。

**Q：`lhfw run` 提示没有可更新规则。**
说明 `managed_rules` 里的端口/协议和云上现有规则对不上，或者 `cidr` 没写 `AUTO`。用 `lhfw config show` 看托管规则，或直接打开 `config.toml` 对照 `managed_rules`；0.3.0 没有 `lhfw server rule-list` 这类旧命令，不要照旧教程敲。

**Q：安装完提示成功，但 `lhfw` 不是内部或外部命令。**
`uv tool install` 的可执行目录 `%USERPROFILE%\.local\bin` 不在 PATH。执行 `uv tool update-shell`，然后重新打开终端；临时验证用 `set PATH=%PATH%;%USERPROFILE%\.local\bin`。

**Q：`lhfw account` 报 `Missing command`。**
`account` 是命令组，要写 `lhfw account add`；只敲 `lhfw account` 只会显示帮助或报错。

**Q：`未能从任何查询源组获取到公网 IPv4`。**
默认 `ip_sources` 里的 `myip.ipip.net/s` 可能只返回 IPv6，`whois.pconline.com.cn` 可能返回 403。按第三节第 7 小节换成 IPv4 查询源：先备份配置，改完用 `lhfw run` 预览验证。

**Q：`lhfw run` 显示的 IP 和 `curl` 查到的不一样。**
多半是 Windows 系统代理被 Python `requests` 读取了；SSH 通常不走 HTTP 代理。先确认 SSH 的出口 IP，再用 `set NO_PROXY=*` 或 `lhfw run --ip <公网IP>`，不要看着错误的 IP 直接 `--apply`。

**Q：`lhfw config show` 里账号密钥显示“缺失”。**
密钥没存进系统凭据管理器（比如录入流程中断），重新执行 `lhfw account add --name <账号名>` 补齐；否则该账号下的服务器无法更新。

**Q：旧教程里的 `lhfw init` / `lhfw credential` / `lhfw server` 命令报错。**
当前 0.3.0 的命令集是 `version`、`sync`、`doctor`、`run`、`account`、`config`。账号用 `account add`，服务器和规则由 `account add` / `sync` 导入，自定义规则改配置里的 `managed_rules`；以 `lhfw --help` 为准。

**Q：要不要把 `22` 的规则彻底删掉？**
确认新端口能连、且白名单已经生效之后再删。删之前保留控制台 VNC 通道，这是唯一的退路。

## 六、回滚

出现问题时，按相反顺序退回去：

```bash
# 1. 恢复密码登录（确认密钥仍然可用）
sudo sed -i 's/^PasswordAuthentication no/PasswordAuthentication yes/' \
  /etc/ssh/sshd_config /etc/ssh/sshd_config.d/50-cloud-init.conf

# 2. 端口改回 22（或删掉 ssh.socket 的 drop-in）
sudo systemctl edit ssh.socket   # 清空里面的 ListenStream
sudo systemctl daemon-reload
sudo systemctl restart ssh.socket ssh
```

云端再把 `TCP:22` 规则加回来、删掉 22019 即可。

**解绑密钥前先确认密码能登**：解绑立即生效，那一刻就只剩密码这一条路。反过来，连密钥登录都进不去时（比如 `authorized_keys` 被改坏），仍可用控制台 **VNC 登录** 修配置。

## 参考

- [腾讯云 SSH 密钥（密钥对通用说明）](https://cloud.tencent.com/document/product/213/6092)
- [腾讯云轻量应用服务器 管理密钥](https://cloud.tencent.com/document/product/1207/44573)
- [lighthouse-fw 仓库](https://github.com/star-plan/tencent-lighthouse-fw)
- [Ubuntu 22.10+ 的 sshd socket 激活说明](https://discourse.ubuntu.com/t/sshd-now-uses-socket-based-activation-ubuntu-22-10-and-later/30189)
- 同站：[audit 审计日志](/ops/security/audit.html)、[firewalld](/ops/linux/firewalld.html)
