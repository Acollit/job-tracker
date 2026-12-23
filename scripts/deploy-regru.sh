#!/usr/bin/env bash
# Выкладка собранного SPA (dist/) и PHP API (api/) на хостинг reg.ru по SSH (rsync).
# Запускается из GitHub Actions после зелёных тестов, если заданы секреты SSH_HOST, SSH_USER, SSH_PRIVATE_KEY.
# SSH_SERVER_DIR — каталог сайта на сервере (по умолчанию .../data/www/otkliki.acollit.ru/).
# База SQLite лежит ВНЕ каталога сайта (.../data/private/otkliki/db.sqlite) и деплоем не затрагивается.
set -euo pipefail

: "${SSH_HOST:?SSH_HOST is required}"
: "${SSH_USER:?SSH_USER is required}"
: "${SSH_PRIVATE_KEY:?SSH_PRIVATE_KEY is required}"
SSH_SERVER_DIR="${SSH_SERVER_DIR:-/var/www/u2434303/data/www/otkliki.acollit.ru/}"

# Ключ и known_hosts — во временные файлы с правами только для владельца
umask 077
KEY_FILE="$(mktemp)"
KNOWN_HOSTS="$(mktemp)"
trap 'rm -f "$KEY_FILE" "$KNOWN_HOSTS"' EXIT
printf '%s\n' "$SSH_PRIVATE_KEY" > "$KEY_FILE"
chmod 600 "$KEY_FILE"

# Ключ хоста получаем при каждом запуске: сборка идёт на одноразовом runner, а ключ reg.ru может смениться
ssh-keyscan -T 15 "$SSH_HOST" > "$KNOWN_HOSTS" 2>/dev/null

SSH_COMMAND="ssh -i '$KEY_FILE' -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile='$KNOWN_HOSTS'"

# 1. Статика SPA: dist/ -> корень сайта. --delete убирает хешированные чанки прошлых сборок.
#    .well-known/ (проверка SSL/поисковики) не трогаем; .htaccess и 404.html едут из dist/.
rsync -az --delete --omit-dir-times \
  --exclude='.well-known/' \
  --exclude='api/' \
  -e "$SSH_COMMAND" \
  ./dist/ "${SSH_USER}@${SSH_HOST}:${SSH_SERVER_DIR}"

# 2. API: api/ -> <корень сайта>/api. Тесты на прод не отправляем.
rsync -az --delete --omit-dir-times \
  --exclude='tests/' \
  -e "$SSH_COMMAND" \
  ./api/ "${SSH_USER}@${SSH_HOST}:${SSH_SERVER_DIR}api/"
