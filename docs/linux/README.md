# Linux

Linux 的目录结构、权限系统、软件包管理与日常命令，从「基础」里独立出来的一块。

<div class="card-grid">

<a class="card" href="/linux/filesystem.html">
  <h3>目录结构（FHS）</h3>
  <p>根目录总览表，按用途分组：程序与库、/etc、/dev /proc /sys、/var、/usr、用户数据与挂载点</p>
</a>

<a class="card" href="/linux/permissions.html">
  <h3>Linux 权限系统</h3>
  <p>用户/组、rwx、setuid/setgid、umask、ACL、sudo，nginx /var/www、MySQL 实战与 Docker 测试环境</p>
</a>

<a class="card" href="/linux/package-management.html">
  <h3>软件包管理（apt / yum）</h3>
  <p>源配置、apt 与 dnf/yum 命令对照、本地 deb/rpm、GPG 排错</p>
</a>

<a class="card" href="/linux/time.html">
  <h3>时间与时区</h3>
  <p>timedatectl、chrony、RTC 为什么用 UTC；ntpdate 为什么不推荐</p>
</a>

<a class="card" href="/linux/find-text.html">
  <h3>查找文件与文本</h3>
  <p>grep 递归 / 按类型搜索，find 按名字、类型、时间查找</p>
</a>

<a class="card" href="/linux/process-ports.html">
  <h3>进程与端口</h3>
  <p>lsof / ss 查端口、/proc/pid 文件表、查运行中软件的可执行文件路径</p>
</a>

<a class="card" href="/linux/compress.html">
  <h3>压缩与归档</h3>
  <p>tar 常用参数、gzip、zip / unzip、解压到指定目录</p>
</a>

<a class="card" href="/linux/disk-cleanup.html">
  <h3>磁盘与文件清理</h3>
  <p>lsblk / df 看磁盘、du 找大目录、find 按日期批量打包 / 删除 / 移动</p>
</a>

</div>

## 阅读建议

- 刚接触 Linux：先看 [目录结构（FHS）](/linux/filesystem.html)，把 `/etc`、`/proc`、`/var`、`/usr` 几块弄清楚；
- 遇到 `Permission denied`、sudo 不会配、nginx 403、MySQL 起不来：看 [Linux 权限系统](/linux/permissions.html)，按「排错五步法」走一遍；
- 装软件、换源、卸载不干净、GPG 报错：看 [软件包管理](/linux/package-management.html)；
- 忘了命令：按需查 [时间与时区](/linux/time.html)、[查找文件与文本](/linux/find-text.html)、[进程与端口](/linux/process-ports.html)、[压缩与归档](/linux/compress.html)、[磁盘与文件清理](/linux/disk-cleanup.html)。

> 字符编码、正则表达式、USB 接口、开源许可证等通用基础在 [基础知识](/foundation/)；Nginx、MySQL、部署等实战在 [开发](/dev/)、[运维](/ops/)。
