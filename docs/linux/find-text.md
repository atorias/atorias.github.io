# 查找与文本处理

`find` 找文件，`grep` 找内容；再配合 `sed`、`awk`、`cut`、`sort`、`uniq`、`xargs` 处理文本。这是 Linux 上最常用的一组工具，下面都是高频用法。

## grep：在文件里找内容

```bash
grep -n "ssl" /etc/nginx/nginx.conf              # 显示行号
grep -rn "ssl" /etc/nginx                        # 递归目录
grep -rn --include="*.conf" "ssl" /etc/nginx     # 只搜某类文件
grep -r --exclude-dir=.git --exclude="*.log" "TODO" .   # 排除
grep -rl "listen 443" /etc/nginx                 # 只列文件名（-l）
grep -ri "error" app.log                         # 忽略大小写（-i）
grep -rnw "root" /etc                            # 整词匹配（-w）
grep -C 3 "ERROR" app.log                        # 上下各 3 行（-A 后 / -B 前）
grep -c "ERROR" app.log                          # 计数
grep -v "^#" nginx.conf                          # 反选（排除注释行）
grep -E "404|500" access.log                     # 扩展正则（-E）
grep -F "a.b[1]" file                            # 按字面量、不当正则（-F）
```

- `grep` 没匹配到返回退出码 1（脚本里注意 `grep -q ...` 与 `set -e`，见 [Bash 脚本](/linux/bash-scripting.html)）；
- 二进制文件默认只提示 `Binary file matches`：`-a` 当作文本，或 `grep -I` 跳过；
- 正则语法见 [正则表达式](/foundation/regex.html)。

## find：按名字、类型、时间、大小找文件

```bash
find /etc -type f -name "*.conf"              # 文件 + 名字
find . -type d -name node_modules             # 目录
find . -type f -iname "*.log"                 # 忽略大小写
find . -type f -not -path "*/node_modules/*"  # 排除目录
find . -type f -mtime -7                      # 7 天内修改（-mmin -30 是 30 分钟）
find . -type f -size +100M                    # 大于 100M（-size -1k 小于 1k）
find . -type f -name "*.log" -mtime +30 -print         # 先看清单（删除前务必）
find . -type f -name "*.log" -mtime +30 -delete        # 再删
find . -type f -name "*.log" -exec ls -lh {} \;        # 逐个执行（\;）
find . -type f -name "*.log" -exec rm -f {} +          # 批量传参（+，更快）
find . -type f -name "*.log" -print0 | xargs -0 rm -f  # 文件名带空格/换行也安全
find . -type l                       # 符号链接
find . -perm -4000 -type f           # SUID 文件（审计，见权限）
find . -newer file -type f           # 比 file 新
```

- `-exec ... \;` 每个文件执行一次命令；`+` 把多个文件拼在一条命令末尾；
- `xargs` 默认按空白分隔参数，要和 `find -print0` 配套用 `xargs -0`；
- 从根目录 `find /` 慢且容易刷权限错误：缩小范围或加 `2>/dev/null`。

## sed：按行替换 / 打印 / 删除（流编辑器）

```bash
sed -i 's/old/new/' file              # 每行第一处替换（-i 直接改文件）
sed -i 's/old/new/g' file             # 每行所有匹配都替换
sed -i.bak 's/old/new/g' file         # 改前备份为 file.bak
sed 's/^# *//' file | head            # 去掉行首注释（只输出，不改文件）
sed -n '1,20p' file                   # 打印 1~20 行（等价 head -20）
sed -n '/ERROR/,+3p' app.log          # 匹配行及其后 3 行（类似 grep -A3）
sed '/^$/d' file                      # 删空行
sed 's/[[:space:]]\+$//' file         # 去行尾空白（GNU sed）
sed -n '100,200p' file                # 看 100~200 行
```

- `-i` 就地修改，**先不带 `-i` 跑一遍看输出**；超大文件不适合（sed 是逐行流式处理）；
- GNU sed（Linux）支持 `\+`、`\?`，加 `-E` 用扩展正则；macOS 的 sed 是 BSD 版，选项方言不同。

## awk：按列处理（报表 / 提取字段）

```bash
awk '{print $1}' file                 # 打印每行第 1 列（默认按空格/制表符分隔）
awk -F: '{print $1, $7}' /etc/passwd  # 指定分隔符（-F:）
awk '{sum += $1} END {print sum}' nums # 求和
awk -F: '$3 >= 1000 {print $1}' /etc/passwd   # 带条件（第 3 列 >= 1000）
awk -F: 'BEGIN {print "user"} {print $1} END {print NR " lines"}' /etc/passwd
awk 'NR == 5' file                    # 第 5 行
awk '/error/ {print NR": "$0}' app.log   # 匹配 error 的行号 + 行内容
awk -v n=3 'NR <= n' file             # 传变量
```

- 内置变量：`$0` 整行、`$1…` 字段、`NF` 字段数、`NR` 行号、`FS` 输入分隔符、`OFS` 输出分隔符；
- `awk` 是一整套编程语言；日常能用 `print / 条件 / 求和 / 统计` 就够。

## cut / sort / uniq / tr / wc

```bash
cut -d: -f1 /etc/passwd              # 按 : 分隔取第 1 列
cut -c1-10 file                      # 按字符位置
sort file                            # 字典序排序
sort -n file                         # 按数字
sort -h sizes.txt                    # 人类可读的大小（1K/2M）
sort -r -k2 file                     # 倒序、按第 2 列
sort -u file                         # 排序并去重
uniq -c                              # 统计相邻重复行次数（必须先 sort！）
sort access.log | awk '{print $1}' | uniq -c | sort -nr | head   # Top IP（假设第 1 列是 IP）
tr 'a-z' 'A-Z' < file                # 大小写转换（tr 只从 stdin 读）
tr -d '\r' < win.txt > unix.txt      # 删 \r（Windows 换行）
tr -s ' ' < file                     # 压缩连续空格
wc -l / -w / -c file                 # 行数 / 单词数 / 字符数
```

`uniq` 只能去/数**相邻**的重复行，所以先 `sort`。

## 管道组合实例

```bash
# 访问日志里访问量前 10 的 IP（假设第 1 列是 IP）
awk '{print $1}' access.log | sort | uniq -c | sort -nr | head -10

# 大文件里统计某关键词出现次数
grep -o "ERROR" app.log | wc -l

# 列出一个目录中最大的 10 个文件
du -ah --max-depth=1 . 2>/dev/null | sort -hr | head -10

# 提取配置里的某项
grep -E '^\s*listen' /etc/nginx/sites-enabled/* 2>/dev/null

# 批量改名 .txt → .md（先 echo 确认！）
for f in *.txt; do [ -e "$f" ] || continue; echo mv -- "$f" "${f%.txt}.md"; done
```

## 其他常用

- `xargs -0 -n1` / `xargs -P4`（并行）；占位符 `xargs -I{} cp {} dst/`；
- `tee`：`cmd | tee out.txt`、`cmd | sudo tee /etc/file > /dev/null`；
- `diff -u a b` 看差异 / 生成 patch；`patch -p1 < x.patch`；`diff -ru dir1 dir2`；
- `jq` 处理 JSON：`curl -s url | jq '.data[].name'`（`apt install jq`）；
- `column -t` 对齐表格；`nl` 加行号；`tac` 倒序输出；`dos2unix` / `unix2dos` 转换换行；
- `rg`（ripgrep）比 grep 快很多，`fd` 类似 find，可优先用；
- 复杂逻辑交给 [Bash 脚本](/linux/bash-scripting.html) 或 `python3 -c`/脚本文件，别硬堆管道。

## 文件比较：diff / patch / comm

```bash
diff a.txt b.txt                  # 普通输出（c 改、a 增、d 删）
diff -u old.conf new.conf         # 统一格式（带上下文，能直接给 patch 用）
diff -ruN dir-old dir-new         # 递归比较目录，缺的文件当空
diff -rq dir-old dir-new          # 只报告哪些文件不同
diff -y a b                       # 并排显示（sdiff 更宽）
diff -w a b                       # 忽略空白差异
diff -i a b                       # 忽略大小写
cmp a b                           # 二进制比较，报第一个不同字节
git diff --no-index a.txt b.txt   # 临时用 git 的彩色 diff
```

```bash
# 生成补丁 → 预演 → 应用 → 回滚
diff -u old.conf new.conf > change.patch
patch --dry-run -p1 < change.patch    # 只预演，不改文件
patch -p1 < change.patch              # 应用（-p1 去掉路径里的第一层）
patch -R -p1 < change.patch           # 反向撤销
```

- 补丁头常见 `--- a/nginx.conf` / `+++ b/nginx.conf`，`-p1` 就是去掉 `a/`、`b/` 这一层；`git diff` 的输出也能这样用；
- 打补丁报 `Hunk #1 FAILED`：目标文件已改过/版本不对；先看 `.rej` 文件，别硬套；
- `comm` 比较两个**已排序**文件：`comm a b` 三列分别是只在 a、只在 b、两边都有；`comm -23 a b` 只在 a、`comm -13` 只在 b、`comm -12` 交集。配合 `sort -u` 和进程替换：

```bash
comm -23 <(sort -u a.txt) <(sort -u b.txt)   # 在 a 不在 b 的行
```

- `sort a | uniq`（或 `sort -u`）去重；`sort -t:` `-k3` 按字段排序；`paste a b` 左右合并两文件；`join -t:` 按公共字段连接（两边都要先按该字段排序）；
- 大文件比较先 `md5sum`/`sha256sum` 看是否相同，再决定要不要 diff。

## 编码与换行：iconv / dos2unix / locale

```bash
file -i file.txt                 # charset：utf-8 / us-ascii / iso-8859-1
file -bi file.txt                # 只输出 MIME 类型与字符集
cat -A file.txt | head -3        # 行尾显示为 $；CRLF 显示 ^M$；Tab 显示 ^I
head -c 3 file.txt | od -An -tx1 # UTF-8 BOM 是 ef bb bf
```

| 问题 | 表现 | 处理 |
| --- | --- | --- |
| Windows 换行 CRLF（`\r\n`） | 脚本报 `bash^M: command not found`、`\r` 出现在输出里 | `dos2unix file` 或 `sed -i 's/\r$//' file`（GNU sed） |
| UTF-8 BOM | 第一行多出不可见字符；shebang/配置键失效 | `sed -i '1s/^\xEF\xBB\xBF//' file`（确认是文本文件，先备份） |
| GBK/GB18030 → UTF-8 | 中文乱码 | `iconv -f GB18030 -t UTF-8 old.txt -o new.txt`，再 `file -i new.txt` 验证 |
| 不知道原编码 | `file -i` 只能猜 | 用浏览器/VS Code 打开看状态栏编码；或 `uchardet file`（`apt install uchardet`） |
| 终端显示乱码但文件没事 | 终端 locale 不对 | `echo $LANG $LC_ALL`、`locale`；设 `LANG=zh_CN.UTF-8` 或 `C.UTF-8` |

```bash
# 批量转换行（先备份，或确认在 git 里可回滚）
dos2unix *.sh
unix2dos note.txt
# 没有 dos2unix 时：
sed -i 's/\r$//' *.sh

# 编码转换（GB18030 覆盖 GBK；不要对二进制文件用 iconv）
iconv -f GB18030 -t UTF-8 old.txt > new.txt
iconv -l | grep -i '^GB'        # 支持的编码名

# locale：脚本/排序/日志
locale                           # 当前生效的 LANG/LC_*
locale -a | grep -i zh           # 已生成的 locale
localectl list-locales           # systemd 系统看可用 locale
sudo locale-gen zh_CN.UTF-8      # Debian/Ubuntu 生成（RHEL 用 localedef）
LANG=C.UTF-8 sort file           # 临时指定；C 按字节排序，结果最稳定
LC_ALL=C date                   # 强制英文输出，脚本解析用
```

- **脚本里**为了输出稳定，常设 `export LC_ALL=C`（或至少对 `sort` 加 `LC_ALL=C`）；中文日期/月份名会随 locale 变化；
- UTF-8 与 ASCII 兼容；`LANG=C` 时中文可能显示成 `?`，建议用 `C.UTF-8`；
- Git 仓库跨平台：换行规则用 `.gitattributes`（`* text=auto`、`*.sh text eol=lf`）统一，别靠每个人手动转；
- **不要对二进制文件**（图片、压缩包、可执行文件）做换行/编码转换；`grep -I`、`file -i` 先确认。

## 批量重命名与批处理

原则：**先打印、再执行；文件名带空格/换行时用引号与 `-print0`/`xargs -0`**。

```bash
# 1) 用循环 + 参数展开：把 .txt 改成 .md（先预览）
for f in *.txt; do printf '%s -> %s\n' "$f" "${f%.txt}.md"; done
for f in *.txt; do mv -- "$f" "${f%.txt}.md"; done

# 2) 批量加前缀 / 去空格（只针对当前目录普通文件）
for f in *.log; do mv -- "$f" "old-$f"; done
for f in *.jpg; do mv -- "$f" "${f// /_}"; done   # 空格换成下划线

# 3) rename 命令（注意发行版实现不同！）
rename --version                  # Debian/Ubuntu 是 perl 版；util-linux 版语法完全不同
rename -n 's/\.txt$/_bak.txt/' *.txt   # perl 版：-n 预览
rename 's/\.txt$/_bak.txt/' *.txt      # 确认后执行
```

```bash
# 递归批处理：find 的输出用 \0 分隔，交给 xargs -0 / while read -d ''
find . -type f -name '*.log' -print0 | xargs -0 gzip -9
find . -type f -name '*.tmp' -print0 | xargs -0 -r rm --
# 批量压缩整个目录并保留路径：tar -czf logs.tgz --files-from=...
find /var/log -type f -name '*.log' -print0 | tar -czf logs.tgz --null --files-from=-
```

- `xargs -0 -r`：`-r` 在没有输入时不执行命令（避免空跑的 `rm`/`chmod`）；
- 文件名可能以 `-` 开头时用 `--` 终止选项；目录名带空格时循环里要加引号；
- 千万级文件用 `find -exec ... +` 或 `xargs` 分批，别用 `for f in $(cat list)`（按空白分词，会拆碎文件名）；
- 一次改动大范围文件前先 `git status`/备份；`rm` 等破坏性操作先用 `-print` 或 `echo` 预览。

> 相关：[Bash 脚本基础](/linux/bash-scripting.html)（把管道写进脚本、`set -euo pipefail`）、[正则表达式](/foundation/regex.html)、[压缩与归档](/linux/compress.html)、[进程与端口](/linux/process-ports.html)、[Linux 权限系统](/linux/permissions.html)（`sudo` 与文件读写权限）、[字符编码](/foundation/character-set.html)、[常用命令速查](/linux/commands.html)。
