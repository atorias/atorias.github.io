/**
 * 文档后台的 Markdown 编辑器内核（CodeMirror 6）。
 *
 * 这个文件不会直接进浏览器：它由 admin/editor-src/build.mjs 用 esbuild 打成
 * admin/public/vendor/cm/editor.js（ESM，含按需加载的代码块语言包），
 * 再由 admin/public/app.js 通过 import('/vendor/cm/editor.js') 懒加载。
 *
 * 改完这里记得执行：pnpm run editor:build
 */
import { EditorState } from '@codemirror/state'
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  dropCursor,
  highlightSpecialChars,
  placeholder as cmPlaceholder,
  rectangularSelection,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from '@codemirror/commands'
import { markdown, markdownLanguage, markdownKeymap } from '@codemirror/lang-markdown'
import {
  LanguageDescription,
  LanguageSupport,
  StreamLanguage,
  HighlightStyle,
  syntaxHighlighting,
  bracketMatching,
  indentOnInput,
  indentUnit,
} from '@codemirror/language'
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search'
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { tags } from '@lezer/highlight'
import { shell as shellMode } from '@codemirror/legacy-modes/mode/shell'
import { powerShell as powerShellMode } from '@codemirror/legacy-modes/mode/powershell'
import { properties as propertiesMode } from '@codemirror/legacy-modes/mode/properties'
import { toml as tomlMode } from '@codemirror/legacy-modes/mode/toml'
import { dockerFile as dockerFileMode } from '@codemirror/legacy-modes/mode/dockerfile'
import { nginx as nginxMode } from '@codemirror/legacy-modes/mode/nginx'

// ---------------------------------------------------------------------------
// 代码块里的语言高亮：只打包文档里实际用到的（bash、powershell、ini、toml、
// docker、nginx、json、js/ts、html、sql、go、yaml、markdown），按需懒加载
// ---------------------------------------------------------------------------

const L = (name, alias, load) => LanguageDescription.of({ name, alias, load })
const stream = (mode) => new LanguageSupport(StreamLanguage.define(mode))

const codeLanguages = [
  L('Bash', ['bash', 'sh', 'shell', 'zsh'], async () => stream(shellMode)),
  L('PowerShell', ['powershell', 'ps1', 'pwsh'], async () => stream(powerShellMode)),
  L('INI', ['ini', 'conf', 'cfg', 'properties', 'systemd'], async () => stream(propertiesMode)),
  L('TOML', ['toml'], async () => stream(tomlMode)),
  L('Dockerfile', ['docker', 'dockerfile'], async () => stream(dockerFileMode)),
  L('Nginx', ['nginx'], async () => stream(nginxMode)),
  L('JSON', ['json', 'jsonc'], async () => (await import('@codemirror/lang-json')).json()),
  L('JavaScript', ['javascript', 'js', 'jsx'], async () => (await import('@codemirror/lang-javascript')).javascript()),
  L('TypeScript', ['typescript', 'ts', 'tsx'], async () => (await import('@codemirror/lang-javascript')).typescript()),
  L('HTML', ['html', 'htm', 'xml', 'vue'], async () => (await import('@codemirror/lang-html')).html()),
  L('SQL', ['sql', 'mysql', 'mariadb', 'postgresql', 'sqlite'], async () => (await import('@codemirror/lang-sql')).sql()),
  L('Go', ['go', 'golang'], async () => (await import('@codemirror/lang-go')).go()),
  L('YAML', ['yaml', 'yml'], async () => (await import('@codemirror/lang-yaml')).yaml()),
  L('Markdown', ['markdown', 'md'], async () => new LanguageSupport(markdownLanguage)),
]

// ---------------------------------------------------------------------------
// 配色（浅色，向 GitHub / 站点主色看齐）
// ---------------------------------------------------------------------------

const highlightStyle = HighlightStyle.define([
  { tag: tags.heading1, fontSize: '1.4em', fontWeight: '700', color: '#1f2328' },
  { tag: tags.heading2, fontSize: '1.22em', fontWeight: '700', color: '#1f2328' },
  { tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6], fontWeight: '700', color: '#1f2328' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.link, color: '#299764' },
  { tag: tags.url, color: '#299764', textDecoration: 'underline' },
  { tag: tags.quote, color: '#57606a' },
  // Markdown 语法符号（#、**、-、| 等）淡一点，正文更清楚
  { tag: [tags.processingInstruction, tags.contentSeparator, tags.meta, tags.attributeName], color: '#98a1ab' },
  // 代码块内（嵌套语言）
  { tag: [tags.keyword, tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword, tags.bool, tags.null, tags.self], color: '#cf222e' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: '#0a3069' },
  { tag: [tags.number, tags.integer, tags.float], color: '#0550ae' },
  { tag: [tags.variableName, tags.propertyName], color: '#953800' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: '#8250df' },
  { tag: [tags.function(tags.variableName), tags.definition(tags.variableName)], color: '#8250df' },
  { tag: [tags.tagName, tags.angleBracket], color: '#116329' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: '#6e7781', fontStyle: 'italic' },
  { tag: tags.operator, color: '#57606a' },
])

const editorTheme = EditorView.theme(
  {
    '&': { height: '100%', fontSize: '13.5px', backgroundColor: '#ffffff', color: '#24292f' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': {
      fontFamily: 'ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", Menlo, monospace',
      lineHeight: '1.7',
      overflow: 'auto',
    },
    '.cm-content': { padding: '14px 0 72px', caretColor: '#1f2328' },
    '.cm-line': { padding: '0 18px 0 10px' },
    '.cm-gutters': { backgroundColor: '#fbfbfc', color: '#a0a7b0', border: 'none', borderRight: '1px solid #eef0f2' },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 9px 0 12px', minWidth: '34px', fontSize: '11.5px' },
    '.cm-activeLine': { backgroundColor: 'rgba(41, 151, 100, 0.05)' },
    '.cm-activeLineGutter': { backgroundColor: 'rgba(41, 151, 100, 0.09)', color: '#299764' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#1f2328', borderLeftWidth: '1.5px' },
    '.cm-selectionBackground': { backgroundColor: 'rgba(41, 151, 100, 0.22)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': { backgroundColor: 'rgba(41, 151, 100, 0.25)' },
    '.cm-content ::selection': { backgroundColor: 'rgba(41, 151, 100, 0.22)' },
    '.cm-selectionMatch': { backgroundColor: 'rgba(41, 151, 100, 0.13)' },
    '.cm-matchingBracket, .cm-nonmatchingBracket': { backgroundColor: 'rgba(41, 151, 100, 0.2)', outline: 'none' },
    '.cm-searchMatch': { backgroundColor: 'rgba(255, 214, 102, 0.55)', outline: '1px solid rgba(255, 193, 7, 0.4)' },
    '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'rgba(255, 171, 0, 0.6)' },
    '.cm-panels': { backgroundColor: '#f6f7f9', color: '#1f2328', fontFamily: 'var(--sans)' },
    '.cm-panels.cm-panels-top': { borderBottom: '1px solid #e5e7eb' },
    '.cm-panels.cm-panels-bottom': { borderTop: '1px solid #e5e7eb' },
    '.cm-search': { padding: '6px 10px', fontSize: '12.5px' },
    '.cm-search .cm-textfield': {
      fontSize: '12.5px', padding: '3px 7px', border: '1px solid #d1d5db', borderRadius: '5px',
      backgroundColor: '#ffffff', color: '#1f2328', outline: 'none', marginRight: '4px',
    },
    '.cm-search .cm-button': {
      backgroundImage: 'none', backgroundColor: '#ffffff', border: '1px solid #d1d5db', borderRadius: '5px',
      fontSize: '12px', padding: '3px 8px', color: '#1f2328', cursor: 'pointer',
    },
    '.cm-search .cm-button:hover': { borderColor: '#299764', color: '#299764' },
    '.cm-search label': { fontSize: '12px', color: '#57606a' },
    '.cm-search button[name="close"]': { fontSize: '15px', color: '#6b7280', padding: '0 4px' },
    '.cm-placeholder': { color: '#9aa0a6', fontStyle: 'normal' },
  },
  { dark: false },
)

const baseExtensions = [
  lineNumbers(),
  highlightActiveLineGutter(),
  highlightSpecialChars(),
  history(),
  drawSelection(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  indentOnInput(),
  indentUnit.of('  '),
  EditorState.tabSize.of(2),
  bracketMatching(),
  closeBrackets(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  rectangularSelection(),
  markdown({ base: markdownLanguage, codeLanguages, completeHTMLTags: true }),
  syntaxHighlighting(highlightStyle),
  EditorView.lineWrapping,
  keymap.of([
    ...closeBracketsKeymap,
    ...markdownKeymap,
    { key: 'Mod-b', run: (view) => runFormat(view, 'bold') },
    { key: 'Mod-i', run: (view) => runFormat(view, 'italic') },
    { key: 'Mod-e', run: (view) => runFormat(view, 'code') },
    { key: 'Mod-k', run: (view) => runFormat(view, 'link') },
    ...searchKeymap,
    ...historyKeymap,
    ...defaultKeymap,
    indentWithTab,
  ]),
  EditorView.contentAttributes.of({ spellcheck: 'false', 'aria-label': 'Markdown 编辑器' }),
  // 搜索 / 替换面板汉化（CodeMirror 内置短语）
  EditorState.phrases.of({
    Find: '查找',
    Replace: '替换',
    next: '下一个',
    previous: '上一个',
    all: '全部',
    'match case': '区分大小写',
    regexp: '正则',
    'by word': '整词',
    replace: '替换',
    'replace all': '全部替换',
    close: '关闭',
    'current match': '当前匹配',
    'replaced match on line $': '已替换第 $ 行的匹配',
    'replaced $ matches': '已替换 $ 处',
    'go to line': '跳到行',
    Go: '跳转',
  }),
  editorTheme,
]

// ---------------------------------------------------------------------------
// 选区 / 光标信息
// ---------------------------------------------------------------------------

function cursorInfo(state) {
  const main = state.selection.main
  const doc = state.doc
  const line = doc.lineAt(main.head)
  return {
    line: line.number,
    col: main.head - line.from + 1,
    selected: Math.abs(main.to - main.from),
    chars: doc.length,
    lines: doc.lines,
  }
}

/** 选区覆盖的整行范围（选区结束在下一行行首时不算下一行） */
function selectedLineRange(state) {
  const { from, to } = state.selection.main
  const first = state.doc.lineAt(from).number
  let last = state.doc.lineAt(to).number
  if (to > from && to === state.doc.lineAt(to).from && last > first) last -= 1
  return { first, last }
}

// ---------------------------------------------------------------------------
// 工具栏格式化
// ---------------------------------------------------------------------------

function wrapInline(view, mark) {
  const state = view.state
  const { from, to, empty } = state.selection.main
  const doc = state.doc
  if (empty) {
    view.dispatch({ changes: { from, insert: mark + mark }, selection: { anchor: from + mark.length }, userEvent: 'input' })
  } else {
    const before = doc.sliceString(Math.max(0, from - mark.length), from)
    const after = doc.sliceString(to, Math.min(doc.length, to + mark.length))
    const inside = doc.sliceString(from, to)
    if (before === mark && after === mark) {
      // 选区被 mark 包着（外面那层是 mark）→ 去掉外层
      view.dispatch({
        changes: [{ from: from - mark.length, to: from }, { from: to, to: to + mark.length }],
        selection: { anchor: from - mark.length, head: to - mark.length },
        userEvent: 'input',
      })
    } else if (inside.startsWith(mark) && inside.endsWith(mark) && inside.length >= mark.length * 2) {
      // 选区包含 mark → 去掉
      const inner = inside.slice(mark.length, inside.length - mark.length)
      view.dispatch({ changes: { from, to, insert: inner }, selection: { anchor: from, head: from + inner.length }, userEvent: 'input' })
    } else {
      view.dispatch({
        changes: [{ from, insert: mark }, { from: to, insert: mark }],
        selection: { anchor: from + mark.length, head: to + mark.length },
        userEvent: 'input',
      })
    }
  }
  view.focus()
  return true
}

function toggleHeading(view, level) {
  const state = view.state
  const { first, last } = selectedLineRange(state)
  const lines = []
  for (let n = first; n <= last; n++) lines.push(state.doc.line(n))
  const targets = lines.filter((l) => l.text.trim() !== '')
  const marker = '#'.repeat(level) + ' '
  const allLevel = targets.length > 0 && targets.every((l) => new RegExp('^#{' + level + '}\\s').test(l.text))
  const changes = []
  for (const l of lines) {
    const m = /^(#{1,6})\s+/.exec(l.text)
    if (allLevel) {
      if (m) changes.push({ from: l.from, to: l.from + m[0].length, insert: '' })
    } else if (l.text.trim() !== '') {
      if (m) changes.push({ from: l.from, to: l.from + m[0].length, insert: marker })
      else changes.push({ from: l.from, insert: marker })
    }
  }
  if (!changes.length) return false
  view.dispatch({ changes, userEvent: 'input' })
  view.focus()
  return true
}

/**
 * 行首前缀开关（引用 / 无序列表 / 任务列表 / 有序列表）。
 * test 命中所有非空行 → 移除前缀；否则给每个非空行加前缀。
 */
function toggleLinePrefix(view, { test, addPrefix, removeLength = (m) => m[0].length }) {
  const state = view.state
  const { first, last } = selectedLineRange(state)
  const lines = []
  for (let n = first; n <= last; n++) lines.push(state.doc.line(n))
  const targets = lines.filter((l) => l.text.trim() !== '')
  const allMatch = targets.length > 0 && targets.every((l) => test.test(l.text))
  const changes = []
  let idx = 0
  for (const l of lines) {
    if (allMatch) {
      const m = test.exec(l.text)
      if (m) changes.push({ from: l.from, to: l.from + removeLength(m), insert: '' })
    } else if (l.text.trim() !== '') {
      idx++
      changes.push({ from: l.from, insert: addPrefix(idx) })
    } else if (targets.length === 0) {
      // 空行 / 空选区：也在这一行加前缀
      idx++
      changes.push({ from: l.from, insert: addPrefix(idx) })
    }
  }
  if (!changes.length) return false
  view.dispatch({ changes, userEvent: 'input' })
  view.focus()
  return true
}

function insertLink(view) {
  const state = view.state
  const { from, to, empty } = state.selection.main
  const sel = state.doc.sliceString(from, to)
  const url = 'https://'
  if (empty) {
    const label = '链接文字'
    const text = '[' + label + '](' + url + ')'
    view.dispatch({
      changes: { from, insert: text },
      selection: { anchor: from + 1, head: from + 1 + label.length },
      userEvent: 'input',
    })
  } else {
    const text = '[' + sel + '](' + url + ')'
    const urlStart = from + 1 + sel.length + 2
    view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: urlStart, head: urlStart + url.length },
      userEvent: 'input',
    })
  }
  view.focus()
  return true
}

/** 插入「块」的位置：光标所在行是空行就插在这一行；否则另起一行插在当前行之后 */
function blockInsertPoint(state) {
  const { from } = state.selection.main
  const line = state.doc.lineAt(from)
  if (line.text.trim() === '') return { pos: line.from, pre: '' }
  return { pos: line.to, pre: '\n' }
}

function insertCodeBlock(view) {
  const state = view.state
  const { from, to, empty } = state.selection.main
  const doc = state.doc
  if (empty) {
    const { pos, pre } = blockInsertPoint(state)
    const text = pre + '```\n\n```\n'
    view.dispatch({
      changes: { from: pos, insert: text },
      selection: { anchor: pos + pre.length + 4 },
      userEvent: 'input',
    })
  } else {
    const lineStart = doc.lineAt(from).from
    const pre = from === lineStart ? '' : '\n'
    // 选区正好在行尾时把行尾换行一起包进去，避免代码块后多一个空行
    let end = to
    if (end < doc.length && doc.sliceString(end, end + 1) === '\n') end += 1
    const sel = doc.sliceString(from, to)
    const text = pre + '```\n' + sel + '\n```\n'
    const selStart = from + pre.length + 4
    view.dispatch({
      changes: { from, to: end, insert: text },
      selection: { anchor: selStart, head: selStart + sel.length },
      userEvent: 'input',
    })
  }
  view.focus()
  return true
}

function insertTable(view) {
  const state = view.state
  const { pos, pre } = blockInsertPoint(state)
  const head = '| 列 1 | 列 2 | 列 3 |'
  const text = pre + head + '\n| --- | --- | --- |\n|  |  |  |\n'
  const selStart = pos + pre.length + 2
  view.dispatch({
    changes: { from: pos, to: pos, insert: text },
    selection: { anchor: selStart, head: selStart + 3 },
    userEvent: 'input',
  })
  view.focus()
  return true
}

function insertHorizontalRule(view) {
  const state = view.state
  const { pos, pre } = blockInsertPoint(state)
  const text = pre + '---\n'
  view.dispatch({
    changes: { from: pos, to: pos, insert: text },
    selection: { anchor: pos + text.length },
    userEvent: 'input',
  })
  view.focus()
  return true
}

function runFormat(view, action) {
  switch (action) {
    case 'bold': return wrapInline(view, '**')
    case 'italic': return wrapInline(view, '*')
    case 'code': return wrapInline(view, '`')
    case 'h2': return toggleHeading(view, 2)
    case 'quote': return toggleLinePrefix(view, { test: /^>\s?/, addPrefix: () => '> ' })
    case 'ul': return toggleLinePrefix(view, { test: /^[-*+]\s/, addPrefix: () => '- ' })
    case 'task': return toggleLinePrefix(view, { test: /^[-*+]\s\[[ xX]\]\s/, addPrefix: () => '- [ ] ' })
    case 'ol':
      return toggleLinePrefix(view, {
        test: /^\d+[.)]\s/,
        addPrefix: (i) => i + '. ',
        removeLength: (m) => m[0].length,
      })
    case 'link': return insertLink(view)
    case 'codeblock': return insertCodeBlock(view)
    case 'table': return insertTable(view)
    case 'hr': return insertHorizontalRule(view)
    case 'undo': return undo(view)
    case 'redo': return redo(view)
    default: return false
  }
}

// ---------------------------------------------------------------------------
// 对外 API
// ---------------------------------------------------------------------------

/**
 * @param {object} opts
 * @param {HTMLElement} opts.parent  挂载容器
 * @param {string} [opts.doc]        初始内容
 * @param {string} [opts.placeholder]
 * @param {(value: string) => void} [opts.onChange]
 * @param {(info: {line:number,col:number,selected:number,chars:number,lines:number}) => void} [opts.onCursor]
 * @param {(event: ClipboardEvent) => boolean} [opts.onPaste]  返回 true 表示已处理（阻止默认粘贴）
 */
export function createMarkdownEditor({ parent, doc = '', placeholder = '', onChange, onCursor, onPaste } = {}) {
  const extensions = [
    ...baseExtensions,
    cmPlaceholder(placeholder),
    EditorView.updateListener.of((update) => {
      if (update.docChanged && onChange) onChange(update.state.doc.toString())
      if ((update.docChanged || update.selectionSet) && onCursor) onCursor(cursorInfo(update.state))
    }),
  ]

  const view = new EditorView({
    state: EditorState.create({ doc: String(doc ?? ''), extensions }),
    parent,
  })

  // 图片粘贴：在捕获阶段截住，阻止 CodeMirror 把它当文本处理
  const domPaste = (event) => {
    if (!onPaste) return
    let handled = false
    try { handled = onPaste(event) === true } catch { handled = false }
    if (handled) {
      event.preventDefault()
      event.stopPropagation()
    }
  }
  view.dom.addEventListener('paste', domPaste, true)

  return {
    get view() { return view },

    getValue() {
      return view.state.doc.toString()
    },

    /** 整篇替换；resetHistory=true 时清空撤销历史（切换文件时用） */
    setValue(text, { resetHistory = true } = {}) {
      text = String(text ?? '')
      if (resetHistory) {
        view.setState(EditorState.create({ doc: text, extensions }))
      } else {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
          selection: { anchor: text.length },
          userEvent: 'input',
        })
      }
    },

    focus() {
      view.focus()
    },

    insertAtCursor(text) {
      view.dispatch(view.state.replaceSelection(String(text)), { scrollIntoView: true, userEvent: 'input' })
      view.focus()
    },

    gotoLine(line) {
      const doc = view.state.doc
      const n = Math.max(1, Math.min(doc.lines, Number(line) || 1))
      const l = doc.line(n)
      view.dispatch({ selection: { anchor: l.from, head: l.to }, scrollIntoView: true })
      view.focus()
    },

    cursor() {
      return cursorInfo(view.state)
    },

    format(action) {
      return runFormat(view, action)
    },

    destroy() {
      view.dom.removeEventListener('paste', domPaste, true)
      view.destroy()
    },
  }
}
