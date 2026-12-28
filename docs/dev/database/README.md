# 数据库

目前收录 MySQL（主要生产环境）和人大金仓 KingbaseES（国产化替代场景）。

<div class="card-grid">

<a class="card" href="/dev/database/mysql-8.4-ubuntu.html">
  <h3>MySQL 8.4 LTS on Ubuntu 24.04</h3>
  <p>从零安装的完整流程：GPG 密钥过期坑、1C1G 调参、建库、每日备份</p>
</a>

<a class="card" href="/dev/database/mysql.html">
  <h3>MySQL 安装与配置（8.0 版）</h3>
  <p>yum / dpkg / 二进制 / 源码四种安装、my.cnf 调优、忘记密码</p>
</a>

<a class="card" href="/dev/database/kingbase.html">
  <h3>人大金仓 KingbaseES</h3>
  <p>Docker 镜像部署、license 替换与有效期检查</p>
</a>

</div>

## 说明

- **新环境优先看 [MySQL 8.4 on Ubuntu 24.04](/dev/database/mysql-8.4-ubuntu.html)**：它包含 8.4 特有的变化（`mysql_native_password` 默认关闭、`authentication_policy`、`mysql_upgrade` 移除）和实测过的调参取舍。
- 8.0 那篇保留作历史参考：覆盖 yum/dpkg/二进制/源码四种装法，以及 `lower_case_table_names` 这类只在初始化阶段能改的项。
- 文档里的密码一律是**占位符**，实际落地请替换，并且不要把真实密码提交到公开仓库。
