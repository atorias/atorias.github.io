# 文档后台

一个只在本机运行的文档管理后台，用来管理本仓库 `docs/` 下的 Markdown、菜单配置和图片，并一键构建 + 提交 + 推送到 GitHub（推送后由 Actions 自动部署到 https://atorias.github.io）。

不依赖框架：服务端是 Node 内置 `http`（`admin/server.mjs`），界面是 `admin/public/` 下的原生 HTML/CSS/JS。`admin/` 不在 `docs/` 里，**不会被打包进站点**。

## 命令

| 命令 | 作用 |
| --- | --- |
| `pnpm run dev`（可简写 `pnpm dev`） | **启动文档后台**（本页） |
| `pnpm build` | **构建文档站**（等价于原来的 `pnpm docs:build`，CI 也用它） |
| `pnpm run docs:dev` | VuePress 自己的开发服务器，用来预览真实主题效果 |
| `pnpm run editor:build` | 改过 `admin/editor-src/` 后重新打包 CodeMirror 编辑器（平时不用跑） |

`docs:admin`、`docs:build` 作为别名仍然保留，效果和 `dev`、`build` 相同。

## 启动

在仓库根目录：

```bash
pnpm run dev
```

- 默认访问地址：<http://127.0.0.1:7788>（启动后会自动打开默认浏览器）
- 不想自动开浏览器：`pnpm run dev -- --no-open`（或 `node admin/server.mjs --no-open`）
- 换后台端口：`ADMIN_PORT=7789 pnpm run dev`
  - Windows PowerShell：`$env:ADMIN_PORT = 7789; pnpm run dev`
- 真实主题预览的 VuePress dev server 端口从 `8090` 开始向后找空闲端口；可用 `ADMIN_PREVIEW_PORT` 改起点
- 停止：终端里 `Ctrl+C`（后台启动的 VuePress 预览服务会一起退出）

> 首次运行需要 `pnpm install`：预览用 `marked`，图片压缩用 `sharp`，编辑器用 CodeMirror 6 + esbuild 打包，都在 devDependencies 里。编辑器打包产物已经提交在仓库里，不重新打包也能直接用后台。

可选环境变量：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `ADMIN_HOST` | `127.0.0.1` | 监听地址。**不要改成 `0.0.0.0` 暴露出去** |
| `ADMIN_PORT` | `7788` | 后台端口 |
| `ADMIN_PREVIEW_PORT` | `8090` | 真实预览 dev server 的起始端口（自动找空闲的） |
| `GITHUB_TOKEN` | 空 | 查询 Actions 状态用。不设也能用（公开仓库匿名限额 60 次/小时）；频繁刷新被限流、或仓库是私有的，就设一个只读 token |

## 四个页面

### 1. 文档

- 左栏：菜单（`menu.js`）对应的文件树；**未在菜单中**的文档单独列在最后，方便发现"写了但没挂上去"的页面。
- 搜索：按正文内容搜索（最多返回 60 条），点结果会打开文件并选中那一行。
- 中栏：Markdown 编辑器。`Ctrl+S` 保存；标题栏显示当前路径和「● 未保存」。
- 换行风格：编辑器统一用 **LF（`\n`）**。打开 CRLF 文件时会先规范成 LF 再比较，所以不会误报「未保存」；**保存时强制写成 LF**——原来 CRLF 的文件一旦在后台保存，就会整篇转成 LF（`git diff` 会显示整篇行尾变化，属预期）；服务端保存接口也会把 `\r\n` 统一成 `\n`。不想改动的 CRLF 文件不保存就不会变。
- 新建 / 重命名 / 删除：路径都相对 `docs/`（如 `ops/linux/redis.md`），自动补 `.md`、自动建父目录；重命名或删除文档时，侧边栏里指向它的链接会自动改 / 删。
- **加入菜单**（一键挂进侧边栏）：新建文档成功后会**自动弹出**「加入侧边栏菜单」对话框；已有文档点编辑栏的「加入菜单」按钮。填写菜单标题，选择分区（`sidebar` 的 key）、分组（可新建），确认后直接写入 `docs/.vuepress/menu.js`。已在该菜单里的文档会提示所在位置，不会重复添加。加完后记得去「发布」页构建并推送。
- 插入图片：点「插入图片」或直接 `Ctrl+V` 粘贴截图 → 上传到 `docs/.vuepress/public/images/` → 在光标处插入 `![name](/images/xxx.png)`。同名文件自动加 `-1` 后缀，单张上限 12MB。
- 右栏预览，两种模式可切换：
  - **快速预览**（默认）：`marked` 渲染，350ms 防抖，秒出。站内链接点开对应文档，外链新标签打开，`/images/...` 本地图片也能显示；文档里用相对路径写的图片（如 `./images/x.png`）会按当前文档所在目录解析（后台改写为 `/doc-assets/...`）也能显示。
  - **真实主题**：点「真实主题」后，后台按需启动一个 **VuePress dev server**（首次约 5~30 秒），用 iframe 加载当前文档的真实主题页面；之后切换文档、保存都会热更新。栏上有「刷新」和「新标签打开 ↗」（想在完整窗口里看时用）。该服务一直运行到后台退出（或占用端口被回收），不点「真实主题」就不会启动。

#### 编辑器（CodeMirror 6）

中间的编辑区不是 textarea，而是打包进仓库的 CodeMirror 6：

- **Markdown 语法高亮**：标题（字号加大）、粗体、斜体、链接、行内代码、引用、列表、表格；围栏代码块里按语言高亮：bash/sh/shell、powershell、ini/conf/systemd、toml、docker、nginx、json、js/ts、html/vue、sql/mysql、go、yaml、markdown；
- **行号**、当前行高亮、括号匹配、选区内的相同词高亮、括号自动闭合；
- **格式工具栏**（编辑器上方一行）：撤销 / 重做、H2、粗体 B、斜体 I、行内代码 `</>`、代码块、引用、无序列表、有序列表、任务列表、链接、表格、分割线。再点一次同样的按钮会取消（比如粗体再点一次去掉 `**`）；多行选区按行加 / 去前缀；有序列表自动编号。所有工具栏操作都进撤销历史（Ctrl+Z 可退）；
- **快捷键**：`Ctrl+B` 粗体、`Ctrl+I` 斜体、`Ctrl+E` 行内代码、`Ctrl+K` 链接、`Ctrl+Z` / `Ctrl+Y` 撤销 / 重做、`Tab` 缩进；`Enter` 在列表里自动续行（`- `、`1. `、`- [ ] `、`> `），空项回车退出列表；列表 / 标记处按 `Backspace` 只删标记；
- **查找 / 替换**：编辑器里 `Ctrl+F` 打开面板（已汉化：查找、替换、下一个、上一个、全部、区分大小写、正则、整词），支持正则和全部替换；`Esc` 关闭。左侧栏的「搜索」仍是全站搜索，两回事；
- **状态栏**（编辑器底部）：当前行 / 列、选中字符数、文档字符数 / 行数；
- 工具栏不会抢走编辑器焦点，选中的文字格式会保留；字体、换行、行高与站点代码风格一致；
- 如果 `/vendor/cm/editor.js` 加载失败（比如手动删了 vendor 目录），会自动降级为原来的纯 textarea（隐藏工具栏并提示），功能不受影响。

编辑器源码在 `admin/editor-src/editor.js`（依赖在 `package.json` 的 devDependencies），用 esbuild 打成 `admin/public/vendor/cm/`（约 675 KB，按语言拆成多个 chunk，**已提交到仓库**，所以直接 `pnpm run dev` 就能用，不需要先打包）。改编辑器源码或升级 CodeMirror 后才需要：

```bash
pnpm run editor:build
```

`vendor/cm/` 是生成产物，不要手改；要给代码块加高亮语言，在 `editor-src/editor.js` 的 `codeLanguages` 里加一行再重新打包。

### 2. 菜单

- **可视化排序**（左侧）分两块：
  - **navbar 顶部导航**：列表在侧边栏上面。拖动 `⋮⋮`（或点 `↑ ↓`）调整顶部导航顺序；`×` 把某项移出导航（未保存）；顺序会同步写到右侧 `navbar` JSON。**新增**导航项仍在右侧 JSON 里加（`{ "text", "link", "activeMatch"? }`）；
  - **sidebar 侧边栏**：按分区（`/foundation/`、`/ops/`…）切换标签；每个分组和条目都能拖拽：
    - 拖条目：在同一分组内排序，或拖到同一分区的其它分组里（拖到分组空白处 = 追加到末尾）；
    - 拖分组标题：调整分组顺序；
    - 每项还有 `↑ ↓` 按钮（触屏 / 不想拖时用），条目上的 `×` 把该项从菜单移除（未保存）。
- **JSON 编辑**（右侧）：`navbar` 和 `sidebar` 两个文本框，可视化操作（包括 navbar 拖拽）会同步写到这里；反过来改 JSON（语法合法的前提下）也会同步到左侧可视化。
- **保存菜单**：校验结构，并检查每个 `link` 对应的文档是否存在（`/images/`、`/scripts/` 查 `docs/.vuepress/public/`，其余查 `.md` / `README.md`）。不通过会列出具体位置（如 `sidebar[/ops/][1].children[3] 链接不存在：/ops/xxx.html`），**不会写入文件**。若有未保存改动，布局会先提示「● 未保存」。
- **格式化**：重新缩进 JSON；**重新加载**：丢弃编辑框内容，重新读取 `menu.js`。

嵌套子分组（`children` 里再套 `children`）目前只能在 JSON 里改，可视化里显示为不可拖动的提示行。

### 3. 图片

- 列出 `docs/.vuepress/public/images/` 下的图片：缩略图、文件名、大小、**被引用次数**（可悬停看是哪些文档）/「未引用」标记。本仓库的图片（包括 USB 页的 `usb-types.jpg`）都放在这个目录、文档里用 `/images/xxx` 引用，所以都能在这里统计和管理；用相对路径引用的图片不会出现在本页（后台只管 `public/images`），但快速预览能显示。
- **引用识别**：扫描 `docs/` 下除构建产物和 `public/` 之外的文本文件（`.md` `.js` `.vue` `.css` `.html` `.json` 等），只要正文里出现文件名（原文或 URL 编码形式）就算被引用 —— 宁可漏报"未引用"，不会误报。所以被某篇文档、菜单、配置提到的图片不会出现在未引用里。
- **删除**：只有未引用的图片才有删除按钮；「删除未引用（N）」批量清理。服务端删除前会再次核对引用，仍被引用的返回 409 并列出引用位置，不会删。
- **压缩**：可设「最大宽度」（默认 1920，超宽等比缩小）和「质量」（默认 80）。单张卡片上的「压缩」或「压缩全部图片」。
  - 用 `sharp` 重编码，**保持原文件名和格式**：jpeg → mozjpeg；png → 调色板压缩（质量 100 时无损）；webp / avif → 按质量重编码；
  - 只有新体积更小才覆盖原图，否则记为「已经足够小，未改动」；gif / svg / ico 和动图跳过；
  - 压缩会直接改磁盘文件，覆盖后原图仍可从 git 历史找回。完成后列表会刷新体积；下方会列出每张的变化和节省总量。
- 新上传的图片不会自动重新进入当前列表，点「刷新」或切到「图片」页即可。

### 4. 发布

- **仓库状态**：当前分支、最近提交、远程地址、领先/落后上游的提交数、所有未提交改动；
- **检查站内链接**：扫描全部 `.md` 的 Markdown 链接与原始 HTML 的 `href/src`（跳过代码块和行内代码），报告失效的站内链接；
- **构建校验**：等价于 `pnpm build`，失败时把输出打在日志里；
- **提交并推送**：默认先构建校验，然后执行 `git add -A` → `git commit -m <提交信息>` → `git push`。成功后 GitHub Actions 会自动部署，约 80 秒生效。
- **部署状态**：直接显示最近一次 push 对应的 GitHub Actions 运行：
  - 徽标：`等待中`（Actions 还没建运行）/ `排队中` / `部署中` / `成功` / `失败` / `已取消` 等；
  - 文案：`Actions #编号 · workflow 名称 · 用时约 N 秒`，下方是「查看这次运行的日志 ↗」和 commit sha；
  - 推送成功、发布结束后自动每 8 秒查询一次，直到完成（成功/失败会有 toast）；切到别的页面会暂停，回到「发布」页自动继续；也随时可以点「刷新」。
  - 查询走 GitHub 匿名 API（公开仓库 60 次/小时）；被限流或仓库私有请设置 `GITHUB_TOKEN`。到达 GitHub 的请求由后台发出，token 不会出现在页面或日志里。

提交信息默认是 `docs: update YYYY-MM-DD HH:mm`，可以改成更具体的说明（推荐）。如果当前文档 / 菜单有未保存的编辑，点发布时会先提醒——**未保存的修改不会被提交**。

## 它改了什么、没改什么

| 操作 | 影响的文件 |
| --- | --- |
| 保存文档 | `docs/<路径>.md` |
| 新建 / 重命名 / 删除 | `docs/` 下对应 `.md`，必要时连带 `docs/.vuepress/menu.js` 的侧边栏链接 |
| 加入菜单 / 可视化排序 / 保存菜单 | `docs/.vuepress/menu.js`（会重写成 `JSON.stringify(..., null, 2)` 的格式，文件头注释会更新） |
| 上传图片 | `docs/.vuepress/public/images/<文件名>` |
| 压缩图片 | 原地覆盖 `docs/.vuepress/public/images/<文件名>`（仅当体积变小） |
| 删除图片 | 删除 `docs/.vuepress/public/images/<文件名>` |
| 构建 | `docs/.vuepress/dist`、`.temp` 等（已被 `.gitignore` 忽略） |
| 发布 | 上面所有改动的 `git add -A` + commit + push |

**注意**：发布用的是 `git add -A`，会把工作区里**所有**未提交的改动一起提交（不只是文档）。发布前看一眼「未提交的改动」列表。

## 安全边界

- 只监听 `127.0.0.1`，不对外网开放；
- 每次启动生成随机 token，嵌在页面里；所有 `/api/*` 请求都要带 `X-Admin-Token` 头，直接调接口没有 token 会 403；
- **这个 token 不是登录体系**：任何能打开 `http://127.0.0.1:7788/` 的人都能从页面里拿到它。它防的是跨站请求 / 误调用，真正的隔离是"只监听本机"；
- 进程能执行构建、`git push`、启动 VuePress dev server。**不要**把它部署到公网，也不要把 `ADMIN_HOST` 改成 `0.0.0.0` 暴露出去；
- `GITHUB_TOKEN` 只从环境变量读取，用于请求 GitHub API，不写入文件、不回显。

## 已知限制

- **快速预览**是 `marked` 近似渲染，不等同于 VuePress 主题（容器、提示块、组件、主题样式都不同）；要看真实效果用「真实主题」或 `pnpm run docs:dev` / 构建产物；
- **真实主题**依赖 VuePress dev server：首次启动要等几秒，占用一个端口（默认 8090 起）和额外内存；iframe 里显示的是完整的站点页面（窄栏下是移动端样式），要完整窗口看就点「新标签打开 ↗」；后台进程被强杀可能留下 dev server 进程，重新启动会占用下一个端口，必要时手动结束或重启；
- 编辑器是**源码模式**（Markdown 源码 + 右侧预览），不是 Typora 那种所见即所得；
- 没有自动保存；撤销历史只在当前打开的文件内有效（切换文档会清空），保存前的修改靠「● 未保存」和离开确认兜底；
- 图片引用识别是保守的文本匹配（文件名出现在 `docs/` 文本里就算引用），可能把实际没用到的图片判为"被引用"；反过来，只被 `public/scripts/` 里的脚本、外部仓库引用的图片会被判为未引用，删除前留意；
- 图片压缩只做"同格式、限宽、重编码"，不转换格式；gif / svg / ico / 动图跳过；
- 没有草稿 / 定时发布：`git push` 就是发布，本地 commit 不会上线；
- Actions 状态来自 GitHub 公开 API，匿名有 60 次/小时限额（轮询几次发布通常够用）；
- 操作记录只在内存里（最多 30 条），重启服务后清空；
- 固定面向本仓库（脚本里的 `docs`、`docs/.vuepress/menu.js`、分支 `main` 等路径按仓库约定写死）。

## 排错

| 现象 | 处理 |
| --- | --- |
| 提示端口被占用 | 换端口：`ADMIN_PORT=7789 pnpm run dev` |
| 页面提示"无法连接后台服务" | 确认终端里的 `pnpm run dev` 还在运行 |
| 页面提示"后台服务可能重启过（token 已变）" | 每次重启后台 token 会变，按 F5 刷新页面即可（刷新后页面里就是新 token） |
| 「真实主题」启动失败 | 看提示里的 dev server 日志；通常是端口都被占用或依赖没装好（`pnpm install`）。也可以先用「快速预览」 |
| 构建失败 | 看「输出日志」里的报错（和终端 `pnpm build` 一致） |
| push 失败 | 看日志，通常是网络 / 代理 / 凭据；可先 `git push` 手动推送 |
| 保存菜单提示链接不存在 | 文件名/路径写错了，或文档还没创建；按错误里的位置改 JSON |
| 压缩提示缺少 sharp | 在仓库根目录执行 `pnpm install`；仍不行看 `node_modules/sharp` 是否安装成功 |
| 删除图片被拒（409） | 图片仍被引用，错误里有引用它的文件；先改文档再删，或在 JSON 里手动确认 |
| 部署状态显示"获取失败"或限流 | 等一会儿点刷新；频繁使用就设置 `GITHUB_TOKEN` |
| 拖拽没反应 | 先确认右侧 JSON 语法合法（拖拽时也会提示）；触屏用 `↑ ↓` 按钮 |

## 文件

```text
admin/
├── server.mjs          # HTTP 服务：静态界面 + /api/* + 构建 / 发布 / Actions / 图片 / 预览服务
├── editor-src/
│   ├── editor.js       # CodeMirror 6 编辑器源码（语言高亮、主题、工具栏格式化）
│   └── build.mjs       # esbuild 打包脚本：pnpm run editor:build
├── public/
│   ├── index.html      # 页面骨架（token 在这里注入）
│   ├── style.css       # 样式
│   ├── app.js          # 交互逻辑（原生 JS）
│   └── vendor/cm/      # CodeMirror 打包产物（已提交，构建脚本生成）
└── README.md
```

主要接口（都要 `X-Admin-Token`）：`/api/tree`、`/api/file`（GET/POST）、`/api/file/new|rename|delete`、`/api/search`、`/api/upload`、`/api/preview`、`/api/menu`（GET/POST）、`/api/menu/add`、`/api/images`、`/api/images/delete`、`/api/images/compress`、`/api/git`、`/api/check`、`/api/build`、`/api/publish`、`/api/actions`、`/api/preview/dev/start|status|stop`、`/api/oplog`。

另有静态路由（不需要 token）：`/images/*`、`/scripts/*` → `docs/.vuepress/public/`；`/doc-assets/*` → `docs/` 下的图片文件（给快速预览解析相对图片路径用）。
