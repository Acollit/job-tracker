import { copyFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// 404.html = копия index.html: страховка для SPA-фолбэка, если mod_rewrite недоступен.
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const source = path.join(root, 'dist', 'index.html')
const target = path.join(root, 'dist', '404.html')

if (!existsSync(source)) {
  console.error('dist/index.html не найден — сначала выполните vite build')
  process.exit(1)
}
copyFileSync(source, target)
console.log('postbuild: dist/404.html создан')
