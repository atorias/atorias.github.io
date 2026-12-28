#!/usr/bin/env node
/**
 * 文档后台（本地管理服务）
 *
 * 启动：pnpm run dev   （或 pnpm dev / node admin/server.mjs）
 * 访问：http://127.0.0.1:7788
 *
 * 能力：
 *   - 浏览 / 搜索 / 编辑 / 新建 / 重命名 / 删除 docs 下的 Markdown
 *   - 上传图片到 docs/.vuepress/public/images；列出 / 压缩 / 删除未被引用的图片
 *   - 编辑导航与侧边栏（docs/.vuepress/menu.js）；一键把文档挂进菜单分组
 *   - 站内链接检查、构建校验（pnpm build）、git 状态
 *   - 查询 GitHub Actions 部署状态
 *   - 按需启动 VuePress dev server，提供真实主题预览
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
import { execFile, spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import net from 'node:net'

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
const PREVIEW_PORT_START = Number(process.env.ADMIN_PREVIEW_PORT || 8090)
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || ''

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const tailText = (s, n = 1500) => (String(s || '').length > n ? '…' + String(s).slice(-n) : String(s || ''))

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
    ' * 由 `pnpm run dev` 后台「菜单」页生成；也可以手工编辑。',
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
  const remote = await run('git', ['remote', 'get-url', 'origin'])
  return { ...st, remote: remote.stdout.trim() }
}

async function buildSite() {
  const r = await run('pnpm', ['build'], 300_000)
  return { ok: r.ok, code: r.code, output: (r.stdout + '\n' + r.stderr).trim().slice(-20000) }
}

async function publish(message, doBuild) {
  const log = []
  const pushLog = (label, out) => log.push(`$ ${label}\n${out}`)
  if (!message || !message.trim()) return { ok: false, stage: 'message', log: ['commit 信息不能为空'] }

  if (doBuild) {
    const b = await buildSite()
    pushLog('pnpm build', b.output)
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

  const sha = await run('git', ['rev-parse', 'HEAD'])
  return { ok: true, stage: 'done', log, committed: hasChanges, sha: sha.stdout.trim() }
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
// 一键挂进菜单
// ---------------------------------------------------------------------------

async function addMenuEntry({ path: relPath, text, prefix, group }) {
  const abs = resolveDocPath(relPath)
  if (!fs.existsSync(abs)) throw new HttpError(404, '文档不存在：' + relPath)
  const title = String(text || '').trim()
  if (!title) throw new HttpError(400, '标题不能为空')
  let pfx = String(prefix || '').trim()
  if (!pfx) throw new HttpError(400, '缺少分区（prefix）')
  if (!pfx.startsWith('/')) pfx = '/' + pfx
  if (!pfx.endsWith('/')) pfx += '/'
  const grp = String(group || '').trim()
  if (!grp) throw new HttpError(400, '分组名称不能为空')

  const route = docPathToRoute(relPath)
  const menu = await readMenu()
  if (!menu.sidebar || typeof menu.sidebar !== 'object' || Array.isArray(menu.sidebar)) {
    throw new HttpError(500, 'menu.js 的 sidebar 结构异常')
  }

  for (const [key, groups] of Object.entries(menu.sidebar)) {
    if (!Array.isArray(groups)) continue
    for (const g of groups) {
      if (g && Array.isArray(g.children) && g.children.some((c) => c && c.link === route)) {
        throw new HttpError(409, `该文档已经在菜单中：${key} › ${g.text}`)
      }
    }
  }

  if (!Array.isArray(menu.sidebar[pfx])) menu.sidebar[pfx] = []
  let target = menu.sidebar[pfx].find((g) => g && g.text === grp)
  if (!target) {
    target = { text: grp, children: [] }
    menu.sidebar[pfx].push(target)
  }
  if (!Array.isArray(target.children)) target.children = []
  target.children.push({ text: title, link: route })

  const errors = validateMenu(menu.navbar, menu.sidebar)
  if (errors.length) throw new HttpError(400, errors.join('；'))
  await writeMenu(menu.navbar, menu.sidebar)
  pushLog('加入菜单', true, `${route} → ${pfx} › ${grp}`)
  return { menu, prefix: pfx, group: grp, route }
}

// ---------------------------------------------------------------------------
// 图片管理
// ---------------------------------------------------------------------------

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif', '.ico'])
const COMPRESSIBLE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif'])
const REF_SCAN_EXTS = new Set(['.md', '.js', '.vue', '.scss', '.css', '.html', '.json', '.yml', '.yaml', '.txt'])
const REF_SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.temp', '.cache'])

function assertImageName(name) {
  if (typeof name !== 'string' || !name || name !== path.basename(name) || name.includes('\\') || name.includes('..')) {
    throw new HttpError(400, '非法图片名：' + name)
  }
  return name
}

async function listImageFiles() {
  let entries = []
  try {
    entries = await fsp.readdir(IMAGES_DIR, { withFileTypes: true })
  } catch {
    return []
  }
  const out = []
  for (const e of entries) {
    if (!e.isFile() || e.name.startsWith('.')) continue
    if (!IMAGE_EXTS.has(path.extname(e.name).toLowerCase())) continue
    const st = await fsp.stat(path.join(IMAGES_DIR, e.name))
    out.push({ name: e.name, size: st.size, mtime: st.mtimeMs })
  }
  out.sort((a, b) => a.name.localeCompare(b.name))
  return out
}

/**
 * 收集图片引用：扫 docs 下除构建产物 / public 之外的文本文件（md、js、css、html…），
 * 文件名原文或 URL 编码后的形式出现就算被引用（宁可漏报"未引用"，不可误报）。
 */
async function collectImageRefs() {
  const files = []
  async function walk(dir) {
    if (dir === PUBLIC_DIR) return
    const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (REF_SKIP_DIRS.has(e.name)) continue
        await walk(full)
      } else if (e.isFile() && REF_SCAN_EXTS.has(path.extname(e.name).toLowerCase())) {
        files.push(full)
      }
    }
  }
  await walk(DOCS)

  const images = await listImageFiles()
  const names = images.map((i) => i.name)
  const refs = new Map(names.map((n) => [n, []]))
  for (const f of files) {
    let text
    try {
      const st = await fsp.stat(f)
      if (st.size > 3 * 1024 * 1024) continue
      text = await fsp.readFile(f, 'utf8')
    } catch { continue }
    const rel = toPosix(path.relative(DOCS, f))
    for (const n of names) {
      if (text.includes(n) || text.includes(encodeURIComponent(n))) refs.get(n).push(rel)
    }
  }
  return { images, refs }
}

async function imagesInfo() {
  const { images, refs } = await collectImageRefs()
  const list = images.map((i) => ({
    ...i,
    url: '/images/' + encodeURIComponent(i.name),
    used: (refs.get(i.name) || []).length > 0,
    refs: refs.get(i.name) || [],
  }))
  const unused = list.filter((i) => !i.used)
  return {
    images: list,
    total: list.length,
    totalSize: list.reduce((s, i) => s + i.size, 0),
    unusedCount: unused.length,
    unusedSize: unused.reduce((s, i) => s + i.size, 0),
  }
}

async function deleteImages(names, force = false) {
  if (!Array.isArray(names) || !names.length) throw new HttpError(400, '缺少要删除的图片名')
  const { images, refs } = await collectImageRefs()
  const existing = new Set(images.map((i) => i.name))
  const targets = [...new Set(names.map(assertImageName))].filter((n) => existing.has(n))
  if (!targets.length) throw new HttpError(404, '图片不存在')
  if (!force) {
    const used = targets.filter((n) => (refs.get(n) || []).length)
    if (used.length) {
      throw new HttpError(409, '仍被引用的图片不能删除：' + used.map((n) => `${n}（${refs.get(n).join(', ')}）`).join('；'))
    }
  }
  for (const n of targets) await fsp.unlink(path.join(IMAGES_DIR, n))
  pushLog('删除图片', true, targets.join(', ').slice(0, 200))
  return targets
}

async function compressImages(names, maxWidth, quality) {
  let sharp
  try {
    sharp = (await import('sharp')).default
  } catch {
    throw new HttpError(500, '缺少 sharp 依赖，请先在仓库根目录执行 pnpm install')
  }
  const mw = Math.min(8000, Math.max(200, Number(maxWidth) || 1920))
  const q = Math.min(100, Math.max(30, Number(quality) || 80))

  const all = await listImageFiles()
  let targets = all
  if (Array.isArray(names) && names.length) {
    const want = new Set(names.map(assertImageName))
    targets = all.filter((i) => want.has(i.name))
  }
  if (!targets.length) throw new HttpError(404, '没有可压缩的图片')

  const results = []
  let totalBefore = 0
  let totalAfter = 0

  for (const t of targets) {
    const ext = path.extname(t.name).toLowerCase()
    const abs = path.join(IMAGES_DIR, t.name)
    const skip = (reason) => {
      results.push({ name: t.name, before: t.size, after: t.size, saved: 0, skipped: reason })
      totalBefore += t.size
      totalAfter += t.size
    }
    if (!COMPRESSIBLE_EXTS.has(ext)) { skip('不支持的格式（保留原图）'); continue }
    try {
      const buf = await fsp.readFile(abs)
      const meta = await sharp(buf, { failOn: 'none' }).metadata()
      if ((meta.pages || 1) > 1) { skip('动图（保留原图）'); continue }

      let pipeline = sharp(buf, { failOn: 'none' }).rotate()
      if ((meta.width || 0) > mw) pipeline = pipeline.resize({ width: mw, withoutEnlargement: true })

      let out
      if (ext === '.jpg' || ext === '.jpeg') out = await pipeline.jpeg({ quality: q, mozjpeg: true }).toBuffer()
      else if (ext === '.png') out = await pipeline.png({ compressionLevel: 9, palette: q < 100, quality: q, effort: 10 }).toBuffer()
      else if (ext === '.webp') out = await pipeline.webp({ quality: q, effort: 5 }).toBuffer()
      else out = await pipeline.avif({ quality: q }).toBuffer()

      if (out.length < buf.length) {
        await fsp.writeFile(abs, out)
        results.push({ name: t.name, before: buf.length, after: out.length, saved: buf.length - out.length })
        totalBefore += buf.length
        totalAfter += out.length
      } else {
        skip('已经足够小，未改动')
      }
    } catch (err) {
      results.push({ name: t.name, before: t.size, after: t.size, saved: 0, error: err.message || String(err) })
      totalBefore += t.size
      totalAfter += t.size
    }
  }

  const saved = totalBefore - totalAfter
  const compressed = results.filter((r) => r.saved > 0).length
  pushLog('压缩图片', true, `${compressed} 张变小，节省 ${(saved / 1024).toFixed(1)} KB`)
  return { ok: true, results, totalBefore, totalAfter, saved, compressed }
}

// ---------------------------------------------------------------------------
// GitHub Actions 部署状态
// ---------------------------------------------------------------------------

function parseGitHubRepo(remote) {
  const s = String(remote || '').trim()
  const m = s.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/)
  return m ? { owner: m[1], repo: m[2] } : null
}

async function actionsInfo(shaParam) {
  const remote = await run('git', ['remote', 'get-url', 'origin'])
  const gh = parseGitHubRepo(remote.stdout.trim())
  if (!gh) throw new HttpError(400, '远程仓库不是 GitHub，无法查询 Actions')

  let sha = String(shaParam || '').trim()
  if (!sha) {
    const head = await run('git', ['rev-parse', 'HEAD'])
    sha = head.stdout.trim()
  } else if (!/^[0-9a-f]{7,40}$/i.test(sha)) {
    throw new HttpError(400, 'sha 不合法')
  }
  // GitHub 的 head_sha 过滤要求完整 40 位；短 sha 先用 git 解析成完整提交号
  if (sha.length < 40) {
    const full = await run('git', ['rev-parse', '--verify', sha + '^{commit}'])
    if (!full.ok || !full.stdout.trim()) throw new HttpError(400, '找不到提交：' + sha)
    sha = full.stdout.trim()
  }

  const apiUrl = `https://api.github.com/repos/${gh.owner}/${gh.repo}/actions/runs?head_sha=${encodeURIComponent(sha)}&per_page=10`
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'atorias-docs-admin',
  }
  if (GITHUB_TOKEN) headers.Authorization = 'Bearer ' + GITHUB_TOKEN

  let resp
  try {
    resp = await fetch(apiUrl, { headers, signal: AbortSignal.timeout(15000) })
  } catch (e) {
    throw new HttpError(502, '无法连接 GitHub API：' + (e.message || e))
  }
  if (!resp.ok) {
    if (resp.status === 403 || resp.status === 429) {
      throw new HttpError(502, `GitHub API 限流或拒绝（HTTP ${resp.status}）。可设置环境变量 GITHUB_TOKEN 提高限额`)
    }
    const text = await resp.text().catch(() => '')
    throw new HttpError(502, `GitHub API 返回 HTTP ${resp.status}：${text.slice(0, 200)}`)
  }
  const data = await resp.json().catch(() => ({}))
  const runs = Array.isArray(data.workflow_runs) ? data.workflow_runs : []
  runs.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  const r = runs[0]
  const runInfo = r
    ? {
        id: r.id,
        number: r.run_number,
        name: r.name,
        title: r.display_title || r.name,
        status: r.status,
        conclusion: r.conclusion,
        event: r.event,
        url: r.html_url,
        headSha: r.head_sha,
        headBranch: r.head_branch,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }
    : null
  return {
    ok: true,
    repo: `${gh.owner}/${gh.repo}`,
    sha,
    run: runInfo,
    rateRemaining: resp.headers.get('x-ratelimit-remaining'),
  }
}

// ---------------------------------------------------------------------------
// VuePress dev server（真实主题预览），按需启动
// ---------------------------------------------------------------------------

let devPreview = null

function previewInfo() {
  const p = devPreview
  return {
    running: !!(p && p.ready && p.proc && !p.exited),
    starting: !!(p && p.starting),
    port: p?.port || null,
    url: p?.url || null,
    log: p ? tailText(p.log, 3000) : '',
  }
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', () => resolve(false))
    srv.once('listening', () => srv.close(() => resolve(true)))
    srv.listen(port, '127.0.0.1')
  })
}

async function findPreviewPort() {
  for (let i = 0; i < 15; i++) {
    const port = PREVIEW_PORT_START + i
    if (await isPortFree(port)) return port
  }
  return null
}

function killTree(pid, sync = false) {
  if (!pid) return
  if (IS_WIN) {
    const args = ['/pid', String(pid), '/T', '/F']
    if (sync) spawnSync('taskkill', args, { windowsHide: true })
    else execFile('taskkill', args, { windowsHide: true }, () => {})
  } else {
    try { process.kill(pid, 'SIGTERM') } catch {}
  }
}

function stopDevPreview() {
  const p = devPreview
  devPreview = null
  if (p && p.proc && !p.exited) {
    try { killTree(p.proc.pid) } catch {}
  }
}

async function startDevPreview() {
  if (devPreview && devPreview.ready && !devPreview.exited) {
    return { ok: true, ...previewInfo() }
  }
  if (devPreview && devPreview.starting) return devPreview.promise

  const state = {
    proc: null, port: null, url: null, ready: false, starting: true,
    log: '', exited: false, exitCode: null, promise: null,
  }
  devPreview = state

  state.promise = (async () => {
    try {
      const port = await findPreviewPort()
      if (!port) throw new HttpError(500, `找不到可用的预览端口（${PREVIEW_PORT_START}~${PREVIEW_PORT_START + 14}）`)

      const bin = path.join(ROOT, 'node_modules', 'vuepress', 'bin', 'vuepress.js')
      if (!fs.existsSync(bin)) throw new HttpError(500, '找不到 vuepress，请先执行 pnpm install')

      const child = spawn(
        process.execPath,
        [bin, 'dev', 'docs', '--host', '127.0.0.1', '--port', String(port)],
        {
          cwd: ROOT,
          env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      )
      state.proc = child
      state.port = port
      state.url = `http://127.0.0.1:${port}/`
      const append = (d) => { state.log = (state.log + String(d)).slice(-20000) }
      child.stdout.on('data', append)
      child.stderr.on('data', append)
      child.on('error', (err) => {
        state.log += `\n[spawn error] ${err.message}`
        state.exited = true
        state.exitCode = -1
      })
      child.on('exit', (code) => {
        state.exited = true
        state.ready = false
        state.exitCode = code
      })

      const deadline = Date.now() + 150_000
      while (Date.now() < deadline) {
        if (state.exited) {
          throw new HttpError(502, `VuePress 预览服务启动失败（退出码 ${state.exitCode}）：\n${tailText(state.log, 1200)}`)
        }
        try {
          const r = await fetch(state.url, { signal: AbortSignal.timeout(2500) })
          if (r.ok) {
            if (devPreview !== state) throw new HttpError(500, '预览服务已被取消')
            state.ready = true
            return { ok: true, ...previewInfo() }
          }
        } catch (e) {
          if (e instanceof HttpError) throw e
        }
        await sleep(500)
      }
      throw new HttpError(504, `VuePress 预览服务启动超时（150 秒）：\n${tailText(state.log, 1200)}`)
    } catch (err) {
      if (devPreview === state) devPreview = null
      if (state.proc && !state.exited) killTree(state.proc.pid)
      throw err
    } finally {
      state.starting = false
    }
  })()

  return state.promise
}

function cleanupDevPreviewSync() {
  const p = devPreview
  devPreview = null
  if (p && p.proc && !p.exited) killTree(p.proc.pid, true)
}

process.on('exit', cleanupDevPreviewSync)
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    cleanupDevPreviewSync()
    process.exit(0)
  })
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
    // 后台保存统一写成 LF（\n）换行
    await fsp.writeFile(abs, body.content.replace(/\r\n?/g, '\n'), 'utf8')
    return send(res, 200, { ok: true, mtime: Date.now() })
  }

  if (p === 'file/new' && method === 'POST') {
    const body = await readBody(req)
    const abs = resolveDocPath(body.path)
    if (fs.existsSync(abs)) throw new HttpError(409, '文件已存在：' + body.path)
    await fsp.mkdir(path.dirname(abs), { recursive: true })
    await fsp.writeFile(abs, String(body.content ?? '').replace(/\r\n?/g, '\n'), 'utf8')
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
    return send(res, 200, await readMenu())
  }

  if (p === 'menu' && method === 'POST') {
    const { navbar, sidebar } = await readBody(req)
    const errors = validateMenu(navbar, sidebar)
    if (errors.length) return send(res, 409, { ok: false, errors })
    await writeMenu(navbar, sidebar)
    pushLog('保存菜单', true, `navbar ${navbar.length} 项`)
    return send(res, 200, { ok: true })
  }

  if (p === 'menu/add' && method === 'POST') {
    const body = await readBody(req)
    const r = await addMenuEntry({ path: body.path, text: body.text, prefix: body.prefix, group: body.group })
    return send(res, 200, { ok: true, menu: r.menu, prefix: r.prefix, group: r.group, route: r.route })
  }

  if (p === 'images' && method === 'GET') {
    return send(res, 200, await imagesInfo())
  }

  if (p === 'images/delete' && method === 'POST') {
    const body = await readBody(req)
    const deleted = await deleteImages(body.names, body.force === true)
    return send(res, 200, { ok: true, deleted })
  }

  if (p === 'images/compress' && method === 'POST') {
    const body = await readBody(req)
    return send(res, 200, await compressImages(body.names, body.maxWidth, body.quality))
  }

  if (p === 'actions' && method === 'GET') {
    return send(res, 200, await actionsInfo(url.searchParams.get('sha')))
  }

  if (p === 'preview/dev/start' && method === 'POST') {
    return send(res, 200, await startDevPreview())
  }

  if (p === 'preview/dev/status' && method === 'GET') {
    return send(res, 200, previewInfo())
  }

  if (p === 'preview/dev/stop' && method === 'POST') {
    stopDevPreview()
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

    // 文档里用相对路径引用的图片（./images/xxx.jpg 之类）：快速预览会改写到这里，仅允许 docs 下的图片文件
    if (url.pathname.startsWith('/doc-assets/') && (req.method === 'GET' || req.method === 'HEAD')) {
      let rel
      try {
        rel = decodeURIComponent(url.pathname.slice('/doc-assets/'.length))
      } catch {
        return send(res, 400, { error: 'bad path' })
      }
      const absDoc = path.resolve(DOCS, rel)
      const ext = path.extname(absDoc).toLowerCase()
      const imageExts = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif', '.ico'])
      if (!imageExts.has(ext) || !absDoc.startsWith(DOCS + path.sep) || !fs.existsSync(absDoc) || !fs.statSync(absDoc).isFile()) {
        return send(res, 404, { error: 'not found' })
      }
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' })
      return fs.createReadStream(absDoc).pipe(res)
    }

    // 后台界面引用的文档站静态资源（/images/*、/scripts/*），让预览和图片管理页能显示本地图片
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
    console.error(`端口 ${PORT} 已被占用，换个端口：ADMIN_PORT=7789 pnpm run dev`)
  } else console.error(err)
  process.exit(1)
})
