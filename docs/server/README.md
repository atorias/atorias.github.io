# 服务器

一台机器从"刚装好"到"能长期稳定跑业务"要做的事：服务怎么管、端口怎么开、怎么编译安装、怎么加固。

<div class="card-grid">

<a class="card" href="/server/deploy/vue-go.html">
  <h3>Vue + Go 同域名部署</h3>
  <p>目录权限、systemd 托管、Nginx 443 配置、发布回滚、日志轮转</p>
</a>

<a class="card" href="/server/linux/nginx-apt.html">
  <h3>Nginx（APT 源）</h3>
  <p>官方 stable 源装 1.30.x、与 Ubuntu 包的差异、Vue + Go 反向代理</p>
</a>

<a class="card" href="/server/linux/nginx.html">
  <h3>Nginx（源码编译）</h3>
  <p>编译参数、CORS 反向代理、完整配置示例、location 匹配优先级</p>
</a>

<a class="card" href="/server/linux/systemctl.html">
  <h3>systemd / systemctl</h3>
  <p>unit 文件字段、文件搜索路径与优先级、常用指令、journalctl</p>
</a>

<a class="card" href="/server/linux/firewalld.html">
  <h3>firewalld</h3>
  <p>开端口、查状态、永久规则与 reload</p>
</a>

<a class="card" href="/server/linux/redis.html">
  <h3>Redis</h3>
  <p>加固过的 redis.service 单元文件</p>
</a>

<a class="card" href="/server/linux/network.html">
  <h3>网络与 WiFi</h3>
  <p>nmcli 连接 WiFi、查看设备与连接状态</p>
</a>

<a class="card" href="/server/linux/sysinfo.html">
  <h3>服务器信息采集（sysinfo.sh）</h3>
  <p>一条 curl 命令采集系统/CPU/内存/磁盘/网络/Nginx 依赖，只读免 root</p>
</a>

<a class="card" href="/server/security/ssh-hardening.html">
  <h3>SSH 加固与动态 IP 白名单</h3>
  <p>密钥登录、关闭密码、换端口、lhfw 自动同步腾讯云防火墙（含 uv 安装、IP 查询源与系统代理排坑）</p>
</a>

<a class="card" href="/server/security/audit.html">
  <h3>audit 审计日志</h3>
  <p>auditd 规则模板（精简 / 完整）、关键字查询与报表</p>
</a>

<a class="card" href="/server/compile/openssh.html">
  <h3>编译 OpenSSH</h3>
  <p>升级 sshd 到 9.x，含旧配置备份与服务迁移</p>
</a>

<a class="card" href="/server/compile/openssl.html">
  <h3>编译 OpenSSL</h3>
  <p>1.1.1 源码编译、替换系统库与 ldconfig</p>
</a>

<a class="card" href="/server/compile/zlib.html">
  <h3>编译 zlib</h3>
  <p>最简 zlib 编译与动态库路径登记</p>
</a>

<a class="card" href="/server/windows/windows.html">
  <h3>Windows 常用设置</h3>
  <p>Defender 占用优化、winhttp 代理、暂停更新、保留端口</p>
</a>

<a class="card" href="/server/windows/nssm.html">
  <h3>nssm 注册服务</h3>
  <p>把普通 exe 注册成 Windows 服务</p>
</a>

</div>

## 推荐路径

1. **新机器上线**：先看 [SSH 加固与动态 IP 白名单](/server/security/ssh-hardening.html)，把密码登录和端口处理掉。
2. **要装 Nginx**：直接看 [Nginx](/server/linux/nginx.html)，编译参数里已经带好了 OpenSSL、zlib 的路径约定。
3. **服务起不来**：看 [systemd / systemctl](/server/linux/systemctl.html) 的 unit 字段与 `journalctl` 部分。
