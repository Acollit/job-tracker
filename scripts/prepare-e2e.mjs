import { mkdirSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// Чистая SQLite-база для e2e-прогона (Playwright поднимает PHP API с этим файлом).
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const dir = path.join(root, 'var')
mkdirSync(dir, { recursive: true })
const db = path.join(dir, 'e2e.sqlite')
for (const suffix of ['', '-wal', '-shm']) {
  rmSync(db + suffix, { force: true })
}
console.log('prepare-e2e: var/e2e.sqlite очищена')
