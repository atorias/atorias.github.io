# 开发环境与常用工具

把个人开发环境做成可复制、可恢复的一套：dotfiles 版本化、tmux/SSH/Git 配置、语言版本管理、命令行工具集、远程开发与 WSL2。**dotfiles 里不放密钥/口令**。

## 1. dotfiles：把配置放进 Git

**常见点文件：**

| 文件 | 内容 |
| --- | --- |
| `~/.bashrc` / `~/.zshrc` | 交互 shell：alias、PATH、提示符、补全、工具初始化 |
| `~/.bash_profile` / `~/.profile` | 登录环境（一般只 source `~/.bashrc`/`~/.zshrc`） |
| `~/.vimrc` / `~/.config/nvim/` | 编辑器 |
| `~/.gitconfig` | Git 用户、别名、换行、签名、凭据 |
| `~/.ssh/config` | SSH 别名/跳板/密钥（**私钥不入库**） |
| `~/.tmux.conf` / `~/.config/tmux/` | tmux |
| `~/.config/<tool>/` | starship、ripgrep、git-delta、gh 等 |

**仓库结构（示例）+ 用 GNU stow 建软链：**

```text
dotfiles/
├── bash/.bashrc
├── git/.gitconfig
├── vim/.vimrc
├── ssh/config              # 不含私钥；Host/User/Port/IdentityFile 路径
├── tmux/.tmux.conf
└── bin/                    # 自己的脚本
```

```bash
git clone <你的dotfiles仓库> ~/dotfiles
cd ~/dotfiles
sudo apt install stow         # 或 dnf install stow
stow -v bash git vim ssh tmux   # 把各包里的文件软链到 ~/，目录结构按目标相对路径
# 撤销：stow -D bash；模拟：stow -n -v ...
```

- stow 把 `~/dotfiles/bash/.bashrc` 软链到 `~/.bashrc`；已有同名文件会冲突（先备份/移走）；也可以自己写 `install.sh` 做 `ln -sfn`（同样要处理已有文件）；
- **不要直接 `git init ~` 然后 `git add -A`**：会扫到缓存/密钥/大文件；只把要管理的配置放独立目录，`.gitignore` 排除 `*.key`、`*.pem`、`.env`、`known_hosts`、`authorized_keys`、`history`；
- `ssh/config` 可以进仓库（主机别名/端口/IdentityFile 路径），**私钥、`.ssh/id_*`、agent/known_hosts 不进**；不同机器的主机/路径/环境用 `Host` 分组或模板（`1password`/`sops`/`chezmoi`/`dotbot` 等工具可选，规模小用 stow 就够）；
- 新机器初始化顺序：装包 → 克隆 dotfiles → stow → 生成 SSH 密钥/授权（密钥从安全渠道拷贝或新生成）→ 登录/配置语言环境 → 验证（`bash -n ~/.bashrc`、`git config --list`、`ssh -G host`）；
- shell 配置保持轻量：启动慢用 `time bash -l -c exit`/`zsh -i -c exit` 排查；不要在 `.bashrc` 里放交互式命令/网络请求；
- 修改后先 `bash -n`/`zsh -n` 校验；备份现有配置：`mv ~/.bashrc ~/.bashrc.bak` 再 stow。

## 2. Shell 选择与提示符

| Shell | 特点 | 适用 |
| --- | --- | --- |
| **bash** | 几乎所有 Linux 默认；POSIX 脚本兼容；本教程脚本以它为准 | 服务器、脚本、默认选择 |
| **zsh** | 补全/插件生态强（oh-my-zsh、zinit、powerlevel10k） | 个人终端；注意脚本仍写 bash/sh |
| **fish** | 开箱友好、语法不同（不兼容 POSIX） | 交互使用；不适合直接写 bash 脚本/`source` 语法不同 |
| **dash** | 极小、快（Ubuntu `/bin/sh`） | 系统启动脚本；写 `sh` 脚本要测 dash 兼容 |

```bash
# 换默认 shell（需要用户 shell 在 /etc/shells 中）
chsh -s "$(command -v zsh)"
# 或 sudo usermod -s /usr/bin/zsh <用户>；重新登录生效
echo "$SHELL"
# 最小提示符/补全在 ~/.bashrc 里配置；Starship 跨 shell 的提示符工具：
# 安装后 ~/.bashrc 末尾加：eval "$(starship init bash)"（zsh/fish 对应 init）
```

- 服务器/自动化环境保持 bash 默认即可；zsh/fish 是交互体验，不要把个人 shell 强加给所有账号；
- 插件/主题过多会拖慢终端启动；服务器上避免依赖交互式插件才能用的命令（脚本里用 `command -v` 判断）；
- 提示符显示 git 状态/耗时/退出码需要 shell hook，遇到终端变慢先禁用插件排查；`starship`/`oh-my-posh` 按需；
- `~/.bashrc` 与 `~/.profile` 的区别、登录/非登录 shell 见 [Shell 与命令行基础](/linux/shell.html)。

## 3. tmux / screen

```bash
tmux new -s work                 # 新会话
tmux ls                          # 列出会话
tmux attach -t work              # 重连；tmux a -t work
tmux kill-session -t work
# 会话内：Ctrl+b d 分离；Ctrl+b c 新窗口；Ctrl+b n/p 下一个/上一个窗口；Ctrl+b , 重命名窗口
# Ctrl+b % 左右分屏；Ctrl+b " 上下分屏；Ctrl+b 方向键切 pane；Ctrl+b z 最大化 pane；Ctrl+b x 关 pane
# Ctrl+b [ 进入复制模式（方向键/PageUp 翻看，q 退出）
```

```bash
# 最小 ~/.tmux.conf
set -g mouse on
set -g history-limit 50000
set -g base-index 1
setw -g pane-base-index 1
# 不建议改 prefix（默认 Ctrl+b）除非团队统一/个人习惯；改前确认不与终端/SSH 冲突
```

- tmux 会话在 SSH 断开后继续运行；重连 `tmux attach`；退出前确认没有忘记的会话（`tmux ls`），长期运行的构建/服务放会话里；
- 更好的做法：服务用 systemd 托管；tmux 用于交互式工作/临时长任务；tmux 里运行 `sudo`/编辑器正常；
- screen 更老，命令：`screen -S work`、`Ctrl+a d` 分离、`screen -ls`、`screen -r work`、`Ctrl+a c` 新窗口、`Ctrl+a k` 杀窗口；新系统优先 tmux；
- 嵌套 tmux（本地 tmux + SSH 到远端再 tmux）时注意前缀键被本地截获，可用 `Ctrl+b` 两次或先分离；不要同时在 tmux 里开多个写同一文件的构建；
- 中文/宽字符复制/粘贴、鼠标模式按终端支持；`set -g mouse on` 可能与鼠标选择复制冲突（按住 Shift 选择）。

## 4. Git 配置

完整命令见 [Git](/tools/git.html)。基础配置：

```bash
git config --global user.name "<你的名字>"
git config --global user.email "you@example.com"       # 用于提交；别写错（改历史麻烦）
git config --global init.defaultBranch main
git config --global core.editor vim                    # 或 nano
git config --global --list
git config --global alias.lg "log --oneline --graph --decorate -20"
```

- **换行**：Linux 上 `core.autocrlf input` 或默认（不改）；更稳的是仓库 `.gitattributes`（`* text=auto`、`*.sh text eol=lf`）；WSL2 同时编辑 Windows 文件时尤其要注意（见 [安装](/linux/install.html)）；
- **凭据**：用 SSH 密钥（见 [SSH](/linux/ssh.html)）或 Git credential helper；`git config --global credential.helper store` 会把 token 明文存 `~/.git-credentials`（权限 600，谨慎）；更好的用 `libsecret`/桌面 keyring/gh auth；**不要把口令/token 写进 URL/提交到仓库**；
- **SSH 多账号**：在 `~/.ssh/config` 配 `Host github-me` 等别名 + `IdentitiesOnly yes`；GitHub 可配 commit 的 GPG/SSH 签名（`git config --global commit.gpgsign true`、`gpg.format ssh`、`user.signingkey ~/.ssh/id_ed25519.pub`），按 GitHub 文档在账号里加签名密钥；
- **safe.directory**：目录属主不是当前用户（如 sudo 克隆/共享盘）会报 `detected dubious ownership`；确认来源可信后 `git config --global --add safe.directory <路径>`；不要全局 `*`；
- 代理（若需要）：`git config --global http.proxy http://<代理地址>:8080`、`--unset` 取消；不要把带密码的代理 URL 写进 config（会留在历史/文件）；提交前 `git diff --staged` 检查有无 secret；
- 常用操作/分支/rebase/冲突见 [Git](/tools/git.html)；dotfiles 仓库本身也按 Git 流程管理，提交信息说清用途。

## 5. 语言环境管理

原则：**每个项目独立版本/依赖，不把项目依赖 `sudo pip install` 到系统**；系统 Python/Node 等不要覆盖，避免影响系统工具。

**Python：**

```bash
python3 -m venv .venv
source .venv/bin/activate          # 提示符通常出现 (.venv)
pip install -r requirements.txt
deactivate
# 可选工具：uv（快，pip/venv 的替代）、pyenv（多 Python 版本）、poetry/pdm
# uv: uv venv && source .venv/bin/activate && uv pip install -r requirements.txt
# pyenv：用 pyenv install 3.12.x；pyenv local 3.12.x 写 .python-version
# 项目用 .python-version/pyproject.toml 固定版本；不把 .venv 提交到 git
```

**Node.js：**

```bash
# nvm（按官方脚本安装，确认脚本来源可信）；或发行版包/uv 等
nvm install 22 && nvm use 22
node -v; npm -v
# pnpm 优先；corepack enable / corepack prepare pnpm@<版本> --activate（版本按项目 packageManager 字段）
pnpm install --frozen-lockfile
# 项目里 .nvmrc 或 package.json engines 固定版本；node_modules 不提交
```

- 用项目自带的 lockfile（`pnpm-lock.yaml`/`package-lock.json`/`uv.lock`）；CI 用 `--frozen-lockfile`/`--locked`/`npm ci` 保证可复现；
- 不要 `sudo npm install -g` 装一堆全局工具；需要全局使用 nvm 管理的 node 或 `npm i -g`（用户目录）；系统包和用户工具冲突时先看 `which -a node`；
- 构建原生模块需要 python/gcc/make（见 [编译](/linux/compile.html)）；切换 node 版本后重新 `pnpm install` 原生依赖。

**Go：**

```bash
go version
go env GOPATH GOMODCACHE GOPROXY GOTOOLCHAIN
# 构建/运行在项目目录：go build ./...；go test ./...；go run ./cmd/app
# 依赖：go.mod/go.sum 锁定；升级 go 版本用 go.mod 的 go 指令/toolchain（GOTOOLCHAIN=auto）
# 交叉编译：CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -o app ./cmd/app
# 安装工具到用户 bin：GOBIN=$HOME/.local/bin go install <工具>@<版本>
```

- `GOPATH`/模块缓存（`GOMODCACHE`）或 `GOCACHE` 会占磁盘：`go clean -cache` 清理；CI 不必缓存全部；
- 国内网络可设 `GOPROXY=https://<你的代理>/`（如公司代理/可选公共服务）；不要在仓库里写死私有代理凭据；Go 代理/私有模块认证用 `GOPRIVATE`/`GONOSUMDB`/`.netrc`（权限 600）；
- 与 systemd/容器部署的配合见 [服务专题](/linux/services.html) 与 [容器](/linux/containers.html)；Go 版本升级看 release notes/依赖兼容。

**其它语言：** Java 用 SDKMAN（`sdk install java <版本>`，`.sdkmanrc` 固定）；Rust 用 rustup（`rustup override set <toolchain>` 按目录固定）；Ruby 用 rbenv/asdf；PHP 用系统包/Composer（`composer install`）；多语言版本管理可用 asdf/mise 统一（较新工具，团队约定优先）。

## 6. 命令行工具集

| 工具 | 替代/用途 | 常用示例 |
| --- | --- | --- |
| `ripgrep`（`rg`） | 更快的 grep（尊重 `.gitignore`） | `rg -n "TODO" src`、`rg -i 'error' -g '*.log'`、`rg --files` |
| `fd` | 更快的 find（语法友好） | `fd -e go -x wc -l`、`fd -t d node_modules`、`fd -0 -e log \| xargs -0 gzip` |
| `bat` | 带语法高亮/行号的 cat | `bat app.conf`、`bat -pp file`（更接近 cat）、`bat -A` 显示不可打印字符 |
| `fzf` | 模糊查找（历史/文件/分支） | `Ctrl+R` 历史、`Ctrl+T` 文件、`git checkout $(git branch \| fzf)` |
| `jq` | JSON 查询/处理 | `curl -s url \| jq '.items[].name'`、`jq -r '.status'`、`jq -e '.ok'` |
| `yq` | YAML（/JSON）处理 | `yq '.services.app.image' compose.yaml`、`yq -i '.a = 1' f.yaml`（先看实现版本） |
| `httpie`（`http`） | 友好的 curl | `http GET http://127.0.0.1:8080/healthz`、`http POST url name=value`、`http --auth user:pass`（避免命令行明文） |
| `tldr` | 社区精简示例（比 man 快） | `tldr tar`、`tldr ssh`、`tldr --update` |
| `zoxide` | 智能 `cd` | `z proj`、`zoxide init bash` 加进 `.bashrc` |
| `tree` | 目录树 | `tree -L 2 -a` |
| `git-delta` | Git diff 高亮 | `git config --global core.pager "delta"`（需安装） |
| `eza`/`exa` | 增强 ls（较新/旧版已停更） | `eza -lah --git` |
| `hyperfine` | 命令基准测试 | `hyperfine 'cmd1' 'cmd2'` |

```bash
sudo apt install ripgrep fd-find bat fzf jq tree httpie tldr zoxide
# Debian/Ubuntu: fd 命令名可能是 fdfind、bat 是 batcat（可建软链到 ~/.local/bin/fd/bat）
# RHEL: dnf install ripgrep fd-find bat fzf jq tree httpie tldr zoxide
rg -n --hidden --glob '!.git' 'PasswordAuthentication' /etc/ssh
find . -type f -name '*.log' -print0 | xargs -0 -n 5 gzip    # fd -0 也可以
curl -fsS http://127.0.0.1:8080/healthz | jq .
```

- 工具是效率提升不是替代：服务器上可能没装，脚本里仍用 `grep`/`find` 等标准工具或显式检测；`rg` 尊重 `.gitignore`（搜索被忽略的日志要 `--no-ignore`）；
- `fzf`/`zoxide`/`bat` 需要 shell 初始化（`.bashrc`/`.zshrc`）；终端需要 Unicode/256 色支持，颜色乱码看 `$TERM`/字体/`bat --theme`；
- `yq` 有 mikefarah（Go）与 kislyuk（Python）两种实现，语法/行为不同，先 `yq --version`；`jq` 用 `-e` 让条件失败返回非零（脚本里有用）；
- `curl -s | jq` 管道很常用，但 `curl -fsS` 要加：`-f` 让 HTTP 4xx/5xx 失败，`-s` 安静，`-S` 错误时仍显示错误；`-o`/`-w` 见 [常用命令速查](/linux/commands.html)。

## 7. 远程开发方案对比

| 方案 | 体验 | 适用 | 注意 |
| --- | --- | --- | --- |
| **VS Code Remote-SSH** | 接近本地 IDE（扩展/调试/终端） | 远程项目、本机资源有限、代码在服务器 | 远端装 VS Code Server，需网络/权限/磁盘；扩展装远端；见 [SSH](/linux/ssh.html) |
| **JetBrains Gateway** | 完整 IDE 后端在远端 | Java/Kotlin/Go/Python 等 JetBrains 用户 | 远端内存/磁盘/下载；许可证；连接稳定性 |
| **tmux + Vim** | 轻量、稳定、依赖少 | 服务器改配置/小项目、弱网 | 补全/调试配置成本；断线重连 attach |
| **本地编辑 + rsync/挂载** | 本地工具直接可用 | 小文件、临时修改 | 同步冲突/权限/换行；不适合多人协作同一目录 |
| **devcontainer** | 环境可复现/团队一致 | 团队项目、隔离依赖 | 需要 Docker；IDE 集成；见下节 |

- 选型按“**代码和依赖在哪、网络稳不稳、本机资源够不够**”：后端构建/测试需要服务器资源 → Remote-SSH/Gateway；只是改几个配置 → tmux+vim；团队环境一致 → devcontainer；
- 远程开发也要遵守服务器权限/安全：不要用 root 跑 IDE，项目目录/缓存目录权限正确，别把内部端口暴露公网；连接走 SSH 密钥/跳板；
- 网络差时：VS Code 关闭自动上传大量文件/限制 watch、tmux 更稳；Mosh 不作为 IDE 传输替代。

## 8. devcontainer（可选）

`.devcontainer/devcontainer.json`（VS Code Dev Containers / GitHub Codespaces 通用）：

```json
{
  "name": "app",
  "image": "mcr.microsoft.com/devcontainers/go:1-1.23-bookworm",
  "features": {
    "ghcr.io/devcontainers/features/node:1": {}
  },
  "forwardPorts": [8080],
  "postCreateCommand": "go mod download",
  "remoteUser": "vscode",
  "mounts": ["source=${localWorkspaceFolder}/.cache,target=/home/vscode/.cache,type=bind"],
  "customizations": {
    "vscode": { "extensions": ["golang.go"] }
  }
}
```

- 需要本机/远程 Docker + VS Code Dev Containers 扩展（或 devcontainer CLI）；打开项目后自动构建容器并在容器内打开工作区；依赖装在容器内，不污染本机；
- 镜像固定 tag/digest，`postCreateCommand` 不写密钥/不下载不可信脚本；`forwardPorts` 只监听本机/按需；Docker 不可用时（如受限环境）改用普通虚拟环境；
- `.devcontainer` 入仓库便于团队共享，但要审阅（特权/挂载/网络/环境变量）；CI 可用 devcontainer CLI 跑构建/测试；与 [容器](/linux/containers.html) 的安全注意一致。

## 9. WSL2 开发环境要点

- 安装/配置（`wsl --install`、`/etc/wsl.conf`、`.wslconfig`、Docker 集成）见 [安装与初始化](/linux/install.html)；
- **项目放 Linux 文件系统**（`~/code/...`），不要放 `/mnt/c` 下；Windows 侧通过 `\\wsl.localhost\<发行版>\home\<你>` 访问；需要 Windows 工具访问时再共享；
- 用 VS Code 的 **WSL 模式**（`code .` 在 WSL 终端内）打开 `~/code`，扩展装在 WSL 里；不要用 Windows 版 VS Code 直接打开 `\\wsl$\...` 路径（性能/兼容问题）；
- Git：建议在 WSL 内配置/提交，避免 Windows/Linux 两套 Git 对 CRLF/权限（文件 `644/755`）处理不同；`.gitattributes` 统一换行；
- Docker：Docker Desktop 集成或发行版内 Docker Engine（`systemd=true`）；二者不要同时管理；注意磁盘占用（`docker system df`、WSL 虚拟磁盘膨胀）；
- 端口：WSL2 服务监听 `0.0.0.0`/`::` 后 Windows 的 `localhost` 通常可访问；Windows 访问 WSL 的端口失败时查服务绑定地址/Windows 防火墙；
- 备份：`wsl --export <发行版> <文件>`；Windows 文件删除/发行版重置前导出；dotfiles/项目在 Git/备份里；
- WSL 是开发便利工具，**不是生产服务器**；不要用它跑需要长期在线的数据库/服务；内核/网络行为与裸机 Linux 有差异（systemd/容器/防火墙）。

## 10. 终端字体、配色与代理

- **字体**：终端里图标/中文/emoji 需要支持相应字符的等宽字体；Nerd Fonts（补丁字体）用于图标提示符；Windows Terminal 可在设置里选字体；中文显示异常先查字体/locale，不要只怪 shell；
- **颜色**：`echo $TERM`（`xterm-256color` 等）；`tput colors` 看支持色数；`ls --color`/`LS_COLORS`；`dircolors`；深色/浅色主题要匹配终端配色；`NO_COLOR=1` 可关闭程序颜色；`CLICOLOR=0`/`--color=never` 按工具；
- 配色/主题（bat、vim、starship、tmux）放 dotfiles；终端/主题的对比度、字体连字按个人偏好，不影响脚本；
- **代理**（见 [网络配置](/linux/network-config.html)）：`http_proxy`/`https_proxy`/`no_proxy` 环境变量；在 `~/.bashrc` 里按网络环境设置或用函数开关，**不要把含口令的代理 URL 写进 dotfiles 仓库**；
- 包管理器/工具各自的代理：apt/dnf（配置文件）、pip（`pip config set global.proxy` 或环境变量）、npm/pnpm（`npm config set proxy`、环境变量）、Go（`GOPROXY`/`HTTPS_PROXY`）、Git（config/环境变量）、Docker（daemon 配置）；优先用环境变量或带凭据管理的配置，不要把凭据提交；
- 终端复用/SSH 下代理环境变量可能不随会话传递（`sudo` 会清环境、systemd 服务不继承 shell 环境）：在 `/etc/environment` 或 unit 的 `Environment=` 里按服务配置；敏感环境变量用 `EnvironmentFile=`（600）而不是全局 `/etc/environment`。

> 相关：[Shell 与命令行基础](/linux/shell.html)、[Vim / Nano 与编辑器](/linux/vim.html)、[SSH 与远程操作](/linux/ssh.html)、[Git](/tools/git.html)、[Docker](/tools/docker.html)、[容器与虚拟化](/linux/containers.html)、[安装与初始化](/linux/install.html)（WSL2）、[网络配置、防火墙与代理](/linux/network-config.html)、[常用命令速查](/linux/commands.html)、[模板与速查](/linux/templates.html)。