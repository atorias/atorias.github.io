# 服务器安全加固与动态 IP 白名单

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

- 图形界面：右键 `.pem` → 属性 → 安全 → 高级 → **禁用继承**，然后只保留你自己的条目（[vscode 那页](/foundation/vscode.html)有一句话版说明）。
- 命令行（PowerShell）：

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

### 2. 安装 lhfw（Windows）

```cmd
pip install uv -i https://pypi.tuna.tsinghua.edu.cn/simple
uv tool install lighthouse-fw
```

不想装成命令的话，也可以每次直接 `uvx lighthouse-fw` 运行。装完确认：

```cmd
lhfw doctor
```

`doctor` 会检查本地环境、密钥存储后端，以及凭据能否正常调通腾讯云 API。

### 3. 初始化与录入凭据

```cmd
:: 生成配置文件和状态目录
lhfw init

:: 录入凭据元信息（地域按你的实例所在区域填）
lhfw credential set my-tencent --region ap-shanghai

:: 交互式输入 SecretId / SecretKey（输入时不可见）
lhfw credential set-secret my-tencent
```

密钥默认存进系统钥匙串（Windows 凭据管理器），配置文里只有凭据名，没有明文密钥。

### 4. 录入服务器与规则

```cmd
:: 录入实例
lhfw server set august ^
  --instance-id lhins-xxxxxxxx ^
  --credential my-tencent ^
  --enabled

:: 给自定义端口加白名单规则：cidr=AUTO 会在运行时替换成 "当前公网IP/32"
lhfw server rule-add august ^
  --protocol TCP ^
  --port 22019 ^
  --cidr AUTO ^
  --description "SSH dynamic whitelist"
```

TUI 界面的"新服务器向导"只自动识别 22 端口，所以自定义端口一定要用 `rule-add` 或手工改配置补上。

### 5. 预览、应用

```cmd
:: 只预览，打印 diff（红删绿增），不写入
lhfw run

:: 确认无误后真正写入云端
lhfw run --apply
```

`run --apply` 会展示变更并等你确认，输入 `y` 才会调用 API。之后去轻量控制台看防火墙：22019 端口的来源应该已经变成 `你的IP/32`，而不是 `0.0.0.0/0`。

### 6. 日常使用与自动化

换了网络之后，本地执行一次即可：

```cmd
lhfw run --apply
```

想彻底不用手动跑，可以配一个 Windows 计划任务，每 10 分钟同步一次（`--yes` 跳过确认，仅建议在自动化里用）：

```cmd
schtasks /create /tn "lhfw-sync" /sc minute /mo 10 ^
  /tr "lhfw run --apply --yes"
```

### 7. 兜底：手工编辑配置

CLI 不顺手时，也可以直接改 TOML。位置由 `platformdirs` 决定，Windows 一般在 `%LOCALAPPDATA%\lighthouse-fw\config.toml`；不确定就先看当前内容：

```cmd
lhfw config show
```

结构大致如下（`[credentials.*]` 里只有元信息，密钥在钥匙串）：

```toml
[defaults]
ip_sources = [
    ["https://myip.ipip.net/s", "http://whois.pconline.com.cn/ipJson.jsp"],
]
request_timeout_seconds = 3.0
history_limit = 20

[credentials.my-tencent]

[[servers]]
name = "august"
instance_id = "lhins-xxxxxxxx"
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

改完仍然用 `lhfw run` 预览、`lhfw run --apply` 应用。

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
| 审计留有记录 | `sudo ausearch -k ssh_config`（配置了 [audit 规则](/server/security/audit.html) 时） | 能看到本次改动 |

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
说明 `managed_rules` 里的端口/协议和云上现有规则对不上，或者 `cidr` 没写 `AUTO`。用 `lhfw server rule-list august` 对照一下实际规则。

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
- 同站：[audit 审计日志](/server/security/audit.html)、[firewalld](/server/linux/firewalld.html)
