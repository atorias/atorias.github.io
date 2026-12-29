# Vim 速查

服务器上改配置文件、改代码，Vim 是默认在场的选择。这一页只列日常要用的：模式、移动、编辑、查找替换、保存退出、最小配置，不折腾插件。

## 模式

| 模式 | 进入 | 说明 |
| --- | --- | --- |
| 普通模式 Normal | `Esc`（连按到回到普通模式） | 移动、删除、复制等命令 |
| 插入模式 Insert | `i`（光标前）/ `a`（后）/ `o`（下一行新开）/ `O`（上一行） | 打字 |
| 可视模式 Visual | `v`（字符）/ `V`（整行）/ `Ctrl+v`（块） | 选中后用操作符 |
| 命令行模式 | `:` | 保存退出、替换、设置 |
| 搜索 | `/` 向后、`?` 向前 | `n` 下一个，`N` 上一个 |

**不知道自己在哪：连按两次 `Esc` 回到普通模式。**

## 保存、退出、打开

```vim
:w            " 保存
:q            " 退出（有未保存修改会拦）
:wq           " 保存并退出（:x 或普通模式 ZZ 也行）
:q!           " 放弃修改强制退出
:e!           " 放弃修改重新加载当前文件
:w file2      " 另存为
:r file2      " 把另一个文件读进来
:vsplit / :split   " 垂直 / 水平分屏；Ctrl+w 然后 w 切换分屏
```

## 移动

| 按键 | 作用 |
| --- | --- |
| `h j k l` | 左 下 上 右 |
| `w` / `b` / `e` | 下一个词 / 上一个词 / 词尾 |
| `0` / `^` / `$` | 行首 / 行首第一个非空 / 行尾 |
| `gg` / `G` | 第一行 / 最后一行；`5G` 或 `:5` 跳到第 5 行 |
| `10j` / `10l` | 向下 10 行 / 向右 10 字符（数字 + 动作） |
| `Ctrl+d` / `Ctrl+u` | 向下 / 向上翻半页 |
| `%` | 跳到匹配的括号 |
| `*` / `#` | 搜索光标下的单词（向后 / 向前） |
| `Ctrl+o` / `Ctrl+i` | 跳转历史后退 / 前进；`` `` `` 回到上次位置 |
| `:b` / `:e` | 切换缓冲区 / 打开文件 |

## 编辑

```vim
i a o O          " 进入插入模式
x                " 删一个字符；dd 删整行；dw 删一个词；d$ 删到行尾（D 同）
u / Ctrl+r       " 撤销 / 重做
.                " 重复上一次修改（超好用）
yy / 2yy         " 复制一行 / 2 行；yw 复制词
p / P            " 粘贴到光标后 / 前
rX               " 把当前字符替换成 X；R 进入替换模式
cc / S           " 改整行；cw 改一个词
ciw              " 改光标所在词（ci" 改双引号内，ci( 改圆括号内，ci{ …）
~                " 切换大小写
J                " 把下一行合并到本行
>> / <<          " 缩进 / 反缩进；= 自动缩进
```

`v` 进入可视模式选中后按 `d/c/y/>`；`V` 选整行；`Ctrl+v` 块选（按 `I` 在多行插入同一内容，`Esc` 生效）。

## 查找和替换

```vim
/pattern          " 向下搜索；?pattern 向上；n / N 下一个 / 上一个
*                 " 搜索光标下的词
:noh              " 取消搜索高亮
:s/old/new/g      " 当前行替换
:%s/old/new/g     " 全文替换
:%s/old/new/gc    " 全文替换并逐个确认
:%s/\s\+$//e      " 去掉全文行尾空白
:g/^$/d           " 删除所有空行
:v/pattern/d      " 删除不含 pattern 的行
:set ignorecase / :set noignorecase   " 忽略大小写
:set hlsearch / :nohlsearch           " 高亮 / 取消
```

## 最小可用 `~/.vimrc`

```vim
set nocompatible
set number relativenumber     " 行号 + 相对行号
set ruler showcmd
set incsearch hlsearch ignorecase smartcase
set tabstop=2 shiftwidth=2 expandtab   " 2 空格缩进，按需改 4
set autoindent smartindent
set wrap linebreak
set backspace=indent,eol,start
set laststatus=2
```

不想改系统 vimrc：`vim -u ~/.vimrc` 指定自己的配置；或临时 `:set number`。

## 服务器场景

```bash
vim +5 file                       # 打开直接到第 5 行
vim +'/error' file                # 打开并搜索 error
vim -R file                       # 只读打开（:w! 才能写）
sudoedit /etc/nginx/nginx.conf    # 推荐：用你的编辑器改，root 写回；不留 root 属主的临时文件
```

- `sudoedit`（`sudo -e`）：比 `sudo vim` 更干净（不会产生 root 属主的 `~/.viminfo`、备份文件或改坏属组）；
- 误进 vim 想退：`Esc` → `:q!` → 回车；
- `:wq` 提示 `E212: Can't open file for writing` → 权限不够（用 `sudoedit` 或检查目录权限，见 [权限系统](/linux/permissions.html)）；
- 文件被其他程序改过提示 `WARNING: The file has been changed since reading it`：`:e!` 重新读或 `:w!` 覆盖（确认内容）。

> 相关：[Shell 与命令行基础](/linux/shell.html)（命令行快捷键）、[Linux 权限系统](/linux/permissions.html)（`sudoedit`、文件属主）、[SSH 与远程操作](/linux/ssh.html)（tmux + vim 远程开发）。
