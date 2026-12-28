# 开发

前端、语言、数据库的日常笔记：页面怎么在手机上排好、npm 版本怎么写、Laravel 的模型关系怎么建、MySQL 8.4 怎么装。

<div class="card-grid">

<a class="card" href="/dev/frontend/mobile-layout.html">
  <h3>移动端布局</h3>
  <p>物理像素 / 逻辑像素 / dpr / ppi，三种 viewport 与 meta 配置</p>
</a>

<a class="card" href="/dev/frontend/npm/package.html">
  <h3>package.json</h3>
  <p>字段含义：name、version、dependencies、bin、overrides、workspaces</p>
</a>

<a class="card" href="/dev/frontend/npm/dependency.html">
  <h3>语义化版本与 semver</h3>
  <p>^ 与 ~ 的区别、预发布版本规则、范围语法与常用 API</p>
</a>

<a class="card" href="/dev/languages/php.html">
  <h3>PHP / Laravel</h3>
  <p>PHP 7.4 安装、php-fpm 与 php.ini 调优、Eloquent 的九种关系</p>
</a>

<a class="card" href="/dev/languages/go.html">
  <h3>Go</h3>
  <p>Windows 下交叉编译到 Linux</p>
</a>

<a class="card" href="/dev/languages/assembly.html">
  <h3>汇编</h3>
  <p>开发环境与工具链（内容待补充）</p>
</a>

</div>

## 数据库

<div class="card-grid">

<a class="card" href="/dev/database/mysql-8.4-ubuntu.html">
  <h3>MySQL 8.4 LTS on Ubuntu 24.04</h3>
  <p>官方 APT 源安装、GPG 过期坑、1C1G 调参、每日备份</p>
</a>

<a class="card" href="/dev/database/mysql.html">
  <h3>MySQL 安装与配置（8.0 版）</h3>
  <p>yum / dpkg / 二进制 / 源码四种安装、my.cnf 调优</p>
</a>

<a class="card" href="/dev/database/kingbase.html">
  <h3>人大金仓 KingbaseES</h3>
  <p>Docker 镜像部署、license 替换与有效期检查</p>
</a>

<a class="card" href="/dev/database/">
  <h3>数据库概览</h3>
  <p>这个领域的入口页</p>
</a>

</div>

## 说明

[package.json](/dev/frontend/npm/package.html) 和 [语义化版本](/dev/frontend/npm/dependency.html) 两篇是 npm 官方文档的摘录，篇幅很长，适合当字典查，不适合从头读。
