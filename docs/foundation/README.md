# 基础知识

通用基础知识：字符怎么变成字节、命令怎么写（正则）、接口与许可证速查。这部分内容不常变，但每次都要查。

> Linux 相关（目录结构、权限系统、软件包管理、时间/查找/进程/压缩/磁盘清理）已经独立到 [Linux](/linux/) 分区。

<div class="card-grid">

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

- 遇到过乱码、`utf8mb4`、Excel 导出的 CSV 编码问题：看 [字符编码](/foundation/character-set.html)。
- 写 `grep` / `find` / Nginx `location` 卡住：看 [正则表达式](/foundation/regex.html)。
- Linux 的目录结构、权限、软件包与常用命令：去独立的 [Linux](/linux/) 分区（[目录结构（FHS）](/linux/filesystem.html)、[权限系统](/linux/permissions.html)、[软件包管理](/linux/package-management.html) 等）。
