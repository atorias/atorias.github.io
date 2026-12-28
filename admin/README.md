# 文档后台

一个只在本机运行的文档管理后台，用来管理本仓库 `docs/` 下的 Markdown、菜单配置，并一键构建 + 提交 + 推送到 GitHub（推送后由 Actions 自动部署到 https://atorias.github.io）。

不依赖框架：服务端是 Node 内置 `http`（`admin/server.mjs`），界面是 `admin/public/` 下的原生 HTML/CSS/JS。`admin/` 不在 `docs/` 里，**不会被打包进站点**。

## 启动

在仓库根目录：

```bash
pnpm run dev
```

- 默认访问地址：<http://127.0.0.1:7788>（启动后会自动打开默认浏览器）
- 不想自动开浏览器：`pnpm run dev -- --no-open`（或 `node admin/server.mjs --no-open`）
- 换端口：`ADMIN_PORT=7789 pnpm run dev`
  - Windows PowerShell：`$env:ADMIN_PORT = 7789; pnpm run dev`
- 停止：终端里 `Ctrl+C`

> 首次运行需要 `pnpm install`（后台的预览用到了 `marked`，已加到 devDependencies）。

命令对照：

| 命令 | 作用 |
| --- | --- |
| `pnpm run dev`（可简写 `pnpm dev`） | **启动文档后台**（就是本页） |
| `pnpm build` | **构建文档站**（等价于原来的 `pnpm docs:build`，CI 也用它） |
| `pnpm run docs:dev` | VuePress 自己的开发服务器，用来预览真实主题效果 |

`docs:admin`、`docs:build` 作为别名仍然保留，效果和 `dev`、`build` 相同。

## 三个页面

### 1. 文档

- 左栏：菜单（`menu.js`）对应的文件树；**未在菜单中**的文档单独列在最后，方便发现"写了但没挂上去"的页面。
- 搜索：按正文内容搜索（最多返回 60 条），点结果会打开文件并选中那一行。
- 中栏：Markdown 编辑器。`Ctrl+S` 保存；标题栏显示当前路径和「● 未保存」。
- 新建 / 重命名 / 删除：路径都相对 `docs/`（如 `ops/linux/redis.md`），自动补 `.md`、自动建父目录；重命名或删除文档时，侧边栏里指向它的链接会自动改 / 删。
- 插入图片：点「插入图片」或直接 `Ctrl+V` 粘贴截图 → 上传到 `docs/.vuepress/public/images/` → 在光标处插入 `![name](/images/xxx.png)`。同名文件自动加 `-1` 后缀，单张上限 12MB。
- 右栏：实时预览（`marked` 渲染，350ms 防抖）。预览里点站内链接会在编辑器打开对应文档，点外链在新标签页打开；`/images/...` 的本地图片也能显示。

### 2. 菜单

编辑 `docs/.vuepress/menu.js` 导出的 `navbar` 和 `sidebar`，两个 JSON 文本框：

- **格式化**：把 JSON 重新缩进；
- **保存菜单**：先校验结构，再检查每个 `link` 对应的文档是否存在（`/images/`、`/scripts/` 查 `docs/.vuepress/public/`，其余查 `.md` / `README.md`）。校验不通过会列出具体位置（如 `sidebar[/ops/][1].children[3] 链接不存在：/ops/xxx.html`），**不会写入文件**；
- **重新加载**：丢弃编辑框内容，重新读取 `menu.js`。

保存只是改文件，**要生效需要去「发布」页构建并推送**。

### 3. 发布

- **仓库状态**：当前分支、最近提交、远程地址、领先/落后上游的提交数、所有未提交改动；
- **检查站内链接**：扫描全部 `.md` 的 Markdown 链接与原始 HTML 的 `href/src`（跳过代码块和行内代码），报告失效的站内链接；
- **构建校验**：等价于 `pnpm build`，失败时把输出打在日志里；
- **提交并推送**：默认先构建校验，然后执行 `git add -A` → `git commit -m <提交信息>` → `git push`。成功后 GitHub Actions 会自动部署，约 80 秒生效，可点「GitHub Actions」查看进度。

提交信息默认是 `docs: update YYYY-MM-DD HH:mm`，可以改成更具体的说明（推荐）。如果当前文档 / 菜单有未保存的编辑，点发布时会先提醒——**未保存的修改不会被提交**。

## 它改了什么、没改什么

| 操作 | 影响的文件 |
| --- | --- |
| 保存文档 | `docs/<路径>.md` |
| 新建 / 重命名 / 删除 | `docs/` 下对应 `.md`，必要时连带 `docs/.vuepress/menu.js` 的侧边栏链接 |
| 上传图片 | `docs/.vuepress/public/images/<文件名>` |
| 保存菜单 | `docs/.vuepress/menu.js`（会重写成 `JSON.stringify(..., null, 2)` 的格式，文件头注释会更新） |
| 构建 | `docs/.vuepress/dist`、`.temp` 等（已被 `.gitignore` 忽略） |
| 发布 | 上面所有改动的 `git add -A` + commit + push |

**注意**：发布用的是 `git add -A`，会把工作区里**所有**未提交的改动一起提交（不只是文档）。发布前看一眼「未提交的改动」列表。

## 安全边界

- 只监听 `127.0.0.1`，不对外网开放；
- 每次启动生成随机 token，嵌在页面里；所有 `/api/*` 请求都要带 `X-Admin-Token` 头，直接调接口没有 token 会 403；
- **这个 token 不是登录体系**：任何能打开 `http://127.0.0.1:7788/` 的人都能从页面里拿到它。它防的是跨站请求 / 误调用，真正的隔离是"只监听本机"；
- 进程能执行构建和 `git push`，能力等同于当前用户。**不要**把它部署到公网，也不要把 `ADMIN_HOST` 改成 `0.0.0.0` 暴露出去。

## 已知限制

- 预览是 `marked` 的近似渲染，不等同于 VuePress 主题的真实效果（容器、提示块、组件、主题样式都不同）。要看真实效果用 `pnpm run docs:dev` 或构建后看 `docs/.vuepress/dist`；发布前的构建校验能保证不会构建失败；
- 没有自动保存 / 撤销栈（textarea 本身的 Ctrl+Z 可用）；
- 图片只能上传和插入，没有单独的图片管理 / 删除界面（直接删 `docs/.vuepress/public/images/` 里的文件即可，删前确认没被引用）；
- 没有草稿 / 定时发布：`git push` 就是发布，本地 commit 不会上线；
- 操作记录只在内存里（最多 30 条），重启服务后清空；
- 固定面向本仓库（脚本里的 `docs`、`docs/.vuepress/menu.js`、分支 `main` 等路径按仓库约定写死）。

## 排错

| 现象 | 处理 |
| --- | --- |
| 提示端口被占用 | 换端口：`ADMIN_PORT=7789 pnpm run dev` |
| 页面提示"无法连接后台服务" | 确认终端里的 `pnpm run dev` 还在运行 |
| 编辑器打开空白 | 左侧点一个文档；或看文件树里有没有标 `!` 的失效链接 |
| 构建失败 | 看「输出日志」里的报错（和终端 `pnpm build` 一致） |
| push 失败 | 看日志，通常是网络 / 代理 / 凭据；可先 `git push` 手动推送 |
| 保存菜单提示链接不存在 | 文件名/路径写错了，或文档还没创建；按错误里的位置改 JSON |

## 文件

```text
admin/
├── server.mjs          # HTTP 服务：静态界面 + /api/* + 构建 / 发布
├── public/
│   ├── index.html      # 页面骨架（token 在这里注入）
│   ├── style.css       # 样式
│   └── app.js          # 交互逻辑（原生 JS）
└── README.md
```
