# Git 常用操作

把日常真正会用到的命令按"场景"整理：初始化 → 提交 → 分支 → 远程 → 撤销 → 排错。
生僻的（bisect、submodule、worktree 等）不收录。

## 一、安装与首次配置

```bash
# Debian / Ubuntu
sudo apt-get install -y git
# RHEL 系
sudo yum install -y git
```

看版本：`git --version`。Windows 装 Git for Windows（自带 Git Bash）。

首次配置（写入 `~/.gitconfig`，只需做一次）：

```bash
# 提交时的作者信息（必填，错了要改历史很麻烦）
git config --global user.name  "Your Name"
git config --global user.email "you@example.com"

# 新仓库默认分支叫 main（而不是 master）
git config --global init.defaultBranch main

# 默认编辑器（rebase -i、commit 不带 -m 时用）
git config --global core.editor "vim"
```

常见配置文件分三层，后者覆盖前者：

| 位置 | 作用范围 | 查看 |
| --- | --- | --- |
| `/etc/gitconfig` | 全系统 | `git config --system --list` |
| `~/.gitconfig` | 当前用户 | `git config --global --list` |
| `.git/config` | 当前仓库 | `git config --local --list` |

`git config --list --show-origin` 一次看全部配置来自哪个文件。

### 推荐 alias

```bash
git config --global alias.st   status
git config --global alias.ci   commit
git config --global alias.co   checkout
git config --global alias.br   branch
git config --global alias.lg   "log --oneline --graph --decorate --all"
git config --global alias.last "log -1 --stat"
```

之后 `git st`、`git lg` 就能用。

## 二、四个区域

```text
工作区(working tree) --git add--> 暂存区(index) --git commit--> 本地仓库(repo) --git push--> 远程(origin)
```

| 命令 | 看哪里 |
| --- | --- |
| `git status` | 哪些改了、哪些已暂存、哪些没被跟踪 |
| `git diff` | 工作区 vs 暂存区（已改但没 `add` 的部分） |
| `git diff --staged` | 暂存区 vs 最后一次提交（已 `add` 准备提交的部分） |
| `git diff HEAD` | 工作区 vs 最后一次提交（全部改动） |
| `git log --oneline` | 提交历史 |

## 三、日常提交

```bash
git status                      # 改了什么
git add file1.go file2.go       # 加入暂存区
git add .                       # 当前目录全部改动（包括删除）
git add -p                      # 按 hunk 选择要不要暂存（推荐，避免把调试代码一起提交）
git commit -m "fix: 修复登录超时"   # 提交
git log --oneline -10           # 最近 10 条
git show HEAD                   # 最新一次提交的详情和 diff
```

### 提交信息规范（Conventional Commits）

`<类型>: <简短说明>`，常用类型：

| 类型 | 用于 |
| --- | --- |
| `feat` | 新功能 |
| `fix` | 修 bug |
| `docs` | 只改文档 |
| `refactor` | 重构（不改行为） |
| `perf` | 性能优化 |
| `style` | 格式、缩进（不改逻辑） |
| `test` | 测试 |
| `chore` | 构建、依赖、杂项 |
| `ci` | CI 配置 |

例：`feat(auth): 支持记住登录 7 天`、`fix(api): 修正分页参数越界`。

### 改完发现漏了文件 / 写错了提交信息

```bash
git add 漏掉的文件
git commit --amend --no-edit        # 把漏的合并进上一次提交，不改信息
git commit --amend -m "新的信息"     # 只改提交信息
```

> 只适合**还没 push** 的提交。已经 push 过再 amend，就要 `git push --force-with-lease`，别人拉过的分支别这么干。

### 忽略文件：`.gitignore`

仓库根目录建 `.gitignore`：

```gitignore
# 依赖和构建产物
node_modules/
dist/
build/
*.log

# 本地环境
.env
.env.local
.DS_Store
```

- 目录以 `/` 结尾：`dist/`；
- `*` 通配，`!xxx` 表示排除（不忽略）；
- `git check-ignore -v 路径` 能看是哪条规则在起作用。

**`.gitignore` 对已经提交过的文件无效**。要把已跟踪的文件移出跟踪：

```bash
git rm -r --cached .
git add .
git commit -m "chore: 更新 .gitignore"
```

## 四、分支

```bash
git branch                      # 本地分支
git branch -a                   # 含远程分支
git switch main                 # 切换分支（新语法）
git switch -c feature/login     # 新建并切过去（等价于 git checkout -b）
git branch -d feature/login     # 删除已合并的分支
git branch -D feature/login     # 强制删除（没合并也删）
git branch -m old-name new-name # 重命名分支
```

> 老版本 Git 只有 `git checkout`：切换分支 `git checkout main`、新建 `git checkout -b feat`。`switch` 更明确，推荐。

### 合并：merge

```bash
git switch main
git merge feature/login         # 把 feature/login 合进 main
```

冲突时：

```bash
git merge feature/login
# 1) 打开冲突文件，找 <<<<<<< ======= >>>>>>>，改成你要的结果
# 2) 标记已解决
git add 冲突的文件
# 3) 提交
git commit
# 不想合并了：
git merge --abort
```

### 变基：rebase

```bash
git switch feature/login
git rebase main          # 把本分支提交"接"到 main 最新提交后面
# 冲突时：改文件 → git add → git rebase --continue
# 放弃：git rebase --abort
```

| 对比 | merge | rebase |
| --- | --- | --- |
| 历史 | 保留分叉，多一个合并提交 | 一条直线 |
| 公共分支 | **推荐** | 别在已推送的公共分支上用 |
| 本地整理提交 | — | `git rebase -i HEAD~3` 可以合并/改顺序（可选） |

### 暂存手头工作：stash

```bash
git stash                       # 存起来
git stash push -m "写到一半"      # 带说明
git stash -u                    # 连未跟踪的新文件一起存
git stash list                  # 看有哪些
git stash pop                   # 取出最新一个并删除记录
git stash apply                 # 取出但保留记录
git stash drop                  # 丢掉最新一个
```

典型场景：改到一半，要切分支去修个急 bug：

```bash
git stash
git switch main
git switch -c hotfix/xxx
# ...改完提...
git switch 原来的分支
git stash pop
```

### 搬运提交：cherry-pick

把别的分支上的某个提交单独拿过来：

```bash
git switch main
git cherry-pick <commit-sha>
```

## 五、远程仓库

```bash
git clone https://github.com/user/repo.git      # 克隆
git clone -b dev https://...                   # 指定分支

git remote -v                                  # 看远程地址
git remote add origin https://...              # 加远程
git remote set-url origin https://...          # 改地址
```

### 拉取

```bash
git fetch origin        # 只把远程信息拉下来，不改工作区
git pull                # = fetch + merge
git pull --rebase       # = fetch + rebase（推荐，历史更干净）
```

看本地和远程差多少：`git status` 会提示 ahead / behind；或 `git log --oneline origin/main..main`。

### 推送

```bash
git push -u origin main              # 第一次推，-u 记住 upstream
git push                             # 之后直接推
git push origin feature/login        # 推分支
git push origin --delete feature/login   # 删远程分支
```

### 首次把本地仓库连到远程

```bash
git init
git add .
git commit -m "docs: init"
git remote add origin https://github.com/user/repo.git
git branch -M main
git push -u origin main
```

### 清理已删除的远程分支引用

```bash
git fetch --prune        # 或 git remote prune origin
```

### 换行符（Windows 常见坑）

```bash
# Windows：提交时 LF→CRLF，检出时 CRLF→LF（老 Windows 项目常用 true）
git config --global core.autocrlf true
# Linux / macOS：保留 LF，提交时 CRLF→LF
git config --global core.autocrlf input
# 完全不转换
git config --global core.autocrlf false
```

更推荐在仓库里放 `.gitattributes` 统一：`* text=auto`。

### 代理与凭据

```bash
# 只对 GitHub 走代理
git config --global http.https://github.com.proxy http://127.0.0.1:7890
# 全局代理
git config --global http.proxy  http://127.0.0.1:7890
git config --global https.proxy http://127.0.0.1:7890
# 取消
git config --global --unset http.proxy
git config --global --unset https.proxy
```

> `git config` 的代理只管 HTTP(S) 协议；走 `git@github.com:` 的 SSH 要在 `~/.ssh/config` 里设 ProxyCommand。

保存密码（**明文存本地，慎用**）：

```bash
git config --global credential.helper store   # Linux 存 ~/.git-credentials 明文
# 临时缓存一小时
git config --global credential.helper 'cache --timeout=3600'
# Windows 推荐用 Git Credential Manager（装 Git for Windows 自带）
git config --global credential.helper manager
```

## 六、撤销与回退（最常用也最容易出事）

先分清楚要撤销的是**工作区、暂存区，还是已经提交**：

| 场景 | 命令 | 说明 |
| --- | --- | --- |
| 改了文件不想要了（没 add） | `git restore file` | 用最后一次提交/暂存区的内容覆盖工作区 |
| 已经 add 了，想取消暂存 | `git restore --staged file` | 文件改动还在，只是移出暂存区 |
| 想撤销最新一次提交但**保留改动** | `git reset --soft HEAD~1` | 改动回到暂存区，重新 commit 即可 |
| 想撤销最新提交并**保留改动在工作区** | `git reset HEAD~1` | 默认 `--mixed`：改动回工作区，不再暂存 |
| 撤销最新提交且**丢弃所有改动** | `git reset --hard HEAD~1` | ⚠️ 工作区改动全部丢失，三思 |
| 撤销**已经推送**的提交 | `git revert <sha>` | 生成一个反向提交，不改历史，安全 |
| 把某个文件恢复到某个提交的版本 | `git restore --source=<sha> -- file` | 旧写法 `git checkout <sha> -- file` |
| 提交信息写错 / 漏文件 | `git commit --amend` | 只对未推送提交 |

`git restore` 是 Git 2.23+ 的新命令，老系统的 `git checkout -- file` 等价。

**已经 push 了，不要 `reset --hard` + 强推**，除非是你自己的分支且确定没人拉过。
想撤公共分支上的提交用 `revert`：

```bash
git revert <commit-sha>      # 产生一个新提交，把那次改动反向抵消
git push
```

### 找回"丢了"的提交：reflog

`reset --hard` 之后、删了分支、rebase 搞坏了，都可能靠 reflog 救回来（默认保留 90 天）：

```bash
git reflog                     # 看 HEAD 最近移动过的位置
git checkout -b rescue <sha>   # 找到目标 sha，建个分支出来
```

### 查看历史

```bash
git log --oneline --graph --decorate --all     # 图形化看分支历史
git log -p file.go                             # 某个文件的每次改动
git log --follow file.go                       # 跟着重命名追
git log -p -- file.go                          # 看某文件的 diff
git log -S "关键字" --oneline                    # 哪次提交增删了这段代码
git log --author="name" --since="2 weeks ago"  # 按人/时间筛
git blame -L 10,20 file.go                     # 第 10-20 行是谁、哪次提交写的
git diff main..feature                          # 两个分支差什么
git diff HEAD~1 --stat                          # 上次提交改了哪些文件
```

## 七、标签（发版用）

```bash
# 附注标签（推荐，带说明和日期）
git tag -a v1.0.0 -m "首次发布"
git tag -l              # 列出标签
git show v1.0.0         # 看标签信息
git push origin v1.0.0  # 推单个标签
git push origin --tags  # 推所有标签
git tag -d v1.0.0       # 删本地标签
git push origin --delete v1.0.0   # 删远程标签
```

> 注意：`git push` 默认不推标签，要显式推。

## 八、速查：遇到问题怎么办

| 情况 | 处理 |
| --- | --- |
| `nothing to commit, working tree clean` | 没东西要提交；或文件被 `.gitignore` 忽略了 → `git status --ignored` |
| 改错了但已 `add` | `git restore --staged file` 再 `git restore file` |
| 提交后发现漏文件 | `git add file && git commit --amend --no-edit` |
| 提交名写错 | `git commit --amend -m "新信息"` |
| 想撤回上一次提交但保留代码 | `git reset --soft HEAD~1` |
| 想撤销已经 push 的提交 | `git revert <sha>` 后 push |
| 拉代码提示有本地修改冲突 | 先 `git stash`，`git pull --rebase`，再 `git stash pop` |
| 合并冲突不知所措 | 改文件里 `<<<<<<<` 标记 → `git add` → `git commit`（rebase 用 `--continue`） |
| 误删了分支 | `git reflog` 找 sha，`git checkout -b 分支名 <sha>` |
| `Your branch is behind` | `git pull --rebase` |
| 推不上去：`rejected / non-fast-forward` | 先 `git pull --rebase origin main` 再 push（不要直接 `--force`） |
| force push 一定要做时 | 用 `git push --force-with-lease`（别人推过新提交会拒绝） |
| 忘了设 upstream | `git push -u origin 分支名` 或 `git branch -u origin/main` |
| `fatal: refusing to merge unrelated histories` | `git pull origin main --allow-unrelated-histories`（两个仓库历史没关系时） |
| 克隆太慢 / 很大 | `git clone --depth 1 <url>` 只拉最新一层（之后可 `git fetch --unshallow`） |
| 本地目录连远程提示已存在 | `git remote -v` 看，必要时 `git remote set-url origin <新地址>` |

## 九、几条铁律

1. **别提交密钥**：`.env`、私钥、token 用 `.gitignore` 挡住；一旦提交并 push 过，删文件不够，要**轮换**那个密钥。
2. **公共分支只加不改史**：`main` 上只用 merge / revert，不用 `reset --hard`、不 `push --force`（非要推用 `--force-with-lease`）。
3. **提交前 `git status` / `git diff --staged` 看一眼**，确认没把调试代码和无关文件带进去。
4. **提交信息说清楚"为什么"**，类型用 feat/fix/docs 这类前缀；一个提交只做一件事。
5. 已 push 的提交尽量不 `amend`，`--amend` 会改写提交 id。

## 十、从源码编译安装（旧系统需要新版本时）

```bash
yum install -y curl-devel expat-devel gettext-devel openssl-devel zlib-devel gcc perl-ExtUtils-MakeMaker
wget https://github.com/git/git/archive/v2.9.2.tar.gz
tar -zxf v2.9.2.tar.gz
cd git-2.9.2
make prefix=/usr/local/git all
make prefix=/usr/local/git install
echo 'export PATH=$PATH:/usr/local/git/bin' >> /etc/bashrc
source /etc/bashrc
```

> 一般直接 `apt/yum install git` 就够了，版本太老（如 CentOS 7 的 1.8）才需要编。
