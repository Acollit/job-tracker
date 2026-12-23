<?php

declare(strict_types=1);

require __DIR__ . '/src/bootstrap.php';

header_remove('X-Powered-By');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$route = isset($_GET['r']) && is_string($_GET['r']) ? $_GET['r'] : '';
$query = $_GET;
unset($query['r']);

$raw = file_get_contents('php://input');
if ($raw !== false && strlen($raw) > 1048576) {
    http_response_code(413);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode([
        'error' => [
            'code' => 'PAYLOAD_TOO_LARGE',
            'message' => 'Тело запроса слишком большое (максимум 1 МБ)',
        ],
    ], JSON_UNESCAPED_UNICODE);
    exit;
}
$body = [];
if ($raw !== false && trim($raw) !== '') {
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        http_response_code(400);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        echo json_encode([
            'error' => [
                'code' => 'INVALID_JSON',
                'message' => 'Некорректный JSON в теле запроса',
            ],
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $body = $decoded;
}

$dbPath = getenv('JOB_TRACKER_DB_PATH');
if (!is_string($dbPath) || $dbPath === '') {
    // На хостинге: .../data/www/otkliki.acollit.ru/api/index.php -> .../data/private/otkliki/db.sqlite
    $dbPath = dirname(__DIR__, 3) . '/private/otkliki/db.sqlite';
}

$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
    || (($_SERVER['REQUEST_SCHEME'] ?? '') === 'https');

try {
    $app = new App($dbPath, ['secureCookies' => $https]);
    $response = $app->handle($method, $route, $query, $body, $_COOKIE);
    $response->send();
} catch (Throwable $exception) {
    error_log('[otkliki] bootstrap error: ' . $exception->getMessage());
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode([
        'error' => [
            'code' => 'SERVER_ERROR',
            'message' => 'Внутренняя ошибка сервера. Попробуйте ещё раз.',
        ],
    ], JSON_UNESCAPED_UNICODE);
}
