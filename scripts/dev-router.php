<?php

declare(strict_types=1);

/**
 * Роутер для встроенного PHP-сервера (локальная разработка и e2e-тесты).
 * Запуск: php -S 127.0.0.1:8787 scripts/dev-router.php
 * Поддерживает и /api/index.php?r=..., и /api/<route>.
 */

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

// Локально без переменной окружения пишем в var/dev.sqlite, а не в соседний каталог за пределами проекта
// (в проде путь по умолчанию — приватный каталог хостинга, см. api/index.php).
if (getenv('JOB_TRACKER_DB_PATH') === false || getenv('JOB_TRACKER_DB_PATH') === '') {
    putenv('JOB_TRACKER_DB_PATH=' . dirname(__DIR__) . '/var/dev.sqlite');
}

if (preg_match('#^/api(?:/(.*))?$#', $uri, $matches) === 1) {
    $path = $matches[1] ?? '';
    parse_str(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_QUERY) ?? '', $query);
    if ($path !== '' && $path !== 'index.php') {
        $query['r'] = $path;
    }
    $_GET = $query;
    $_REQUEST = array_merge($_REQUEST, $query);
    require __DIR__ . '/../api/index.php';

    return true;
}

http_response_code(404);
header('Content-Type: application/json; charset=utf-8');
echo json_encode([
    'error' => [
        'code' => 'NOT_FOUND',
        'message' => 'Доступен только API (/api/...); фронтенд запускайте через Vite',
    ],
], JSON_UNESCAPED_UNICODE);

return true;
