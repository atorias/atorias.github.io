# Linux 权限系统：用户、组、文件权限与实战

权限系统只回答三个问题：**谁**（进程以哪个用户、哪些组在跑）对**什么**（文件、目录、端口、进程）能做**什么**（读 r / 写 w / 执行或进入 x）。规则本身不复杂，麻烦的是把「普通用户 + sudo + nginx/www 目录 + mysql 服务账号 + 部署」拼在一起时，出问题不知道看哪一层。

本文先建立模型，再把日常用户、nginx、MySQL 三个场景拆开实战，最后给排错方法、Docker 测试环境和动手实验。

> 环境：Ubuntu 24.04 / Debian 为主，RHEL 系差异单独标注。
> 示例里 `ubuntu` 是你的登录用户、`deploy` 是部署账号、`alice`/`bob` 是普通用户，`<app>`、`<你的密码>`、`<服务器IP>`、`<你的域名>` 按实际替换。
> 带 `sudo` 的命令在 root shell 里可省略 `sudo`。

## 0. 先记住三句话

1. **权限 = 三组 rwx**：属主（owner）、属组（group）、其他人（other）。进程的 uid 撞上属主就看第一组，否则撞上属组（主组或任一附加组）看第二组，否则看第三组；三组不叠加。
2. **目录的 `x` 是命门**：路径上任何一级目录没有 `x`，后面的权限再大也进不去。很多“明明文件是 644，nginx 还是 403”都是某一级目录缺 `x`。
3. **改完用“那个进程的身份”复测**：`sudo -u www-data test -r /path && echo ok`，别靠猜；也永远不要用 `chmod -R 777` 解决问题。

## 1. 模型：内核怎么判断一次访问

### 1.1 进程的“身份证”

每个进程都带着一组凭证：

| 项 | 说明 |
| --- | --- |
| 真实用户/组（real uid/gid） | 谁启动的 |
| 有效用户/组（effective uid/gid） | 内核**实际**拿来做权限检查的身份；setuid 程序就是改了它 |
| 附加组（supplementary groups） | 用户所在的所有组（`id` 里 `groups=` 后面的那一串） |

```bash
id                                  # 当前 shell 的身份：uid=1000(ubuntu) gid=1000(ubuntu) groups=1000(ubuntu),27(sudo),33(www-data)
id www-data                         # 查看某个用户的主组/附加组
ps -o pid,user,group,args -C nginx  # 进程实际以谁在跑
grep -E '^(Uid|Gid|Groups)' /proc/<pid>/status   # 四个数字分别是 real / effective / saved / fs
```

> `sudo -u www-data id` 跑出来的就是 www-data 的真实身份；`sudo` 自己临时是 root（通过 sudoers 授权），执行完就回到你自己。

### 1.2 一次访问的检查顺序

以进程 `www-data` 访问 `/var/www/site/index.html` 为例：

```text
/            root:root      755   → other 有 x ✓
/var         root:root      755   → other 有 x ✓
/var/www     root:root      755   → other 有 x ✓
/var/www/site deploy:nginx  2755  → other 有 x ✓（组里有 www-data 也行）
/var/www/site/index.html deploy:nginx 644 → other 有 r ✓
→ 允许读取
```

- **路径逐级检查**：访问文件前，路径上每个目录都得有 `x`；
- **属主优先**：进程 euid 等于文件属主 → 只看 owner 位，group/other 位完全不看；
- 否则，进程任一 gid 等于文件属组 → 看 group 位；否则看 other 位；
- **ACL 另算**（见 3.5）： ACL 的属主/组/other 条目 + `mask` 会替代传统 group 位的判断；
- **root 例外**：root 基本绕过 DAC 的 r/w/x 检查（靠 `CAP_DAC_OVERRIDE`、`CAP_DAC_READ_SEARCH` 等），但仍会被 SELinux/AppArmor、只读挂载、`noexec`、NFS root_squash 等拦住。

### 1.3 两条定位命令

```bash
ls -ld /var/www/site /var/www/site/index.html   # 看每一级的属主/属组/权限
stat -c '%A %a %U:%G %n' /var/www/site/index.html   # 只要 权限、数字、属主、路径
namei -l /var/www/site/index.html               # 一次列出路径上每一级的权限
```

`namei -l` 输出示例（最后一行出问题就会直接看出来）：

```text
f: /var/www/site/index.html
 drwxr-xr-x root   root     /
 drwxr-xr-x root   root     var
 drwxr-xr-x root   root     www
 drwxr-sr-x deploy nginx    site
 -rw-r--r-- deploy nginx    index.html
```

## 2. 用户与组

### 2.1 `/etc/passwd`：一行就是一个用户

```text
ubuntu:x:1000:1000:Ubuntu:/home/ubuntu:/bin/bash
│      │ │    │    │      │            └ 登录 shell
│      │ │    │    │      └ 家目录
│      │ │    │    └ 备注（GECOS，可空）
│      │ │    └ 主组 GID
│      │ └ 主组在 /etc/group 里的名字对应的 GID
│      └ 密码占位符：x 表示密码在 /etc/shadow；! / * 表示已锁定/无密码
└ 用户名
```

- 普通用户 UID 一般从 1000 开始；系统账号（`www-data`、`mysql`、`nginx` 等）在 1000 以下，shell 通常是 `nologin`，不能登录也不需要密码；
- `/etc/shadow` 存密码哈希和有效期，权限是 `root:shadow 640`，普通用户读不了；
- 修改用户信息用 `vipw` / `vigr`，不要直接 `vim /etc/passwd`（写坏了可能进不去系统）。

### 2.2 `/etc/group`：组与附加成员

```text
sudo:x:27:ubuntu
www-data:x:33:alice,bob
```

- 第三列是 GID，第四列是**附加成员**（主组为该组的用户不一定出现在这里）；
- 每个用户**有且只有一个主组**（`/etc/passwd` 的第 4 列），新建文件默认属组就是它；
- 附加组用来“额外给权限”：`sudo`、`docker`、`www-data`、`nginx` 都是这个用法。

```bash
getent passwd | awk -F: '$3>=1000 && $3<60000 {print $1, $3, $6, $7}'   # 列出普通用户
getent group sudo                    # 看 sudo 组里都有谁（RHEL 系是 wheel）
groups ubuntu                        # 某用户的组
```

### 2.3 建用户 / 改用户的常用命令

```bash
# 新建日常用户（Debian/Ubuntu 的 adduser 更省事）
sudo adduser alice                          # 交互式设密码；RHEL 系：sudo useradd -m -s /bin/bash alice && sudo passwd alice
sudo usermod -aG sudo alice                 # 加入 sudo 组（RHEL 系用 wheel）
sudo usermod -aG www-data alice             # 加入附加组
sudo passwd -l alice                        # 锁定密码（禁止密码登录）；passwd -u 解锁
sudo userdel -r alice                       # 删除用户和家目录（谨慎！）

# 组
sudo groupadd deploy
sudo gpasswd -a alice deploy                # 或 usermod -aG deploy alice
sudo gpasswd -d alice deploy
sudo gpasswd -M alice,bob deploy          # 直接设定成员列表（会覆盖）

# 服务账号：不能登录、没有家目录
sudo useradd --system --no-create-home --shell /usr/sbin/nologin myapp
# 或 Debian 风格：sudo adduser --system --no-create-home --shell /usr/sbin/nologin myapp
```

**必须知道的四个坑：**

1. `usermod -G` 会**覆盖**附加组！加组永远用 `-aG`；
2. 改组只影响**之后启动**的进程：已登录的 shell 要重新登录（或 `newgrp <组>` 开一个子 shell），服务要 `systemctl restart` 才会带上新组；
3. 不要给服务账号设密码/允许登录；`nologin` 的 shell 不能 `su - myapp`，但 `sudo -u myapp <命令>` 可以；
4. 不要手工改 `/etc/sudoers`、`/etc/passwd` 的文本——用 `visudo`、`vipw`（或 `usermod`/`useradd` 命令）。

### 2.4 主组、附加组与“生效”

```bash
id                                      # 看自己当前生效的组
newgrp deploy                           # 在当前终端把主组临时切到 deploy（开子 shell）
sg deploy -c 'id'                       # 以 deploy 为主组执行一条命令
sudo -u alice -i                        # 以 alice 身份开登录 shell（环境全新）
```

- 判断权限用的是 `id` 输出里的 `groups=`（主组 + 附加组）；
- 组是“进程启动时的快照”，改组后靠重新登录 / 重启服务刷新；
- **文件属主**不会因为加组而变；新建文件的属主永远是运行它的用户，属组默认是它的主组（除非目录有 setgid 或 umask/ACL 改变）。

## 3. 文件与目录权限

### 3.1 `ls -l` 怎么看

```text
-rw-r--r--  1 ubuntu nginx  1234 Jan  1 12:00 index.html
│└┬┘└┬┘└┬┘  │  │       │     │
│ │  │  │   │  │       │     └ 大小（字节）
│ │  │  │   │  │       └ 属组
│ │  │  │   │  └ 属主
│ │  │  │   └ 硬链接数
│ │  │  └ 其他人（other）的 rwx
│ │  └ 属组（group）的 rwx
│ └ 属主（owner）的 rwx
└ 类型：- 普通文件，d 目录，l 符号链接，s socket，p 管道，c/b 设备
```

特殊位显示为 `s`/`S`、`t`/`T`（见 3.4）；有 ACL 时末尾会多一个 `+`。

### 3.2 rwx 对文件和对目录完全不同（最关键的一张表）

| 位 | 对**文件** | 对**目录** |
| --- | --- | --- |
| `r` | 读取内容（`cat`、`less`、程序读文件） | **列出目录项**（`ls` 能看到名字） |
| `w` | 修改内容（覆盖写、追加、截断） | 在目录里**新建、删除、重命名**条目（改名/删除**不看文件自己的权限**） |
| `x` | 作为程序执行（`./script`）；还要求挂载点不是 `noexec` | **进入 / 穿过**目录（`cd`、访问其下任何路径都要） |

只有 `r` 没有 `x` 的目录：能 `ls` 看到文件名，但 `ls -l` 全是 `?`、不能 `cd`、不能读里面的文件。

### 3.3 数字法、符号法与 chmod / chown / chgrp

```text
r = 4，w = 2，x = 1       三组相加：owner group other
755 = rwx r-x r-x         644 = rw- r-- r--
750 = rwx r-x ---         640 = rw- r-- ---
700 = rwx --- ---         600 = rw- --- ---
775 = rwx rwx r-x         2775 = rwxrwsr-x（带 setgid）
```

```bash
chmod 640 /etc/nginx/nginx.conf          # 数字法
chmod u+x deploy.sh                      # 属主 +x
chmod g-w,o= file                        # 属组去掉 w，其他人清空
chmod -R u=rwX,go=rX /var/www/site       # 递归：目录 755、文件 644（大写 X 只给目录/可执行文件加 x）
chown ubuntu:nginx /var/www/site/index.html   # 同时改属主、属组
chown ubuntu file                        # 只改属主（属组不变）
chgrp nginx file                         # 只改属组
chown -R ubuntu:nginx /var/www/site      # 递归改属主+属组（别对系统目录随手用！）
```

谁能改权限：

| 操作 | 谁可以做 |
| --- | --- |
| `chmod` | 文件属主（或 root） |
| `chown` 改属主 | **只有 root**（普通用户不能把文件“送”给别人） |
| `chgrp` / `chown :组` 改属组 | root，或文件属主且目标组是**自己属于的组** |
| 修改别人的文件内容 | 看文件 `w`（或 root）；**删除/改名看目录 `w`** |

### 3.4 默认权限与 umask

新建文件不会自带 777/666 全开，内核按 **umask** 抹掉一部分：

- 新建文件默认基点 `666`（没有 x）；新建目录默认基点 `777`；
- 实际权限 = 基点 `& ~umask`（按位与非）。

| umask | 新建文件 | 新建目录 | 适用 |
| --- | --- | --- | --- |
| `022` | `644` | `755` | 默认，最常见（其他用户可读） |
| `027` | `640` | `750` | 多用户机/更收敛 |
| `002` | `664` | `775` | 团队共享目录（组可写） |
| `077` | `600` | `700` | 私有 |

```bash
umask                          # 查看当前值
umask 027                      # 只影响当前 shell 及其子进程
```

- 持久化：`~/.bashrc` / `~/.profile`（用户级）、`/etc/profile`、`/etc/login.defs`（系统级）；
- **服务的 umask 不是你的 shell 的**：systemd unit 里用 `UMask=0027`，或 `systemctl edit <服务>`；
- 进程以 root 跑（cron、systemd 默认、`sudo sh -c`）创建的文件属主是 root，经常导致后面的应用写不了、nginx 读不了——要么改用正确用户跑，要么事后 `chown`。

### 3.5 特殊位：setuid、setgid、sticky

| 位 | 数字 | 作用 | 典型 |
| --- | --- | --- | --- |
| setuid | 4000 | 执行时 euid = **文件属主**（不是执行者） | `/usr/bin/passwd`（root:root 4755，改 `/etc/shadow`） |
| setgid（文件） | 2000 | 执行时 egid = 文件属组 | 很少用 |
| setgid（目录） | 2000 | 在此目录**新建**的文件/子目录自动继承该目录的**属组**；子目录也带 setgid | `/var/www/site` 的 `2775`；共享目录 |
| sticky | 1000 | 目录里的文件**只有属主**（或 root/目录属主）能删/改名，别人即使有目录 `w` 也只能动自己的 | `/tmp`（`1777`） |

```bash
chmod 4755 /usr/bin/passwd          # setuid
chmod g+s /srv/shared               # 目录 setgid
chmod +t /srv/dropbox               # sticky
chmod 1777 /srv/dropbox             # 或一次写数字
ls -l /usr/bin/passwd               # -rwsr-xr-x：s 表示“执行位 + setuid”
```

- `ls -l` 里的 `s`/`t` 小写表示对应位置**有 x**，大写 `S`/`T` 表示**没有 x**（setgid 设了但组没执行权限，等于没生效）；
- **SUID 脚本通常无效**：Linux 会忽略脚本上的 setuid（内核把 `#!/bin/sh` 当解释器执行）；所以别指望给 `.sh` 加 SUID 提权，要用 `sudo` 或写 C 程序；
- setuid 是提权面：本机所有 SUID 程序都应审计一遍（见第 11 节）；能用「组 + ACL + sudo」解决的，不要自造 SUID。

### 3.6 ACL：不动属主/属组，额外补权限

```bash
sudo apt-get install -y acl           # setfacl/getfacl 在 acl 包里（Debian/Ubuntu 默认没装）
getfacl /var/www/site                 # 看 ACL
setfacl -m u:nginx:rx /srv/app        # 给用户 nginx 加读+进入
setfacl -m g:deploy:rw /srv/shared/report.txt   # 给组 deploy 加读写
setfacl -R -m u:www-data:rX /srv/app  # 递归：目录 r-x、已有 x 的文件 r-x、普通文件只读（X 的妙用）
setfacl -d -m g:www-data:rwX /srv/uploads    # 默认 ACL：以后新建的文件/目录自动带这个权限
setfacl -x u:nginx /srv/app           # 删掉某条
setfacl -b file                       # 清空 ACL
```

- `ls -l` 里权限末尾的 `+` 表示有 ACL；`getfacl` 输出里的 `mask` 决定 ACL 能给的最大权限（`setfacl` 一般会自动调 mask，`chmod g=...` 反而会改 mask，注意 `getfacl` 的 `effective:`）；
- ACL 是文件属性，**不需要重新登录**，内核每次 `open()` 生效——改 `/etc/nginx` 给 `ubuntu` 写权限、给 nginx 读某个目录，用 ACL 往往比改组更省事；
- `cp` 默认不保留 ACL（`cp -p`、`rsync -a` 会）；`setfacl -R` 不会给目录设置默认 ACL，需要再 `find ... -type d -exec setfacl -d -m ... {} \;`。

### 3.7 还有这些会“绕过”或“叠加”限制

| 东西 | 一句话 |
| --- | --- |
| capabilities | root 的权限被拆成一小块一小块；`getcap -r / 2>/dev/null`、`setcap 'cap_net_bind_service=+ep' /usr/local/bin/app` 让非 root 绑 80；systemd 里用 `AmbientCapabilities=CAP_NET_BIND_SERVICE` 更稳 |
| `chattr +i` / `+a` | 不可修改 / 只追加，root 也改不了（除非 `chattr -i`）；`lsattr` 看 |
| 挂载选项 | `ro`（只读）、`noexec`（不能执行）、`nosuid`；`findmnt -no OPTIONS /var` 看 |
| SELinux（RHEL 系） | DAC 过了还有一层 MAC：`getenforce`、`ls -Z`、`restorecon -Rv /var/www`、`dmesg \| grep -i denied`、`ausearch -m avc -ts recent` |
| AppArmor（Ubuntu 默认） | 按路径限制程序能访问哪；`aa-status`、`journalctl -k \| grep -i apparmor`；nginx 的 profile 默认放行 `/var/www/**` 等，站点放到别处可能被拒 |
| NFS | `root_squash` 把远端 root 映射成 nobody，权限表现和本地不一样 |

## 4. 进程、服务与权限

### 4.1 服务以谁的身份运行，由谁决定

```bash
systemctl cat nginx | grep -E '^(User|Group|UMask|AmbientCapabilities)='   # unit 里写的
systemctl show -p User,Group,UMask nginx                                   # 最终生效值
ps -eo pid,ppid,user,group,args | grep '[n]ginx'                           # 真实进程
```

- 多数服务的 systemd unit 不写 `User=`，而是程序自己读完配置后降权（nginx、MySQL 都是这种）；
- 自己写的服务（Go 后端等）在 unit 里显式写：

```ini
[Service]
User=www-data
Group=www-data
UMask=0027
# 只监听 80/443 又不想整个服务跑 root：
AmbientCapabilities=CAP_NET_BIND_SERVICE
```

- 不要用 root 跑应用；需要特权时用 `CAP_*` 或 `sudoers` 最小授权；
- `systemd-analyze security <服务>` 能看服务的安全评分与建议。

### 4.2 以别的用户身份执行/验证

```bash
sudo -u www-data id                              # 通用，直接执行命令（不经过 shell）
sudo -u www-data test -r /var/www/site/index.html && echo "www-data 可读"
sudo -u www-data test -x /var/www/site && echo "www-data 可进入"
sudo -u www-data ls -la /var/www/site            # 走 shell 内建/外部命令均可
runuser -u www-data -- ls /var/www/site          # RHEL 系常用，语义同上
su -s /bin/sh www-data -c 'id'                   # 目标用户 shell 是 nologin 时，用 -s 指定 shell
```

> 记住：**验证权限用目标身份，修复权限用 root**。两件事别混。

### 4.3 端口：1024 以下需要 root 或 capability

- 普通用户不能绑定 1~1023 端口；nginx 的做法是 **master 用 root** 绑 80/443、读配置，再 fork 出 worker 降为 `www-data`/`nginx`；
- 所以 nginx 的 `user xxx;` 指令**只在 master 以 root 启动时生效**；如果整个 nginx 是非 root 用户启动的，`user` 指令被忽略，worker 就是启动者本人；
- 自己程序要绑 80：用 systemd `AmbientCapabilities=CAP_NET_BIND_SERVICE`，或 `setcap`（注意替换/升级二进制后 capability 会丢，`getcap` 复查）。

## 5. sudo：正确的最小提权

### 5.1 su 与 sudo 的区别

| 命令 | 要谁的密码 | 得到什么 |
| --- | --- | --- |
| `su - deploy` | 目标用户（deploy）的密码（root 执行时不需要） | 以 deploy 开登录 shell（环境全新） |
| `su -` / `su - root` | root 的密码 | root 登录 shell（**很多发行版禁止 root 用密码登录，或 root 密码为空/锁定**） |
| `sudo <cmd>` | **自己的**密码（或按 sudoers 免密） | 按 sudoers 的授权执行单个命令，日志记录 |
| `sudo -i` | 自己的密码 | root 的登录 shell（读 `/root/.bashrc` 等） |
| `sudo -s` | 自己的密码 | root shell，但环境变量偏当前用户 |
| `sudo -u www-data <cmd>` | 自己的密码（需 sudoers 允许） | 以 www-data 执行命令 |
| `sudo -l` / `sudo -l -U alice` | 自己/root | 列出被授权的命令 |

日常做法：**用普通用户登录，需要时 `sudo`**；不用 root 直接登录、不用 root 密码登录（配合 [SSH 加固](/ops/security/ssh-hardening.html)）。

### 5.2 写 sudoers

```bash
sudo visudo                     # 编辑 /etc/sudoers（带语法检查）
sudo visudo -f /etc/sudoers.d/deploy     # 推荐：放 /etc/sudoers.d/ 下单独文件
sudo visudo -c                  # 校验所有配置
sudo -l -U deploy               # 看 deploy 被授权了什么
```

Ubuntu 默认：`%sudo ALL=(ALL:ALL) ALL`（sudo 组成员可以执行任意命令）；RHEL 是 `%wheel`。

格式：`用户 主机=(可切换用户:组) 命令`。示例（写在 `/etc/sudoers.d/deploy`，文件 `root:root 440`）：

```text
# 允许 deploy 组看/重启部署的服务（重启用绝对路径）
%deploy ALL=(root) /usr/bin/systemctl status myapp.service
%deploy ALL=(root) /usr/bin/systemctl restart myapp.service
# 允许 deploy 以 www-data 身份执行指定脚本
deploy ALL=(www-data) /usr/bin/python3 /opt/app/manage.py

# 免密（只限明确列出的命令，且这些命令本身不能开 shell）
%deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart myapp.service
```

规则：

- **文件权限必须是 0440、属主 root:root**，`/etc/sudoers.d/` 里文件名**不能含 `.`、不能以 `~` 结尾**（sudo 会忽略，避免编辑器备份文件被加载）；
- 命令写**绝对路径**；只写 `/usr/bin/systemctl` 不限制参数，等于授权 `systemctl` 的任意子命令——更严的做法是给包装脚本，或至少把子命令也写全；
- **绝对不要**给普通用户 `NOPASSWD: /bin/bash`、`/usr/bin/vim`、`/usr/bin/nano`、`/usr/bin/less`、`/usr/bin/find`、`/usr/bin/awk`、`/usr/bin/python*`、`/usr/bin/tar`、`/usr/bin/zip` 之类——它们都能直接或间接执行任意命令 = root；`!command` 黑名单也绕得过去；
- 不要直接改 `/etc/sudoers` 里 Ubuntu 自带的 `%sudo` 行来“收紧”；用单独的 drop-in 或创建专用组；
- 编辑完 `visudo -c`，改坏了 `sudo` 可能整个不能用，留一个 root 会话别关。

### 5.3 sudo 常见坑

| 现象 | 原因 | 解决 |
| --- | --- | --- |
| `sudo echo x > /etc/xxx` 报 `Permission denied` | 重定向 `>` 是当前 shell（你）做的，不是 sudo 做的 | `echo x \| sudo tee /etc/xxx > /dev/null`；或 `sudo sh -c 'echo x > /etc/xxx'`；改文件用 `sudoedit /etc/xxx` |
| `sudo node ...` 找不到命令/环境变量不对 | sudo 默认 `env_reset` + `secure_path` | 用绝对路径；需要环境用 `sudo env "PATH=$PATH" ...` 或在 sudoers 配 `env_keep`（谨慎） |
| 改了组/加进 sudo 组不生效 | 已登录会话不刷新 | 重新登录；`sudo -l` 验证 |
| `sudo` 卡住/报“a password is required” | 需要密码或配置没授权 | 输入**自己的**密码；`sudo -l` 看授权；检查 drop-in 文件名/权限是否被忽略 |
| `sudo` 之后新建的文件属主是 root | 命令以 root 身份执行，文件自然归 root | 用 `sudo -u <正确用户>` 或更正归属；cron/服务同理 |

## 6. 实战一：日常用户与共享目录

### 6.1 建一个日常管理员用户

```bash
sudo adduser alice                      # 交互设密码、建家目录（/home/alice，默认 DIR_MODE，见 /etc/adduser.conf）
sudo usermod -aG sudo alice             # RHEL 系：sudo usermod -aG wheel alice
id alice                                # 确认 groups 里有 sudo
```

### 6.2 SSH 密钥与家目录权限

```bash
sudo -iu alice                          # 切到 alice
mkdir -p ~/.ssh && chmod 700 ~/.ssh
# 方式 A：把本地公钥追加进去
cat ~/.ssh/authorized_keys              # 或从本地 ssh-copy-id alice@<服务器IP>
chmod 600 ~/.ssh/authorized_keys
chmod 600 ~/.ssh/config 2>/dev/null
ls -ld ~ ~/.ssh ~/.ssh/authorized_keys
```

| 路径 | 推荐权限 | 原因 |
| --- | --- | --- |
| `~`（家目录） | `750`（多用户机）或 `755`；**不能** group/other 可写 | sshd 的 `StrictModes` 会拒绝权限过松的 key；“others 可写”的家目录更不能接受；`750` 也让其他普通用户看不到你的文件 |
| `~/.ssh` | `700` | 只有本人能进 |
| `~/.ssh/authorized_keys` | `600` | 只有本人能改 |
| `~/.ssh/id_ed25519` 等私钥 | `600` | 泄露等于别人能登录；ssh 对权限过宽会拒绝使用 |
| `~/.ssh/id_ed25519.pub`（公钥） | `644` | 公钥可以公开 |

> 常见报错 `Authentication refused: bad ownership or modes for directory ...` 就是 `~`、`~/.ssh` 或 `authorized_keys` 的属主/权限不对（比如家目录被 `chmod 777`）。

### 6.3 共享目录：组 + setgid + umask（或默认 ACL）

需求：`alice`、`bob`、`deploy` 共同维护 `/srv/shared`，彼此能改对方的文件：

```bash
sudo groupadd deploy
sudo usermod -aG deploy alice
sudo usermod -aG deploy bob
# 让组变更生效：alice/bob 重新登录（或 newgrp deploy）

sudo mkdir -p /srv/shared
sudo chgrp deploy /srv/shared
sudo chmod 2775 /srv/shared             # setgid（继承组）+ 组可写
```

- `2775` 只保证**新建**的东西属组是 `deploy`；文件能不能“组可写”还看创建者的 umask：默认 `022` 创建出来是 `644`（组只读）。所以共享用途的账号在 `~/.bashrc` 里加 `umask 0002`（→ 文件 `664`、目录 `775`）；服务账号则在 unit 里写 `UMask=0002`；
- 不想改每个人的 umask：给目录加**默认 ACL**，之后新建的条目自动带组写权限：

```bash
sudo setfacl -d -m g:deploy:rwX /srv/shared
getfacl /srv/shared | grep -E 'default|group:deploy'
```

- 验证：`sudo -u alice sh -c 'umask 0002; touch /srv/shared/a.txt'; ls -l /srv/shared/a.txt`（应是 `alice deploy` `664`）；`sudo -u bob sh -c 'echo x >> /srv/shared/a.txt'`（bob 是组员 + 组可写即可）；
- 只想让某人只读：`setfacl -m u:bob:rX /srv/shared`（不要给他组权限）；
- 备份/机密目录不要用“组可读”：比如 `/srv/backup` 用 `750 root:deploy` 或 `700`（仅服务账号），别放在 `/var/www` 或 `/tmp`。

### 6.4 用 sudo/ACL 解决“改不了配置文件”

- 偶尔改：`sudoedit /etc/nginx/nginx.conf`（或 `sudo vim`）；
- 长期让 `ubuntu` 直接改 `/etc/nginx`：`sudo setfacl -R -m u:ubuntu:rwX /etc/nginx && sudo find /etc/nginx -type d -exec setfacl -d -m u:ubuntu:rwX {} \;`（详见 [Vue + Go 部署](/ops/deploy/vue-go.html)），比把目录 `chmod 777` 或把 `ubuntu` 加进 root 组安全；
- **不要**为了让某个程序“能写”就把整个 `/etc`、`/var` 改成 777。

## 7. 实战二：nginx 与 `/var/www`

### 7.1 先确认 nginx 的 worker 到底以谁在跑

```bash
ps -o pid,ppid,user,group,args -C nginx          # master 是 root；worker 是 www-data 或 nginx
ps -eo pid,user,group,args | grep '[n]ginx'
nginx -V 2>&1 | tr ' ' '\n' | grep -E 'user|group|prefix'
grep -R '^user' /etc/nginx/nginx.conf /etc/nginx/conf.d/ 2>/dev/null
grep -E '^(Uid|Gid|Groups)' /proc/<worker-pid>/status
```

| 来源 | worker 用户/组 | 说明 |
| --- | --- | --- |
| Ubuntu/Debian 发行版包 | `www-data` / `www-data` | 默认 `user www-data;` |
| nginx.org 官方包 | `nginx` / `nginx` | 官方包默认 `user nginx;`——文档里别人写的 `www-data` 不能照抄 |
| 源码编译 | 看 `./configure --user= --group=` 或 `nginx.conf` 的 `user` | 非 root 启动时 `user` 不生效 |

> 本仓库的 [Nginx（APT 源）](/ops/linux/nginx-apt.html) 装的就是 nginx.org 包，worker 是 `nginx`；站点目录的组要跟着写 `nginx`，不是 `www-data`。

### 7.2 站点目录的推荐权限

假设：部署账号 `deploy` 上传/更新，nginx worker 只读。`<nginx-group>` 替换成实际的 worker 组（`nginx` 或 `www-data`）。

**方案 A：简单型（其他本地用户也能读，最省事）**

```bash
sudo mkdir -p /var/www/<app>
sudo chown -R deploy:deploy /var/www/<app>
# 目录 755、文件 644（X：目录和原本可执行的文件才加 x）
sudo find /var/www/<app> -type d -exec chmod 755 {} +
sudo find /var/www/<app> -type f -exec chmod 644 {} +
```

为什么 nginx 能读：路径上目录对 other 有 `x`、文件对 other 有 `r`。

**方案 B：收敛型（只有属主和 nginx 组能读，适合不希望其他本地用户翻看）**

```bash
sudo chown -R deploy:<nginx-group> /var/www/<app>
# 目录 2750：属主 rwx、nginx 组 r-x；setgid 让以后新传的文件属组自动继承 <nginx-group>
sudo find /var/www/<app> -type d -exec chmod 2750 {} +
sudo find /var/www/<app> -type f -exec chmod 640 {} +
# 父目录也要让 nginx 能进入（/var/www 通常已是 755）
ls -ld /var /var/www
```

为什么 nginx 能读：worker 进程的组包含 `<nginx-group>`（`grep Groups /proc/<worker>/status` 确认）。目录的 setgid 保证 deploy 之后新传的文件属组自动是 `<nginx-group>`（否则新文件属组是 deploy 的主组，nginx 读不到）；新文件的权限位还取决于上传进程的 umask（想保持 640 可设 `umask 0027`，或给目录加默认 ACL 收紧）。

> 两条都不需要 `chmod 777`；`2775` 递归（`chmod -R 2775`）会把普通文件也变成组可写/可执行——静态站别这么干。setgid 只建议加在目录上（`find ... -type d -exec chmod 2775 {} +`），或者只加在站点根目录。

**验证（不猜，切到 worker 身份测）：**

```bash
sudo -u <nginx-user> test -r /var/www/<app>/index.html && echo "可读"
sudo -u <nginx-user> test -x /var/www/<app> && echo "可进入"
```

### 7.3 需要写入的目录（上传目录等）

nginx 读静态文件不需要任何写权限。如果应用进程（比如 [部署文档](/ops/deploy/vue-go.html) 里以 `www-data` 运行的 Go 后端）要往 `uploads/` 写文件：

```bash
# 目录：deploy 管理 + 应用进程(www-data)可写；setgid 让新文件属组是 www-data
sudo chown -R deploy:www-data /var/www/<app>/uploads
sudo chmod 2775 /var/www/<app>/uploads
# 让 deploy 和 www-data 都能改对方创建的文件：加默认 ACL
sudo setfacl -d -m u:deploy:rwX -m u:www-data:rwX -m g:www-data:rwX /var/www/<app>/uploads
```

- **上传目录不要在 web 根下放可执行脚本**；HTML 交给 nginx 静态发，业务逻辑在后端；
- 上传目录只用 `755/750` 的只读权限（不允许应用写）时，应用会报 `EACCES`/`Permission denied`——看应用日志确认是哪个用户（`www-data`？`myapp`？），再给它组写；
- 更严格的架构是把上传目录放到 web 根之外，由后端鉴权后用 `X-Accel-Redirect` 发文件（这里不展开）；
- nginx 自己的日志目录 `/var/log/nginx` 不要放开成 777：master 以 root 持有文件，worker 虽要写日志但通常继承 fd/按配置打开；权限错误先看 `error.log`。

### 7.4 敏感文件与配置

```nginx
# 放在 server 块里：隐藏文件（.env/.git/.htaccess 等）一律拒绝；保留 ACME 的 .well-known
location ~ /\.(?!well-known/) { deny all; }
# 备份/导出文件
location ~* \.(env|bak|sql|log|old)$ { deny all; }
```

- 这只是“别让 nginx 发出去”，**文件权限仍要收紧**：`.env` 用 `deploy:www-data 640`（只有属主和组可读，nginx 若在组里能读但已被上面的规则拦截），`.git` 目录同样拒绝且不要放进 web 根；
- `/etc/nginx` 下的配置、证书私钥：`root:root 644`（配置）、私钥 `root:ssl-cert 640`（或 root 600）；nginx master root 能读；worker 不需要读私钥；
- 不要用 root 跑整个 nginx（`user` 指令会失效/失去降权）；也不要为了省事 `chmod -R 777 /var/www`。

### 7.5 403 / 404 排查五步

```bash
# 1) 看 nginx 错误日志
sudo tail -n 50 /var/log/nginx/error.log      # 常见 "Permission denied"、"open() ... failed (13: Permission denied)"
sudo nginx -t                                  # 配置语法

# 2) worker 是谁
ps -eo user,group,args | grep '[n]ginx'

# 3) 逐级看路径权限
namei -l /var/www/<app>/index.html
ls -ld /var /var/www /var/www/<app> /var/www/<app>/index.html

# 4) 用 worker 身份实测
sudo -u <nginx-user> test -x /var/www/<app> && echo "目录可进入" || echo "目录进不去"
sudo -u <nginx-user> test -r /var/www/<app>/index.html && echo "文件可读" || echo "文件读不到"
sudo -u <nginx-user> head -c 50 /var/www/<app>/index.html

# 5) 权限都对仍 403/404：看 SELinux/AppArmor
sudo dmesg | grep -i -E 'denied|apparmor|selinux' | tail -20
sudo journalctl -k | grep -i -E 'apparmor|audit' | tail -20
# RHEL：getenforce；ls -Z /var/www/<app>；sudo restorecon -Rv /var/www/<app>
# Ubuntu：aa-status；sudo aa-complain /etc/apparmor.d/<nginx profile>（临时放宽，修完改回）
```

常见原因对照：

| 现象 | 大概率原因 | 处理 |
| --- | --- | --- |
| 403，`namei -l` 显示 `/root`、`/home/<user>` 或某级目录 other 无 x | 站点放在 `/root` 或家目录下；某级目录被 `chmod 700` | 站点挪到 `/var/www` 或 `/srv`；给那条路径补 `x`（`chgrp` + `chmod 750` 或直接 `chmod o+x`） |
| 403/404，文件权限是 `600`/`640` 且 worker 不在属组 | 上传/解压后文件属主不对（比如 root 解压、`sudo` 创建） | `chown` 回 deploy，`chmod 644`（或方案 B 的 640 + 组） |
| 403，`namei` 全对但 dmesg 有 denied | SELinux 上下文/AppArmor 不允许此路径 | `restorecon -Rv` / 改 AppArmor profile；站点先放 `/var/www` 或 `/usr/share/nginx/html` |
| 404 而不是 403，worker 也无权限 | `root`/`index` 配置不对，或 worker 不能进入时 nginx 返回 404 | 看 `nginx -T` 的 root/index；再按上面查权限 |
| 目录能读但 `ls -l` 是 `?` | 目录有 r 没 x | 补 x |
| 新上传的文件组不对 | 目录没有 setgid、或上传进程 umask 不对 | 目录加 `g+s`（`chmod 2775`）；或默认 ACL |

> 修完一定用 `sudo -u <nginx-user> test ...` 复测，再刷新页面。不要一上来 `chmod -R 777`——那样就算页面出来了，问题也没解决，还埋了安全漏洞。

## 8. 实战三：MySQL / MariaDB

### 8.1 系统侧：进程用户、数据目录、socket

```bash
ps -o user,group,args -C mysqld                 # 一般 Ubuntu/Debian、RHEL 都是 mysql:mysql；个别 MariaDB 打包可能不同，以实际为准
systemctl show -p User,Group mysql              # unit 里是否显式指定
ls -ld /var/lib/mysql /var/run/mysqld /var/log/mysql /etc/mysql
# 典型（以本机为准）：
# drwx------ mysql mysql /var/lib/mysql       ← 数据目录只有 mysql 能进；绝不能 chown root 或 chmod 777
# drwxr-xr-x mysql mysql /var/run/mysqld      ← socket mysqld.sock 所在目录
# drwxr-x--- mysql adm   /var/log/mysql       ← 日志
# drwxr-xr-x root  root  /etc/mysql
```

| 对象 | 位置 | 属主/权限（典型） | 说明 |
| --- | --- | --- | --- |
| 数据目录 datadir | `/var/lib/mysql` | `mysql:mysql 700`（发行版/版本可能有差异，`ls -ld` 为准） | mysqld 必须能读写；备份恢复后常因属主变成 root 而启动失败 |
| socket 目录 | `/var/run/mysqld`（或 `/run/mysqld`） | `mysql:mysql 755` | 本地 `mysql` 客户端按 socket 路径连接 |
| 错误/慢日志 | `/var/log/mysql/` | `mysql:adm 750` | 排查启动失败先看 `journalctl -u mysql` 和这里的 error.log |
| 配置 | `/etc/mysql/` | `root:root 644`（`/etc/mysql/debian.cnf` 是 `root:root 600`） | 不要放进 web 目录，不要 666 |
| 备份目录 | 自定，如 `/var/backups/mysql` | `root:root 700` 或 `mysql:mysql 700` | 别放 `/var/www` 或 `/tmp` |

```bash
# 以 mysql 身份验证它能否访问数据目录
sudo -u mysql test -r /var/lib/mysql/ibdata1 && echo "mysql 用户可读数据文件"
sudo -u mysql test -x /var/lib/mysql && echo "mysql 用户可进入数据目录"
```

**mysqld 启动失败时按这个顺序排：**

```bash
systemctl status mysql          # 或 mariadb；先看退出码和提示
sudo journalctl -u mysql -n 80 --no-pager
sudo tail -n 80 /var/log/mysql/error.log
ls -ld /var/lib/mysql /var/run/mysqld
sudo findmnt -no TARGET,SOURCE,FSTYPE,OPTIONS /var/lib/mysql   # 挂载/只读/磁盘满
df -h /var/lib/mysql
```

- `Can't create/write to file` / `Permission denied`：datadir 属主不对（备份恢复、换了 datadir、手动建过目录）→ `sudo chown -R mysql:mysql /var/lib/mysql`（先停服务，确认目录对）；
- 改了 datadir 后起不来：Ubuntu 还要改 AppArmor（`/etc/apparmor.d/usr.sbin.mysqld`，加新路径后 `sudo apparmor_parser -r ...`），RHEL 用 `semanage fcontext -a -t mysqld_db_t '<新路径>(/.*)?' && restorecon -Rv <新路径>`；systemd unit 若开了 `ProtectSystem`/`ReadWritePaths=` 也要放行新路径；
- 磁盘满/只读：`df -h`、`findmnt`；innodb 只读模式启动的提示可在 error.log 看到。

### 8.2 MySQL 自己的账号 ≠ Linux 用户

这是最容易混的一点：

| | Linux 用户 `mysql` | MySQL 账号 `'app'@'localhost'` |
| --- | --- | --- |
| 存在哪 | `/etc/passwd` | MySQL 系统库 `mysql.user` 等表 |
| 管什么 | 跑 `mysqld` 进程、拥有 `datadir` 文件 | 连上数据库后能读/写哪些库、表、能做什么操作 |
| 权限怎么给 | `chown`/`chmod`、组、ACL | `CREATE USER` / `GRANT` / `REVOKE` |
| 改完何时生效 | 重启服务/重新登录 | 立即（`CREATE USER`/`GRANT` 本身即提交） |

- **MySQL 账号和 Linux 用户名/组没有任何关系**：`'app'@'localhost'` 里的 `app` 只是数据库账号名，系统里通常没有叫 `app` 的用户；
- 主机部分 `'app'@'localhost'` 是 MySQL 的“从哪连”的匹配规则：socket 连接和默认配置下从本机 `127.0.0.1` 的 TCP 连接（默认会做反解）都匹配 `localhost`；需要从**其它机器**直连时才用具体网段或 `%`，并同时收紧密码和云防火墙；
- 建库、建账号、授权示例（`mysql -u root -p` 登录后执行）：

```sql
CREATE DATABASE app
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

-- 只给业务需要的权限，不要用 root 给应用连
CREATE USER 'app'@'localhost' IDENTIFIED BY '<你的密码>';
GRANT SELECT, INSERT, UPDATE, DELETE ON app.* TO 'app'@'localhost';

-- 迁移/建表脚本需要改结构时，临时再给（用完可 REVOKE）
GRANT CREATE, ALTER, INDEX, DROP, REFERENCES ON app.* TO 'app'@'localhost';
REVOKE DROP ON app.* FROM 'app'@'localhost';

SHOW GRANTS FOR 'app'@'localhost';
SELECT user, host FROM mysql.user;        -- 看账号的主机规则
```

- `FLUSH PRIVILEGES` 只有在**直接用 INSERT/UPDATE 改 `mysql.user` 等权限表**之后才需要；`CREATE USER`、`GRANT`、`REVOKE` 不需要；
- 密码策略、`caching_sha2_password` 与老客户端兼容性见 [MySQL 8.4 on Ubuntu](/dev/database/mysql-8.4-ubuntu.html)；
- 应用连接测试：`mysql -uapp -p -h localhost app`（走 socket）或 `-h 127.0.0.1`（TCP）；出现 `Access denied for user 'app'@'localhost'` 是 MySQL 账号/密码/主机不匹配，**不是** Linux 权限问题。

### 8.3 密码、配置与备份文件的权限

```bash
# ~/.my.cnf（或备份脚本的 --defaults-extra-file）：只给本人读
chmod 600 ~/.my.cnf
# 备份脚本本身：只有 root 能改/执行
sudo chown root:root /usr/local/bin/mysql-backup.sh && sudo chmod 700 /usr/local/bin/mysql-backup.sh
# 备份目录：只让 root（或 mysql）进
sudo mkdir -p /var/backups/mysql && sudo chmod 700 /var/backups/mysql
# 放进 /etc/cron.d/ 的定时任务：root:root 644（不能有可写权限）
sudo chmod 644 /etc/cron.d/mysql-backup
```

- 备份目录**永远不要**放在 `/var/www` 下（会被 nginx 直接下载）、也不要放 `/tmp`（其他用户可能读）；
- 应用连 MySQL 的 `.env`：`deploy:www-data 640`；别提交进 git；
- `LOAD DATA` / 导入导出文件受限：`SHOW VARIABLES LIKE 'secure_file_priv';`——只能放在它指定的目录里，且 `mysql` 用户要能读；默认 `NULL` 表示禁止服务端文件导入导出，需要改配置；
- 以 root 跑备份脚本没有“权限问题”，但由它生成的备份文件属主也是 root——这正是我们想要的（`700` 目录）。

### 8.4 常见问题速查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `mysqld` 起不来，日志 `Permission denied` / `Can't create/write` | `datadir` 属主/权限不对、磁盘满、被只读挂载 | `systemctl stop mysql`；`chown -R mysql:mysql /var/lib/mysql`；`df -h`；`findmnt` |
| 改了 datadir 之后起不来 | AppArmor/SELinux 不允许新路径，或 systemd 的 `ReadWritePaths` 没包含 | Ubuntu 改 AppArmor 并重载；RHEL `semanage fcontext`+`restorecon`；`systemctl cat mysql` 看 unit |
| 恢复备份后启动失败 | 恢复出来的文件属主变成执行恢复的用户 | 停服务 → `chown -R mysql:mysql /var/lib/mysql` → 启动 |
| `mysql -uapp -p` 报 `Access denied` | MySQL 账号/密码/`host` 不匹配 | `SHOW GRANTS`、`SELECT user,host FROM mysql.user`；确认从 `localhost` 还是 `127.0.0.1` 连 |
| 应用能读文件但 MySQL 读不到 | 文件属主/权限只给了应用用户，mysql 用户进不去/读不了 | 放到 MySQL 能读的目录，`chown`/ACL；或通过客户端导入（不用服务端 `LOAD DATA`） |
| 端口不通 / `Can't connect to local MySQL server through socket` | 服务没起，或 socket 路径/权限不对 | `systemctl status mysql`；`ls -l /var/run/mysqld/`；看 error.log |

## 9. 其他常见对象的权限模板（速查）

| 对象 | 属主:属组 | 权限 | 说明 |
| --- | --- | --- | --- |
| 普通用户家目录 `~` | 本人:本人 | `750`（或 `755`） | 不能有 group/other 写；多用户机建议 750 |
| `~/.ssh` | 本人 | `700` | |
| `~/.ssh/authorized_keys` | 本人 | `600` | 权限过宽 sshd 会拒绝公钥 |
| `~/.ssh/id_*`（私钥） | 本人 | `600` | 公钥 `.pub` 可 644 |
| `~/.bashrc`、`~/.profile` | 本人 | `644` | |
| 站点目录 `/var/www/<app>` | `deploy`（或 `deploy:<nginx组>`） | 目录 `755`（简单型）/ `750`（收敛型） | 每一级父目录也要有 x |
| 站点文件 | 同上 | `644` / `640` | 不要给普通文件 x |
| 上传/缓存目录 | `deploy:<应用组>` | 目录 `2775` + 默认 ACL | 应用用户要能写；禁止在此执行脚本 |
| 应用 `.env` | `deploy:www-data` | `640` | 不放 webroot，git 忽略；nginx 里也 deny |
| SSL 私钥 `/etc/ssl/private/<domain>.key` | `root:ssl-cert` | `640` | master root 读；不要 644 |
| SSL 证书（公钥） | `root:root` | `644` | |
| sudoers | `root:root` | `440` | `/etc/sudoers.d/` 文件名不能含 `.` 或 `~` |
| systemd unit | `root:root` | `644` | 放 `/etc/systemd/system/` |
| `/etc/cron.d/` 定时任务 | `root:root` | `644` | 不能 group/other 可写 |
| nginx 配置 | `root:root` | `644` | 需要让某用户改就用 ACL（见 6.4） |
| nginx 日志目录 `/var/log/nginx` | `root:adm`（或 `root:root`） | `750`/`700` | 别 777 |
| `/etc/shadow` | `root:shadow` | `640` | |
| `/etc/passwd`、`/etc/group` | `root:root` | `644` | |
| `/tmp` | `root:root` | `1777`（sticky） | 系统默认 |
| MySQL 数据目录 | `mysql:mysql` | `700`（以实际为准） | 不要 root、不要 www |
| 备份目录 | `root:root` 或 `mysql:mysql` | `700` | 不要放 webroot / `/tmp` |
| 可执行脚本 `deploy.sh` | `deploy` | `750` 或 `700` | 没必要对 other 开放执行 |

## 10. 排错方法论：五步法

**第一步：访问者是谁（进程身份）**

```bash
ps -eo pid,user,group,args | grep '[n]ginx\|[m]ysqld'
grep -E '^(Uid|Gid|Groups)' /proc/<pid>/status
sudo -u <那个用户> id
```

**第二步：访问目标是哪个绝对路径，路径上每一级是否可进入**

```bash
namei -l /var/www/<app>/uploads/photo.jpg
```

**第三步：缺的是 r、w、x 还是特殊位/ACL？**

```bash
sudo -u <用户> test -r <文件> && echo r-ok
sudo -u <用户> test -w <文件或目录> && echo w-ok
sudo -u <用户> test -x <目录或文件> && echo x-ok
getfacl -p <文件或目录>          # 有 + 号时看 ACL 与 mask
```

**第四步：有没有别的拦路虎**

- 改组/加入组后有没有重新登录/重启服务？
- 当前 umask？服务的 systemd `UMask=`？
- `findmnt -no OPTIONS <路径>`：是不是 `ro` / `noexec`？
- SELinux/AppArmor 有没有 denied（dmesg/journalctl）？
- 挂载的是 NFS 吗（root_squash）？
- 是不是看错了文件（有两份同名文件、容器内外路径不同）？

**第五步：用最小改动修复并复测**

- 优先加组 / 加 ACL / 修正属主 / 补一个 `x`，而不是 `chmod -R 777`；
- 修完再用**同一个身份** `sudo -u <用户> test ...`；
- 最后记下原因（哪一级、缺什么位），下次 30 秒定位。

**症状 → 缺什么** 速查：

| 现象 | 通常缺什么 |
| --- | --- |
| `ls dir`：`Permission denied` | 目录（或上级）缺 `x` |
| `ls dir` 能看到文件名，但 `ls -l` 属性是 `?` | 目录有 `r` 无 `x` |
| `cd dir`：`Permission denied` | 目录缺 `x` |
| `cat file`：`Permission denied` | 文件缺 `r`（或路径某一级缺 `x`） |
| `echo x > file` 失败（文件已存在） | 文件缺 `w`；新建文件则看父目录缺 `w` |
| `rm file`：`Permission denied` | 文件所在**目录**缺 `w`+`x`；或 sticky 目录下不是文件属主 |
| `mv file /other/dir` 失败 | 源或目标目录缺 `w`+`x` |
| `./script`：`Permission denied` | 文件缺 `x`；或挂载 `noexec`；或 shebang 解释器不可执行/不存在；或脚本本身缺 `r`（解释器要读脚本） |
| 新建的文件/目录权限是 `600/700` 而不是 `644/755` | umask 是 `077`（shell、`/etc/profile`、systemd `UMask=`） |
| 服务 A 能访问，用户 B 访问不了 | 两者身份、所属组、ACL、经过的路径不同——分别 `id` 和 `sudo -u ... test` |
| 目录能进但新建的文件属组不对 | 目录没 setgid，或创建者 umask/ACL 不对 |
| 权限都正确，仍 403/500 | SELinux/AppArmor、挂载选项、应用自身配置（看日志） |

## 11. 安全清单与审计命令

**日常检查**

```bash
# 世界可写的非 sticky 目录（应该很少）
sudo find / -xdev -type d -perm -0002 ! -perm -1000 -print 2>/dev/null
# 站点内 world 可写的文件/目录
sudo find /var/www -xdev -perm -0002 -print 2>/dev/null
# SUID / SGID 程序（定期对比新增项）
sudo find / -xdev -type f \( -perm -4000 -o -perm -2000 \) -print 2>/dev/null
# 哪些进程不是 root 在跑/哪些服务能改系统
ps -eo user,group,args --sort=user | grep -v '^root' | head -30
# sudo 授权与 sudoers.d
sudo -l -U alice
sudo grep -R '' /etc/sudoers.d 2>/dev/null
sudo find /etc/sudoers.d -type f ! -perm 0440 -ls 2>/dev/null
# ACL 汇总
getfacl -R /srv 2>/dev/null | head -50
# 定时任务与脚本权限
sudo find /etc/cron.d /etc/cron.daily -type f -perm /022 -ls 2>/dev/null
```

**原则**

1. 每个服务一个专用账号（`nologin`、无密码），数据目录只给它；不要几个服务共用 root 或 www-data 写同一目录；
2. 少用 `chmod 777`、少用 `chown -R root`、不要自造 SUID；能用组和 ACL 就用它们；
3. 敏感文件（私钥、`.env`、备份、数据库文件）只给必须的人/组读，不进 web 根、不进 git；
4. 普通用户用 sudo，不给 root 密码、不开 root 远程登录（见 [SSH 加固](/ops/security/ssh-hardening.html)）；
5. `docker` 组能挂载宿主机目录，等同于 root 权限；不要随手把普通用户加进去；
6. 定期审计：SUID/SGID、world-writable、sudoers、新加的用户/组；`.pub` 与私钥不要混放。

## 12. 常见误区（Q&A）

**Q：root 能读所有文件吗？** 基本能（DAC 层面靠 capabilities 绕过权限检查），但会被 SELinux/AppArmor、只读文件系统、NFS `root_squash` 等拦住；`chattr +i` 的文件连 root 也改不了。

**Q：文件是 644，为什么 `cat` 还 Permission denied？** 路径上某一级目录缺 `x`；用 `namei -l` 看。

**Q：为什么删不掉我的文件，目录还是我的？** 删除看**目录的 w+x**，不是文件自己的权限；`ls -ld` 看所在目录。

**Q：`chmod 600 file` 之后 root 还能读吗？** 能（DAC 绕过）。所以“靠权限保护文件不被 root 看”没有意义，root 可以改权限/换属主。

**Q：为什么加了组（`usermod -aG`）没生效？** 已登录的 shell/已启动的服务不会刷新组：重新登录、`systemctl restart`，或用 `newgrp` 开新 shell。

**Q：ACL 加了，程序还是不行？** 看 `getfacl` 的 `mask` 是否把权限卡住了（`effective:` 行）；程序路径上的目录 ACL/组是否也给了 `x`；以及是否写到了另一个文件（比如它往 /tmp 或自己目录写了缓存）。

**Q：能把脚本加 SUID 提权吗？** Linux 忽略脚本的 SUID；写 C 程序或用 sudo、组、ACL。

**Q：为什么 `sudo echo x > /etc/xxx` 不行？** 重定向由当前 shell 做，不受 sudo 影响；用 `sudo tee` 或 `sudo sh -c '...'`。

**Q：把 `/var/www` 设成 777 省事？** 任意本地用户都能改你的站点、上传脚本；正确做法是 755/750 + 组/ACL。只有 `/tmp` 这种需要所有人可写的目录才用 `1777`（sticky）。

**Q：网站 403，把文件改成 777 之前先看什么？** `ls -ld` 每一级、`namei -l`、`ps -o user,group -C nginx`、`error.log`、`sudo -u <nginx用户> test`；九成是“某一级目录缺 x”或“属主错了”。

**Q：应用以 systemd 启动后写的文件属主是 root，应用自己反而读不了？** 服务 unit 里加了 `User=www-data` 吗？或者启动脚本是 root 跑的；确认运行用户并 `chown` 历史遗留文件。

## 13. 用 Docker 搭建权限测试环境（Windows / macOS 也能做）

权限实验最好在一次性环境里做：改坏了直接删容器重来，不影响自己的电脑。这一节用 Docker 搭三个东西：

1. 一个装好 `sudo`、`acl`、`nginx` 的 Ubuntu 容器（做实验 1–6、在本机模拟 nginx 403）；
2. 官方 `nginx:stable` 镜像：验证 master/worker 降权与 403；
3. 官方 `mysql:8.4` 镜像：验证 `mysql` 系统用户、数据目录和 MySQL 账号。

前提：本机装了 Docker（Windows / macOS 用 Docker Desktop，Linux 用 Docker Engine），`docker version` 能看到服务端版本。命令按 bash 写；**Windows PowerShell** 里续行符是反引号 `` ` ``（或直接写一行），`curl` 请写 `curl.exe`（否则是 `Invoke-WebRequest` 的别名）。

> **开始前先记住三件事**
> 1. 容器里的 root，在**挂载宿主机目录**时等同于宿主机的 root（能改你挂进去的任意文件）。实验只用**容器内部目录**或**命名卷**，不要 `-v C:\`、`-v $HOME`，也不要 `--privileged`。
> 2. 容器里默认**没有 systemd**，`systemctl` 不可用：nginx 直接跑 `nginx`（或 `service nginx start`）；MySQL 用官方镜像的入口脚本（以 `mysql` 用户启动 `mysqld`）。想练 systemd 的 `User=`/`UMask=`，用一台虚拟机更省事。
> 3. **Docker Desktop（Windows / macOS）的 bind mount 不保留 Linux 权限**（文件实际在 Windows/macOS 盘上，容器里 `chmod` 不一定生效）→ 权限实验一律用容器内部目录或**命名卷**。Linux 宿主机上 bind mount 才按 uid/gid 映射（容器 root 创建的文件在宿主机也是 root）。

### 13.1 起一个 Ubuntu 实验容器 `perm-lab`

```bash
docker run -dit --name perm-lab ubuntu:24.04 bash
docker exec -it perm-lab bash
```

进入容器后（提示符类似 `root@xxxx:/#`）：

```bash
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y sudo acl procps curl nginx passwd adduser
```

- `sudo`、`acl`（`setfacl`/`getfacl`）、`procps`（`ps`）、`curl`、`nginx`（Ubuntu 发行版包：master 以 root 绑 80，worker 降为 `www-data`）；
- 装 `nginx` 时脚本可能尝试启动服务但容器里没有 systemd，通常不会自动跑起来；手动启动：`nginx`，然后 `ps -o pid,user,group,args -C nginx` 应看到 master(root) + worker(www-data)，`curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1/` 返回 200；
- 工具自检：`command -v sudo setfacl getfacl namei ps curl nginx`；
- 退出容器：`exit`；继续用：`docker start perm-lab && docker exec -it perm-lab bash`；不用了：`docker rm -f perm-lab`。

### 13.2 在 `perm-lab` 里做实验 1–6

直接按下一节（第 14 节）「附录：30 分钟动手实验」在 `perm-lab` 里敲一遍（包括准备命令）：容器里的 `alice`、`bob`、组和文件都只属于容器，结束 `docker rm -f perm-lab` 就全清掉。实验 5 只需要 `www-data` 用户（Ubuntu 基础镜像自带，没有就装 nginx 或 `useradd -r -s /usr/sbin/nologin www-data`），实验 1–4、6 只需要 `sudo` + `acl`。

### 13.3 官方 nginx 镜像：验证 worker 身份与 403

```bash
# 宿主机执行：命名卷存站点文件（避开 Docker Desktop bind mount 的权限失真）
docker volume create perm-nginx-html
docker run -d --name perm-nginx -p 8080:80 -v perm-nginx-html:/usr/share/nginx/html nginx:stable
sleep 2
docker exec perm-nginx sh -c 'echo "<h1>perm ok</h1>" > /usr/share/nginx/html/perm.html'
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/perm.html     # 200

# worker 是谁？看 /proc（官方镜像精简，可能没装 ps）
docker exec perm-nginx sh -c 'for p in /proc/[0-9]*/status; do grep -q "^Name:[[:space:]]*nginx" "$p" 2>/dev/null && grep -E "^(Pid|Name|Uid|Gid)" "$p"; done'
# master 的 Uid 是 0（root），worker 的 Uid 是 101（nginx 用户）——具体数字以你的镜像输出为准

# 目录去掉 other 的 x：worker 进不去 → 403
docker exec perm-nginx chmod 700 /usr/share/nginx/html
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/perm.html     # 403
docker exec perm-nginx chmod 755 /usr/share/nginx/html
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/perm.html     # 200

# 文件对 other 不可读 → 403
docker exec perm-nginx chmod 600 /usr/share/nginx/html/perm.html
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/perm.html     # 403
docker exec perm-nginx chmod 644 /usr/share/nginx/html/perm.html
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/perm.html     # 200

# 错误日志里应是 Permission denied；顺便看配置里的 user
docker exec perm-nginx tail -n 5 /var/log/nginx/error.log
docker exec perm-nginx grep -n '^user' /etc/nginx/nginx.conf
```

- `8080` 被占用就换宿主机端口（如 `-p 18080:80`），下面的 URL 跟着改；
- 这就是「nginx `root` 目录权限」的完整复现：master 是 root、worker 是 nginx，目录 `755` / 文件 `644` 是能读的底线；
- 清理：`docker rm -f perm-nginx && docker volume rm perm-nginx-html`。

### 13.4 官方 MySQL 镜像：验证系统用户与数据目录

```bash
# 准备只用于这次实验的环境文件（占位符换成自己的测试密码，别用生产密码）
cat > /tmp/perm-mysql.env <<'EOF'
MYSQL_ROOT_PASSWORD=<仅测试用的密码>
MYSQL_DATABASE=app
EOF

docker run -d --name perm-mysql --env-file /tmp/perm-mysql.env -p 3307:3306 mysql:8.4

# 等初始化完（首次几十秒）；看到 "ready for connections" 后按 Ctrl+C 退出日志跟随
docker logs -f perm-mysql
```

> Windows PowerShell：上面的 heredoc 不适用。用记事本或 `Set-Content` 写一个两行的 env 文件，内容为 `MYSQL_ROOT_PASSWORD=<仅测试用的密码>` 和 `MYSQL_DATABASE=app`，再把 `--env-file /tmp/perm-mysql.env` 换成 `--env-file C:\Users\<你>\perm-mysql.env`；实验完删掉这个文件。

- 看 mysqld 以谁在跑、数据目录归谁：

```bash
docker exec perm-mysql sh -c 'grep -E "^(Uid|Gid|Groups)" /proc/1/status; ls -ld /var/lib/mysql; ls -l /var/lib/mysql | head -5'
# 预期：PID 1 的 Uid/Gid 是 mysql（常见 999），/var/lib/mysql 是 mysql:mysql、drwx------（以你的输出为准）
```

- 验证 `mysql` 用户能写 datadir、读不了 root-only 文件：

```bash
docker exec -u mysql perm-mysql sh -c 'test -w /var/lib/mysql && echo "mysql 可写 datadir" || echo "写不了（不应该）"'
docker exec perm-mysql sh -c 'echo secret > /root/secret.txt && chmod 600 /root/secret.txt'
docker exec -u mysql perm-mysql sh -c 'cat /root/secret.txt 2>/dev/null || echo "mysql 用户读不到 /root 下的 600 文件（预期）"'
```

- **对照实验（可选，仅限这个测试容器）**：把 datadir 属主改成 root，`mysql` 用户立刻写不了，再改回：

```bash
docker exec perm-mysql chown root:root /var/lib/mysql
docker exec -u mysql perm-mysql sh -c 'test -w /var/lib/mysql && echo "还能写？" || echo "mysql 写不了 datadir —— 正式环境里 mysqld 会因此启动失败"'
docker exec perm-mysql chown mysql:mysql /var/lib/mysql     # 恢复
```

- MySQL 账号实验（Linux 系统用户和 MySQL 账号是两回事，见第 8.2 节）：

```bash
docker exec -it perm-mysql mysql -uroot -p'<仅测试用的密码>' app
```

```sql
CREATE USER 'app'@'localhost' IDENTIFIED BY '<app账号的测试密码>';
GRANT SELECT, INSERT, UPDATE, DELETE ON app.* TO 'app'@'localhost';
SHOW GRANTS FOR 'app'@'localhost';
SELECT user, host FROM mysql.user;
```

退出后验证应用账号（`CURRENT_USER()` 显示 `app@localhost`）：

```bash
docker exec -it perm-mysql mysql -uapp -p'<app账号的测试密码>' app -e "SELECT CURRENT_USER(), DATABASE();"
# 没授权的操作应被拒绝
docker exec -it perm-mysql mysql -uapp -p'<app账号的测试密码>' app -e "DROP DATABASE app;"   # 预期 denied
```

- 从**宿主机**用 `127.0.0.1:3307` 连时，MySQL 看到的来源是 Docker 网桥 IP（不是 `localhost`），`'app'@'localhost'` 匹配不上 → Access denied；想测宿主机直连，在容器里建 `'app'@'%'`（仅限本机实验；生产用具体网段 + 防火墙，见第 8 节）；
- 清理：`docker rm -fv perm-mysql`（`-v` 连匿名数据卷一起删）；首次启动失败或配置改坏了，删掉重建最快。

### 13.5 清理与其它方案

```bash
docker rm -f perm-lab perm-nginx perm-mysql 2>/dev/null
docker volume rm perm-nginx-html 2>/dev/null
rm -f /tmp/perm-mysql.env 2>/dev/null        # 删除测试用的环境文件（Windows 上删你自己的 env 文件）
# 镜像较大，不用了可删：docker rmi nginx:stable mysql:8.4 ubuntu:24.04
# 看看有没有残留：docker ps -a; docker volume ls
```

- **没有 Docker**：Windows 可以用 WSL2（`wsl --install Ubuntu-24.04` 后进入该发行版），或开一台云服务器/虚拟机做同样的实验（把容器里的命令换成在系统里直接执行，`sudo apt install nginx mysql-server` 等）；
- 只做「文件权限、umask、ACL、sudo」实验（1–4、6）：一个 Ubuntu 容器足够，不用 nginx/MySQL；
- 用 `--user` 可以模拟「应用以非 root 运行」：`docker run --rm -u 1000:1000 ubuntu:24.04 id`（显示 uid=1000；它写 root 属主的目录同样 Permission denied，原理和实验里的 `sudo -u` 一样）；
- 别为了让容器能写某个目录而去 `chmod -R 777`。规范做法：用**命名卷**；或 `-u $(id -u):$(id -g)` 启动容器并把目录属主设成你；或在容器启动脚本里 `chown`；
- `docker` 组等同 root（能挂宿主目录），别把普通用户随便加进去；Docker API / socket 也不要暴露给不可信用户。

## 14. 附录：30 分钟动手实验（在**测试机或一次性容器**里做）

> 不要在生产的唯一登录机上乱建测试用户；用测试机/虚拟机/Docker 容器。还没准备环境？上一节用 Docker 起了一个 `perm-lab` 容器，下面这些命令直接在里面敲即可。以下假定有 `sudo`，且系统里有 `www-data`（没有就换成 nginx 用户）。

```bash
# 准备：两个用户和一个组
sudo useradd -m -s /bin/bash alice 2>/dev/null || true
sudo useradd -m -s /bin/bash bob   2>/dev/null || true
sudo groupadd -f perm-lab
sudo usermod -aG perm-lab alice
sudo usermod -aG perm-lab bob
# 注意：alice/bob 需要新登录才带上新组；下面用 sudo -u 近似模拟（sudo 会读最新组表）
id alice
```

**实验 1：r/w/x 与“目录 x 是命门”**

```bash
sudo mkdir -p /tmp/perm-lab && sudo chown alice:alice /tmp/perm-lab
sudo -u alice sh -c 'echo hello > /tmp/perm-lab/a.txt && chmod 644 /tmp/perm-lab/a.txt'
sudo -u bob cat /tmp/perm-lab/a.txt         # hello（文件 644，bob 命中 other 的 r）
sudo -u alice chmod 600 /tmp/perm-lab/a.txt
sudo -u bob cat /tmp/perm-lab/a.txt         # Permission denied：other 没有 r（bob 不是属主也不在组里）
sudo -u alice chmod 644 /tmp/perm-lab/a.txt
sudo chmod 644 /tmp/perm-lab                # 目录去掉 x（保留 r）：别人只能读目录项，不能 stat / 进入
sudo -u bob ls /tmp/perm-lab                # 能看到文件名 a.txt
sudo -u bob ls -l /tmp/perm-lab             # 拿不到属性（stat 需要 x：报 Permission denied，或属性显示 ?）
sudo -u bob cat /tmp/perm-lab/a.txt         # Permission denied —— 文件明明是 644，但路径缺 x
sudo chmod 755 /tmp/perm-lab
sudo -u bob cat /tmp/perm-lab/a.txt         # hello
```

**实验 2：删除看的是“目录 w”，再加 sticky**

```bash
sudo chmod 700 /tmp/perm-lab
sudo -u bob rm /tmp/perm-lab/a.txt          # Permission denied：目录没有 w
sudo chmod 777 /tmp/perm-lab
sudo -u bob rm /tmp/perm-lab/a.txt          # 可以删！即使文件属主是 alice、权限 644——演示“目录 w 决定删除”
sudo -u alice sh -c 'echo again > /tmp/perm-lab/b.txt'
sudo chmod 1777 /tmp/perm-lab               # 加 sticky（像 /tmp）
sudo -u bob rm /tmp/perm-lab/b.txt          # Operation not permitted：不是文件属主，sticky 拦住
```

**实验 3：setgid + umask 让协作目录生效**

```bash
sudo chown alice:perm-lab /tmp/perm-lab
sudo chmod 2775 /tmp/perm-lab               # setgid + 组可写
sudo -u alice sh -c 'umask 0002; touch /tmp/perm-lab/c.txt'
ls -l /tmp/perm-lab/c.txt                   # -rw-rw-r-- alice perm-lab：属组继承目录，组可写
sudo -u bob sh -c 'echo x >> /tmp/perm-lab/c.txt' && echo "bob 写入成功"
```

**实验 4：umask**

```bash
(umask 077; touch /tmp/perm-lab/secret.txt; ls -l /tmp/perm-lab/secret.txt)   # -rw------- 
(umask 022; touch /tmp/perm-lab/public.txt; ls -l /tmp/perm-lab/public.txt)   # -rw-r--r--
```

**实验 5：模拟 nginx 读不到站点（然后修好）**

```bash
sudo mkdir -p /var/www/perm-test
echo '<h1>ok</h1>' | sudo tee /var/www/perm-test/index.html >/dev/null
sudo chmod 700 /var/www/perm-test
sudo -u www-data test -r /var/www/perm-test/index.html && echo "可读" || echo "读不到（预期：worker 进不去目录）"
namei -l /var/www/perm-test/index.html      # 看到 /var/www/perm-test 对 other 是 ---
sudo chmod 755 /var/www/perm-test
sudo -u www-data test -r /var/www/perm-test/index.html && echo "现在可读"
# 再试文件 600：nginx 仍然读不到 → 改回 644
```

**实验 6：sudoers 的最小授权（只在测试机做）**

```bash
echo 'alice ALL=(root) NOPASSWD: /usr/bin/id' | sudo tee /etc/sudoers.d/perm-lab-alice >/dev/null
sudo chmod 440 /etc/sudoers.d/perm-lab-alice
sudo visudo -c
sudo -l -U alice | tail -5                  # 看到 /usr/bin/id 被授权
sudo -u alice sudo /usr/bin/id              # 通过；sudo -u alice sudo /bin/bash 不在授权内 → 拒绝
sudo rm -f /etc/sudoers.d/perm-lab-alice    # 清理
```

**清理**

```bash
sudo rm -rf /tmp/perm-lab /var/www/perm-test
sudo userdel -r alice 2>/dev/null; sudo userdel -r bob 2>/dev/null; sudo groupdel perm-lab 2>/dev/null
```

## 15. 速查卡

```bash
# 身份 / 用户组
id; id <user>; groups <user>; getent passwd <user>; getent group <group>
useradd -m -s /bin/bash <user>; usermod -aG <group> <user>; passwd <user>; userdel -r <user>

# 文件权限
ls -ld <path>; stat -c '%A %a %U:%G %n' <path>; namei -l <path>
chmod 640 <file>; chmod -R u=rwX,go=rX <dir>; chown user:group <path>; chgrp group <path>
setfacl -m u:<user>:rX <path>; setfacl -d -m g:<group>:rwX <dir>; getfacl -p <path>

# 特殊位
chmod 4755 <file>; chmod 2775 <dir>; chmod 1777 <dir>
find / -xdev -type f \( -perm -4000 -o -perm -2000 \) -print 2>/dev/null

# 以目标身份验证（最常用！）
sudo -u <user> id; sudo -u <user> test -r <file> && echo r-ok
sudo -u <user> test -x <dir> && echo x-ok; sudo -u <user> test -w <path> && echo w-ok

# sudo
sudo -l; sudo -l -U <user>; sudo visudo; sudo visudo -c
sudo -u <user> <cmd>; sudo -i; sudo -s; sudoedit <file>

# 服务 / 进程
systemctl cat <svc> | grep -E '^(User|Group|UMask|AmbientCapabilities)='
systemctl show -p User,Group,UMask <svc>
ps -eo pid,user,group,args -C nginx; ps -o user,group,args -C mysqld
```

**权限数字速记**：`600` 私钥/私有文件，`640` 属主读写+组只读（配置/`.env`），`644` 普通可读文件，`700` 私有目录/脚本，`750` 收敛型目录，`755` 普通目录/可执行文件，`775` 组可写目录，`2775` setgid 共享目录，`1777` sticky 公共可写目录（`/tmp`），`4755` setuid 程序（少自造）。

## 16. 相关阅读

- [目录结构（FHS）](/linux/filesystem.html)：`/etc`、`/proc`、`/var`、`/usr` 与各目录用途
- [进程与端口](/linux/process-ports.html)：`/proc/<pid>/` 下能看什么、查运行中软件的路径
- [软件包管理（apt / yum）](/linux/package-management.html)：装 `acl`、Nginx/MySQL 的官方源
- [Nginx（APT 源）](/ops/linux/nginx-apt.html)：`/var/www` 部署目录与运行用户差异（`www-data` vs `nginx`）
- [Vue + Go 同域名部署](/ops/deploy/vue-go.html)：`ubuntu:nginx` / `ubuntu:www-data` 的站点与后端目录权限、给 `/etc/nginx` 配 ACL
- [MySQL 8.4 LTS on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)：建库建用户、备份脚本与权限
- [SSH 加固与动态 IP 白名单](/ops/security/ssh-hardening.html)：私钥 `600`、`authorized_keys`、禁止 root 登录
- [systemd / systemctl](/ops/linux/systemctl.html)：`User=`、`Group=`、`UMask=`、`AmbientCapabilities=`、看服务日志
- [服务器信息采集（sysinfo.sh）](/ops/linux/sysinfo.html)：采集脚本（只读、不用 root）可以帮你核对当前用户/目录/服务状态
- [Docker](/tools/docker.html)：安装、镜像加速、容器实例与 compose（第 13 节用 Docker 做权限实验）
