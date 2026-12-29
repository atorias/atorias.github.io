# 磁盘与文件清理

磁盘满了先看「谁占空间」再动手；`rm -rf` 之前确认路径。按日期批量处理文件时，先把 `-exec rm` 换成 `-print` **确认清单**，再执行删除。

## 查看磁盘、分区

```bash
lsblk -fp
df -hT
```

## 磁盘满了

```bash
# 根目录执行，按大小列出第一层目录
du -sh /* 2>/dev/null | sort -hr | head -n 10

# 某个目录里最大的文件
ls -lhS /tmp | head -n 20

# 查看所有目录（含子目录）的大小
du -h --max-depth=1 / | sort -hr
```

## 按日期批量处理文件

> 先把 `-exec rm` 换成 `-print` 跑一遍，**确认清单没问题**再执行删除。

```bash
# 计算早于某日期的所有文件的大小之和
find . -type f ! -newermt 2021-10-01 -exec du -b {} \; | awk '{total+=$1} END {printf "%.2f GB\n", total/1024/1024/1024}'

# 打包指定日期范围内的文件
find . -type f -newermt 2021-01-01 ! -newermt 2022-01-01 -exec tar -rvf archive2021.tar {} \;

# 删除日期范围内的文件（先 -print 确认！）
find /data/images/shebao -type f -newermt "2000-01-01" ! -newermt "2020-01-01" -exec rm {} \;

# 把日期范围内的文件移到新目录
find /data/images/shebao -type f -newermt "2000-01-01" ! -newermt "2020-01-01" -exec mv {} /home/tmp/shebao-before-2020 \;
```

> 相关：[目录结构（FHS）](/linux/filesystem.html)（`/var`、`/tmp` 为什么会长）、[压缩与归档](/linux/compress.html)（清理前先打包）、[查找文件与文本](/linux/find-text.html)（`find` 的常见用法）。
