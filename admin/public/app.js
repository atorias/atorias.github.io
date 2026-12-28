/* 文档后台前端：原生 JS，无框架。token 由 index.html 注入 window.ADMIN_TOKEN。 */
'use strict'

const ADMIN_TOKEN = window.ADMIN_TOKEN || ''
const SITE = 'https://atorias.github.io'
const KEY_LAST = 'docs-admin:last-path'

const $ = (sel, root = document) => root.querySelector(sel)
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel))

const editor = $('#editor')
const preview = $('#preview')
const modal = $('#modal')

const state = {
  docs: [],
  docPaths: new Map(),
  menu: { navbar: [], sidebar: {} },
  current: null, // 当前打开的文档路径（相对 docs）
  saved: '', // 上次保存的内容
  previewTimer: 0,
  menuDirty: false,
  busy: false,
  saving: false,
  toastTimer: 0,
  git: null,
}

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

async function api(url, { method = 'GET', body } = {}) {
  const headers = { 'X-Admin-Token': ADMIN_TOKEN }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let res
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error('无法连接后台服务，请确认 pnpm docs:admin 仍在运行')
  }
  const text = await res.text()
  let data = {}
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    data = { error: text }
  }
  if (!res.ok) {
    const msg = data.errors ? data.errors.join('\n') : data.error || `请求失败（HTTP ${res.status}）`
    const err = new Error(msg)
    err.data = data
    err.status = res.status
    throw err
  }
  return data
}

function toast(msg, type = '') {
  const el = $('#toast')
  el.textContent = msg
  el.className = 'toast show ' + type
  clearTimeout(state.toastTimer)
  state.toastTimer = setTimeout(() => {
    el.className = 'toast ' + type
  }, type === 'err' ? 5000 : 3200)
}

const pad = (n) => String(n).padStart(2, '0')

function fmtDateTime(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fmtTime(iso) {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? String(iso) : `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function fmtSize(n) {
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / 1024 / 1024).toFixed(1) + ' MB'
}

function defaultCommitMessage() {
  return 'docs: update ' + fmtDateTime()
}

/** 路由 → 文档相对路径（docs 下） */
function routeToDocPath(route) {
  if (!route) return ''
  const r = String(route).split('#')[0].split('?')[0]
  if (r === '/' || r === '/index.html' || r === '') return 'README.md'
  if (r.endsWith('/')) return r.slice(1) + 'README.md'
  if (r.endsWith('.html')) return r.slice(1, -5) + '.md'
  return r.slice(1) + '.md'
}

// ---------------------------------------------------------------------------
// 模态框：返回 Promise<string|null>；withInput=false 时确定返回 ''，取消返回 null
// ---------------------------------------------------------------------------

function ask({ title, hint = '', value = '', placeholder = '', confirmText = '确定', withInput = true, danger = false }) {
  return new Promise((resolve) => {
    const titleEl = $('#modal-title')
    const hintEl = $('#modal-hint')
    const input = $('#modal-input')
    const okBtn = $('#modal-ok')
    const cancelBtn = $('#modal-cancel')

    titleEl.textContent = title
    hintEl.textContent = hint
    hintEl.classList.toggle('hidden', !hint)
    input.classList.toggle('hidden', !withInput)
    input.value = value
    input.placeholder = placeholder
    okBtn.textContent = confirmText
    okBtn.classList.toggle('primary', !danger)
    okBtn.classList.toggle('danger', danger)

    modal.classList.remove('hidden')
    modal.dataset.open = '1'

    function onKey(e) {
      if (modal.dataset.open !== '1') return
      if (e.key === 'Escape') {
        e.preventDefault()
        cleanup(null)
      } else if (e.key === 'Enter' && withInput) {
        e.preventDefault()
        cleanup(input.value)
      }
    }

    function cleanup(result) {
      modal.classList.add('hidden')
      modal.dataset.open = ''
      okBtn.onclick = null
      cancelBtn.onclick = null
      modal.onclick = null
      document.removeEventListener('keydown', onKey, true)
      resolve(result)
    }

    okBtn.onclick = () => cleanup(withInput ? input.value : '')
    cancelBtn.onclick = () => cleanup(null)
    modal.onclick = (e) => {
      if (e.target === modal) cleanup(null)
    }
    document.addEventListener('keydown', onKey, true)

    if (withInput) {
      input.focus()
      input.select()
    } else {
      okBtn.focus()
    }
  })
}

// ---------------------------------------------------------------------------
// 文件树
// ---------------------------------------------------------------------------

function groupTitle(text) {
  const el = document.createElement('div')
  el.className = 'tree-group-title'
  el.textContent = text
  return el
}

function docButton(path, label, exists, used) {
  if (exists) used.add(path)
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'tree-item' + (exists ? '' : ' missing') + (path === state.current ? ' active' : '')
  el.dataset.path = path
  el.title = exists ? path : `文件不存在：${path}`
  const span = document.createElement('span')
  span.className = 'tree-label'
  span.textContent = label
  el.appendChild(span)
  if (!exists) {
    const warn = document.createElement('span')
    warn.className = 'tree-warn'
    warn.textContent = '!'
    el.appendChild(warn)
  }
  el.addEventListener('click', () => {
    if (!exists) {
      toast(`文件不存在：${path}（菜单里的链接可能写错了）`, 'err')
      return
    }
    openFile(path)
  })
  return el
}

function linkButton(link, text, used) {
  const path = routeToDocPath(link)
  const exists = state.docPaths.has(path)
  return docButton(path, text || link, exists, used)
}

function appendGroup(container, g, used) {
  if (!g || typeof g !== 'object') return
  if (Array.isArray(g.children) && g.children.length) {
    if (g.text) container.appendChild(groupTitle(g.text))
    for (const c of g.children) {
      if (!c || typeof c !== 'object') continue
      if (Array.isArray(c.children)) appendGroup(container, c, used)
      else if (c.link) container.appendChild(linkButton(c.link, c.text, used))
    }
  } else if (g.text) {
    container.appendChild(groupTitle(g.text))
  }
}

function renderTree() {
  const root = $('#file-tree')
  root.textContent = ''
  const used = new Set()

  const sidebar = state.menu && state.menu.sidebar
  const mainSection = document.createElement('div')
  mainSection.className = 'tree-section'
  if (sidebar && typeof sidebar === 'object' && !Array.isArray(sidebar)) {
    for (const groups of Object.values(sidebar)) {
      if (!Array.isArray(groups)) continue
      for (const g of groups) appendGroup(mainSection, g, used)
    }
  }
  if (mainSection.children.length) root.appendChild(mainSection)

  const leftovers = state.docs.filter((d) => !used.has(d.path))
  if (leftovers.length) {
    const sec = document.createElement('div')
    sec.className = 'tree-section'
    sec.appendChild(groupTitle(`未在菜单中（${leftovers.length}）`))
    for (const d of leftovers) sec.appendChild(docButton(d.path, d.title, true, used))
    root.appendChild(sec)
  }

  if (!root.children.length) {
    const empty = document.createElement('div')
    empty.className = 'search-empty'
    empty.textContent = state.docs.length ? '菜单是空的' : '没有找到 Markdown 文档'
    root.appendChild(empty)
  }
}

function markActive() {
  $$('.tree-item', $('#file-tree')).forEach((el) => {
    el.classList.toggle('active', el.dataset.path === state.current)
  })
}

async function refreshTree() {
  const data = await api('/api/tree')
  state.docs = Array.isArray(data.docs) ? data.docs : []
  state.docPaths = new Map(state.docs.map((d) => [d.path, d]))
  state.menu = data.menu && typeof data.menu === 'object'
    ? { navbar: data.menu.navbar || [], sidebar: data.menu.sidebar || {} }
    : { navbar: [], sidebar: {} }
  renderTree()
  if (!state.menuDirty) fillMenuEditors()
}

// ---------------------------------------------------------------------------
// 打开 / 保存 / 新建 / 重命名 / 删除
// ---------------------------------------------------------------------------

function updateDirty() {
  const dirty = !!state.current && editor.value !== state.saved
  $('#dirty').classList.toggle('hidden', !dirty)
  return dirty
}

async function confirmDiscard() {
  const ok = await ask({
    title: '有未保存的修改',
    hint: '当前文档还有没保存的修改，继续会丢弃这些修改。',
    confirmText: '丢弃并继续',
    withInput: false,
    danger: true,
  })
  return ok !== null
}

async function openFile(path, line) {
  if (path === state.current) {
    hideSearchResults()
    editor.focus()
    if (line) focusLine(line)
    return
  }
  if (state.current && editor.value !== state.saved) {
    const ok = await confirmDiscard()
    if (!ok) return
  }
  try {
    const data = await api('/api/file?path=' + encodeURIComponent(path))
    state.current = data.path
    state.saved = data.content
    editor.value = data.content
    editor.scrollTop = 0
    $('#cur-path').textContent = data.path
    updateDirty()
    markActive()
    try { localStorage.setItem(KEY_LAST, data.path) } catch { /* ignore */ }
    hideSearchResults()
    schedulePreview(0)
    editor.focus()
    if (line) focusLine(line)
  } catch (e) {
    toast('打开失败：' + e.message, 'err')
  }
}

function focusLine(line) {
  const lines = editor.value.split('\n')
  const idx = Math.min(Math.max(1, line), lines.length)
  let pos = 0
  for (let i = 0; i < idx - 1; i++) pos += lines[i].length + 1
  const end = pos + (lines[idx - 1] || '').length
  editor.focus()
  editor.setSelectionRange(pos, end)
  const lh = parseFloat(getComputedStyle(editor).lineHeight) || 22
  editor.scrollTop = Math.max(0, (idx - 1) * lh - editor.clientHeight / 3)
}

async function save() {
  if (!state.current) {
    toast('还没有打开文档，先从左侧选一个', 'info')
    return false
  }
  if (state.saving) return false
  state.saving = true
  const path = state.current
  const content = editor.value
  try {
    await api('/api/file', { method: 'POST', body: { path, content } })
    if (state.current === path) {
      state.saved = content
      updateDirty()
    }
    toast(`已保存 ${path}`, 'ok')
    refreshTree().catch(() => { /* 刷新列表失败不影响保存结果 */ })
    return true
  } catch (e) {
    toast('保存失败：' + e.message, 'err')
    return false
  } finally {
    state.saving = false
  }
}

function cleanRelPath(input) {
  let p = String(input || '').trim().replace(/\\/g, '/').replace(/^\/+/, '')
  if (!p) return ''
  if (!p.endsWith('.md')) p += '.md'
  if (p.startsWith('.vuepress/')) return null
  const parts = p.split('/')
  if (parts.some((s) => s === '' || s === '.' || s === '..')) return null
  if (!p.endsWith('.md')) return null
  return p
}

async function newFile() {
  if (state.current && editor.value !== state.saved) {
    const ok = await confirmDiscard()
    if (!ok) return
  }
  const dir = state.current ? state.current.replace(/[^/]+$/, '') : ''
  const raw = await ask({
    title: '新建文档',
    hint: '输入相对 docs 的路径，会自动补 .md；父目录不存在会自动创建。\n例如：ops/linux/redis.md',
    value: dir,
    placeholder: 'notes/my-new-page.md',
    confirmText: '创建',
  })
  if (raw === null) return
  const path = cleanRelPath(raw)
  if (!path) {
    toast('路径不合法，示例：ops/linux/redis.md', 'err')
    return
  }
  const title = path.split('/').pop().replace(/\.md$/, '')
  try {
    await api('/api/file/new', {
      method: 'POST',
      body: { path, content: `# ${title}\n\n` },
    })
    await refreshTree()
    await openFile(path)
    toast(`已创建 ${path}；记得在「菜单」页把它加进侧边栏`, 'ok')
  } catch (e) {
    toast('创建失败：' + e.message, 'err')
  }
}

async function renameFile() {
  if (!state.current) {
    toast('还没有打开文档', 'info')
    return
  }
  if (editor.value !== state.saved) {
    const ok = await save()
    if (!ok) return
  }
  const from = state.current
  const raw = await ask({
    title: '重命名 / 移动文档',
    hint: '输入新的相对路径（.md 可省略）；侧边栏里指向它的链接会自动同步。',
    value: from,
    confirmText: '重命名',
  })
  if (raw === null) return
  const to = cleanRelPath(raw)
  if (!to) {
    toast('路径不合法，示例：ops/linux/redis.md', 'err')
    return
  }
  if (to === from) return
  try {
    await api('/api/file/rename', { method: 'POST', body: { from, to } })
    await refreshTree()
    await openFile(to)
    toast(`已重命名为 ${to}（菜单链接已同步）`, 'ok')
    if (state.menuDirty) {
      toast('提示：菜单有未保存的编辑，旧链接可能还没同步到编辑框，请到「菜单」页重新加载', 'info')
    }
  } catch (e) {
    toast('重命名失败：' + e.message, 'err')
  }
}

async function deleteFile() {
  if (!state.current) {
    toast('还没有打开文档', 'info')
    return
  }
  const path = state.current
  const ok = await ask({
    title: '删除文档',
    hint: `将删除 ${path}，并自动从侧边栏移除对应链接。\n文件还会留在 git 历史里，之后可以找回。`,
    confirmText: '删除',
    withInput: false,
    danger: true,
  })
  if (ok === null) return
  try {
    await api('/api/file/delete', { method: 'POST', body: { path } })
    state.current = null
    state.saved = ''
    editor.value = ''
    $('#cur-path').textContent = '未打开文档'
    updateDirty()
    preview.innerHTML = ''
    try { localStorage.removeItem(KEY_LAST) } catch { /* ignore */ }
    await refreshTree()
    toast(`已删除 ${path}（可在 git 历史中找回）`, 'ok')
    if (state.menuDirty) {
      toast('提示：菜单有未保存的编辑，被删除文档的旧链接可能还在编辑框里，请到「菜单」页重新加载', 'info')
    }
  } catch (e) {
    toast('删除失败：' + e.message, 'err')
  }
}

// ---------------------------------------------------------------------------
// 搜索
// ---------------------------------------------------------------------------

function hideSearchResults() {
  const box = $('#search-results')
  box.classList.add('hidden')
  box.textContent = ''
}

async function doSearch() {
  const q = $('#search').value.trim()
  if (!q) {
    hideSearchResults()
    return
  }
  try {
    const data = await api('/api/search?q=' + encodeURIComponent(q))
    const results = data.results || []
    const box = $('#search-results')
    box.textContent = ''

    const head = document.createElement('div')
    head.className = 'search-head'
    const title = document.createElement('span')
    title.textContent = results.length ? `找到 ${results.length} 条（最多 60 条）` : '没有匹配'
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'link-btn'
    close.textContent = '关闭'
    close.addEventListener('click', hideSearchResults)
    head.append(title, close)
    box.appendChild(head)

    for (const r of results) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'search-hit'
      b.title = r.text
      const p = document.createElement('span')
      p.className = 'hit-path'
      p.textContent = `${r.path}:${r.line}`
      const l = document.createElement('span')
      l.className = 'hit-line'
      l.textContent = r.text
      b.append(p, l)
      b.addEventListener('click', () => openFile(r.path, r.line))
      box.appendChild(b)
    }
    if (!results.length) {
      const empty = document.createElement('div')
      empty.className = 'search-empty'
      empty.textContent = '试试更短的关键词，或换英文 / 中文写法。'
      box.appendChild(empty)
    }
    box.classList.remove('hidden')
  } catch (e) {
    toast('搜索失败：' + e.message, 'err')
  }
}

// ---------------------------------------------------------------------------
// 预览 & 图片
// ---------------------------------------------------------------------------

function schedulePreview(delay = 350) {
  clearTimeout(state.previewTimer)
  state.previewTimer = setTimeout(renderPreview, delay)
}

async function renderPreview() {
  const content = editor.value
  try {
    const data = await api('/api/preview', { method: 'POST', body: { content } })
    if (editor.value !== content) return // 已经改了，丢弃过期结果
    preview.innerHTML = data.html
  } catch {
    /* 预览失败不打扰编辑 */
  }
}

function onPreviewClick(e) {
  const a = e.target.closest('a')
  if (!a) return
  const href = a.getAttribute('href') || ''
  if (!href) return
  if (href.startsWith('#')) return // 页内锚点：交给浏览器
  e.preventDefault()
  if (/^https?:/i.test(href)) {
    window.open(href, '_blank', 'noopener')
    return
  }
  if (href.startsWith('/')) {
    const path = routeToDocPath(href)
    if (state.docPaths.has(path)) openFile(path)
    else window.open(SITE + href, '_blank', 'noopener')
  }
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result))
    fr.onerror = () => reject(new Error('读取文件失败'))
    fr.readAsDataURL(file)
  })
}

function insertAtCursor(text) {
  const start = editor.selectionStart
  const end = editor.selectionEnd
  editor.setRangeText(text, start, end, 'end')
  editor.focus()
  updateDirty()
  schedulePreview()
}

async function uploadImageFile(file) {
  if (!file) return
  if (file.type && !file.type.startsWith('image/')) {
    toast('只能上传图片文件', 'err')
    return
  }
  if (file.size > 12 * 1024 * 1024) {
    toast('图片太大（上限 12MB），先压缩一下', 'err')
    return
  }
  toast('正在上传图片…', 'info')
  try {
    const data = await readAsDataURL(file)
    const res = await api('/api/upload', { method: 'POST', body: { name: file.name || 'image.png', data } })
    const alt = String(res.fileName || 'image').replace(/\.[^.]+$/, '')
    insertAtCursor(`![${alt}](${res.url})`)
    toast(`图片已上传：${res.fileName}（${fmtSize(res.size)}）`, 'ok')
  } catch (e) {
    toast('图片上传失败：' + e.message, 'err')
  }
}

function onPaste(e) {
  const items = e.clipboardData && e.clipboardData.items
  if (!items) return
  for (const it of items) {
    if (it.kind === 'file' && it.type.startsWith('image/')) {
      e.preventDefault()
      const f = it.getAsFile()
      if (!f) return
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
      const named = new File([f], f.name || `paste-${stamp}.png`, { type: f.type || 'image/png' })
      uploadImageFile(named).catch(() => {})
      return
    }
  }
}

// ---------------------------------------------------------------------------
// 菜单
// ---------------------------------------------------------------------------

function fillMenuEditors() {
  $('#menu-navbar').value = JSON.stringify(state.menu.navbar ?? [], null, 2)
  $('#menu-sidebar').value = JSON.stringify(state.menu.sidebar ?? {}, null, 2)
  state.menuDirty = false
  $('#menu-dirty').classList.add('hidden')
  showMenuErrors([])
}

function markMenuDirty() {
  if (!state.menuDirty) {
    state.menuDirty = true
    $('#menu-dirty').classList.remove('hidden')
  }
}

function showMenuErrors(errors) {
  const box = $('#menu-errors')
  if (!errors || !errors.length) {
    box.classList.add('hidden')
    box.textContent = ''
    return
  }
  box.textContent = `发现 ${errors.length} 个问题（未保存）：\n` + errors.map((e, i) => `${i + 1}. ${e}`).join('\n')
  box.classList.remove('hidden')
  box.scrollIntoView({ block: 'nearest' })
}

async function reloadMenuFromServer() {
  try {
    const m = await api('/api/menu')
    state.menu = { navbar: m.navbar || [], sidebar: m.sidebar || {} }
    fillMenuEditors()
    renderTree()
    toast('已重新加载菜单', 'ok')
  } catch (e) {
    toast('重新加载失败：' + e.message, 'err')
  }
}

function formatMenu() {
  const errors = []
  for (const [sel, name] of [['#menu-navbar', 'navbar'], ['#menu-sidebar', 'sidebar']]) {
    const el = $(sel)
    try {
      el.value = JSON.stringify(JSON.parse(el.value), null, 2)
    } catch (e) {
      errors.push(`${name} 不是合法 JSON：${e.message}`)
    }
  }
  if (errors.length) {
    showMenuErrors(errors)
  } else {
    showMenuErrors([])
    markMenuDirty()
    toast('已格式化', 'ok')
  }
}

async function saveMenu() {
  let navbar
  let sidebar
  try {
    navbar = JSON.parse($('#menu-navbar').value)
  } catch (e) {
    showMenuErrors([`navbar 不是合法 JSON：${e.message}`])
    return
  }
  try {
    sidebar = JSON.parse($('#menu-sidebar').value)
  } catch (e) {
    showMenuErrors([`sidebar 不是合法 JSON：${e.message}`])
    return
  }
  try {
    const r = await api('/api/menu', { method: 'POST', body: { navbar, sidebar } })
    if (r && r.ok === false) {
      showMenuErrors(r.errors || ['保存失败'])
      return
    }
    state.menu = { navbar, sidebar }
    state.menuDirty = false
    $('#menu-dirty').classList.add('hidden')
    showMenuErrors([])
    toast('菜单已保存（docs/.vuepress/menu.js）；去「发布」页构建并推送后生效', 'ok')
    await refreshTree()
  } catch (e) {
    const errs = e.data && Array.isArray(e.data.errors) ? e.data.errors : [e.message]
    showMenuErrors(errs)
    toast('菜单校验未通过，请看上方错误列表', 'err')
  }
}

// ---------------------------------------------------------------------------
// 发布
// ---------------------------------------------------------------------------

function setBusy(busy, label = '') {
  state.busy = busy
  $$('[data-busy]').forEach((el) => {
    el.disabled = busy
  })
  const s = $('#pub-status')
  if (s) s.textContent = label
}

function appendLog(text) {
  const pre = $('#pub-log')
  if (!text) return
  pre.textContent += (pre.textContent ? '\n' : '') + text
  pre.scrollTop = pre.scrollHeight
}

function statusClass(s) {
  if (s.includes('?')) return 'new'
  if (s.includes('A')) return 'add'
  if (s.includes('D')) return 'del'
  if (s.includes('M') || s.includes('R') || s.includes('C')) return 'mod'
  return ''
}

function renderGit(g) {
  $('#git-branch').textContent = g.branch || '—'

  const last = $('#git-last')
  last.textContent = ''
  const parts = String(g.lastCommit || '').split('\t')
  if (parts.length >= 3) {
    const hash = document.createElement('code')
    hash.textContent = parts[0]
    const msg = document.createElement('span')
    msg.textContent = ' ' + parts.slice(2).join(' ')
    const date = document.createElement('span')
    date.className = 'muted'
    date.textContent = ' · ' + parts[1].slice(0, 16)
    last.append(hash, msg, date)
  } else {
    last.textContent = g.lastCommit || '—'
  }

  $('#git-remote').textContent = g.remote || '—'
  $('#git-aheadbehind').textContent = g.ahead == null
    ? '（没有设置上游分支）'
    : `领先 ${g.ahead} 个提交，落后 ${g.behind} 个提交`

  const remote = String(g.remote || '').replace(/\.git$/, '')
  const m = remote.match(/github\.com[:/]([^/]+)\/([^/]+)$/)
  if (m) $('#open-actions').href = `https://github.com/${m[1]}/${m[2]}/actions`

  const box = $('#git-changes')
  box.textContent = ''
  const changes = g.changes || []
  $('#git-change-count').textContent = changes.length ? `（${changes.length} 个文件）` : ''
  if (!changes.length) {
    const d = document.createElement('div')
    d.className = 'empty'
    d.textContent = '工作区干净，没有未提交的改动'
    box.appendChild(d)
    return
  }
  for (const c of changes) {
    const row = document.createElement('div')
    row.className = 'change'
    const st = document.createElement('span')
    st.className = 'st ' + statusClass(c.status)
    st.textContent = c.status
    const p = document.createElement('span')
    p.className = 'p'
    p.textContent = c.path
    row.append(st, p)
    box.appendChild(row)
  }
}

async function refreshGit() {
  try {
    const g = await api('/api/git')
    state.git = g
    renderGit(g)
  } catch (e) {
    const last = $('#git-last')
    if (last) last.textContent = '读取失败：' + e.message
  }
}

function renderOplog(log) {
  const box = $('#oplog')
  box.textContent = ''
  if (!log.length) {
    const d = document.createElement('div')
    d.className = 'empty'
    d.textContent = '（本次启动后还没有操作）'
    box.appendChild(d)
    return
  }
  for (const item of log) {
    const row = document.createElement('div')
    row.className = 'oplog-item'
    const t = document.createElement('span')
    t.className = 't'
    t.textContent = fmtTime(item.time)
    const a = document.createElement('span')
    a.className = 'a'
    a.textContent = item.action
    const ok = document.createElement('span')
    ok.className = item.ok ? 'ok' : 'fail'
    ok.textContent = item.ok ? '✓' : '✗'
    const d = document.createElement('span')
    d.className = 'd'
    d.textContent = item.detail || ''
    d.title = item.detail || ''
    row.append(t, a, ok, d)
    box.appendChild(row)
  }
}

async function refreshOplog() {
  try {
    const data = await api('/api/oplog')
    renderOplog(data.log || [])
  } catch {
    /* ignore */
  }
}

async function runCheck() {
  if (state.busy) return
  try {
    const r = await api('/api/check')
    if (r.ok) {
      toast(`站内链接检查通过（${state.docs.length} 篇文档，无失效链接）`, 'ok')
      appendLog(`▶ 站内链接检查：OK，共 ${state.docs.length} 篇文档，未发现失效链接`)
    } else {
      toast(`发现 ${r.count} 处链接问题，详见下方日志`, 'err')
      appendLog(
        `▶ 站内链接检查：发现 ${r.count} 处问题\n` +
          (r.problems || []).map((p) => `  - ${p.from} → ${p.link}`).join('\n'),
      )
    }
  } catch (e) {
    toast(e.message, 'err')
  }
}

async function runBuild() {
  if (state.busy) return
  setBusy(true, '构建中…')
  $('#pub-log').textContent = ''
  appendLog('▶ pnpm docs:build 运行中…（通常 10~30 秒）')
  try {
    const r = await api('/api/build', { method: 'POST' })
    appendLog(r.output || '（无输出）')
    if (r.ok) {
      appendLog('\n✔ 构建成功')
      toast('构建通过', 'ok')
    } else {
      appendLog(`\n✘ 构建失败（退出码 ${r.code}）`)
      toast('构建失败，查看日志', 'err')
    }
  } catch (e) {
    appendLog('✘ ' + e.message)
    toast(e.message, 'err')
  } finally {
    setBusy(false)
    refreshOplog()
  }
}

async function runPublish() {
  if (state.busy) return
  const message = $('#commit-msg').value.trim()
  if (!message) {
    toast('请先填写提交信息', 'err')
    $('#commit-msg').focus()
    return
  }
  const doBuild = $('#pub-build').checked
  const unsaved = []
  if (state.current && editor.value !== state.saved) unsaved.push('当前文档有未保存的修改')
  if (state.menuDirty) unsaved.push('菜单有未保存的编辑')
  if (unsaved.length) {
    const ok = await ask({
      title: '有未保存的修改',
      hint: unsaved.join('\n') + '\n\n这些修改不会包含在本次发布里。仍然继续？',
      confirmText: '仍然发布',
      withInput: false,
      danger: true,
    })
    if (ok === null) return
  }

  const ok = await ask({
    title: '提交并推送',
    hint:
      `将执行：${doBuild ? '构建校验 → ' : ''}git add -A → git commit → git push（main）\n\n` +
      `提交信息：${message}\n\n推送后 GitHub Actions 会自动构建并部署，约 80 秒后线上生效。`,
    confirmText: '发布',
    withInput: false,
  })
  if (ok === null) return

  setBusy(true, '发布中…')
  $('#pub-log').textContent = ''
  appendLog('▶ 发布中…' + (doBuild ? '（先构建校验，可能 10~30 秒）' : ''))
  try {
    const r = await api('/api/publish', { method: 'POST', body: { message, build: doBuild } })
    appendLog((r.log || []).join('\n\n'))
    if (r.ok) {
      appendLog(
        `\n✔ 已推送${r.committed ? '（含新 commit）' : '（没有新改动，仅 push）'}。\n` +
          'GitHub Actions 正在部署，约 80 秒后生效；可在 Actions 页或线上站点确认。',
      )
      toast('已推送，约 1 分钟后线上生效', 'ok')
      $('#commit-msg').value = defaultCommitMessage()
    } else {
      appendLog(`\n✘ 发布失败，阶段：${r.stage}`)
      toast(`发布失败（阶段 ${r.stage}），查看日志`, 'err')
    }
  } catch (e) {
    appendLog('✘ ' + e.message)
    toast(e.message, 'err')
  } finally {
    setBusy(false)
    refreshGit()
    refreshOplog()
  }
}

// ---------------------------------------------------------------------------
// Tab 切换 & 初始化
// ---------------------------------------------------------------------------

function switchTab(name) {
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name))
  $$('.pane').forEach((p) => p.classList.toggle('active', p.id === 'pane-' + name))
  if (name === 'publish') {
    const msg = $('#commit-msg')
    if (!msg.value.trim()) msg.value = defaultCommitMessage()
    refreshGit()
    refreshOplog()
  }
  if (name === 'docs') markActive()
}

function bind() {
  $$('.tab').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)))

  editor.addEventListener('input', () => {
    updateDirty()
    schedulePreview()
  })
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault()
      editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end')
    }
  })
  editor.addEventListener('paste', onPaste)

  $('#btn-save').addEventListener('click', () => save())
  $('#btn-new').addEventListener('click', () => newFile())
  $('#btn-rename').addEventListener('click', () => renameFile())
  $('#btn-delete').addEventListener('click', () => deleteFile())
  $('#image-input').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0]
    e.target.value = ''
    if (f) uploadImageFile(f).catch(() => {})
  })

  $('#search-btn').addEventListener('click', () => doSearch())
  $('#search').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      doSearch()
    } else if (e.key === 'Escape') {
      hideSearchResults()
    }
  })
  $('#search').addEventListener('input', () => {
    if (!$('#search').value.trim()) hideSearchResults()
  })

  preview.addEventListener('click', onPreviewClick)

  $('#btn-menu-reload').addEventListener('click', async () => {
    if (state.menuDirty) {
      const ok = await ask({
        title: '重新加载菜单',
        hint: '菜单有未保存的编辑，重新加载会丢弃它们。继续？',
        confirmText: '丢弃并重新加载',
        withInput: false,
        danger: true,
      })
      if (ok === null) return
    }
    await reloadMenuFromServer()
  })
  $('#btn-menu-format').addEventListener('click', formatMenu)
  $('#btn-menu-save').addEventListener('click', saveMenu)
  for (const sel of ['#menu-navbar', '#menu-sidebar']) $(sel).addEventListener('input', markMenuDirty)

  $('#btn-check').addEventListener('click', runCheck)
  $('#btn-build').addEventListener('click', runBuild)
  $('#btn-publish').addEventListener('click', runPublish)
  $('#btn-git-refresh').addEventListener('click', refreshGit)
  $('#btn-oplog-refresh').addEventListener('click', refreshOplog)
  $('#btn-log-clear').addEventListener('click', () => {
    $('#pub-log').textContent = ''
  })

  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return
    if (modal.dataset.open === '1') return
    if (!$('#pane-docs').classList.contains('active')) return
    e.preventDefault()
    save()
  })

  window.addEventListener('beforeunload', (e) => {
    if (state.current && editor.value !== state.saved) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
}

async function init() {
  bind()
  try {
    await refreshTree()
  } catch (e) {
    toast('加载文档列表失败：' + e.message, 'err')
  }
  let last = null
  try { last = localStorage.getItem(KEY_LAST) } catch { /* ignore */ }
  if (last && state.docPaths.has(last)) {
    await openFile(last)
  }
  refreshGit()
  refreshOplog()
}

init()
