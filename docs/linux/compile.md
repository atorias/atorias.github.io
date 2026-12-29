# 编译、动态库与依赖

作为程序员，难免要源码编译安装，或排查“程序找不到 `.so` / 头文件”。这一页讲清编译链条、静态/动态库、`ldd` / rpath / `LD_LIBRARY_PATH`、`make` / `cmake` 和 `-dev/-devel` 包。具体软件的编译（Nginx、OpenSSL 等）见各自文档。

## 1. 从源码到可执行文件

```text
源码(.c/.cpp) ──预处理/编译──▶ 目标文件(.o) ──链接(ld)──▶ 可执行文件 / 共享库(.so) / 静态库(.a)
```

```bash
gcc -Wall -O2 -o hello hello.c          # 一步：编译 + 链接
gcc -c -o hello.o hello.c               # 只编译
gcc -o hello hello.o -lm                # 链接（-l 指定库）
g++ -std=c++17 -o app main.cpp util.cpp
gcc -g -O0 -o debug_app app.c           # 调试：-g 带符号、-O0 不优化
gcc -I/path/include -L/path/lib -lfoo -o app main.c   # 头文件 / 库搜索路径
```

- `-I` 头文件目录、`-L` 库目录、`-lfoo` 链接 `libfoo.so`（或 `libfoo.a`）、`-pthread` 多线程、`-lm` 数学库；
- `-Wall -Wextra` 开警告，`-Werror` 警告变错误；
- 老式源码包三步：`./configure --prefix=/usr/local`（`--help` 看可配项）→ `make` → `sudo make install`；依赖装在非默认路径时用 `CFLAGS=-I... LDFLAGS=-L...` 或 `PKG_CONFIG_PATH`。

## 2. 静态库 vs 动态库

| | 静态库 `.a` | 动态库（共享库）`.so` |
| --- | --- | --- |
| 链接时机 | 编译时把代码拷进可执行文件 | 引用，运行时加载；多个进程共享同一份内存映射 |
| 优点 | 可执行文件独立部署，没有“找不到 .so” | 体积小、可单独升级库（ABI 兼容时）、多进程共享 |
| 缺点 | 可执行文件大、库修复要重新链接 | 运行时依赖与版本问题（用 `ldd` 排） |
| 典型 | `libz.a` | `libz.so`（`libfoo.so.1.2.3` + 软链 `libfoo.so.1` / `libfoo.so`） |

- 开发需要 `libfoo.so` 软链接（`-dev` / `-devel` 包会装好）；运行时需要 SONAME（如 `libfoo.so.1`）；
- 共享库搜索顺序（简化）：`DT_RPATH`（已废弃）→ 环境变量 `LD_LIBRARY_PATH` → `DT_RUNPATH`（`-Wl,-rpath` 编译进程序）→ `/etc/ld.so.cache`（`ldconfig` 维护，配置在 `/etc/ld.so.conf.d/*.conf`）→ `/lib`、`/usr/lib` 等默认目录；
- `ldd ./app` 看运行时需要的 `.so` 以及解析到哪个路径（**ldd 会实际运行加载器，别对不可信二进制用**；替代：`objdump -p app | grep NEEDED` 或 `readelf -d`）；
- `ldd ./app | grep "not found"` = 缺库；`ldconfig -p | grep libssl` 看缓存里有哪些；装了库仍找不到 → `sudo ldconfig`、检查 `/etc/ld.so.conf.d/`，或临时 `LD_LIBRARY_PATH=/opt/openssl/lib ./app`（**不要**长期 export 到系统环境，会污染其他程序；优先 rpath 或 ld.so.conf）；
- `-Wl,-rpath,'$ORIGIN/lib'` 让程序从自己目录的 `lib/` 找库（相对路径部署友好）；`patchelf --set-rpath` 可改已编译的二进制。

## 3. 编译安装的三条路

**Autotools（configure）**

```bash
wget https://example.com/foo-1.2.tar.gz
tar -xzf foo-1.2.tar.gz && cd foo-1.2
./configure --prefix=/usr/local           # 看输出：缺依赖会在这里报出来
make -j"$(nproc)"
sudo make install
```

**CMake**

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/usr/local
cmake --build build -j"$(nproc)"
sudo cmake --install build
# 老写法：mkdir build && cd build && cmake .. && make && sudo make install
```

**自带工具链（Go / Rust）**：`go build`、`cargo build --release`，多数产出静态自包含二进制（见 [Go](/dev/languages/go.html)），部署时少很多 `.so` 烦恼。

- `make -j$(nproc)` 并行编译；`make clean` 清理；`make -n` 只看要执行什么；
- 装到 `/usr/local`（默认前缀）一般不和包管理器冲突；卸载靠 `make uninstall`（不一定有）或手动删，或一开始就用发行版包 / 容器；
- `DESTDIR=/tmp/stage make install` 可把安装内容暂存到别处（打包用）；
- 看 `README` / `INSTALL`；编译报 `No such file or directory: xxx.h` → 缺 `-dev` / `-devel` 包（Debian/Ubuntu 后缀 `-dev`，RHEL 后缀 `-devel`），如 `libssl-dev`、`pkg-config`、`build-essential`；RHEL：`yum groupinstall "Development Tools"`。

## 4. 头文件、pkg-config 与依赖

```bash
gcc ... $(pkg-config --cflags --libs openssl)     # 自动给出 -I / -L / -l
pkg-config --modversion openssl                   # 版本
PKG_CONFIG_PATH=/opt/openssl/lib/pkgconfig pkg-config --cflags openssl
dpkg -S /usr/include/openssl/ssl.h                # Debian 系：头文件属于哪个包
rpm -qf /usr/include/openssl/ssl.h                # RHEL 系
apt-cache search libfoo-dev; dnf provides '*/foo.h'
```

- 编译时找不到 `xxx.h` → 装对应的 `-dev`；运行时找不到 `.so` → 装运行时包，或源码编译的库装在 `/usr/local` 却没进 ld 缓存（`/etc/ld.so.conf.d/local.conf` 写 `/usr/local/lib` 后 `sudo ldconfig`）；
- `pkg-config` 读 `*.pc` 文件（`/usr/lib/x86_64-linux-gnu/pkgconfig`、`/usr/local/lib/pkgconfig` 等）；源码编译的库装到非默认前缀时设 `PKG_CONFIG_PATH`；
- autotools 工程排错看 `config.log`（依赖检测失败的细节都在里面）。

## 5. 运行时加载与调试

```bash
ldd ./app | grep -E 'not found|=> /opt'
LD_DEBUG=libs ./app 2>&1 | head -50      # 打印动态链接器搜索库的过程（排查找错库）
LD_LIBRARY_PATH=/opt/foo/lib ./app       # 临时指定库路径（只影响这一条命令）
objdump -T ./app | grep GLIBC_2.34       # 需要哪些符号版本
strings ./app | grep -i version
```

- `GLIBC_2.34 not found`：程序在更新 glibc 的机器上编译、在旧系统运行 → 在旧系统/兼容容器里编译，或用静态链接（musl 工具链）或容器化部署；
- `error while loading shared libraries: libfoo.so.1: cannot open shared object file`：`ldd ./app` 和 `LD_DEBUG=libs` 会告诉你它在哪些目录找过；
- 替换了某个 `.so` 后程序崩：ABI 不兼容（保持 SONAME 与符号版本）；用发行版包管理升级最稳。

## 6. 交叉编译 / 多平台

```bash
# Go：在任何平台给 Linux 编译（见 dev/languages/go.html）
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -o app
gcc -m32 -o app32 app.c                  # 32 位（需 gcc-multilib）
aarch64-linux-gnu-gcc -o app_arm app.c   # ARM（需交叉工具链）
```

- 涉及第三方动态库的交叉编译较繁琐（需要目标平台的 sysroot/库）；Go/Rust 静态自包含构建省心；
- 在容器里编译（多阶段构建）能保证与运行环境一致，避免“我这能跑”。

## 7. 排错清单

| 现象 | 先查 |
| --- | --- |
| `fatal error: foo.h: No such file or directory` | 缺 `libfoo-dev` / `libfoo-devel`；`-I` 路径或 prefix 不对 |
| `cannot find -lfoo` | 缺 `.so`（装 `-dev` 包）或 `-L` 路径不对；`ldconfig` / `PKG_CONFIG_PATH`；看 `config.log` |
| 运行报 `libfoo.so.1: cannot open shared object file` | `ldd ./app` 缺哪个；`ldconfig -p`；`LD_LIBRARY_PATH` / rpath；运行时包装了吗 |
| 段错误 / 崩溃 | `-g -O0` 重编，`gdb ./app`，`ulimit -c unlimited` 生成 core 看栈，`dmesg` 看段错误/killed |
| `make: *** No targets specified` | 没先 `./configure` 或没有 Makefile；看 README |
| 装不上（权限） | `/usr/local` 要 sudo；或 `--prefix=$HOME/.local` 装到用户目录并配 PATH / `LD_LIBRARY_PATH` |
| 编译很慢 / 内存爆 | `-j` 调小；容器内存限制；临时加 swap |

## 8. gdb 基础：崩溃与卡死时看什么

先编译出带符号、不优化的程序再调试：

```bash
gcc -g -O0 -o demo demo.c
gdb ./demo
```

| gdb 命令 | 作用 |
| --- | --- |
| `run [args]` | 运行（可带参数）；`run < input.txt` |
| `break main` / `break file.c:42` / `b func` | 下断点；`info breakpoints` 查看；`delete 1` 删除 |
| `next`（`n`） / `step`（`s`） | 单步跳过 / 进入函数 |
| `continue`（`c`） | 继续运行到下一个断点 |
| `bt` | 当前调用栈（backtrace）；`bt full` 带局部变量 |
| `frame 2` | 切到栈帧 2；`up`/`down` |
| `list` | 看源码上下文 |
| `print x`（`p`） | 打印变量；`p *ptr`、`p arr[0]@10`、`p/x` 十六进制 |
| `info locals` / `info args` | 当前函数的局部变量/参数 |
| `watch x` | 监视变量被修改时停下 |
| `x/16gx addr` | 看内存 |
| `thread apply all bt` | 多线程程序看所有线程栈 |
| `attach <pid>` / `detach` | 附加到运行中进程；`gdb -p <pid>` 也可 |
| `quit` | 退出 |

**core dump（程序崩溃现场）：**

```bash
ulimit -c unlimited                   # 允许生成 core（仅当前 shell 生效）
cat /proc/sys/kernel/core_pattern     # 看 core 写到哪：可能是 core、也可能是 systemd-coredump
# systemd 系统：
coredumpctl list                      # 最近的崩溃记录
coredumpctl info <PID>                # 概要
coredumpctl debug <PID>               # 用 gdb 打开
```

- `bt` 里 `??` 多是没有符号/被优化掉了：用 `-g -O0` 重编；系统库可装 `-dbg`/`-debuginfo` 包；
- 线上程序崩溃：`coredumpctl` 或用 `gdb -p <pid>` 前先确认 ptrace 限制（`/proc/sys/kernel/yama/ptrace_scope`，Ubuntu 默认 1 只允许父进程/root attach；临时 `sysctl -w kernel.yama.ptrace_scope=0` 不要长期开）；
- **不要在生产随意 `gdb -p` 卡住进程**；先 `strace -p`/日志定位，调试完 `detach`。

## 9. 二进制分析：nm / objdump / readelf / strings

| 命令 | 看什么 |
| --- | --- |
| `file app` | ELF 类型、架构、是否动态链接、是否 stripped |
| `ldd app` | 运行时依赖哪些 `.so`、有没有 not found（只对动态可执行文件；不要对不可信二进制直接运行 ldd——历史上 ldd 可能执行程序，安全场景用 `objdump -p app \| grep NEEDED`） |
| `nm -C app` | 符号表（函数/全局变量）；`-D` 看动态符号；`-u` 未定义；stripped 后没有 |
| `objdump -d app` | 反汇编；`objdump -d --disassemble=func app` 只反汇编某函数 |
| `objdump -T app` | 动态符号表（导入/导出） |
| `objdump -p app` | ELF program headers：`NEEDED`、`RPATH`、`RUNPATH`、`INTERP` |
| `readelf -h app` | ELF 头（架构、类型、入口） |
| `readelf -d app` | 动态段：`NEEDED`、`RPATH`、`RUNPATH` |
| `readelf -s app` | 符号表；`-W` 不折行 |
| `readelf -S app` | 段表 |
| `readelf --debug-dump=info app` | 调试信息（有 `-g` 时） |
| `strings app` | 可打印字符串：版本号、错误信息、路径、URL |
| `objcopy --only-keep-debug app app.debug` | 分离调试符号；发布时 strip 可执行文件，符号另存 |

```bash
gcc -g -O0 -o app main.c
nm -C app | grep -i main
readelf -d app | grep -E 'NEEDED|RPATH|RUNPATH'
objdump -d --disassemble=main app | head -40
strip -o app-stripped app         # 去掉符号（注意：调试/分析前先保留原文件）
file app-stripped
```

- `-g` 生成 DWARF 调试信息；`strip` 后 `nm` 报 `no symbols`，`gdb` 看不到变量名，但 `objdump -d`、`strings`、`readelf` 仍可用；
- `gcc -Wl,--build-id` 生成 build-id，方便从 `/usr/lib/debug/.build-id` 找对应调试文件；发行版打包一般这样做；
- 定位「程序到底链接了哪个库」：`LD_DEBUG=libs ./app 2>&1 | grep search`；`ldd` 看当前解析结果（注意 `LD_LIBRARY_PATH`、rpath、ldconfig 缓存都会影响，见上文第 5 节）。

## 10. Makefile 基础

`make` 按依赖关系更新文件；**recipe 行必须以 Tab 开头**（空格会报 `missing separator`）。

```makefile
# 变量（:= 立即展开，?= 未定义才赋值）
CC      := gcc
CFLAGS  := -Wall -Wextra -O2
LDFLAGS := -lm
TARGET  := app
SRCS    := $(wildcard *.c)
OBJS    := $(SRCS:.c=.o)

# 最终目标
$(TARGET): $(OBJS)
	$(CC) -o $@ $(OBJS) $(LDFLAGS)

# 模式规则：每个 .c 编译成 .o
%.o: %.c
	$(CC) $(CFLAGS) -c $< -o $@

# 伪目标：不产生同名文件，始终执行
.PHONY: all clean
all: $(TARGET)

clean:
	$(RM) $(TARGET) $(OBJS)
```

```bash
make                 # 默认第一个目标
make -n              # 只打印命令不执行（dry-run）
make -j4             # 并行 4 个任务（核数用 nproc）
make clean
make CFLAGS="-Wall -g -O0"   # 命令行覆盖变量
```

| 自动变量 | 含义 |
| --- | --- |
| `$@` | 当前目标名 |
| `$<` | 第一个依赖 |
| `$^` | 所有依赖（去重） |
| `$?` | 比目标新的依赖 |
| `$*` | 模式规则中的词干 |

- C/C++ 工程大了用 CMake 生成 Makefile/Ninja（`cmake -S . -B build -G Ninja && cmake --build build -j`）；小工具/脚本仓库用 Makefile 做「安装/清理/测试」入口；
- 缩进确认：编辑器不要用空格替换 Tab；`cat -A Makefile | head` 看 `^I`；
- `make -p` 看所有内置规则/变量；`make -d` 调试依赖；`MAKEFLAGS` 环境变量；
- `DESTDIR` 用于安装到临时根目录（打包）：`make DESTDIR=/tmp/pkg install`。

## 11. 并行编译、ccache 与内存控制

```bash
nproc                              # CPU 核数
make -j"$(nproc)"                  # 一般并行编译
free -h                            # 看可用内存；OOM 常发生在并行链接大项目/模板实例化
dmesg -T | grep -iE 'oom|killed process' | tail    # 上次是否被 OOM 杀
ccache --version                   # 增量缓存（编译同一份源码更快）
ccache -s                          # 命中率与缓存大小
```

- **并行度不是越高越好**：`-j$(nproc)` 在 C++ 大工程/链接阶段可能吃满内存触发 OOM；用 `-j2`~`-j4` 或 `ninja -j 2` 试；生成器可用 `CMAKE_BUILD_PARALLEL_LEVEL=4`；
- **ccache**：`apt install ccache` 后 `export CC="ccache gcc"`，或 CMake `-DCMAKE_C_COMPILER_LAUNCHER=ccache -DCMAKE_CXX_COMPILER_LAUNCHER=ccache`；`ccache -C` 清缓存；
- **Ninja**：`cmake -G Ninja` 通常比 Make 快；`ninja -t compdb` 生成编译数据库给 clangd；
- **低内存机器**：加 swap（`fallocate -l 2G /swapfile`、`chmod 600`、`mkswap`、`swapon`，见 [高级存储](/linux/storage-advanced.html)）；减少并行度；交叉编译上大内存机器；用 `-g0` 或分离调试符号减少体积（注意保留可调试版本）；
- **编译缓存/构建目录**：`build/` 通常放 `.gitignore`；不要提交 `.o`、`.so`、`.a`、`CMakeCache.txt`、`ccache` 目录。

> 相关：[软件包管理](/linux/package-management.html)、[目录结构（FHS）](/linux/filesystem.html)（`/usr/local`、`/usr/include`、`/usr/lib`）、[Linux 权限系统](/linux/permissions.html)（`/usr/local` 安装权限）、[Nginx（源码编译）](/ops/linux/nginx.html)、[OpenSSL](/ops/compile/openssl.html)、[Go](/dev/languages/go.html)、[Bash 脚本基础](/linux/bash-scripting.html)、[性能监控与调优](/linux/performance.html)。
