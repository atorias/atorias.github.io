#!/usr/bin/env node
/**
 * 把 admin/editor-src/editor.js（CodeMirror 6）打包到 admin/public/vendor/cm/。
 *
 * 用法：pnpm run editor:build
 * 产物已提交到仓库（admin/public/vendor/cm/），所以不装依赖、不重新打包也能直接跑后台；
 * 只有修改编辑器源码或升级 CodeMirror 依赖后才需要重新执行。
 */
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..', '..')
const outdir = path.join(root, 'admin', 'public', 'vendor', 'cm')

fs.rmSync(outdir, { recursive: true, force: true })

const result = await build({
  entryPoints: [path.join(__dirname, 'editor.js')],
  outdir,
  bundle: true,
  format: 'esm',
  splitting: true,
  minify: true,
  target: ['es2022'],
  sourcemap: false,
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
})

const outputs = Object.entries(result.metafile.outputs)
let total = 0
for (const [, info] of outputs) total += info.bytes
console.log(`editor built: ${outputs.length} files, ${(total / 1024).toFixed(1)} KB -> admin/public/vendor/cm/`)
for (const [f, info] of outputs) console.log(`  ${(info.bytes / 1024).toFixed(1).padStart(8)} KB  ${path.relative(outdir, path.resolve(root, f))}`)
