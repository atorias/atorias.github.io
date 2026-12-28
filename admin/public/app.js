/* 文档后台前端：原生 JS，无框架。token 由 index.html 注入 window.ADMIN_TOKEN。 */
'use strict'

const ADMIN_TOKEN = window.ADMIN_TOKEN || ''
const SITE = 'https://atorias.github.io'
const KEY_LAST = 'docs-admin:last-path'
const NEW_PREFIX = '__new_prefix__'
const NEW_GROUP = '__new_group__'
const DEPLOY_POLL_MS = 8000
const DEPLOY_TIMEOUT_MS = 10 * 60 * 1000

const $ = (sel, root = document) => root.querySelector(sel)
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel))

const preview = $('#preview')
const previewState = { mode: 'md', dev: null } // dev: { url, port }
const modal = $('#modal')

// 编辑器适配层：优先 CodeMirror 6（ed.cm），加载失败时降级为纯 textarea（ed.ta）
const ed = {
  mode: 'loading',
  cm: null,
  ta: null,
  getValue() {
    if (this.cm) return this.cm.getValue()
    return this.ta ? this.ta.value : ''
  },
  setValue(text) {
    if (this.cm) this.cm.setValue(String(text ?? ''))
    else if (this.ta) this.ta.value = String(text ?? '')
  },
  focus() {
    if (this.cm) this.cm.focus()
    else if (this.ta) this.ta.focus()
  },
  insertAtCursor(text) {
    if (this.cm) {
      this.cm.insertAtCursor(text)
      return
    }
    if (!this.ta) return
    this.ta.setRangeText(text, this.ta.selectionStart, this.ta.selectionEnd, 'end')
    this.ta.focus()
  },
  gotoLine(line) {
    if (this.cm) {
      this.cm.gotoLine(line)
      return
    }
    const ta = this.ta
    if (!ta) return
    const lines = ta.value.split('\n')
    const idx = Math.min(Math.max(1, line), lines.length)
    let pos = 0
    for (let i = 0; i < idx - 1; i++) pos += lines[i].length + 1
    const end = pos + (lines[idx - 1] || '').length
    ta.focus()
    ta.setSelectionRange(pos, end)
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 22
    ta.scrollTop = Math.max(0, (idx - 1) * lh - ta.clientHeight / 3)
  },
  format(action) {
    if (!this.cm) return false
    const ok = this.cm.format(action)
    updateEditorStatus()
    return ok
  },
  cursor() {
    if (this.cm) return this.cm.cursor()
    const ta = this.ta
    if (!ta) return { line: 1, col: 1, selected: 0, chars: 0, lines: 1 }
    const before = ta.value.slice(0, ta.selectionStart)
    const linesBefore = before.split('\n')
    return {
      line: linesBefore.length,
      col: linesBefore[linesBefore.length - 1].length + 1,
      selected: Math.abs(ta.selectionEnd - ta.selectionStart),
      chars: ta.value.length,
      lines: ta.value.split('\n').length,
    }
  },
}

const state = {
  docs: [],
  docPaths: new Map(),
  menu: { navbar: [], sidebar: {} },
  menuPrefix: null,
  menuDirty: false,
  menuParseTimer: 0,
  current: null, // 当前打开的文档路径（相对 docs）
  saved: '', // 上次保存的内容（统一用 \n，与编辑器里的内容比较）
  eol: '\n', // 当前文件原来的换行风格：'\n' 或 '\r\n'，保存时还原
  previewTimer: 0,
  busy: false,
  saving: false,
  toastTimer: 0,
  git: null,
  images: null,
  addMenu: null, // { path }
  drag: null,
  dragEl: null,
  dropTarget: null,
  deploy: { sha: null, generation: 0, timer: 0, active: false, sawPending: false, startedAt: 0, last: null },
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
    throw new Error('无法连接后台服务，请确认 pnpm run dev 仍在运行')
  }
  const text = await res.text()
  let data = {}
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    data = { error: text }
  }
  if (!res.ok) {
    let msg = data.errors ? data.errors.join('\n') : data.error || `请求失败（HTTP ${res.status}）`
    if (res.status === 403) msg = '后台服务可能重启过（token 已变），按 F5 刷新页面后再试'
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
  const v = Number(n) || 0
  if (v < 1024) return v + ' B'
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB'
  return (v / 1024 / 1024).toFixed(1) + ' MB'
}

/** 统一成 LF（CodeMirror 内部的文档只有 \n），用于编辑和「有没有改过」的比较 */
function normalizeEol(text) {
  return String(text ?? '').replace(/\r\n?/g, '\n')
}

/** 保存时还原成文件原来的换行风格（CRLF 文件继续写 CRLF，避免整篇 diff） */
function applyEol(text, eol) {
  const t = String(text ?? '')
  return eol === '\r\n' ? t.replace(/\r?\n/g, '\r\n') : t
}

function defaultCommitMessage() {
  return 'docs: update ' + fmtDateTime()
}

/** 文档路径（docs 下）→ 路由 */
function docPathToRoute(path) {
  const rel = String(path || '').replace(/\\/g, '/').replace(/^\/+/, '')
  if (rel === 'README.md') return '/'
  if (rel.endsWith('/README.md')) return '/' + rel.slice(0, -'README.md'.length)
  return '/' + rel.replace(/\.md$/, '.html')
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
  const dirty = !!state.current && ed.getValue() !== state.saved
  $('#dirty').classList.toggle('hidden', !dirty)
  return dirty
}

function onEditorChanged() {
  updateDirty()
  schedulePreview()
  updateEditorStatus()
}

function updateEditorStatus() {
  const pos = $('#ed-status-pos')
  const count = $('#ed-status-count')
  if (!pos || !count) return
  const c = ed.cursor()
  pos.textContent = `行 ${c.line}，列 ${c.col}` + (c.selected ? `（已选 ${c.selected}）` : '')
  count.textContent = `${c.chars} 字符 / ${c.lines} 行`
}

/** 创建编辑器：优先 CodeMirror 6（打包在 /vendor/cm/editor.js），失败则降级为 textarea */
async function initEditor() {
  const host = $('#editor-host')
  try {
    const mod = await import('/vendor/cm/editor.js')
    host.textContent = ''
    const cm = mod.createMarkdownEditor({
      parent: host,
      doc: '',
      placeholder: '从左侧选择一个文档开始编辑，或点「新建」。',
      onChange: () => onEditorChanged(),
      onCursor: () => updateEditorStatus(),
      onPaste: (event) => onPaste(event),
    })
    ed.cm = cm
    ed.mode = 'cm'
    $('#ed-status-mode').textContent = 'CodeMirror · Markdown'
    window.__adminEditor = cm
  } catch (err) {
    console.warn('CodeMirror 加载失败，降级为纯文本编辑器', err)
    host.textContent = ''
    const ta = document.createElement('textarea')
    ta.id = 'editor'
    ta.className = 'editor-fallback'
    ta.spellcheck = false
    ta.placeholder = '从左侧选择一个文档开始编辑，或点「新建」。'
    ta.setAttribute('aria-label', 'Markdown 编辑器')
    ta.addEventListener('input', () => onEditorChanged())
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault()
        ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end')
      }
    })
    ta.addEventListener('paste', (e) => { onPaste(e) })
    host.appendChild(ta)
    ed.ta = ta
    ed.mode = 'plain'
    $('#editor-toolbar')?.classList.add('hidden')
    $('#ed-status-mode').textContent = '纯文本模式（编辑器加载失败）'
    window.__adminEditor = null
    toast('Markdown 编辑器加载失败，已降级为纯文本编辑', 'err')
  }
  updateEditorStatus()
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
    ed.focus()
    if (line) ed.gotoLine(line)
    return
  }
  if (state.current && ed.getValue() !== state.saved) {
    const ok = await confirmDiscard()
    if (!ok) return
  }
  try {
    const data = await api('/api/file?path=' + encodeURIComponent(path))
    // 记录原文件的换行风格；编辑器里统一用 \n 比较，否则 CRLF 文件会被误判为「未保存」
    state.eol = /\r\n/.test(data.content) ? '\r\n' : '\n'
    const content = normalizeEol(data.content)
    state.current = data.path
    state.saved = content
    ed.setValue(content)
    $('#cur-path').textContent = data.path
    updateDirty()
    updateEditorStatus()
    markActive()
    try { localStorage.setItem(KEY_LAST, data.path) } catch { /* ignore */ }
    hideSearchResults()
    schedulePreview(0)
    ed.focus()
    if (line) ed.gotoLine(line)
    if (previewState.mode === 'real' && previewState.dev?.url) setRealIframeSrc()
  } catch (e) {
    toast('打开失败：' + e.message, 'err')
  }
}

async function save() {
  if (!state.current) {
    toast('还没有打开文档，先从左侧选一个', 'info')
    return false
  }
  if (state.saving) return false
  state.saving = true
  const path = state.current
  const content = ed.getValue()
  const fileText = applyEol(content, state.eol)
  try {
    await api('/api/file', { method: 'POST', body: { path, content: fileText } })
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
  if (state.current && ed.getValue() !== state.saved) {
    const ok = await confirmDiscard()
    if (!ok) return
  }
  const dir = state.current ? state.current.replace(/[^/]+$/, '') : ''
  const raw = await ask({
    title: '新建文档',
    hint: '输入相对 docs 的路径，会自动补 .md；父目录不存在会自动创建。\n例如：ops/linux/redis.md\n创建后可以直接选分组、填标题，一键加入侧边栏菜单。',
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
    toast(`已创建 ${path}`, 'ok')
    await startAddToMenu(path)
  } catch (e) {
    toast('创建失败：' + e.message, 'err')
  }
}

async function renameFile() {
  if (!state.current) {
    toast('还没有打开文档', 'info')
    return
  }
  if (ed.getValue() !== state.saved) {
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
    state.eol = '\n'
    ed.setValue('')
    $('#cur-path').textContent = '未打开文档'
    updateDirty()
    updateEditorStatus()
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
// 加入菜单（一键挂进侧边栏）
// ---------------------------------------------------------------------------

function findMenuLocation(route) {
  const sidebar = state.menu?.sidebar
  if (!sidebar || typeof sidebar !== 'object' || Array.isArray(sidebar)) return null
  for (const [prefix, groups] of Object.entries(sidebar)) {
    if (!Array.isArray(groups)) continue
    for (const g of groups) {
      if (g && Array.isArray(g.children) && g.children.some((c) => c && c.link === route)) {
        return { prefix, group: g.text || '' }
      }
    }
  }
  return null
}

function guessMenuPrefix(route) {
  const sidebar = state.menu?.sidebar
  if (!sidebar || typeof sidebar !== 'object' || Array.isArray(sidebar)) return null
  const keys = Object.keys(sidebar)
    .filter((k) => k !== '/' && route.startsWith(k))
    .sort((a, b) => b.length - a.length)
  return keys[0] || null
}

function showAddMenuError(msg) {
  const el = $('#add-menu-error')
  el.textContent = msg || ''
  el.classList.toggle('hidden', !msg)
}

function closeAddMenuDialog() {
  const dlg = $('#add-menu-modal')
  dlg.classList.add('hidden')
  dlg.dataset.open = ''
  state.addMenu = null
}

function syncAddMenuFields() {
  $('#add-menu-prefix-row').classList.toggle('hidden', $('#add-menu-prefix').value !== NEW_PREFIX)
  $('#add-menu-group-row').classList.toggle('hidden', $('#add-menu-group').value !== NEW_GROUP)
}

function refreshAddMenuGroupOptions({ chooseDefault = false } = {}) {
  const sidebar = state.menu?.sidebar
  const pfx = $('#add-menu-prefix').value
  const groups = sidebar && !Array.isArray(sidebar) && Array.isArray(sidebar[pfx]) ? sidebar[pfx] : []
  const selG = $('#add-menu-group')
  const prev = selG.value
  selG.textContent = ''
  for (const g of groups) {
    if (!g || typeof g !== 'object' || !g.text) continue
    const o = document.createElement('option')
    o.value = g.text
    o.textContent = g.text
    selG.appendChild(o)
  }
  const o = document.createElement('option')
  o.value = NEW_GROUP
  o.textContent = '＋ 新建分组…'
  selG.appendChild(o)

  if (chooseDefault) {
    let last = null
    try { last = localStorage.getItem('docs-admin:group:' + pfx) } catch { /* ignore */ }
    if (last && groups.some((g) => g && g.text === last)) selG.value = last
    else {
      const good = groups.find((g) => g && Array.isArray(g.children) && g.children.length > 1)
      if (good) selG.value = good.text
      else if (groups.some((g) => g && g.text)) selG.value = groups.find((g) => g && g.text).text
      else selG.value = NEW_GROUP
    }
  } else if (prev && Array.from(selG.options).some((x) => x.value === prev)) {
    selG.value = prev
  }
  syncAddMenuFields()
}

function openAddMenuDialog(path) {
  const doc = state.docPaths.get(path)
  if (!doc) {
    toast('文档不存在：' + path, 'err')
    return
  }
  const route = docPathToRoute(path)
  const loc = findMenuLocation(route)
  if (loc) {
    toast(`该文档已经在菜单中：${loc.prefix} › ${loc.group}`, 'info')
    return
  }
  const sidebar = state.menu?.sidebar && typeof state.menu.sidebar === 'object' && !Array.isArray(state.menu.sidebar)
    ? state.menu.sidebar
    : {}
  const keys = Object.keys(sidebar)

  state.addMenu = { path }
  $('#add-menu-doc').textContent = `文档：${path}\n路由：${route}`
  $('#add-menu-text').value = doc.title || path.split('/').pop().replace(/\.md$/, '')

  const selP = $('#add-menu-prefix')
  selP.textContent = ''
  for (const k of keys) {
    const o = document.createElement('option')
    o.value = k
    o.textContent = k
    selP.appendChild(o)
  }
  const oNew = document.createElement('option')
  oNew.value = NEW_PREFIX
  oNew.textContent = '＋ 新建分区…'
  selP.appendChild(oNew)

  const guessed = guessMenuPrefix(route) || (route === '/' && keys.includes('/') ? '/' : NEW_PREFIX)
  selP.value = guessed

  const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  $('#add-menu-prefix-input').value = dir ? '/' + dir + '/' : '/'
  $('#add-menu-group-input').value = ''

  refreshAddMenuGroupOptions({ chooseDefault: true })
  showAddMenuError('')
  const dlg = $('#add-menu-modal')
  dlg.classList.remove('hidden')
  dlg.dataset.open = '1'
  $('#add-menu-text').focus()
  $('#add-menu-text').select()
}

async function startAddToMenu(path) {
  if (state.menuDirty) {
    const ok = await ask({
      title: '菜单有未保存的编辑',
      hint: '把文档加入菜单会重新读取 menu.js，未保存的菜单编辑会丢失。继续？',
      confirmText: '丢弃并继续',
      withInput: false,
      danger: true,
    })
    if (ok === null) return
  }
  openAddMenuDialog(path)
}

async function confirmAddToMenu() {
  if (!state.addMenu) return
  const path = state.addMenu.path
  const text = $('#add-menu-text').value.trim()
  if (!text) { showAddMenuError('标题不能为空'); $('#add-menu-text').focus(); return }

  let prefix = $('#add-menu-prefix').value
  if (prefix === NEW_PREFIX) {
    let np = $('#add-menu-prefix-input').value.trim().replace(/\\/g, '/')
    if (!np) { showAddMenuError('请填写新分区路径，例如 /notes/'); return }
    if (!np.startsWith('/')) np = '/' + np
    if (!np.endsWith('/')) np += '/'
    prefix = np
  }

  let group = $('#add-menu-group').value
  if (group === NEW_GROUP) {
    group = $('#add-menu-group-input').value.trim()
    if (!group) { showAddMenuError('请填写新分组名称'); return }
  }

  const btn = $('#add-menu-ok')
  btn.disabled = true
  try {
    const r = await api('/api/menu/add', { method: 'POST', body: { path, text, prefix, group } })
    state.menu = r.menu || state.menu
    if (r.prefix) state.menuPrefix = r.prefix
    state.menuDirty = false
    try { localStorage.setItem('docs-admin:group:' + r.prefix, r.group) } catch { /* ignore */ }
    fillMenuEditors()
    renderTree()
    closeAddMenuDialog()
    toast(`已加入菜单：${r.prefix} › ${r.group}（保存菜单后去「发布」页推送生效）`, 'ok')
  } catch (e) {
    showAddMenuError(e.message)
  } finally {
    btn.disabled = false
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
// 快速预览（marked）& 真实主题预览（VuePress dev server）
// ---------------------------------------------------------------------------

function schedulePreview(delay = 350) {
  clearTimeout(state.previewTimer)
  state.previewTimer = setTimeout(renderPreview, delay)
}

async function renderPreview() {
  if (previewState.mode !== 'md') return
  const content = ed.getValue()
  try {
    const data = await api('/api/preview', { method: 'POST', body: { content } })
    if (ed.getValue() !== content) return // 已经改了，丢弃过期结果
    preview.innerHTML = data.html
    fixRelativePreviewImages()
  } catch {
    /* 预览失败不打扰编辑 */
  }
}

/**
 * 快速预览（marked）里的相对图片路径按「当前文档所在目录」解析：
 * 把 ./images/x.png、images/x.png 改写成后台的 /doc-assets/<相对 docs 的路径>。
 * 否则浏览器会按后台根路径去请求（如 /images/x.png），只有 public/images 下的图才会碰巧对上。
 */
function fixRelativePreviewImages() {
  if (!state.current) return
  const baseDir = state.current.includes('/') ? state.current.slice(0, state.current.lastIndexOf('/')) : ''
  preview.querySelectorAll('img[src]').forEach((img) => {
    const raw = img.getAttribute('src') || ''
    if (!raw || /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(raw)) return // http(s):/data:/绝对路径/锚点 不动
    let src = raw
    try { src = decodeURIComponent(raw) } catch { /* 保留原样 */ }
    const parts = (baseDir ? baseDir + '/' : '').split('/').filter(Boolean)
    for (const seg of src.split('/')) {
      if (!seg || seg === '.') continue
      if (seg === '..') parts.pop()
      else parts.push(seg)
    }
    img.setAttribute('src', '/doc-assets/' + parts.map(encodeURIComponent).join('/'))
  })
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

function updateRealOpenLink() {
  const a = $('#real-open')
  const show = previewState.mode === 'real' && !!previewState.dev?.url && !!state.current
  a.classList.toggle('hidden', !show)
  if (show) a.href = previewState.dev.url.replace(/\/$/, '') + docPathToRoute(state.current)
}

function setRealIframeSrc(cacheBust = false) {
  if (!previewState.dev?.url || !state.current) return
  const route = docPathToRoute(state.current)
  $('#real-preview').src = previewState.dev.url.replace(/\/$/, '') + route + (cacheBust ? '?t=' + Date.now() : '')
  updateRealOpenLink()
}

function showRealCover(message, opts = {}) {
  $('#real-cover').classList.remove('hidden')
  $('#real-cover-text').textContent = message
  $('#real-cover-text').classList.toggle('real-cover-error', !!opts.error)
  $('#real-start-btn').classList.toggle('hidden', !!opts.hideButton)
  $('#real-start-btn').textContent = opts.buttonText || '启动预览服务'
}

function hideRealCover() {
  $('#real-cover').classList.add('hidden')
}

async function ensureRealPreview() {
  if (!state.current) {
    showRealCover('先从左侧打开一个文档，再启动真实主题预览。', { hideButton: true })
    return
  }
  if (previewState.dev?.url) {
    hideRealCover()
    setRealIframeSrc()
    return
  }
  showRealCover('正在启动 VuePress 预览服务…\n首次启动约 5~30 秒，之后切换文档和保存都会自动热更新。', { hideButton: true })
  try {
    const r = await api('/api/preview/dev/start', { method: 'POST' })
    previewState.dev = { url: r.url, port: r.port }
    hideRealCover()
    if (state.current) setRealIframeSrc()
  } catch (e) {
    showRealCover('启动失败：' + e.message, { error: true, buttonText: '重试', hideButton: false })
  }
}

async function refreshRealPreview() {
  if (!state.current) {
    toast('先打开一个文档', 'info')
    return
  }
  if (!previewState.dev?.url) {
    await ensureRealPreview()
    return
  }
  try {
    const st = await api('/api/preview/dev/status')
    if (!st.running) {
      previewState.dev = null
      await ensureRealPreview()
      return
    }
    previewState.dev = { url: st.url, port: st.port }
    hideRealCover()
    setRealIframeSrc(true)
  } catch (e) {
    toast('刷新真实预览失败：' + e.message, 'err')
  }
}

function setPreviewMode(mode) {
  previewState.mode = mode
  $$('#preview-mode .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode))
  $('#preview').classList.toggle('hidden', mode !== 'md')
  $('#real-preview-wrap').classList.toggle('hidden', mode !== 'real')
  updateRealOpenLink()
  if (mode === 'md') {
    schedulePreview(0)
    // 切回快速预览后把 iframe 卸载成空白页，避免它在后台继续连 dev server / 报错
    const iframe = $('#real-preview')
    if (iframe.getAttribute('src') !== 'about:blank') iframe.src = 'about:blank'
  } else if (!state.current) {
    showRealCover('先从左侧打开一个文档，再启动真实主题预览。', { hideButton: true })
  } else if (previewState.dev?.url) {
    hideRealCover()
    setRealIframeSrc()
  } else {
    ensureRealPreview()
  }
}

function refreshPreview() {
  if (previewState.mode === 'md') {
    renderPreview()
    return
  }
  refreshRealPreview()
}

// ---------------------------------------------------------------------------
// 图片：上传 / 管理 / 压缩 / 删除
// ---------------------------------------------------------------------------

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result))
    fr.onerror = () => reject(new Error('读取文件失败'))
    fr.readAsDataURL(file)
  })
}

function insertAtCursor(text) {
  ed.insertAtCursor(text)
  updateDirty()
  schedulePreview()
  updateEditorStatus()
}

async function uploadImageFile(file) {
  if (!file) return
  if (file.type && !file.type.startsWith('image/')) {
    toast('只能上传图片文件', 'err')
    return
  }
  if (file.size > 12 * 1024 * 1024) {
    toast('图片太大（上限 12MB），先压缩一下或去「图片」页压缩', 'err')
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

/** 粘贴：如果剪贴板里是图片就上传并插入 Markdown（返回 true 表示已处理，阻止默认粘贴） */
function onPaste(e) {
  const items = e.clipboardData && e.clipboardData.items
  if (!items) return false
  for (const it of items) {
    if (it.kind === 'file' && it.type.startsWith('image/')) {
      e.preventDefault()
      if (e.stopPropagation) e.stopPropagation()
      const f = it.getAsFile()
      if (!f) return false
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
      const named = new File([f], f.name || `paste-${stamp}.png`, { type: f.type || 'image/png' })
      uploadImageFile(named).catch(() => {})
      return true
    }
  }
  return false
}

async function loadImages() {
  try {
    const d = await api('/api/images')
    state.images = d
    renderImages(d)
  } catch (e) {
    $('#images-msg').textContent = '加载失败：' + e.message
    toast('加载图片列表失败：' + e.message, 'err')
  }
}

function renderImages(d) {
  const grid = $('#images-grid')
  grid.textContent = ''
  const imgs = d.images || []
  $('#images-summary').textContent =
    `共 ${d.total} 张 · ${fmtSize(d.totalSize)}` + (d.unusedCount ? ` · 未引用 ${d.unusedCount} 张（${fmtSize(d.unusedSize)}）` : ' · 全部被引用')
  $('#img-unused-count').textContent = String(d.unusedCount || 0)
  $('#btn-images-clean').disabled = !d.unusedCount
  if (!imgs.length) {
    const e = document.createElement('div')
    e.className = 'empty'
    e.textContent = '还没有图片（在「文档」页上传 / 粘贴图片）'
    grid.appendChild(e)
    return
  }
  const sorted = [...imgs].sort((a, b) => (a.used === b.used ? a.name.localeCompare(b.name) : a.used ? 1 : -1))
  for (const img of sorted) {
    const card = document.createElement('div')
    card.className = 'img-card' + (img.used ? '' : ' unused')

    const thumb = document.createElement('div')
    thumb.className = 'img-thumb'
    const el = document.createElement('img')
    el.loading = 'lazy'
    el.alt = img.name
    el.src = img.url + '?t=' + Math.round(img.mtime || 0)
    el.addEventListener('error', () => thumb.classList.add('img-broken'))
    thumb.appendChild(el)

    const meta = document.createElement('div')
    meta.className = 'img-meta'
    const name = document.createElement('div')
    name.className = 'img-name'
    name.textContent = img.name
    name.title = img.name
    const sub = document.createElement('div')
    sub.className = 'img-sub'
    const badge = document.createElement('span')
    badge.className = 'img-badge ' + (img.used ? 'used' : 'unused')
    badge.textContent = img.used ? `被 ${img.refs.length} 处引用` : '未引用'
    badge.title = img.used ? img.refs.join('\n') : '没有被任何文档 / 配置引用'
    const size = document.createElement('span')
    size.className = 'img-size'
    size.textContent = fmtSize(img.size)
    sub.append(badge, size)
    meta.append(name, sub)

    const acts = document.createElement('div')
    acts.className = 'img-actions'
    const bC = document.createElement('button')
    bC.type = 'button'
    bC.className = 'btn small'
    bC.textContent = '压缩'
    bC.title = '按上方的最大宽度 / 质量重新压缩这张图'
    bC.addEventListener('click', () => compressImages([img.name]))
    acts.appendChild(bC)
    if (!img.used) {
      const bD = document.createElement('button')
      bD.type = 'button'
      bD.className = 'btn small danger-text'
      bD.textContent = '删除'
      bD.addEventListener('click', () => deleteImages([img.name]))
      acts.appendChild(bD)
    }

    card.append(thumb, meta, acts)
    grid.appendChild(card)
  }
}

async function compressImages(names) {
  if (state.busy) return
  const maxWidth = Number($('#img-max-width').value) || 1920
  const quality = Number($('#img-quality').value) || 80
  setBusy(true, '压缩中…')
  $('#images-msg').textContent = `正在压缩${names && names.length ? ` ${names.length} 张` : '全部'}图片…（大图可能需要几秒）`
  try {
    const r = await api('/api/images/compress', {
      method: 'POST',
      body: { ...(names && names.length ? { names } : {}), maxWidth, quality },
    })
    const parts = (r.results || []).map((x) =>
      x.error
        ? `✘ ${x.name}：${x.error}`
        : x.saved > 0
          ? `${x.name}：${fmtSize(x.before)} → ${fmtSize(x.after)}（省 ${fmtSize(x.saved)}）`
          : `${x.name}：${x.skipped || '未改动'}`,
    )
    $('#images-msg').textContent =
      `压缩完成：${r.compressed} 张变小，共节省 ${fmtSize(r.saved)}。` + (parts.length ? ' ' + parts.join('；') : '')
    toast(
      r.compressed ? `压缩完成，节省 ${fmtSize(r.saved)}` : '没有图片变小（已足够小或格式跳过）',
      r.compressed ? 'ok' : 'info',
    )
    await loadImages()
  } catch (e) {
    $('#images-msg').textContent = '压缩失败：' + e.message
    toast('压缩失败：' + e.message, 'err')
  } finally {
    setBusy(false)
    refreshOplog()
  }
}

async function deleteImages(names) {
  if (!names.length || state.busy) return
  const list = names.slice(0, 12).join('\n') + (names.length > 12 ? `\n… 共 ${names.length} 张` : '')
  const ok = await ask({
    title: names.length > 1 ? `删除 ${names.length} 张未引用的图片` : '删除图片',
    hint: `将删除：\n${list}\n\n它们没有被任何文档 / 配置引用。已经提交过的图片还能从 git 历史找回，没提交过的删了就没了。`,
    confirmText: '删除',
    withInput: false,
    danger: true,
  })
  if (ok === null) return
  try {
    const r = await api('/api/images/delete', { method: 'POST', body: { names } })
    toast(`已删除 ${r.deleted.length} 张图片`, 'ok')
    await loadImages()
    refreshOplog()
  } catch (e) {
    toast('删除失败：' + e.message, 'err')
    $('#images-msg').textContent = '删除失败：' + e.message
    await loadImages()
  }
}

function cleanUnusedImages() {
  const list = state.images?.images?.filter((i) => !i.used).map((i) => i.name) || []
  if (!list.length) {
    toast('没有未被引用的图片', 'info')
    return
  }
  deleteImages(list)
}

// ---------------------------------------------------------------------------
// 菜单：JSON 编辑 + 可视化拖拽排序
// ---------------------------------------------------------------------------

function menuJsonFromTextareas() {
  try {
    const navbar = JSON.parse($('#menu-navbar').value)
    const sidebar = JSON.parse($('#menu-sidebar').value)
    if (!Array.isArray(navbar) || !sidebar || typeof sidebar !== 'object' || Array.isArray(sidebar)) return null
    return { navbar, sidebar }
  } catch {
    return null
  }
}

function syncMenuTextareasFromState() {
  $('#menu-navbar').value = JSON.stringify(state.menu.navbar ?? [], null, 2)
  $('#menu-sidebar').value = JSON.stringify(state.menu.sidebar ?? {}, null, 2)
}

function ensureMenuPrefix() {
  const sidebar = state.menu?.sidebar
  const keys = sidebar && typeof sidebar === 'object' && !Array.isArray(sidebar) ? Object.keys(sidebar) : []
  if (!keys.includes(state.menuPrefix)) state.menuPrefix = keys[0] || null
  return keys
}

function fillMenuEditors() {
  syncMenuTextareasFromState()
  state.menuDirty = false
  $('#menu-dirty').classList.add('hidden')
  showMenuErrors([])
  renderVisualMenu()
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

function onMenuTextareaInput() {
  markMenuDirty()
  clearTimeout(state.menuParseTimer)
  state.menuParseTimer = setTimeout(() => {
    const m = menuJsonFromTextareas()
    if (m) {
      state.menu = m
      renderVisualMenu()
      renderTree()
    }
  }, 300)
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
    return
  }
  showMenuErrors([])
  const m = menuJsonFromTextareas()
  if (m) {
    state.menu = m
    renderVisualMenu()
    renderTree()
  }
  markMenuDirty()
  toast('已格式化', 'ok')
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
    fillMenuEditors()
    toast('菜单已保存（docs/.vuepress/menu.js）；去「发布」页构建并推送后生效', 'ok')
    await refreshTree()
  } catch (e) {
    const errs = e.data && Array.isArray(e.data.errors) ? e.data.errors : [e.message]
    showMenuErrors(errs)
    toast('菜单校验未通过，请看上方错误列表', 'err')
  }
}

function iconBtn(label, title, act, data = {}) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'icon-act'
  b.textContent = label
  b.title = title
  b.draggable = false
  b.dataset.act = act
  if (data.gi != null) b.dataset.gi = String(data.gi)
  if (data.ci != null) b.dataset.ci = String(data.ci)
  if (data.ni != null) b.dataset.ni = String(data.ni)
  return b
}

function renderVisualGroup(prefix, groups, g, gi) {
  const wrap = document.createElement('div')
  wrap.className = 'vgroup'
  wrap.dataset.gi = String(gi)

  const head = document.createElement('div')
  head.className = 'vgroup-head'
  head.draggable = true
  head.dataset.gi = String(gi)

  const handle = document.createElement('span')
  handle.className = 'drag-handle'
  handle.textContent = '⋮⋮'
  handle.title = '拖动排序分组'

  const title = document.createElement('span')
  title.className = 'vgroup-title'
  title.textContent = g?.text || '（无标题分组）'

  const count = document.createElement('span')
  count.className = 'vgroup-count'
  count.textContent = String(Array.isArray(g?.children) ? g.children.length : 0)

  const actions = document.createElement('span')
  actions.className = 'vgroup-actions'
  const up = iconBtn('↑', '上移分组', 'group-up', { gi })
  const down = iconBtn('↓', '下移分组', 'group-down', { gi })
  if (gi === 0) up.disabled = true
  if (gi === groups.length - 1) down.disabled = true
  actions.append(up, down)

  head.append(handle, title, count, actions)
  wrap.appendChild(head)

  const kids = document.createElement('div')
  kids.className = 'vchildren'
  kids.dataset.gi = String(gi)
  const children = Array.isArray(g?.children) ? g.children : []
  children.forEach((c, ci) => {
    if (c && Array.isArray(c.children)) {
      const nested = document.createElement('div')
      nested.className = 'vnested'
      nested.textContent = `子分组：${c.text || '（无标题）'}（嵌套结构请在右侧 JSON 中编辑）`
      kids.appendChild(nested)
      return
    }
    const item = document.createElement('div')
    item.className = 'vitem'
    item.draggable = true
    item.dataset.gi = String(gi)
    item.dataset.ci = String(ci)

    const ih = document.createElement('span')
    ih.className = 'drag-handle'
    ih.textContent = '⋮⋮'
    ih.title = '拖动排序，或拖到同一分区的其它分组'

    const txt = document.createElement('span')
    txt.className = 'vitem-text'
    txt.textContent = c?.text || '（无标题）'

    const lnk = document.createElement('span')
    lnk.className = 'vitem-link'
    lnk.textContent = c?.link || '（无 link）'
    lnk.title = c?.link || ''

    const acts = document.createElement('span')
    acts.className = 'vitem-actions'
    const iup = iconBtn('↑', '上移', 'item-up', { gi, ci })
    const idown = iconBtn('↓', '下移', 'item-down', { gi, ci })
    const idel = iconBtn('×', '从菜单移除（未保存）', 'item-del', { gi, ci })
    if (ci === 0) iup.disabled = true
    if (ci === children.length - 1) idown.disabled = true
    acts.append(iup, idown, idel)

    item.append(ih, txt, lnk, acts)
    kids.appendChild(item)
  })
  if (!children.length) {
    const empty = document.createElement('div')
    empty.className = 'vchildren-empty'
    empty.textContent = '空分组：可以把文档拖到这里'
    kids.appendChild(empty)
  }
  wrap.appendChild(kids)
  return wrap
}

/** navbar（顶部导航）的可视化列表：拖动 / ↑↓ / × */
function renderNavbarVisual() {
  const box = $('#menu-navbar-visual')
  if (!box) return
  box.textContent = ''
  const arr = state.menu?.navbar
  const count = $('#menu-nav-count')
  if (!Array.isArray(arr)) {
    if (count) count.textContent = ''
    const e = document.createElement('div')
    e.className = 'empty'
    e.textContent = 'navbar 不是数组，请在右侧 JSON 里修正'
    box.appendChild(e)
    return
  }
  if (count) count.textContent = String(arr.length)
  arr.forEach((it, ni) => {
    const item = document.createElement('div')
    item.className = 'vitem nitem'
    item.draggable = true
    item.dataset.ni = String(ni)

    const handle = document.createElement('span')
    handle.className = 'drag-handle'
    handle.textContent = '⋮⋮'
    handle.title = '拖动调整顶部导航顺序'

    const txt = document.createElement('span')
    txt.className = 'vitem-text'
    txt.textContent = (it && it.text) || '（无标题）'

    const lnk = document.createElement('span')
    lnk.className = 'vitem-link'
    lnk.textContent = (it && it.link) || '（无 link）'
    lnk.title = it && it.link ? it.link + (it.activeMatch ? '　activeMatch: ' + it.activeMatch : '') : ''

    const acts = document.createElement('span')
    acts.className = 'vitem-actions'
    const up = iconBtn('↑', '上移', 'nav-up', { ni })
    const down = iconBtn('↓', '下移', 'nav-down', { ni })
    const del = iconBtn('×', '从顶部导航移除（未保存）', 'nav-del', { ni })
    if (ni === 0) up.disabled = true
    if (ni === arr.length - 1) down.disabled = true
    acts.append(up, down, del)

    item.append(handle, txt, lnk, acts)
    box.appendChild(item)
  })
  if (!arr.length) {
    const e = document.createElement('div')
    e.className = 'empty'
    e.textContent = 'navbar 是空的（可以在右侧 JSON 里添加）'
    box.appendChild(e)
  }
}

function renderVisualMenu() {
  renderNavbarVisual()
  const tabsBox = $('#menu-prefix-tabs')
  const body = $('#menu-visual')
  tabsBox.textContent = ''
  body.textContent = ''
  const keys = ensureMenuPrefix()
  if (!keys.length) {
    const empty = document.createElement('div')
    empty.className = 'empty'
    empty.textContent = 'sidebar 是空的（可以在右侧 JSON 里添加分区）'
    body.appendChild(empty)
    return
  }
  for (const key of keys) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'prefix-tab' + (key === state.menuPrefix ? ' active' : '')
    b.textContent = key
    const groups = state.menu.sidebar[key]
    b.title = key + '（' + (Array.isArray(groups) ? groups.length : 0) + ' 组）'
    b.addEventListener('click', () => {
      state.menuPrefix = key
      renderVisualMenu()
    })
    tabsBox.appendChild(b)
  }
  const prefix = state.menuPrefix
  const groups = state.menu.sidebar[prefix]
  if (!Array.isArray(groups)) {
    const e = document.createElement('div')
    e.className = 'empty'
    e.textContent = `sidebar["${prefix}"] 不是数组，请在右侧 JSON 里修正`
    body.appendChild(e)
    return
  }
  groups.forEach((g, gi) => body.appendChild(renderVisualGroup(prefix, groups, g, gi)))
  if (!groups.length) {
    const e = document.createElement('div')
    e.className = 'empty'
    e.textContent = '这个分区还没有分组'
    body.appendChild(e)
  }
}

function onVisualClick(e) {
  const btn = e.target.closest('button[data-act]')
  if (!btn || btn.disabled) return
  const act = btn.dataset.act
  if (act === 'nav-up' || act === 'nav-down' || act === 'nav-del') {
    const arr = state.menu?.navbar
    if (!Array.isArray(arr)) return
    const ni = Number(btn.dataset.ni)
    let changed = false
    if (act === 'nav-up' && ni > 0) {
      ;[arr[ni - 1], arr[ni]] = [arr[ni], arr[ni - 1]]
      changed = true
    } else if (act === 'nav-down' && ni < arr.length - 1) {
      ;[arr[ni + 1], arr[ni]] = [arr[ni], arr[ni + 1]]
      changed = true
    } else if (act === 'nav-del') {
      arr.splice(ni, 1)
      changed = true
    }
    if (changed) {
      syncMenuTextareasFromState()
      markMenuDirty()
      renderVisualMenu()
      renderTree()
    }
    return
  }
  const gi = Number(btn.dataset.gi)
  const ci = btn.dataset.ci === undefined ? null : Number(btn.dataset.ci)
  const groups = state.menu?.sidebar?.[state.menuPrefix]
  if (!Array.isArray(groups)) return
  let changed = false
  if (act === 'group-up' && gi > 0) {
    ;[groups[gi - 1], groups[gi]] = [groups[gi], groups[gi - 1]]
    changed = true
  } else if (act === 'group-down' && gi < groups.length - 1) {
    ;[groups[gi + 1], groups[gi]] = [groups[gi], groups[gi + 1]]
    changed = true
  } else if (act === 'item-up' && ci > 0) {
    const ch = groups[gi].children
    ;[ch[ci - 1], ch[ci]] = [ch[ci], ch[ci - 1]]
    changed = true
  } else if (act === 'item-down' && ci < groups[gi].children.length - 1) {
    const ch = groups[gi].children
    ;[ch[ci + 1], ch[ci]] = [ch[ci], ch[ci + 1]]
    changed = true
  } else if (act === 'item-del') {
    const ch = groups[gi].children
    ch.splice(ci, 1)
    changed = true
  }
  if (changed) {
    syncMenuTextareasFromState()
    markMenuDirty()
    renderVisualMenu()
    renderTree()
  }
}

function clearDropIndicators() {
  $$('.menu-visual .drop-before, .menu-visual .drop-after, .menu-visual .drop-into').forEach((el) =>
    el.classList.remove('drop-before', 'drop-after', 'drop-into'),
  )
  state.dropTarget = null
}

// ---- navbar（顶部导航）拖拽 ----

function onNavbarDragStart(e) {
  const item = e.target.closest('#menu-navbar-visual .vitem[data-ni]')
  if (!item) return
  if (!menuJsonFromTextareas()) {
    e.preventDefault()
    toast('navbar / sidebar 的 JSON 语法有误，先修正再拖拽', 'err')
    return
  }
  state.drag = { type: 'navbar', ni: Number(item.dataset.ni) }
  state.dragEl = item
  item.classList.add('dragging')
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    try { e.dataTransfer.setData('text/plain', 'menu-navbar-drag') } catch { /* ignore */ }
  }
}

function onNavbarDragOver(e) {
  if (!state.drag || state.drag.type !== 'navbar') return
  const item = e.target.closest('#menu-navbar-visual .vitem[data-ni]')
  clearDropIndicators()
  if (!item) return
  const ni = Number(item.dataset.ni)
  if (ni === state.drag.ni) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  const rect = item.getBoundingClientRect()
  const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
  state.dropTarget = { ni, pos }
  item.classList.add(pos === 'before' ? 'drop-before' : 'drop-after')
}

function onNavbarDrop(e) {
  const drag = state.drag
  const target = state.dropTarget
  if (!drag || drag.type !== 'navbar' || !target) {
    cleanupDrag()
    return
  }
  e.preventDefault()
  const arr = state.menu?.navbar
  let changed = false
  if (Array.isArray(arr) && arr[drag.ni] && arr[target.ni] && target.ni !== drag.ni) {
    const [moved] = arr.splice(drag.ni, 1)
    let t = target.ni
    if (drag.ni < t) t -= 1
    arr.splice(t + (target.pos === 'after' ? 1 : 0), 0, moved)
    changed = true
  }
  cleanupDrag()
  if (changed) {
    syncMenuTextareasFromState()
    markMenuDirty()
    renderVisualMenu()
    renderTree()
    toast('顶部导航顺序已调整（点「保存菜单」后生效）', 'info')
  }
}

function cleanupDrag() {
  if (state.dragEl) state.dragEl.classList.remove('dragging')
  state.dragEl = null
  state.drag = null
  clearDropIndicators()
}

function onVisualDragStart(e) {
  const item = e.target.closest('.vitem')
  const head = e.target.closest('.vgroup-head')
  const el = item || head
  if (!el) return
  if (!menuJsonFromTextareas()) {
    e.preventDefault()
    toast('navbar / sidebar 的 JSON 语法有误，先修正再拖拽', 'err')
    return
  }
  if (item) state.drag = { type: 'item', gi: Number(item.dataset.gi), ci: Number(item.dataset.ci) }
  else state.drag = { type: 'group', gi: Number(head.dataset.gi) }
  state.dragEl = el
  el.classList.add('dragging')
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    try { e.dataTransfer.setData('text/plain', 'menu-drag') } catch { /* ignore */ }
  }
}

function onVisualDragOver(e) {
  if (!state.drag) return
  const itemEl = e.target.closest('.vitem')
  const groupEl = e.target.closest('.vgroup')
  clearDropIndicators()
  if (!groupEl) return
  const gi = Number(groupEl.dataset.gi)
  if (state.drag.type === 'item') {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    if (itemEl) {
      const rect = itemEl.getBoundingClientRect()
      const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
      state.dropTarget = { gi: Number(itemEl.dataset.gi), ci: Number(itemEl.dataset.ci), pos }
      itemEl.classList.add(pos === 'before' ? 'drop-before' : 'drop-after')
    } else {
      state.dropTarget = { gi, ci: null, pos: 'into' }
      groupEl.classList.add('drop-into')
    }
  } else if (state.drag.type === 'group') {
    if (gi === state.drag.gi) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    const rect = groupEl.getBoundingClientRect()
    const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    state.dropTarget = { gi, pos }
    groupEl.classList.add(pos === 'before' ? 'drop-before' : 'drop-after')
  }
}

function onVisualDrop(e) {
  const drag = state.drag
  const target = state.dropTarget
  if (!drag || !target) {
    cleanupDrag()
    return
  }
  e.preventDefault()
  const groups = state.menu?.sidebar?.[state.menuPrefix]
  if (!Array.isArray(groups)) {
    cleanupDrag()
    return
  }
  let changed = false
  if (drag.type === 'group') {
    if (target.gi !== drag.gi && groups[drag.gi] && groups[target.gi]) {
      const [moved] = groups.splice(drag.gi, 1)
      let tGi = target.gi
      if (drag.gi < tGi) tGi -= 1
      groups.splice(tGi + (target.pos === 'after' ? 1 : 0), 0, moved)
      changed = true
    }
  } else {
    const src = groups[drag.gi]
    if (src && Array.isArray(src.children) && drag.ci >= 0 && drag.ci < src.children.length) {
      const dest = groups[target.gi]
      const moved = src.children.splice(drag.ci, 1)[0]
      if (!dest) {
        src.children.splice(drag.ci, 0, moved)
      } else {
        if (!Array.isArray(dest.children)) dest.children = []
        let at
        if (target.ci == null) at = dest.children.length
        else {
          at = target.ci
          if (drag.gi === target.gi && drag.ci < target.ci) at -= 1
          if (target.pos === 'after') at += 1
        }
        dest.children.splice(Math.max(0, Math.min(at, dest.children.length)), 0, moved)
        changed = true
      }
    }
  }
  cleanupDrag()
  if (changed) {
    syncMenuTextareasFromState()
    markMenuDirty()
    renderVisualMenu()
    renderTree()
    toast('顺序已调整（点「保存菜单」后生效）', 'info')
  }
}

// ---------------------------------------------------------------------------
// 发布：git 状态 / 检查 / 构建 / 推送 / Actions 部署状态
// ---------------------------------------------------------------------------

function setBusy(busy, label = '') {
  state.busy = busy
  $$('[data-busy]').forEach((el) => {
    el.disabled = busy
  })
  if (busy) {
    const s = $('#pub-status')
    if (s) s.textContent = label
  } else {
    const s = $('#pub-status')
    if (s) s.textContent = ''
    // 图片页的「删除未引用」在状态刷新后按未引用数量启用/禁用
    if (state.images) $('#btn-images-clean').disabled = !state.images.unusedCount
  }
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

function deployLabel(run) {
  if (!run) return { cls: 'pending', text: '等待中' }
  if (run.status !== 'completed') {
    if (run.status === 'queued' || run.status === 'waiting' || run.status === 'pending' || run.status === 'requested') {
      return { cls: 'pending', text: '排队中' }
    }
    return { cls: 'pending', text: '部署中' }
  }
  switch (run.conclusion) {
    case 'success': return { cls: 'ok', text: '成功' }
    case 'failure':
    case 'startup_failure': return { cls: 'fail', text: '失败' }
    case 'cancelled': return { cls: 'idle', text: '已取消' }
    case 'skipped': return { cls: 'idle', text: '已跳过' }
    case 'timed_out': return { cls: 'fail', text: '超时' }
    case 'action_required': return { cls: 'fail', text: '需要处理' }
    default: return { cls: 'idle', text: String(run.conclusion || '未知') }
  }
}

function renderDeploy(data) {
  const badge = $('#deploy-badge')
  const text = $('#deploy-text')
  const meta = $('#deploy-meta')
  const run = data?.run || null
  if (!data) {
    badge.className = 'deploy-badge idle'
    badge.textContent = '—'
    text.textContent = '尚未查询'
    meta.textContent = ''
    return
  }
  const label = deployLabel(run)
  badge.className = 'deploy-badge ' + label.cls
  badge.textContent = label.text
  if (!run) {
    text.textContent = data.sha
      ? `Actions 还没有为 ${String(data.sha).slice(0, 7)} 创建运行（刚推送时通常几秒后出现）`
      : '没有运行记录'
    meta.textContent = ''
    return
  }
  const secs = run.createdAt
    ? Math.max(0, Math.round((new Date(run.updatedAt || run.createdAt).getTime() - new Date(run.createdAt).getTime()) / 1000))
    : 0
  text.textContent = run.status === 'completed'
    ? `Actions #${run.number} · ${run.name || 'workflow'} · 用时约 ${secs} 秒`
    : `Actions #${run.number} · ${run.name || 'workflow'} · 进行中…`
  meta.textContent = ''
  const a = document.createElement('a')
  a.href = run.url
  a.target = '_blank'
  a.rel = 'noopener'
  a.textContent = '查看这次运行的日志 ↗'
  const span = document.createElement('span')
  span.textContent = ` · ${String(data.sha || run.headSha || '').slice(0, 7)} · ${run.event || ''}`
  meta.append(a, span)
}

function stopDeployPoll() {
  clearTimeout(state.deploy.timer)
  state.deploy.timer = 0
}

function scheduleDeployPoll(sha, generation) {
  if (generation !== state.deploy.generation) return
  if (!state.deploy.active) return
  if (Date.now() - state.deploy.startedAt > DEPLOY_TIMEOUT_MS) {
    state.deploy.active = false
    $('#deploy-text').textContent = '等待部署结果超时（10 分钟），请点「刷新」或去 Actions 页查看'
    return
  }
  if (!$('#pane-publish').classList.contains('active')) return // 不在发布页：暂停，回来自动重查
  stopDeployPoll()
  state.deploy.timer = setTimeout(() => {
    if (generation !== state.deploy.generation || !state.deploy.active) return
    pollDeploy(sha, generation)
  }, DEPLOY_POLL_MS)
}

async function pollDeploy(sha, generation) {
  if (generation !== state.deploy.generation) return
  let data = null
  let error = null
  try {
    data = await api('/api/actions' + (sha ? '?sha=' + encodeURIComponent(sha) : ''))
  } catch (e) {
    error = e
  }
  if (generation !== state.deploy.generation) return
  if (error) {
    const badge = $('#deploy-badge')
    badge.className = 'deploy-badge idle'
    badge.textContent = '—'
    const limited = /限流/.test(error.message || '')
    $('#deploy-text').textContent =
      '获取 Actions 状态失败：' + error.message + (limited ? '（已停止自动重试；可以设置 GITHUB_TOKEN，或稍后点「刷新」）' : '')
    $('#deploy-meta').textContent = ''
    if (limited) {
      // 被 GitHub 限流时继续轮询只会白费请求，停掉自动重试，留给用户手动刷新
      state.deploy.active = false
      stopDeployPoll()
    } else {
      state.deploy.sawPending = true
      scheduleDeployPoll(sha, generation)
    }
    return
  }
  const run = data.run || null
  renderDeploy(data)
  state.deploy.last = data
  if (!run || run.status !== 'completed') {
    state.deploy.sawPending = true
    scheduleDeployPoll(sha, generation)
    return
  }
  const wasPending = state.deploy.sawPending
  state.deploy.active = false
  stopDeployPoll()
  if (wasPending) {
    if (run.conclusion === 'success') toast('GitHub Actions 部署成功，线上已更新 🎉', 'ok')
    else if (run.conclusion === 'failure' || run.conclusion === 'startup_failure') {
      toast('GitHub Actions 部署失败，点「查看这次运行的日志」排查', 'err')
    }
  }
}

function refreshDeploy({ track = true, sha } = {}) {
  stopDeployPoll()
  const generation = ++state.deploy.generation
  const targetSha = sha !== undefined ? (sha || null) : (state.deploy.sha || null)
  state.deploy.active = track
  state.deploy.sawPending = false
  state.deploy.startedAt = Date.now()
  pollDeploy(targetSha, generation)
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
  appendLog('▶ pnpm build 运行中…（通常 10~30 秒）')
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
  if (state.current && ed.getValue() !== state.saved) unsaved.push('当前文档有未保存的修改')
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
      `提交信息：${message}\n\n推送后 GitHub Actions 会自动构建并部署，约 80 秒后线上生效；这个页面会自动刷新部署状态。`,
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
          'GitHub Actions 正在部署，约 80 秒后生效；下方「部署状态」会自动刷新。',
      )
      toast('已推送，正在等待 Actions 部署…', 'ok')
      $('#commit-msg').value = defaultCommitMessage()
      if (r.sha) {
        state.deploy.sha = r.sha
        refreshDeploy({ sha: r.sha, track: true })
      } else {
        refreshDeploy({ track: true })
      }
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
    refreshDeploy({ track: true })
  }
  if (name === 'images') loadImages()
  if (name === 'docs') markActive()
}

function bind() {
  $$('.tab').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)))

  // 格式工具栏：点按钮时不要抢走编辑器焦点（保留选区）
  const toolbar = $('#editor-toolbar')
  toolbar.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) e.preventDefault()
  })
  toolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-md]')
    if (!btn || btn.disabled) return
    ed.format(btn.dataset.md)
  })

  $('#btn-save').addEventListener('click', () => save())
  $('#btn-new').addEventListener('click', () => newFile())
  $('#btn-rename').addEventListener('click', () => renameFile())
  $('#btn-delete').addEventListener('click', () => deleteFile())
  $('#btn-add-menu').addEventListener('click', () => {
    if (!state.current) {
      toast('先打开一个文档', 'info')
      return
    }
    startAddToMenu(state.current)
  })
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

  // 预览方式 & 刷新
  $$('#preview-mode .seg-btn').forEach((btn) =>
    btn.addEventListener('click', () => setPreviewMode(btn.dataset.mode)),
  )
  $('#btn-preview-refresh').addEventListener('click', () => refreshPreview())
  $('#real-start-btn').addEventListener('click', () => {
    previewState.dev = null
    ensureRealPreview()
  })

  // 菜单 JSON
  for (const sel of ['#menu-navbar', '#menu-sidebar']) {
    $(sel).addEventListener('input', onMenuTextareaInput)
  }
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

  // 菜单可视化：点击按钮 + 拖拽
  const visual = $('#menu-visual')
  visual.addEventListener('click', onVisualClick)
  visual.addEventListener('dragstart', onVisualDragStart)
  visual.addEventListener('dragover', onVisualDragOver)
  visual.addEventListener('drop', onVisualDrop)
  visual.addEventListener('dragend', cleanupDrag)
  visual.addEventListener('dragleave', (e) => {
    if (!visual.contains(e.relatedTarget)) clearDropIndicators()
  })

  const navVisual = $('#menu-navbar-visual')
  navVisual.addEventListener('click', onVisualClick)
  navVisual.addEventListener('dragstart', onNavbarDragStart)
  navVisual.addEventListener('dragover', onNavbarDragOver)
  navVisual.addEventListener('drop', onNavbarDrop)
  navVisual.addEventListener('dragend', cleanupDrag)
  navVisual.addEventListener('dragleave', (e) => {
    if (!navVisual.contains(e.relatedTarget)) clearDropIndicators()
  })

  // 加入菜单对话框
  $('#add-menu-prefix').addEventListener('change', () => {
    refreshAddMenuGroupOptions({ chooseDefault: true })
    $('#add-menu-group-input').value = ''
  })
  $('#add-menu-group').addEventListener('change', syncAddMenuFields)
  $('#add-menu-ok').addEventListener('click', () => confirmAddToMenu())
  $('#add-menu-cancel').addEventListener('click', closeAddMenuDialog)
  $('#add-menu-modal').addEventListener('click', (e) => {
    if (e.target === $('#add-menu-modal')) closeAddMenuDialog()
  })
  $('#add-menu-modal').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault()
      confirmAddToMenu()
    }
  })

  // 图片
  $('#btn-images-refresh').addEventListener('click', () => loadImages())
  $('#btn-images-clean').addEventListener('click', cleanUnusedImages)
  $('#btn-images-compress').addEventListener('click', () => compressImages())

  // 发布
  $('#btn-check').addEventListener('click', runCheck)
  $('#btn-build').addEventListener('click', runBuild)
  $('#btn-publish').addEventListener('click', runPublish)
  $('#btn-git-refresh').addEventListener('click', refreshGit)
  $('#btn-oplog-refresh').addEventListener('click', refreshOplog)
  $('#btn-log-clear').addEventListener('click', () => {
    $('#pub-log').textContent = ''
  })
  $('#btn-deploy-refresh').addEventListener('click', () => refreshDeploy({ track: true }))

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#add-menu-modal').dataset.open === '1') {
      closeAddMenuDialog()
      return
    }
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return
    if (modal.dataset.open === '1' || $('#add-menu-modal').dataset.open === '1') return
    if (!$('#pane-docs').classList.contains('active')) return
    e.preventDefault()
    save()
  })

  window.addEventListener('beforeunload', (e) => {
    if (state.current && ed.getValue() !== state.saved) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
}

async function init() {
  bind()
  await initEditor()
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
