# 基础知识

操作系统怎么组织文件、字符怎么变成字节、命令怎么写、工具怎么配。这部分内容不常变，但每次都要查。

<div class="card-grid">

<a class="card" href="/foundation/linux.html">
  <h3>Linux 系统</h3>
  <p>目录结构（FHS 分组速查）、时间同步、文件与进程排查、压缩、磁盘清理</p>
</a>

<a class="card" href="/foundation/package-management.html">
  <h3>软件包管理（apt / yum）</h3>
  <p>源配置、apt 与 dnf/yum 命令对照、本地 deb/rpm、GPG 排错</p>
</a>

<a class="card" href="/foundation/permissions.html">
  <h3>Linux 权限系统</h3>
  <p>用户/组、rwx、setuid/setgid、umask、ACL、sudo，nginx /var/www、MySQL 实战与 Docker 测试环境</p>
</a>

<a class="card" href="/foundation/character-set.html">
  <h3>字符编码</h3>
  <p>ASCII → GB2312 → Unicode → UTF-8 的演进，BOM 与大端小端</p>
</a>

<a class="card" href="/foundation/regex.html">
  <h3>正则表达式</h3>
  <p>元字符速查、常用表达式、在线测试工具</p>
</a>

<a class="card" href="/foundation/usb.html">
  <h3>USB 接口</h3>
  <p>各代 USB 接口类型对照图</p>
</a>

<a class="card" href="/foundation/license.html">
  <h3>开源许可证</h3>
  <p>SPDX 许可证列表入口</p>
</a>

</div>

## 阅读建议

- 刚接触 Linux：先看 [Linux 系统](/foundation/linux.html)，重点是把 `/etc`、`/proc`、`/var` 三块弄清楚。
- 遇到 `Permission denied`、sudo 不会配、nginx 403、MySQL 起不来：看 [Linux 权限系统](/foundation/permissions.html)，按「排错五步法」走一遍。
- 装软件、换源、卸载不干净、GPG 报错：看 [软件包管理](/foundation/package-management.html)。
- 遇到过乱码、`utf8mb4`、Excel 导出的 CSV 编码问题：看 [字符编码](/foundation/character-set.html)。
- 写 `grep` / `find` / Nginx `location` 卡住：看 [正则表达式](/foundation/regex.html)。
