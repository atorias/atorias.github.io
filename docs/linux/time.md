# 时间与时区

服务器时间不对会连锁出各种问题：日志时间错乱、TLS 证书校验失败、定时任务不按点跑、带过期时间的 token / 签名失效。日常用 `timedatectl` 足够；要更高精度、或者 RHEL 系习惯用 chrony。

## timedatectl（系统自带）

```bash
# 查看时间、时区、NTP 同步状态
timedatectl

# 时区设为上海
sudo timedatectl set-timezone Asia/Shanghai

# 开启网络自动校时（Ubuntu 默认 systemd-timesyncd）
sudo timedatectl set-ntp true
```

> 硬件时钟（RTC）建议保持 **UTC**。只有在和 Windows 双系统、且 Windows 把硬件时钟当本地时间时，才需要 `sudo timedatectl set-local-rtc 1`。

## chrony（精度更高，企业发行版默认）

```bash
sudo apt install -y chrony     # Debian / Ubuntu
sudo dnf install -y chrony     # RHEL 系
sudo systemctl enable --now chrony
chronyc tracking               # 看同步状态
chronyc sources -v
```

## 旧方案：ntpdate（不推荐长期用）

旧的 `ntpdate` 方案（Ubuntu 22.04+ 默认不带，不推荐长期用）：

```bash
sudo ntpdate -u cn.ntp.org.cn
# crontab -e 里加一条定时校时：
*/20 * * * * /usr/sbin/ntpdate cn.ntp.org.cn > /dev/null 2>&1
```

> 时间/时区不对，先 `timedatectl` 看三行：`Local time`、`Time zone`、`NTP synchronized`。`timedatectl set-time` 手动改时间前要先 `set-ntp false`，否则会被 NTP 拉回去；生产上更推荐把 NTP 配对，而不是手动改时间。
