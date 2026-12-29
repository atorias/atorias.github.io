# Linux

给程序员的 Linux 基础：目录结构、Shell 与脚本、权限、软件包、文本处理、systemd、磁盘、网络、SSH、排错。按下面的顺序读一遍，日常开发和排查服务器问题就不靠猜了。

## 入门

<div class="card-grid">

<a class="card" href="/linux/commands.html">
  <h3>常用命令速查</h3>
  <p>按场景整理的一页高频命令：文件、文本、进程/端口、lsof 专题、权限、磁盘、网络、systemd、软件包；忘了就查</p>
</a>

<a class="card" href="/linux/filesystem.html">
  <h3>目录结构（FHS）</h3>
  <p>根目录总览表，按用途分组：程序与库、/etc、/dev /proc /sys、/var、/usr、用户数据与挂载点</p>
</a>

<a class="card" href="/linux/shell.html">
  <h3>Shell 与命令行基础</h3>
  <p>登录读哪些配置、环境变量与 PATH、引号与转义、重定向与管道、退出码、快捷键、常见报错</p>
</a>

<a class="card" href="/linux/permissions.html">
  <h3>Linux 权限系统</h3>
  <p>用户/组、rwx、setuid/setgid、umask、ACL、sudo，nginx /var/www、MySQL 实战与 Docker 测试环境</p>
</a>

<a class="card" href="/linux/package-management.html">
  <h3>软件包管理（apt / yum）</h3>
  <p>源配置、apt 与 dnf/yum 命令对照、本地 deb/rpm、GPG 排错</p>
</a>

<a class="card" href="/linux/compile.html">
  <h3>编译、动态库与依赖</h3>
  <p>gcc/make/CMake、静态库与 .so、ldd / rpath / LD_LIBRARY_PATH、-dev 包与找不到库的排错</p>
</a>

</div>

## 日常操作

<div class="card-grid">

<a class="card" href="/linux/find-text.html">
  <h3>查找与文本处理</h3>
  <p>find / grep 速查，sed / awk / cut / sort / uniq / tr / xargs 管道组合</p>
</a>

<a class="card" href="/linux/compress.html">
  <h3>压缩与归档</h3>
  <p>tar 常用参数、gzip、zip / unzip、解压到指定目录</p>
</a>

<a class="card" href="/linux/time.html">
  <h3>时间与时区</h3>
  <p>timedatectl、chrony、RTC 为什么用 UTC；ntpdate 为什么不推荐</p>
</a>

<a class="card" href="/linux/cron.html">
  <h3>定时任务（cron / systemd timer）</h3>
  <p>crontab 语法、系统级 cron、PATH/日志/并发三个坑、systemd timer</p>
</a>

<a class="card" href="/linux/vim.html">
  <h3>Vim 速查</h3>
  <p>模式、移动、编辑、查找替换、保存退出、最小 .vimrc</p>
</a>

</div>

## 系统与网络

<div class="card-grid">

<a class="card" href="/linux/process-ports.html">
  <h3>进程与端口</h3>
  <p>lsof / ss 查端口、/proc/pid 文件表、查运行中软件的路径、信号与作业控制</p>
</a>

<a class="card" href="/linux/systemd.html">
  <h3>systemd 与系统启动</h3>
  <p>开机流程、unit / target、写自定义 service、systemctl、journalctl</p>
</a>

<a class="card" href="/linux/filesystems.html">
  <h3>磁盘、分区与文件系统</h3>
  <p>lsblk / fdisk / mkfs / mount / fstab、df 与 du 不一致、inode、软硬链接、LVM 简介</p>
</a>

<a class="card" href="/linux/disk-cleanup.html">
  <h3>磁盘与文件清理</h3>
  <p>lsblk / df 看磁盘、du 找大目录、find 按日期批量打包 / 删除 / 移动</p>
</a>

<a class="card" href="/linux/network.html">
  <h3>网络基础与排查</h3>
  <p>ip / ss / dig / curl / nc / tcpdump，按“地址 → DNS → 端口 → 服务 → 防火墙”排错</p>
</a>

<a class="card" href="/linux/ssh.html">
  <h3>SSH 与远程操作</h3>
  <p>密钥登录、~/.ssh/config、scp/rsync、端口转发、tmux 保持长任务、常见报错</p>
</a>

<a class="card" href="/linux/logs-debug.html">
  <h3>日志与性能排错</h3>
  <p>journalctl / 日志位置、top / free / vmstat / iostat / lsof / strace、分层排查思路</p>
</a>

</div>

## 推荐学习路线（学完能做什么）

1. **先有地图**：[目录结构（FHS）](/linux/filesystem.html) + [Shell 与命令行基础](/linux/shell.html)——知道配置/日志/数据/程序分别在哪儿，命令的管道、重定向、退出码怎么接；忘了命令就翻 [常用命令速查](/linux/commands.html)（含 `lsof` 专题）。
2. **权限（面试/线上高频）**：[Linux 权限系统](/linux/permissions.html)——能独立搞定 sudo、"Permission denied"、nginx 403、MySQL 用户与目录权限，还能用 Docker 复现实验。
3. **装东西与编译**：[软件包管理](/linux/package-management.html) + [编译、动态库与依赖](/linux/compile.html)——换源、装 `-dev`、源码编译、解决 "找不到 .so / 头文件"。
4. **日常效率**：[查找与文本处理](/linux/find-text.html)、[压缩与归档](/linux/compress.html)、[时间与时区](/linux/time.html)、[定时任务](/linux/cron.html)、[Vim 速查](/linux/vim.html)——覆盖 80% 的日常操作。
5. **系统与排错链**：[进程与端口](/linux/process-ports.html) → [systemd 与系统启动](/linux/systemd.html) → [磁盘、分区与文件系统](/linux/filesystems.html) → [网络基础与排查](/linux/network.html) → [SSH 与远程操作](/linux/ssh.html) → [日志与性能排错](/linux/logs-debug.html)。

学完之后应该能做到：

- 看懂 `/etc`、`/proc`、`/var`、`/usr` 的分工，能快速定位配置文件、日志、数据、可执行文件；
- 看懂 `ls -l` 每一位，会用 `id`、`sudo -u`、`getfacl`、`namei -l` 排查权限；正确配置 nginx `/var/www` 与 mysql 数据目录；
- 写 30~100 行的 Bash 脚本：参数、判断、循环、函数、`set -euo pipefail`、`trap`、日志；
- 用 `grep/find/sed/awk/cut/sort/uniq/xargs` 做文本统计与批处理；
- 看懂 `systemctl status` / `journalctl -u`，能写自定义 systemd service，知道开机流程；
- 用 `ip / ss / dig / curl / nc / tcpdump` 按顺序定位网络问题；
- 看懂磁盘/分区/挂载、`df` 与 `du` 的差异、inode 满、软硬链接；
- 用 `top / free / vmstat / iostat / strace / lsof / dmesg` 定位 CPU/内存/IO/句柄问题；
- 日常 SSH 密钥登录、rsync 同步、端口转发、tmux 跑长任务。

> 通用基础（字符编码、正则表达式、USB 接口、开源许可证）在 [基础知识](/foundation/)；Nginx、MySQL、Redis、部署等实战在 [开发](/dev/)、[运维](/ops/)；Docker 在 [工具](/tools/docker.html)。
