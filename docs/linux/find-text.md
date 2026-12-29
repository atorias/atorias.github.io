# 查找文件与文本

`find` 找文件（按名字、类型、时间、大小），`grep` 找文件里的内容。日常记住最常用的几种组合即可。

```bash
# 搜索一个文件的内容（-n 显示行号）
grep -n "ssl" /etc/nginx/nginx.conf

# 递归搜索整个目录
grep -rn "ssl" /etc/nginx

# 只搜某种类型的文件
grep -rn --include="*.conf" "ssl" /etc/nginx

# 按文件名查找
find / -type f -name nginx.conf
find / -type f -name "*.txt"

# 查找目录
find / -type d -name nginx

# 7 天内修改过的文件
find . -type f -mtime -7

# 按内容查找（找哪些文件里写了某字符串）
grep -rl "listen 443" /etc/nginx
```

- `find /` 从根目录找会慢，还会刷出一堆 `Permission denied`：缩小目录范围，或加 `2>/dev/null`；
- 要正则匹配内容用 `grep -E`（扩展正则；`-P` 是 Perl 正则，不是每个环境都有）；
- `grep` 默认按“基本正则”，`.` `*` `[]` 之外的写法要小心——语法规则见 [正则表达式](/foundation/regex.html)；
- 按日期批量处理文件见 [磁盘与文件清理](/linux/disk-cleanup.html)。
