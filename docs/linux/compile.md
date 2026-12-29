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

> 相关：[软件包管理](/linux/package-management.html)、[目录结构（FHS）](/linux/filesystem.html)（`/usr/local`、`/usr/include`、`/usr/lib`）、[Linux 权限系统](/linux/permissions.html)（`/usr/local` 安装权限）、[Nginx（源码编译）](/ops/linux/nginx.html)、[OpenSSL](/ops/compile/openssl.html)、[Go](/dev/languages/go.html)。
