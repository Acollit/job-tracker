import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Запускает встроенный сервер PHP с REST API для e2e-тестов.
 * Сам включает pdo_sqlite/sqlite3, если в локальном php.ini расширения не подключены
 * (на Linux/в CI с нормальным php.ini флаги не добавляются).
 */
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const php = process.env.PHP_BINARY || 'php'
const args = []

function phpEval(code) {
  return execFileSync(php, ['-r', code], { encoding: 'utf8' }).trim()
}

try {
  if (phpEval('echo extension_loaded("pdo_sqlite") ? "1" : "0";') !== '1') {
    const phpDir = path.dirname(phpEval('echo PHP_BINARY;'))
    const extDir = path.join(phpDir, 'ext')
    if (existsSync(extDir)) {
      args.push('-d', `extension_dir=${extDir}`)
    }
    args.push('-d', 'extension=pdo_sqlite', '-d', 'extension=sqlite3')
  }
} catch (error) {
  console.error('start-api: не удалось запустить PHP. Убедитесь, что php доступен в PATH.', error)
  process.exit(1)
}

const dbPath = process.env.JOB_TRACKER_DB_PATH || path.join(root, 'var', 'e2e.sqlite')
args.push('-S', '127.0.0.1:8787', path.join('scripts', 'dev-router.php'))

const child = spawn(php, args, {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, JOB_TRACKER_DB_PATH: dbPath },
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}
child.on('exit', (code) => process.exit(code ?? 0))
