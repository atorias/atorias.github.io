#!/usr/bin/env node
/**
 * 文档后台（本地管理服务）
 *
 * 启动：pnpm docs:admin   （或 node admin/server.mjs）
 * 访问：http://127.0.0.1:7788
 *
 * 能力：
 *   - 浏览 / 搜索 / 编辑 / 新建 / 重命名 / 删除 docs 下的 Markdown
 *   - 上传图片到 docs/.vuepress/public/images
 *   - 编辑导航与侧边栏（docs/.vuepress/menu.js）
 *   - 站内链接检查、构建校验（pnpm docs:build）、git 状态
 *   - 一键发布：git add → commit → push（push 后 GitHub Actions 自动部署 Pages）
 *
 * 只监听 127.0.0.1，并且 API 需要本次启动时生成的随机 token；
 * 不要在公网暴露这个进程（它能执行 git push 和构建命令）。
 */
import http from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DOCS = path.join(ROOT, 'docs')
const VUEPRESS_DIR = path.join(DOCS, '.vuepress')
const PUBLIC_DIR = path.join(VUEPRESS_DIR, 'public')
const IMAGES_DIR = path.join(PUBLIC_DIR, 'images')
const ADMIN_UI_DIR = path.join(__dirname, 'public')
const MENU_FILE = path.join(VUEPRESS_DIR, 'menu.js')
const DIST_DIR = path.join(VUEPRESS_DIR, 'dist')

const HOST = process.env.ADMIN_HOST || '127.0.0.1'
const PORT = Number(process.env.ADMIN_PORT || 7788)
const TOKEN = crypto.randomBytes(16).toString('hex')
const IS_WIN = process.platform === 'win32'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.sh': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

function run(cmd, args, timeout = 600_000) {
  return new Promise((resolve) => {
    const shell = IS_WIN && cmd === 'pnpm'
    const file = shell ? 'pnpm.cmd' : cmd
    execFile(
      file,
      args,
      { cwd: ROOT, timeout, maxBuffer: 20 * 1024 * 1024, windowsHide: true, shell },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          code: err ? (err.code ?? 1) : 0,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? ''),
          error: err && err.killed ? '命令超时' : null,
        })
      },
    )
  })
}

function toPosix(p) {
  return p.split(path.sep).join('/')
}

/** 文档相对路径（docs 下的 posix 路径，如 foundation/linux.md）→ 路由 */
function docPathToRoute(p) {
  const rel = p.replace(/\\/g, '/').replace(/^\/+/, '')
  if (rel === 'README.md') return '/'
  if (rel.endsWith('/README.md')) return '/' + rel.slice(0, -'README.md'.length)
  return '/' + rel.replace(/\.md$/, '.html')
}

/** 路由（/ops/linux/nginx-apt.html 或 /foundation/）→ 文档绝对路径 */
function routeToDocFile(route) {
  if (route === '/' || route === '/index.html') return path.join(DOCS, 'README.md')
  let r = route.split('#')[0].split('?')[0]
  try { r = decodeURIComponent(r) } catch {}
  let p = r.replace(/^\/+/, '')
  if (p.endsWith('/')) p += 'README.md'
  else if (p.endsWith('.html')) p = p.slice(0, -5) + '.md'
  else p += '.md'
  return path.join(DOCS, p)
}

function routeExists(route) {
  if (route.startsWith('/images/') || route.startsWith('/scripts/')) {
    return fs.existsSync(path.join(PUBLIC_DIR, route.replace(/^\//, '')))
  }
  try { return fs.existsSync(routeToDocFile(route)) } catch { return false }
}

function isValidDocPath(p) {
  return typeof p === 'string' && p.length > 0 && !p.includes('\0')
}

/** 把相对 docs 的路径解析成绝对路径，拒绝越界和 .vuepress */
function resolveDocPath(rel) {
  if (!isValidDocPath(rel)) throw new HttpError(400, '非法路径')
  const abs = path.resolve(DOCS, rel)
  const docsPrefix = DOCS + path.sep
  if (!abs.startsWith(docsPrefix)) throw new HttpError(400, '路径越界')
  if (abs.startsWith(VUEPRESS_DIR + path.sep) || abs === VUEPRESS_DIR) throw new HttpError(400, '不允许编辑 .vuepress 下的文件')
  if (!abs.endsWith('.md')) throw new HttpError(400, '只允许操作 .md 文件')
  return abs
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

async function walkDocs(dir = DOCS, acc = []) {
  const entries = await fsp.readdir(dir, { withFileTypes: true })
  for (const e of entries) {
    if (e.name === '.vuepress' || e.name === 'node_modules' || e.name.startsWith('.')) continue
    const full = path.join(dir, e.name)
    if (e.isDirectory()) await walkDocs(full, acc)
    else if (e.isFile() && e.name.endsWith('.md')) acc.push(full)
  }
  return acc
}

function readTitle(content, rel) {
  const m = content.match(/^#\s+(.+)$/m)
  if (m) return m[1].trim()
  return rel.replace(/\.md$/, '').split('/').pop()
}

async function listDocs() {
  const files = await walkDocs()
  const docs = []
  for (const f of files) {
    const st = await fsp.stat(f)
    let content = ''
    try { content = await fsp.readFile(f, 'utf8') } catch {}
    docs.push({
      path: toPosix(path.relative(DOCS, f)),
      title: readTitle(content, path.relative(DOCS, f)),
      mtime: st.mtimeMs,
      size: st.size,
    })
  }
  docs.sort((a, b) => a.path.localeCompare(b.path))
  return docs
}

async function readMenu() {
  const url = pathToFileURL(MENU_FILE).href + '?t=' + Date.now()
  const mod = await import(url)
  return { navbar: mod.navbar, sidebar: mod.sidebar }
}

function serializeMenu(navbar, sidebar) {
  const header = [
    '/**',
    ' * 站点的导航（navbar）与侧边栏（sidebar）配置。',
    ' * 由 `pnpm docs:admin` 后台「菜单」页生成；也可以手工编辑。',
    ' */',
    '',
  ].join('\n')
  return (
    header +
    'export const navbar = ' + JSON.stringify(navbar, null, 2) + '\n\n' +
    'export const sidebar = ' + JSON.stringify(sidebar, null, 2) + '\n'
  )
}

async function writeMenu(navbar, sidebar) {
  await fsp.writeFile(MENU_FILE, serializeMenu(navbar, sidebar), 'utf8')
}

function validateMenu(navbar, sidebar) {
  const errors = []
  if (!Array.isArray(navbar)) errors.push('navbar 必须是数组')
  else {
    navbar.forEach((it, i) => {
      if (!it || typeof it !== 'object') return errors.push(`navbar[${i}] 不是对象`)
      if (!it.text) errors.push(`navbar[${i}] 缺少 text`)
      if (!it.link) errors.push(`navbar[${i}] 缺少 link`)
      else if (!routeExists(it.link)) errors.push(`navbar[${i}] 链接不存在：${it.link}`)
    })
  }
  if (!sidebar || typeof sidebar !== 'object' || Array.isArray(sidebar)) errors.push('sidebar 必须是对象')
  else {
    for (const [prefix, groups] of Object.entries(sidebar)) {
      if (!prefix.startsWith('/')) errors.push(`sidebar 的 key 必须以 / 开头：${prefix}`)
      if (!Array.isArray(groups)) { errors.push(`sidebar[${prefix}] 必须是数组`); continue }
      groups.forEach((g, gi) => {
        if (!g || typeof g !== 'object') return errors.push(`sidebar[${prefix}][${gi}] 不是对象`)
        if (!g.text) errors.push(`sidebar[${prefix}][${gi}] 缺少 text`)
        if (!Array.isArray(g.children)) return errors.push(`sidebar[${prefix}][${gi}] 缺少 children 数组`)
        g.children.forEach((c, ci) => {
          const where = `sidebar[${prefix}][${gi}].children[${ci}]`
          if (!c || typeof c !== 'object') return errors.push(`${where} 不是对象`)
          if (!c.text) errors.push(`${where} 缺少 text`)
          if (!c.link) errors.push(`${where} 缺少 link`)
          else if (!routeExists(c.link)) errors.push(`${where} 链接不存在：${c.link}`)
        })
      })
    }
  }
  return errors
}

/** 从菜单里移除/改写某个路由的引用（重命名或删除文档后用） */
async function rewriteMenuLinks(mapper) {
  try {
    const menu = await readMenu()
    let changed = false
    for (const groups of Object.values(menu.sidebar || {})) {
      if (!Array.isArray(groups)) continue
      for (const g of groups) {
        if (!Array.isArray(g.children)) continue
        for (const c of g.children) {
          const next = mapper(c.link)
          if (next !== c.link) { c.link = next; changed = true }
        }
      }
    }
    if (changed) await writeMenu(menu.navbar, menu.sidebar)
  } catch { /* 菜单文件坏了不影响重命名本身 */ }
}

async function gitStatus() {
  const branch = await run('git', ['rev-parse', '--abbrev-ref', 'HEAD'])
  const status = await run('git', ['status', '--porcelain=v1', '-uall'])
  const last = await run('git', ['log', '-1', '--format=%h%x09%ci%x09%s'])
  const count = await run('git', ['rev-list', '--left-right', '--count', '@{u}...HEAD'])
  const changes = status.stdout
    .split('\n')
    .filter(Boolean)
    .map((l) => ({ status: l.slice(0, 2).trim() || '??', path: l.slice(3) }))
  let ahead = null, behind = null
  if (count.ok) {
    const [b, a] = count.stdout.trim().split(/\s+/).map(Number)
    behind = b; ahead = a
  }
  return { branch: branch.stdout.trim(), changes, lastCommit: last.stdout.trim(), ahead, behind }
}

async function gitInfo() {
  const st = await gitStatus()
  const actions = await run('git', ['remote', 'get-url', 'origin'])
  return { ...st, remote: actions.stdout.trim() }
}

async function buildSite() {
  const r = await run('pnpm', ['docs:build'], 300_000)
  return { ok: r.ok, code: r.code, output: (r.stdout + '\n' + r.stderr).trim().slice(-20000) }
}

async function publish(message, doBuild) {
  const log = []
  const pushLog = (label, out) => log.push(`$ ${label}\n${out}`)
  if (!message || !message.trim()) return { ok: false, stage: 'message', log: ['commit 信息不能为空'] }
  let failedStage = null

  if (doBuild) {
    const b = await buildSite()
    pushLog('pnpm docs:build', b.output)
    if (!b.ok) return { ok: false, stage: 'build', log }
  }

  const add = await run('git', ['add', '-A'])
  pushLog('git add -A', add.stdout + add.stderr)
  if (!add.ok) return { ok: false, stage: 'add', log }

  const status = await run('git', ['status', '--porcelain'])
  const hasChanges = status.stdout.trim().length > 0
  if (hasChanges) {
    const commit = await run('git', ['commit', '-m', message])
    pushLog('git commit -m ' + JSON.stringify(message), commit.stdout + commit.stderr)
    if (!commit.ok) return { ok: false, stage: 'commit', log }
  } else {
    log.push('没有新的改动需要 commit')
  }

  const push = await run('git', ['push'], 120_000)
  pushLog('git push', push.stdout + push.stderr)
  if (!push.ok) return { ok: false, stage: 'push', log }

  return { ok: true, stage: 'done', log, committed: hasChanges }
}

// ---------------------------------------------------------------------------
// 站内链接检查（与 docs 的写法一致：markdown 链接 + 原始 HTML href/src）
// ---------------------------------------------------------------------------

async function checkLinks() {
  const files = await walkDocs()
  const problems = []
  const strip = (s) =>
    s.replace(/```[\s\S]*?```/g, '').replace(/~~~[\s\S]*?~~~/g, '').replace(/`[^`\n]*`/g, '')

  for (const f of files) {
    const from = toPosix(path.relative(DOCS, f))
    const raw = await fsp.readFile(f, 'utf8')
    const text = strip(raw)
    const links = []
    for (const m of text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) links.push(m[1])
    for (const m of text.matchAll(/(?:href|src)="([^"]+)"/g)) links.push(m[1])

    for (let link of links) {
      if (!link) continue
      link = link.trim()
      if (/^(https?:|mailto:|tel:|#|\/\/|data:)/.test(link)) continue
      const clean = link.split('#')[0].split('?')[0]
      if (!clean) continue
      if (clean.startsWith('/')) {
        let ok = routeExists(clean)
        if (!ok && (clean.startsWith('/images/') || clean.startsWith('/scripts/'))) ok = true
        if (!ok) problems.push({ from, link })
      } else {
        const abs = path.resolve(path.dirname(f), clean)
        if (!fs.existsSync(abs)) problems.push({ from, link })
      }
    }
  }
  return problems
}

async function searchDocs(q) {
  const needle = String(q || '').trim().toLowerCase()
  if (!needle) return []
  const files = await walkDocs()
  const results = []
  for (const f of files) {
    const rel = toPosix(path.relative(DOCS, f))
    const lines = (await fsp.readFile(f, 'utf8')).split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].toLowerCase().includes(needle)) {
        results.push({ path: rel, line: i + 1, text: lines[i].trim().slice(0, 160) })
        if (results.length >= 60) return results
      }
    }
  }
  return results
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

function send(res, code, data, headers = {}) {
  const body = typeof data === 'string' ? data : JSON.stringify(data)
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
  res.end(body)
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > 25 * 1024 * 1024) { reject(new HttpError(413, 'body 太大')); req.destroy(); return }
      chunks.push(c)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        reject(new HttpError(400, 'body 不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

let BUSY = false
const OPLOG = []

function pushLog(action, ok, detail) {
  OPLOG.unshift({ time: new Date().toISOString(), action, ok, detail: String(detail || '').slice(0, 500) })
  if (OPLOG.length > 30) OPLOG.pop()
}

async function handleApi(req, res, url) {
  if (req.headers['x-admin-token'] !== TOKEN) throw new HttpError(403, 'token 无效')

  const p = url.pathname.replace(/^\/api\//, '')
  const method = req.method

  if (p === 'tree' && method === 'GET') {
    const [docs, menu] = await Promise.all([listDocs(), readMenu().catch(() => ({ navbar: [], sidebar: {} }))])
    return send(res, 200, { docs, menu })
  }

  if (p === 'file' && method === 'GET') {
    const rel = url.searchParams.get('path')
    const abs = resolveDocPath(rel)
    try {
      const st = await fsp.stat(abs)
      const content = await fsp.readFile(abs, 'utf8')
      return send(res, 200, { path: rel, content, mtime: st.mtimeMs, size: st.size })
    } catch { throw new HttpError(404, '文件不存在：' + rel) }
  }

  if (p === 'file' && method === 'POST') {
    const body = await readBody(req)
    const abs = resolveDocPath(body.path)
    if (typeof body.content !== 'string') throw new HttpError(400, 'content 必须是字符串')
    await fsp.writeFile(abs, body.content, 'utf8')
    return send(res, 200, { ok: true, mtime: Date.now() })
  }

  if (p === 'file/new' && method === 'POST') {
    const body = await readBody(req)
    const abs = resolveDocPath(body.path)
    if (fs.existsSync(abs)) throw new HttpError(409, '文件已存在：' + body.path)
    await fsp.mkdir(path.dirname(abs), { recursive: true })
    await fsp.writeFile(abs, body.content ?? '', 'utf8')
    return send(res, 200, { ok: true, path: body.path })
  }

  if (p === 'file/rename' && method === 'POST') {
    const { from, to } = await readBody(req)
    const absFrom = resolveDocPath(from)
    const absTo = resolveDocPath(to)
    if (!fs.existsSync(absFrom)) throw new HttpError(404, '源文件不存在')
    if (fs.existsSync(absTo)) throw new HttpError(409, '目标文件已存在')
    await fsp.mkdir(path.dirname(absTo), { recursive: true })
    await fsp.rename(absFrom, absTo)
    const oldRoute = docPathToRoute(from)
    const newRoute = docPathToRoute(to)
    await rewriteMenuLinks((l) => (l === oldRoute ? newRoute : l))
    return send(res, 200, { ok: true, from, to, newRoute })
  }

  if (p === 'file/delete' && method === 'POST') {
    const { path: rel } = await readBody(req)
    const abs = resolveDocPath(rel)
    if (!fs.existsSync(abs)) throw new HttpError(404, '文件不存在')
    await fsp.unlink(abs)
    const route = docPathToRoute(rel)
    try {
      const menu = await readMenu()
      for (const groups of Object.values(menu.sidebar || {})) {
        if (!Array.isArray(groups)) continue
        for (const g of groups) {
          if (Array.isArray(g.children)) g.children = g.children.filter((c) => c.link !== route)
        }
      }
      await writeMenu(menu.navbar, menu.sidebar)
    } catch {}
    return send(res, 200, { ok: true, path: rel, removedRoute: route })
  }

  if (p === 'search' && method === 'GET') {
    return send(res, 200, { results: await searchDocs(url.searchParams.get('q')) })
  }

  if (p === 'upload' && method === 'POST') {
    const { name, data } = await readBody(req)
    if (!name || !data) throw new HttpError(400, '缺少 name/data')
    const base = path.basename(String(name)).replace(/[\\/:*?"<>|]/g, '_')
    const ext = path.extname(base).toLowerCase() || '.png'
    const stem = path.basename(base, path.extname(base)).replace(/\s+/g, '-')
    await fsp.mkdir(IMAGES_DIR, { recursive: true })
    let fileName = stem + ext
    let i = 1
    while (fs.existsSync(path.join(IMAGES_DIR, fileName))) fileName = `${stem}-${i++}${ext}`
    const buf = Buffer.from(String(data).replace(/^data:[^;]+;base64,/, ''), 'base64')
    if (buf.length > 12 * 1024 * 1024) throw new HttpError(413, '图片太大（上限 12MB）')
    await fsp.writeFile(path.join(IMAGES_DIR, fileName), buf)
    return send(res, 200, { ok: true, url: '/images/' + encodeURIComponent(fileName), fileName, size: buf.length })
  }

  if (p === 'preview' && method === 'POST') {
    const { content } = await readBody(req)
    const { marked } = await import('marked')
    const html = marked.parse(String(content || ''), { gfm: true, breaks: false })
    return send(res, 200, { html })
  }

  if (p === 'menu' && method === 'GET') {
    const menu = await readMenu()
    return send(res, 200, menu)
  }

  if (p === 'menu' && method === 'POST') {
    const { navbar, sidebar } = await readBody(req)
    const errors = validateMenu(navbar, sidebar)
    if (errors.length) return send(res, 400, { ok: false, errors })
    await writeMenu(navbar, sidebar)
    pushLog('保存菜单', true, `navbar ${navbar.length} 项`)
    return send(res, 200, { ok: true })
  }

  if (p === 'git' && method === 'GET') {
    return send(res, 200, await gitInfo())
  }

  if (p === 'check' && method === 'GET') {
    const problems = await checkLinks()
    return send(res, 200, { ok: problems.length === 0, count: problems.length, problems })
  }

  if (p === 'build' && method === 'POST') {
    if (BUSY) throw new HttpError(409, '已有构建/发布在进行中')
    BUSY = true
    try {
      const r = await buildSite()
      pushLog('构建', r.ok, r.ok ? 'ok' : '失败')
      return send(res, 200, r)
    } finally { BUSY = false }
  }

  if (p === 'publish' && method === 'POST') {
    if (BUSY) throw new HttpError(409, '已有构建/发布在进行中')
    const { message, build } = await readBody(req)
    BUSY = true
    try {
      const r = await publish(message, build !== false)
      pushLog('发布', r.ok, r.ok ? `阶段 ${r.stage}` : `失败于 ${r.stage}`)
      return send(res, 200, r)
    } finally { BUSY = false }
  }

  if (p === 'oplog' && method === 'GET') {
    return send(res, 200, { log: OPLOG })
  }

  throw new HttpError(404, '未知接口：' + p)
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname.startsWith('/api/')) {
      return await handleApi(req, res, url)
    }

    // 后台界面引用的文档站静态资源（/images/*、/scripts/*），让预览里的本地图片能显示
    if (
      (url.pathname.startsWith('/images/') || url.pathname.startsWith('/scripts/')) &&
      (req.method === 'GET' || req.method === 'HEAD')
    ) {
      let rel
      try { rel = decodeURIComponent(url.pathname.replace(/^\/+/, '')) } catch { return send(res, 400, { error: 'bad path' }) }
      const absPub = path.join(PUBLIC_DIR, rel)
      if (!absPub.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(absPub) || !fs.statSync(absPub).isFile()) {
        return send(res, 404, { error: 'not found' })
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(absPub).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      return fs.createReadStream(absPub).pipe(res)
    }

    // 静态文件
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' })
    let file = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '')
    if (file.includes('..') || file.includes('\\')) return send(res, 400, { error: 'bad path' })
    const abs = path.join(ADMIN_UI_DIR, file)
    if (!abs.startsWith(ADMIN_UI_DIR)) return send(res, 400, { error: 'bad path' })
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return send(res, 404, { error: 'not found' })
    if (file === 'index.html') {
      const html = (await fsp.readFile(abs, 'utf8')).replaceAll('__ADMIN_TOKEN__', TOKEN)
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' })
      return res.end(html)
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(abs)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
    return fs.createReadStream(abs).pipe(res)
  } catch (err) {
    const status = err.status || 500
    if (status >= 500) console.error(err)
    send(res, status, { error: err.message || '服务器错误' })
  }
})

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}/`
  console.log('')
  console.log('  📚 文档后台已启动')
  console.log(`  ${url}`)
  console.log(`  token: ${TOKEN.slice(0, 8)}…（已嵌入页面，无需手动输入）`)
  console.log('  仅监听本机；Ctrl+C 退出。')
  console.log('')
  if (process.argv.includes('--no-open')) return
  try {
    if (IS_WIN) execFile('cmd', ['/c', 'start', '', url], { windowsHide: true })
    else if (process.platform === 'darwin') execFile('open', [url])
    else execFile('xdg-open', [url])
  } catch { /* 打不开浏览器也没关系，手动访问上面的 URL */ }
})

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用，换个端口：ADMIN_PORT=7789 pnpm docs:admin`)
  } else console.error(err)
  process.exit(1)
})
