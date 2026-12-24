<?php

declare(strict_types=1);

require __DIR__ . '/../src/bootstrap.php';

final class T
{
    public static int $passed = 0;
    public static int $failed = 0;
    /** @var list<string> */
    public static array $failures = [];

    public static function ok(): void
    {
        self::$passed++;
    }

    public static function same(mixed $actual, mixed $expected, string $message): void
    {
        if ($actual === $expected) {
            self::ok();

            return;
        }
        self::fail($message . ' — ожидалось ' . self::dump($expected) . ', получено ' . self::dump($actual));
    }

    public static function true(bool $condition, string $message): void
    {
        if ($condition) {
            self::ok();

            return;
        }
        self::fail($message);
    }

    public static function status(Response $response, int $expected, string $message): void
    {
        if ($response->status === $expected) {
            self::ok();

            return;
        }
        self::fail($message . ' — ожидался HTTP ' . $expected . ', получен ' . $response->status . ' (' . self::dump($response->body) . ')');
    }

    public static function error(Response $response, int $status, string $code, string $message, array $fieldKeys = []): void
    {
        self::status($response, $status, $message);
        $error = is_array($response->body) ? ($response->body['error'] ?? null) : null;
        self::same(is_array($error) ? ($error['code'] ?? null) : null, $code, $message . ': код ошибки');
        if ($fieldKeys !== []) {
            $actualKeys = is_array($error) && isset($error['fields']) && is_array($error['fields']) ? array_keys($error['fields']) : [];
            sort($actualKeys);
            sort($fieldKeys);
            self::same($actualKeys, $fieldKeys, $message . ': поля ошибки');
        }
    }

    public static function fail(string $message): void
    {
        self::$failed++;
        self::$failures[] = $message;
    }

    private static function dump(mixed $value): string
    {
        $text = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($text === false) {
            return gettype($value);
        }

        return mb_strlen($text) > 600 ? mb_substr($text, 0, 600) . '…' : $text;
    }
}

final class TestClient
{
    public ?string $token = null;

    public function __construct(public App $app)
    {
    }

    /**
     * @param array<string, mixed> $query
     * @param array<string, mixed> $body
     */
    public function request(string $method, string $route, array $query = [], array $body = []): Response
    {
        $cookies = $this->token !== null ? [Auth::COOKIE => $this->token] : [];
        $response = $this->app->handle($method, $route, $query, $body, $cookies);

        $setCookie = $response->headers['Set-Cookie'] ?? null;
        if (is_string($setCookie) && preg_match('/^otkliki_session=([^;]*)/', $setCookie, $matches) === 1) {
            $value = urldecode($matches[1]);
            $this->token = $value !== '' ? $value : null;
        }

        return $response;
    }

    public function register(string $email = 'user@example.com', string $password = 'password123', string $name = 'Тест'): Response
    {
        return $this->request('POST', 'auth/register', [], ['email' => $email, 'password' => $password, 'name' => $name]);
    }

    /**
     * @param array<string, mixed> $overrides
     * @return array<string, mixed>
     */
    public function createApplication(array $overrides = []): array
    {
        $payload = array_merge([
            'company' => 'Тестовая Компания',
            'position' => 'Frontend-разработчик',
            'source' => 'hh.ru',
            'stack' => ['React', 'TypeScript'],
        ], $overrides);
        $response = $this->request('POST', 'applications', [], $payload);
        T::status($response, 201, 'Создание отклика');

        return is_array($response->body) ? $response->body['application'] : [];
    }
}

$GLOBALS['__dbs'] = [];
$GLOBALS['__tests'] = [];

function test(string $name, callable $callback): void
{
    $GLOBALS['__tests'][$name] = $callback;
}

function client(): TestClient
{
    static $counter = 0;
    $counter++;
    $path = sys_get_temp_dir() . '/otkliki-test-' . getmypid() . '-' . $counter . '-' . bin2hex(random_bytes(4)) . '.sqlite';
    $GLOBALS['__dbs'][] = $path;

    return new TestClient(new App($path, ['secureCookies' => false, 'ip' => '10.1.0.' . $counter]));
}

function demoClient(): TestClient
{
    $client = client();
    $response = $client->request('POST', 'auth/demo', [], []);
    T::status($response, 200, 'Вход в демо');

    return $client;
}

// ---------------------------------------------------------------------------
// Аутентификация
// ---------------------------------------------------------------------------

test('регистрация: валидация полей', static function (): void {
    $client = client();
    $response = $client->request('POST', 'auth/register', [], ['email' => 'не-email', 'password' => '123', 'name' => str_repeat('а', 81)]);
    T::error($response, 422, 'VALIDATION_ERROR', 'Ошибки регистрации', ['email', 'password', 'name']);
    T::same($client->token, null, 'Cookie не должна выдаваться при ошибке');
});

test('регистрация: успех, сессия и защита от дубля', static function (): void {
    $client = client();
    $response = $client->register('  User@Example.COM ', 'password123', '  Иван   Петров ');
    T::status($response, 201, 'Регистрация');
    T::same($response->body['user']['email'], 'user@example.com', 'Email нормализуется');
    T::same($response->body['user']['name'], 'Иван Петров', 'Имя очищается от лишних пробелов');
    T::same($response->body['user']['isDemo'], false, 'Новый пользователь не демо');
    T::true(str_contains((string) $response->headers['Set-Cookie'], 'HttpOnly'), 'Cookie HttpOnly');
    T::true(str_contains((string) $response->headers['Set-Cookie'], 'SameSite=Lax'), 'Cookie SameSite=Lax');
    T::true(!str_contains((string) $response->headers['Set-Cookie'], 'Secure'), 'Без HTTPS флаг Secure не ставится');
    T::true($client->token !== null, 'Токен сессии сохранён');

    $me = $client->request('GET', 'auth/me');
    T::status($me, 200, 'auth/me после регистрации');
    T::same($me->body['user']['email'], 'user@example.com', 'auth/me возвращает пользователя');

    $duplicate = $client->request('POST', 'auth/register', [], ['email' => 'user@example.com', 'password' => 'password123', 'name' => 'Дубль']);
    T::error($duplicate, 409, 'EMAIL_TAKEN', 'Повторная регистрация', ['email']);

    $reserved = client()->register(Validator::DEMO_EMAIL);
    T::error($reserved, 422, 'VALIDATION_ERROR', 'Демо-email зарезервирован', ['email']);
});

test('вход, выход и неверный пароль', static function (): void {
    $owner = client();
    $owner->register('login@example.com', 'password123');
    $owner->request('POST', 'auth/logout');
    T::same($owner->token, null, 'После выхода cookie очищена');

    $client = new TestClient($owner->app);
    $wrong = $client->request('POST', 'auth/login', [], ['email' => 'login@example.com', 'password' => 'wrong-password']);
    T::error($wrong, 401, 'INVALID_CREDENTIALS', 'Неверный пароль');
    T::same($client->token, null, 'При неверном пароле сессия не создаётся');

    $ok = $client->request('POST', 'auth/login', [], ['email' => 'LOGIN@example.com', 'password' => 'password123']);
    T::status($ok, 200, 'Вход');
    T::status($client->request('GET', 'auth/me'), 200, 'auth/me после входа');

    $client->request('POST', 'auth/logout');
    T::status($client->request('GET', 'auth/me'), 401, 'После выхода сессия недействительна');
});

test('защищённые маршруты требуют вход', static function (): void {
    $client = client();
    foreach ([['GET', 'auth/me'], ['GET', 'applications'], ['POST', 'applications'], ['GET', 'applications/1'], ['GET', 'dashboard'], ['GET', 'export'], ['POST', 'import'], ['POST', 'demo/reset']] as [$method, $route]) {
        $response = $client->request($method, $route);
        T::error($response, 401, 'UNAUTHORIZED', "Без сессии: {$method} {$route}");
    }
});

test('ограничение попыток входа', static function (): void {
    $owner = client();
    $owner->register('limit@example.com', 'password123');

    $client = new TestClient($owner->app);
    for ($i = 0; $i < 8; $i++) {
        $response = $client->request('POST', 'auth/login', [], ['email' => 'limit@example.com', 'password' => 'bad-password']);
        T::status($response, 401, 'Неудачная попытка ' . ($i + 1));
    }
    $blocked = $client->request('POST', 'auth/login', [], ['email' => 'limit@example.com', 'password' => 'password123']);
    T::error($blocked, 429, 'RATE_LIMITED', 'После 8 неудач вход временно заблокирован');
});

// ---------------------------------------------------------------------------
// CRUD откликов
// ---------------------------------------------------------------------------

test('создание отклика: валидация', static function (): void {
    $client = client();
    $client->register();

    $response = $client->request('POST', 'applications', [], [
        'company' => '',
        'position' => '   ',
        'vacancyUrl' => 'javascript:alert(1)',
        'salaryMin' => 200000,
        'salaryMax' => 100000,
        'currency' => 'XYZ',
        'appliedAt' => '2026-02-30',
        'stack' => array_map(static fn (int $i): string => 'Технология ' . $i, range(1, 31)),
        'status' => 'hired',
    ]);
    T::error($response, 422, 'VALIDATION_ERROR', 'Ошибки валидации отклика', [
        'company', 'position', 'vacancyUrl', 'salaryMax', 'currency', 'appliedAt', 'stack', 'status',
    ]);
});

test('создание отклика: значения по умолчанию и история', static function (): void {
    $client = client();
    $client->register();
    $response = $client->request('POST', 'applications', [], [
        'company' => '  Альфа Код ',
        'position' => 'Frontend-разработчик',
        'stack' => ['React', ' react ', 'TypeScript', ''],
        'salaryMin' => '100000',
        'salaryMax' => 150000,
        'vacancyUrl' => 'https://example.com/vacancy/1',
    ]);
    T::status($response, 201, 'Создание');
    $application = $response->body['application'];
    T::same($application['company'], 'Альфа Код', 'Компания обрезана');
    T::same($application['status'], 'found', 'Статус по умолчанию — found');
    T::same($application['salaryMin'], 100000, 'Зарплата приводится к числу');
    T::same($application['currency'], 'RUB', 'Валюта по умолчанию');
    T::same($application['stack'], ['React', 'TypeScript'], 'Стек очищен от дублей и пробелов');
    T::same($application['appliedAt'], null, 'Дата отклика не заполнена');
    T::same(count($application['history']), 1, 'Одна запись истории');
    T::same($application['history'][0]['fromStatus'], null, 'Первая запись без предыдущего статуса');
    T::same($application['history'][0]['toStatus'], 'found', 'Первая запись — found');

    $applied = $client->request('POST', 'applications', [], [
        'company' => 'Бета',
        'position' => 'React-разработчик',
        'status' => 'applied',
    ]);
    T::status($applied, 201, 'Создание сразу со статусом applied');
    T::same($applied->body['application']['appliedAt'], gmdate('Y-m-d'), 'Дата отклика проставляется автоматически');
});

test('редактирование отклика и запрет менять статус через PATCH', static function (): void {
    $client = client();
    $client->register();
    $application = $client->createApplication(['company' => 'Оригинал', 'notes' => 'Заметка', 'nextActionAt' => '2027-01-10']);

    $patched = $client->request('PATCH', 'applications/' . $application['id'], [], ['company' => 'Обновлённая', 'salaryMin' => 120000]);
    T::status($patched, 200, 'PATCH отклика');
    T::same($patched->body['application']['company'], 'Обновлённая', 'Компания обновлена');
    T::same($patched->body['application']['position'], 'Frontend-разработчик', 'Незатронутые поля сохранены');
    T::same($patched->body['application']['notes'], 'Заметка', 'Заметки сохранены');
    T::same($patched->body['application']['salaryMin'], 120000, 'Зарплата обновлена');

    $badStatus = $client->request('PATCH', 'applications/' . $application['id'], [], ['status' => 'offer']);
    T::error($badStatus, 422, 'VALIDATION_ERROR', 'PATCH не меняет статус', ['status']);

    $badSalary = $client->request('PATCH', 'applications/' . $application['id'], [], ['salaryMax' => 100000]);
    T::error($badSalary, 422, 'VALIDATION_ERROR', 'Минимум больше максимума с учётом сохранённого значения', ['salaryMax']);

    $missing = $client->request('PATCH', 'applications/99999', [], ['company' => 'X']);
    T::error($missing, 404, 'NOT_FOUND', 'PATCH несуществующего отклика');
});

test('удаление отклика', static function (): void {
    $client = client();
    $client->register();
    $application = $client->createApplication();

    $deleted = $client->request('DELETE', 'applications/' . $application['id']);
    T::same($deleted->status, 204, 'DELETE возвращает 204');
    T::same($deleted->body, '', 'У DELETE пустое тело');
    T::error($client->request('GET', 'applications/' . $application['id']), 404, 'NOT_FOUND', 'Удалённый отклик не найден');
    T::error($client->request('DELETE', 'applications/' . $application['id']), 404, 'NOT_FOUND', 'Повторное удаление — 404');

    $historyCount = $client->request('GET', 'dashboard')->body['totals']['total'];
    T::same($historyCount, 0, 'Список пуст после удаления');
});

test('смена статуса: переходы, appliedAt и история', static function (): void {
    $client = client();
    $client->register();
    $application = $client->createApplication();
    $id = $application['id'];

    $applied = $client->request('POST', "applications/{$id}/status", [], ['status' => 'applied', 'note' => 'Отправил резюме']);
    T::status($applied, 200, 'found → applied');
    T::same($applied->body['application']['status'], 'applied', 'Статус обновлён');
    T::same($applied->body['application']['appliedAt'], gmdate('Y-m-d'), 'appliedAt проставлен');
    T::same(count($applied->body['application']['history']), 2, 'История дополнена');
    T::same($applied->body['application']['history'][1]['note'], 'Отправил резюме', 'Комментарий к переходу сохранён');

    T::error($client->request('POST', "applications/{$id}/status", [], ['status' => 'applied']), 422, 'SAME_STATUS', 'Повторный статус');
    T::error($client->request('POST', "applications/{$id}/status", [], ['status' => 'offer']), 422, 'INVALID_TRANSITION', 'applied → offer запрещён', ['status']);
    T::error($client->request('POST', "applications/{$id}/status", [], ['status' => 'unknown']), 422, 'VALIDATION_ERROR', 'Неизвестный статус', ['status']);

    T::status($client->request('POST', "applications/{$id}/status", [], ['status' => 'interview']), 200, 'applied → interview (можно перескочить этап)');
    T::status($client->request('POST', "applications/{$id}/status", [], ['status' => 'offer']), 200, 'interview → offer');
    T::error($client->request('POST', "applications/{$id}/status", [], ['status' => 'test']), 422, 'INVALID_TRANSITION', 'offer → test запрещён');
    T::status($client->request('POST', "applications/{$id}/status", [], ['status' => 'withdrawn']), 200, 'offer → withdrawn');
    T::status($client->request('POST', "applications/{$id}/status", [], ['status' => 'applied']), 200, 'withdrawn → applied (возобновление)');

    $final = $client->request('GET', "applications/{$id}");
    T::same(array_column($final->body['application']['history'], 'toStatus'), ['found', 'applied', 'interview', 'offer', 'withdrawn', 'applied'], 'История переходов по порядку');
    T::same($final->body['application']['history'][2]['fromStatus'], 'applied', 'fromStatus предыдущего шага');
});

test('чужие данные изолированы', static function (): void {
    $alice = client();
    $alice->register('alice@example.com', 'password123', 'Алиса');
    $application = $alice->createApplication(['company' => 'Секрет Алисы']);
    $alice->request('POST', 'applications/' . $application['id'] . '/status', [], ['status' => 'applied']);

    $bob = client();
    $bob->register('bob@example.com', 'password123', 'Боб');

    T::error($bob->request('GET', 'applications/' . $application['id']), 404, 'NOT_FOUND', 'Боб не читает отклик Алисы');
    T::error($bob->request('PATCH', 'applications/' . $application['id'], [], ['company' => 'Взлом']), 404, 'NOT_FOUND', 'Боб не редактирует отклик Алисы');
    T::error($bob->request('DELETE', 'applications/' . $application['id']), 404, 'NOT_FOUND', 'Боб не удаляет отклик Алисы');
    T::error($bob->request('POST', 'applications/' . $application['id'] . '/status', [], ['status' => 'rejected']), 404, 'NOT_FOUND', 'Боб не меняет статус Алисы');

    $list = $bob->request('GET', 'applications');
    T::same($list->body['total'], 0, 'Список Боба пуст');
    $dashboard = $bob->request('GET', 'dashboard');
    T::same($dashboard->body['totals']['total'], 0, 'Дашборд Боба пуст');
    $export = $bob->request('GET', 'export', ['format' => 'json']);
    T::same($export->body['applications'], [], 'Экспорт Боба пуст');

    $aliceView = $alice->request('GET', 'applications/' . $application['id']);
    T::same($aliceView->body['application']['company'], 'Секрет Алисы', 'Данные Алисы не изменились');
    T::same($aliceView->body['application']['status'], 'applied', 'Статус Алисы не изменился');
});

test('список: поиск, фильтры, сортировка, пагинация и фасеты', static function (): void {
    $client = client();
    $client->register();
    $client->createApplication(['company' => 'Альфа Код', 'position' => 'React-разработчик', 'source' => 'hh.ru', 'status' => 'applied', 'salaryMin' => 100000, 'nextActionAt' => '2027-02-01', 'stack' => ['React', 'TypeScript']]);
    $client->createApplication(['company' => 'Бета Софт', 'position' => 'Frontend-разработчик', 'source' => 'Хабр Карьера', 'status' => 'found', 'salaryMin' => 200000, 'stack' => ['Vue']]);
    $client->createApplication(['company' => 'Вектор', 'position' => 'Junior React Developer', 'source' => 'hh.ru', 'status' => 'applied', 'salaryMin' => 80000, 'nextActionAt' => '2027-01-15', 'notes' => 'Нужен TypeScript']);
    $client->createApplication(['company' => 'Гамма', 'position' => 'Верстальщик', 'source' => '', 'status' => 'rejected', 'salaryMin' => 200000, 'stack' => ['HTML', 'CSS']]);

    $all = $client->request('GET', 'applications');
    T::status($all, 200, 'Список');
    T::same($all->body['total'], 4, 'Всего 4 отклика');
    T::same($all->body['facets']['sources'], ['hh.ru', 'Хабр Карьера'], 'Источники для фильтра');
    T::same($all->body['perPage'], 20, 'Размер страницы по умолчанию');
    T::same($all->body['pages'], 1, 'Одна страница');

    $search = $client->request('GET', 'applications', ['q' => 'АЛЬФА']);
    T::same(array_column($search->body['items'], 'company'), ['Альфа Код'], 'Поиск по-русски без учёта регистра');

    $multi = $client->request('GET', 'applications', ['q' => 'react junior']);
    T::same(array_column($multi->body['items'], 'company'), ['Вектор'], 'Поиск по нескольким словам в разных полях');

    $multiFields = $client->request('GET', 'applications', ['q' => 'react typescript']);
    $multiCompanies = array_column($multiFields->body['items'], 'company');
    sort($multiCompanies);
    T::same($multiCompanies, ['Альфа Код', 'Вектор'], 'Слова могут находиться в разных полях отклика');

    $byStatus = $client->request('GET', 'applications', ['status' => 'applied,rejected']);
    T::same($byStatus->body['total'], 3, 'Фильтр по нескольким статусам');

    $bySource = $client->request('GET', 'applications', ['source' => 'hh.ru']);
    T::same($bySource->body['total'], 2, 'Фильтр по источнику');

    $combined = $client->request('GET', 'applications', ['source' => 'hh.ru', 'status' => 'applied', 'q' => 'react']);
    T::same($combined->body['total'], 2, 'Комбинация фильтров');

    $byCompany = $client->request('GET', 'applications', ['sort' => 'company', 'order' => 'asc']);
    T::same(array_column($byCompany->body['items'], 'company'), ['Альфа Код', 'Бета Софт', 'Вектор', 'Гамма'], 'Сортировка по компании');

    $bySalary = $client->request('GET', 'applications', ['sort' => 'salaryMin', 'order' => 'desc']);
    T::same(array_column($bySalary->body['items'], 'salaryMin'), [200000, 200000, 100000, 80000], 'Сортировка по зарплате');

    $byNext = $client->request('GET', 'applications', ['sort' => 'nextActionAt', 'order' => 'asc']);
    T::same(array_column($byNext->body['items'], 'nextActionAt'), ['2027-01-15', '2027-02-01', null, null], 'Пустые даты напоминаний — в конце');

    $page1 = $client->request('GET', 'applications', ['sort' => 'company', 'order' => 'asc', 'perPage' => 2, 'page' => 1]);
    T::same(array_column($page1->body['items'], 'company'), ['Альфа Код', 'Бета Софт'], 'Первая страница');
    T::same($page1->body['pages'], 2, 'Две страницы');
    $page2 = $client->request('GET', 'applications', ['sort' => 'company', 'order' => 'asc', 'perPage' => 2, 'page' => 2]);
    T::same(array_column($page2->body['items'], 'company'), ['Вектор', 'Гамма'], 'Вторая страница');
    $clamped = $client->request('GET', 'applications', ['page' => 99, 'perPage' => 2]);
    T::same($clamped->body['page'], 2, 'Слишком большая страница прижимается к последней');

    $bogus = $client->request('GET', 'applications', ['sort' => 'password; DROP TABLE users', 'order' => 'sideways', 'perPage' => 1000, 'status' => 'nonsense']);
    T::status($bogus, 200, 'Некорректные параметры не ломают список');
    T::same($bogus->body['total'], 4, 'Неизвестный статус игнорируется');
    T::same($bogus->body['perPage'], 200, 'perPage ограничен сверху');
});

test('полнотекстовый поиск FTS5: релевантность, сниппеты заметок, префиксы и синхронизация', static function (): void {
    $client = client();
    $client->register();

    $companyMatch = $client->createApplication([
        'company' => 'React Labs',
        'position' => 'Frontend-разработчик',
        'notes' => 'Короткая заметка без ключевого слова',
        'stack' => [],
    ]);
    $notesMatch = $client->createApplication([
        'company' => 'Бета Софт',
        'position' => 'Frontend-разработчик',
        'notes' => 'В заметке: React и TypeScript, вопрос про виртуализацию списков',
        'stack' => [],
    ]);
    $longNotes = $client->createApplication([
        'company' => 'Гамма',
        'position' => 'Backend-разработчик',
        'notes' => 'Собеседование в четверг, спросить про TypeScript и React, а также про опыт поддержки высоконагруженных сервисов и очередей',
        'stack' => [],
    ]);

    $byRelevance = $client->request('GET', 'applications', ['q' => 'react']);
    T::status($byRelevance, 200, 'Поиск по заметкам через FTS5');
    T::same(array_column($byRelevance->body['items'], 'company'), ['React Labs', 'Бета Софт', 'Гамма'], 'По умолчанию при поиске сортировка по релевантности: компания выше заметок');
    T::same($byRelevance->body['search']['terms'], ['react'], 'Токены поиска в ответе');

    $snippets = (array) $byRelevance->body['search']['snippets'];
    T::true(!isset($snippets[$companyMatch['id']]) && !isset($snippets[(string) $companyMatch['id']]), 'Сниппет заметок не добавляется, если совпадение только в компании');
    T::true(isset($snippets[$notesMatch['id']]) || isset($snippets[(string) $notesMatch['id']]), 'Сниппет заметок для совпадения в заметках');
    $snippet = (string) ($snippets[$notesMatch['id']] ?? ($snippets[(string) $notesMatch['id']] ?? ''));
    T::true(str_contains($snippet, 'React') && str_contains($snippet, 'TypeScript'), 'Сниппет содержит контекст совпадения');
    T::true(!str_contains($snippet, "\x01") && !str_contains($snippet, "\x02"), 'Служебные маркеры сниппета вырезаны');

    $byUpdated = $client->request('GET', 'applications', ['q' => 'react', 'sort' => 'updatedAt']);
    T::same(array_column($byUpdated->body['items'], 'company'), ['Гамма', 'Бета Софт', 'React Labs'], 'Явная сортировка по дате доступна поверх поиска');
    $byUpdatedSnippets = (array) $byUpdated->body['search']['snippets'];
    T::true(!isset($byUpdatedSnippets[$companyMatch['id']]), 'Сниппеты считаются только для записей текущей страницы');

    $prefix = $client->request('GET', 'applications', ['q' => 'релок']);
    T::same($prefix->body['total'], 0, 'Префикс ищется по началу слова');
    $prefixExisting = $client->request('GET', 'applications', ['q' => 'виртуал']);
    T::same(array_column($prefixExisting->body['items'], 'company'), ['Бета Софт'], 'Префикс слова в заметке находит отклик');
    $multi = $client->request('GET', 'applications', ['q' => 'react виртуал']);
    T::same(array_column($multi->body['items'], 'company'), ['Бета Софт'], 'Несколько слов ищутся по AND');
    $russianCase = $client->request('GET', 'applications', ['q' => 'ЧЕТВЕРГ']);
    T::same(array_column($russianCase->body['items'], 'company'), ['Гамма'], 'Русский регистр не важен');

    $syntax = $client->request('GET', 'applications', ['q' => 'React" OR "1']);
    T::status($syntax, 200, 'Символы FTS-синтаксиса в запросе не ломают поиск');
    T::same($syntax->body['total'], 0, 'Спецсимволы считаются обычными разделителями, а не операторами');
    $punctuation = $client->request('GET', 'applications', ['q' => '!!!']);
    T::status($punctuation, 200, 'Запрос без слов не ломает поиск');
    T::same($punctuation->body['total'], 0, 'Запрос без букв и цифр ничего не находит');
    T::same($punctuation->body['search']['terms'], [], 'У запроса без слов нет токенов');

    $updated = $client->request('PATCH', 'applications/' . $notesMatch['id'], [], ['notes' => 'Обновлённая заметка про оффер и релокацию']);
    T::status($updated, 200, 'Обновление заметки');
    $oldTerm = $client->request('GET', 'applications', ['q' => 'виртуал']);
    T::same($oldTerm->body['total'], 0, 'После обновления старый текст удалён из FTS-индекса');
    $newTerm = $client->request('GET', 'applications', ['q' => 'релокац']);
    T::same(array_column($newTerm->body['items'], 'company'), ['Бета Софт'], 'После обновления новый текст найден по префиксу');
    $newTermSnippets = (array) $newTerm->body['search']['snippets'];
    T::true(isset($newTermSnippets[$notesMatch['id']]), 'Сниппет обновлённой заметки возвращается');

    $deleted = $client->request('DELETE', 'applications/' . $longNotes['id']);
    T::status($deleted, 204, 'Удаление отклика');
    T::same($client->request('GET', 'applications', ['q' => 'четверг'])->body['total'], 0, 'После удаления запись исчезает из FTS-индекса');

    $other = client();
    $other->register('other@example.com');
    $foreign = $other->request('GET', 'applications', ['q' => 'релокац']);
    T::same($foreign->body['total'], 0, 'FTS-поиск не показывает чужие отклики');
    T::same($foreign->body['search']['terms'], ['релокац'], 'Метаданные поиска возвращаются и при пустом результате');

    $imported = $client->request('POST', 'import', [], ['applications' => [[
        'company' => 'Импортная Компания',
        'position' => 'Frontend-разработчик',
        'status' => 'found',
        'notes' => 'Импортированная заметка про доступность',
    ]]]);
    T::status($imported, 201, 'Импорт отклика');
    T::same(array_column($client->request('GET', 'applications', ['q' => 'доступность'])->body['items'], 'company'), ['Импортная Компания'], 'Импортированные записи попадают в FTS-индекс');
});

test('миграция схемы v1 → v2: FTS-таблица, триггеры и переиндексация существующих откликов', static function (): void {
    $pdo = new PDO('sqlite::memory:');
    $pdo->exec(<<<'SQL'
        CREATE TABLE users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            name TEXT NOT NULL DEFAULT '',
            is_demo INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE TABLE applications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            company TEXT NOT NULL,
            position TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'found',
            source TEXT NOT NULL DEFAULT '',
            vacancy_url TEXT NOT NULL DEFAULT '',
            salary_min INTEGER,
            salary_max INTEGER,
            currency TEXT NOT NULL DEFAULT 'RUB',
            stack TEXT NOT NULL DEFAULT '[]',
            location TEXT NOT NULL DEFAULT '',
            contacts TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            applied_at TEXT,
            next_action_at TEXT,
            next_action_note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE status_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
            from_status TEXT,
            to_status TEXT NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            changed_at TEXT NOT NULL
        );
        CREATE TABLE rate_limits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            action TEXT NOT NULL,
            rate_key TEXT NOT NULL,
            attempted_at TEXT NOT NULL
        );
        INSERT INTO users (id, email, password_hash, name, is_demo, created_at)
        VALUES (1, 'legacy@example.com', 'hash', 'Старый пользователь', 0, '2026-01-01T00:00:00+00:00');
        INSERT INTO applications (user_id, company, position, notes, created_at, updated_at)
        VALUES (1, 'Старая Компания', 'Frontend-разработчик', 'Старая заметка про миграцию и собеседование', '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00');
        PRAGMA user_version = 1;
        SQL);

    T::same((int) $pdo->query('PRAGMA user_version')->fetchColumn(), 1, 'Исходная схема v1');
    Database::migrate($pdo);
    T::same((int) $pdo->query('PRAGMA user_version')->fetchColumn(), Database::SCHEMA_VERSION, 'После миграции версия схемы v2');
    T::same(Database::SCHEMA_VERSION, 2, 'Версия схемы с FTS5');

    $triggers = $pdo->query("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'applications_fts_%' ORDER BY name")->fetchAll(PDO::FETCH_COLUMN);
    T::same($triggers, ['applications_fts_ad', 'applications_fts_ai', 'applications_fts_au'], 'Триггеры синхронизации FTS созданы');

    $repository = new ApplicationRepository($pdo);
    $found = $repository->list(1, ['q' => 'миграц']);
    T::same($found['total'], 1, 'Существующий отклик переиндексирован при миграции');
    T::same($found['items'][0]['company'], 'Старая Компания', 'Переиндексированная запись находится');
    $foundSnippets = (array) $found['search']['snippets'];
    T::true(isset($foundSnippets[1]) && str_contains((string) $foundSnippets[1], 'миграцию'), 'После миграции возвращается сниппет заметки');

    $pdo->exec("UPDATE applications SET notes = 'Новая заметка про оффер' WHERE id = 1");
    T::same($repository->list(1, ['q' => 'миграц'])['total'], 0, 'Триггер обновления чистит старый текст после миграции');
    T::same($repository->list(1, ['q' => 'оффер'])['total'], 1, 'Триггер обновления индексирует новый текст после миграции');
    $pdo->exec('DELETE FROM applications WHERE id = 1');
    T::same($repository->list(1, ['q' => 'оффер'])['total'], 0, 'Триггер удаления чистит индекс после миграции');
    $pdo->exec("INSERT INTO applications_fts(applications_fts) VALUES('integrity-check')");
    T::ok();
});

// ---------------------------------------------------------------------------
// Демо, дашборд, экспорт и импорт
// ---------------------------------------------------------------------------

test('демо: вход, данные и сброс', static function (): void {
    $client = demoClient();
    $me = $client->request('GET', 'auth/me');
    T::same($me->body['user']['isDemo'], true, 'Демо-пользователь помечен');
    T::same($me->body['user']['email'], Validator::DEMO_EMAIL, 'Email демо-аккаунта');

    $list = $client->request('GET', 'applications', ['perPage' => 200]);
    T::same($list->body['total'], 18, 'В демо 18 откликов');

    $created = $client->createApplication(['company' => 'Пользовательский отклик']);
    T::same($client->request('GET', 'applications', ['perPage' => 200])->body['total'], 19, 'Демо можно дополнять');

    // Вход без сброса сохраняет изменения (например, во второй вкладке).
    $second = new TestClient($client->app);
    T::status($second->request('POST', 'auth/demo', [], ['reset' => false]), 200, 'Повторный вход в демо без сброса');
    T::status($second->request('GET', 'applications/' . $created['id']), 200, 'Созданный отклик на месте');

    $reset = $client->request('POST', 'demo/reset', [], []);
    T::status($reset, 200, 'Сброс демо');
    T::same($client->request('GET', 'applications', ['perPage' => 200])->body['total'], 18, 'После сброса снова 18 откликов');
    T::same($client->request('GET', 'applications/' . $created['id'])->status, 404, 'Лишний отклик удалён');

    $defaultLogin = client();
    T::status($defaultLogin->request('POST', 'auth/demo', [], []), 200, 'Вход в демо по умолчанию');
    T::same($defaultLogin->request('GET', 'applications', ['perPage' => 200])->body['total'], 18, 'Вход в демо пересоздаёт данные');
});

test('обычный пользователь не может сбросить демо', static function (): void {
    $client = client();
    $client->register();
    T::error($client->request('POST', 'demo/reset'), 403, 'FORBIDDEN', 'Сброс демо для обычного пользователя');
});

test('дашборд: воронка, конверсия, время ответа, активность, источники, внимание', static function (): void {
    $client = demoClient();
    $response = $client->request('GET', 'dashboard');
    T::status($response, 200, 'Дашборд');
    $dashboard = $response->body;

    T::same($dashboard['totals']['total'], 18, 'Всего откликов');
    T::same($dashboard['totals']['active'], 9, 'Активных откликов');
    T::same($dashboard['totals']['offers'], 1, 'Офферов');
    T::same($dashboard['totals']['rejected'], 6, 'Отказов');
    T::same($dashboard['totals']['withdrawn'], 2, 'Отозванных');

    $funnel = array_column($dashboard['funnel'], 'count', 'stage');
    T::same($funnel, ['found' => 18, 'applied' => 17, 'test' => 10, 'screening' => 8, 'interview' => 5, 'offer' => 1], 'Воронка кумулятивная и монотонная');
    T::same(array_keys($dashboard['byStatus']), Validator::STATUSES, 'Счётчики по всем статусам');
    T::same($dashboard['byStatus']['found'], 1, 'В статусе found один отклик');

    T::same($dashboard['conversion']['responseRate'], 70.6, 'Конверсия в ответ');
    T::same($dashboard['conversion']['interviewRate'], 29.4, 'Конверсия в интервью');
    T::same($dashboard['conversion']['offerRate'], 5.9, 'Конверсия в оффер');
    T::same($dashboard['responseTime']['sampleSize'], 12, 'Выборка времени ответа');
    T::same($dashboard['responseTime']['averageDays'], 5.2, 'Среднее время до ответа');

    T::same(count($dashboard['weekly']), 8, 'Восемь недель активности');
    T::same(array_sum(array_column($dashboard['weekly'], 'count')), 18, 'Все отклики попали в окно активности');
    T::same($dashboard['weekly'][7]['weekStart'], gmdate('Y-m-d', strtotime('monday this week', strtotime(gmdate('Y-m-d')))), 'Последняя неделя начинается с понедельника');
    T::true($dashboard['weekly'][0]['weekStart'] < $dashboard['weekly'][7]['weekStart'], 'Недели идут по возрастанию');

    $sources = array_column($dashboard['sources'], 'source');
    T::true(in_array('hh.ru', $sources, true), 'Источник hh.ru в статистике');
    $hh = array_values(array_filter($dashboard['sources'], static fn (array $row): bool => $row['source'] === 'hh.ru'))[0];
    T::true($hh['total'] >= 5 && $hh['responded'] > 0, 'По источнику считается ответы');

    $attention = $dashboard['attention'];
    T::true(count($attention) >= 3, 'Есть отклики, требующие внимания');
    $dates = array_column($attention, 'nextActionAt');
    $sorted = $dates;
    sort($sorted);
    T::same($dates, $sorted, 'Напоминания отсортированы по дате');
    $days = array_column($attention, 'daysUntil');
    T::same(min($days), -1, 'Есть просроченное напоминание');
    T::true(max($days) <= 3, 'В список внимания не попадают напоминания дальше 3 дней');
    $statuses = array_unique(array_column($attention, 'status'));
    T::true(array_intersect($statuses, ['offer', 'rejected', 'withdrawn']) === [], 'Закрытые отклики не требуют внимания');

    T::same(count($dashboard['recent']), 5, 'Последние 5 откликов');
    T::true(!isset($dashboard['recent'][0]['history']), 'В списке recent нет истории');
});

test('дашборд пустого аккаунта', static function (): void {
    $client = client();
    $client->register();
    $dashboard = $client->request('GET', 'dashboard')->body;
    T::same($dashboard['totals']['total'], 0, 'Нет откликов');
    T::same($dashboard['conversion']['responseRate'], 0.0, 'Нулевая конверсия');
    T::same($dashboard['responseTime']['averageDays'], null, 'Нет данных о времени ответа');
    T::same($dashboard['attention'], [], 'Нет напоминаний');
    T::same(count($dashboard['weekly']), 8, 'Недели всё равно возвращаются');
});

test('экспорт JSON и CSV', static function (): void {
    $client = demoClient();
    $json = $client->request('GET', 'export', ['format' => 'json']);
    T::status($json, 200, 'Экспорт JSON');
    T::same($json->body['version'], 1, 'Версия экспорта');
    T::same(count($json->body['applications']), 18, '18 откликов в экспорте');
    T::true(str_contains((string) $json->headers['Content-Disposition'], 'attachment; filename="otkliki-'), 'JSON скачивается файлом');
    T::true(!isset($json->body['applications'][0]['id']), 'id не входит в экспорт');
    T::true(isset($json->body['applications'][0]['history'][0]['toStatus']), 'История статусов входит в JSON-экспорт');
    T::true(!isset($json->body['applications'][0]['history'][0]['id']), 'id событий истории не экспортируются');

    $csv = $client->request('GET', 'export', ['format' => 'csv']);
    T::status($csv, 200, 'Экспорт CSV');
    T::same(substr((string) $csv->body, 0, 3), "\xEF\xBB\xBF", 'CSV начинается с BOM');
    T::true(str_contains((string) $csv->headers['Content-Type'], 'text/csv'), 'Content-Type CSV');
    $lines = explode("\r\n", trim((string) $csv->body));
    T::same(count($lines), 19, 'Строка заголовков + 18 откликов');
    T::true(str_starts_with($lines[0], "\xEF\xBB\xBFКомпания;Должность;Статус;"), 'Заголовки CSV');
    T::true(str_contains($lines[1], 'Альфа Код;Frontend-разработчик (React);Оффер;'), 'Первая строка CSV');

    $bad = $client->request('GET', 'export', ['format' => 'xml']);
    T::error($bad, 422, 'VALIDATION_ERROR', 'Неизвестный формат экспорта', ['format']);
});

test('CSV: экранирование и защита от формул', static function (): void {
    $client = client();
    $client->register();
    $client->createApplication([
        'company' => '=SUM(A1:A2)',
        'position' => 'Разработчик; "React"',
        'notes' => "первая строка\nвторая строка",
        'contacts' => '+7 900 000-00-00',
    ]);
    $csv = $client->request('GET', 'export', ['format' => 'csv'])->body;
    T::true(str_contains((string) $csv, "'=SUM(A1:A2)"), 'Формула в компании обезврежена');
    T::true(str_contains((string) $csv, '"Разработчик; ""React"""'), 'Точка с запятой и кавычки экранированы');
    T::true(str_contains((string) $csv, "\"первая строка\nвторая строка\""), 'Перенос строки внутри кавычек');
    T::true(str_contains((string) $csv, "'+7 900 000-00-00"), 'Телефон не превращается в формулу');
});

test('импорт JSON: успех, ошибки и round-trip', static function (): void {
    $demo = demoClient();
    $exported = $demo->request('GET', 'export', ['format' => 'json'])->body;

    $client = client();
    $client->register('import@example.com');
    $imported = $client->request('POST', 'import', [], $exported);
    T::status($imported, 201, 'Импорт экспорта демо');
    T::same($imported->body['imported'], 18, 'Импортировано 18');
    T::same($client->request('GET', 'applications', ['perPage' => 200])->body['total'], 18, 'Все отклики на месте');
    $dashboard = $client->request('GET', 'dashboard')->body;
    T::same(array_column($dashboard['funnel'], 'count', 'stage'), ['found' => 18, 'applied' => 17, 'test' => 10, 'screening' => 8, 'interview' => 5, 'offer' => 1], 'Воронка восстановлена');
    T::same(count($dashboard['attention']), 8, 'Напоминания восстановлены вместе с датами');
    T::same($dashboard['attention'][0]['daysUntil'], -1, 'Просроченное напоминание восстановлено');
    T::same($dashboard['responseTime']['averageDays'], 5.2, 'Время ответа восстановлено из истории');
    $applied = $client->request('GET', 'applications', ['q' => 'Гиперборея'])->body['items'][0];
    T::same($applied['status'], 'applied', 'Статус сохранён');
    T::same($applied['nextActionAt'] !== null, true, 'Дата напоминания сохранена');
    $appliedDetails = $client->request('GET', 'applications/' . $applied['id'])->body['application'];
    T::same(count($appliedDetails['history']), 2, 'История статусов восстановлена');

    // Импорт без истории создаёт одно начальное событие.
    $raw = $client->request('POST', 'import', [], ['applications' => [
        ['company' => 'Без истории', 'position' => 'Frontend-разработчик', 'status' => 'test'],
    ]]);
    T::status($raw, 201, 'Импорт без истории');
    $rawApp = $client->request('GET', 'applications', ['q' => 'Без истории'])->body['items'][0];
    $rawDetails = $client->request('GET', 'applications/' . $rawApp['id'])->body['application'];
    T::same(count($rawDetails['history']), 1, 'Одно событие истории');
    T::same($rawDetails['history'][0]['toStatus'], 'test', 'Начальный статус — из импорта');
    T::same($rawDetails['appliedAt'], gmdate('Y-m-d'), 'Дата отклика проставлена для статуса test');

    // Некорректная история отклоняется.
    $badHistory = $client->request('POST', 'import', [], ['applications' => [[
        'company' => 'Плохая история',
        'position' => 'Разработчик',
        'status' => 'applied',
        'history' => [
            ['fromStatus' => null, 'toStatus' => 'found', 'changedAt' => '2026-12-02T10:00:00+00:00'],
            ['fromStatus' => 'found', 'toStatus' => 'rejected', 'changedAt' => '2026-12-01T10:00:00+00:00'],
        ],
    ]]]);
    T::error($badHistory, 422, 'VALIDATION_ERROR', 'История с ошибками отклоняется', ['applications.0.history']);

    $before = $client->request('GET', 'applications')->body['total'];
    $invalid = $client->request('POST', 'import', [], ['applications' => [
        ['company' => 'Ок', 'position' => 'Разработчик'],
        ['company' => '', 'position' => 'Разработчик', 'status' => 'hired'],
    ]]);
    T::error($invalid, 422, 'VALIDATION_ERROR', 'Ошибка в одной строке отменяет импорт', ['applications.1.company', 'applications.1.status']);
    T::same($client->request('GET', 'applications')->body['total'], $before, 'Частичного импорта нет');

    T::error($client->request('POST', 'import', [], ['applications' => []]), 422, 'VALIDATION_ERROR', 'Пустой импорт', ['applications']);
    T::error($client->request('POST', 'import', [], []), 422, 'VALIDATION_ERROR', 'Нет массива applications', ['applications']);
    $tooMany = array_fill(0, Validator::MAX_IMPORT_ITEMS + 1, ['company' => 'К', 'position' => 'П']);
    T::error($client->request('POST', 'import', [], ['applications' => $tooMany]), 422, 'VALIDATION_ERROR', 'Лимит импорта', ['applications']);
});

// ---------------------------------------------------------------------------
// Автозаполнение по ссылке (vacancy/preview)
// ---------------------------------------------------------------------------

/**
 * @param callable(string): array<string, mixed> $fetcher
 */
function previewClient(callable $fetcher): TestClient
{
    static $counter = 100;
    $counter++;
    $path = sys_get_temp_dir() . '/otkliki-test-' . getmypid() . '-pv' . $counter . '-' . bin2hex(random_bytes(4)) . '.sqlite';
    $GLOBALS['__dbs'][] = $path;
    $client = new TestClient(new App($path, [
        'secureCookies' => false,
        'ip' => '10.2.0.' . $counter,
        'vacancyFetcher' => $fetcher,
    ]));
    $registered = $client->register('preview' . $counter . '@example.com');
    T::status($registered, 201, 'Регистрация для теста автозаполнения');

    return $client;
}

test('автозаполнение по ссылке: только для авторизованных и с корректной ссылкой', static function (): void {
    $calls = 0;
    $fetcher = static function (string $url) use (&$calls): array {
        $calls++;

        return ['status' => 200, 'body' => '', 'effectiveUrl' => $url];
    };

    $guestPath = sys_get_temp_dir() . '/otkliki-test-' . getmypid() . '-guest-' . bin2hex(random_bytes(4)) . '.sqlite';
    $GLOBALS['__dbs'][] = $guestPath;
    $guest = new TestClient(new App($guestPath, [
        'secureCookies' => false,
        'ip' => '10.2.1.1',
        'vacancyFetcher' => $fetcher,
    ]));
    T::error($guest->request('POST', 'vacancy/preview', [], ['url' => 'https://hh.ru/vacancy/1']), 401, 'UNAUTHORIZED', 'Без входа автозаполнение недоступно');

    $client = previewClient($fetcher);
    T::error($client->request('POST', 'vacancy/preview', [], []), 422, 'VALIDATION_ERROR', 'Пустая ссылка', ['url']);
    T::error($client->request('POST', 'vacancy/preview', [], ['url' => '   ']), 422, 'VALIDATION_ERROR', 'Ссылка из пробелов', ['url']);
    T::error($client->request('POST', 'vacancy/preview', [], ['url' => 'hh.ru/vacancy/1']), 422, 'VALIDATION_ERROR', 'Ссылка без протокола', ['url']);
    T::error($client->request('POST', 'vacancy/preview', [], ['url' => 'ftp://hh.ru/vacancy/1']), 422, 'VALIDATION_ERROR', 'Неподдерживаемый протокол', ['url']);
    T::error($client->request('POST', 'vacancy/preview', [], ['url' => 'https://hh.ru/' . str_repeat('a', 500)]), 422, 'VALIDATION_ERROR', 'Слишком длинная ссылка', ['url']);
    $unsupported = $client->request('POST', 'vacancy/preview', [], ['url' => 'https://example.com/vacancy/1']);
    T::error($unsupported, 422, 'VACANCY_UNSUPPORTED', 'Неизвестная площадка');
    $unknownPath = $client->request('POST', 'vacancy/preview', [], ['url' => 'https://hh.ru/employer/123']);
    T::error($unknownPath, 422, 'VACANCY_UNSUPPORTED', 'Ссылка hh.ru не на вакансию');
    T::same($calls, 0, 'Для невалидных и неподдерживаемых ссылок сеть не вызывается');

    $wrongMethod = $client->request('GET', 'vacancy/preview');
    T::error($wrongMethod, 405, 'METHOD_NOT_ALLOWED', 'GET не поддерживается');
    T::same($wrongMethod->headers['Allow'] ?? null, 'POST', 'Allow для vacancy/preview');
});

test('автозаполнение по ссылке: hh.ru разбирает JobPosting, зарплату и стек', static function (): void {
    $requestedUrl = '';
    $fetcher = static function (string $url) use (&$requestedUrl): array {
        $requestedUrl = $url;

        return [
            'status' => 200,
            'body' => (string) file_get_contents(__DIR__ . '/fixtures/hh-jobposting.html'),
            'effectiveUrl' => 'https://hh.ru/vacancy/140591018?query=frontend',
        ];
    };
    $client = previewClient($fetcher);
    $response = $client->request('POST', 'vacancy/preview', [], ['url' => 'https://m.hh.ru/vacancy/140591018?query=frontend']);
    T::status($response, 200, 'Автозаполнение hh.ru');
    T::same($requestedUrl, 'https://hh.ru/vacancy/140591018', 'Запрос уходит на канонический адрес, собранный из id');
    $preview = $response->body['preview'] ?? [];
    T::same($preview['url'] ?? null, 'https://m.hh.ru/vacancy/140591018?query=frontend', 'Возвращается исходная ссылка');
    T::same($preview['source'] ?? null, 'hh.ru', 'Источник hh.ru');
    T::same($preview['company'] ?? null, 'ООО «Вектор»', 'Компания из hiringOrganization');
    T::same($preview['position'] ?? null, 'Frontend-разработчик (React)', 'Должность из title');
    T::same($preview['salaryMin'] ?? null, 180000, 'Зарплата от');
    T::same($preview['salaryMax'] ?? null, 250000, 'Зарплата до');
    T::same($preview['currency'] ?? null, 'RUB', 'Валюта');
    T::same($preview['location'] ?? null, 'Москва', 'Локация');
    T::same($preview['stack'] ?? null, ['React', 'TypeScript', 'Redux Toolkit'], 'Стек из навыков hh.ru без дублей');
    T::true(str_contains((string) ($response->headers['Cache-Control'] ?? ''), 'no-store'), 'Ответ не кэшируется');
});

test('автозаполнение по ссылке: Хабр Карьера, удалёнка и отсутствие зарплаты', static function (): void {
    $requestedUrl = '';
    $fetcher = static function (string $url) use (&$requestedUrl): array {
        $requestedUrl = $url;

        return [
            'status' => 200,
            'body' => (string) file_get_contents(__DIR__ . '/fixtures/habr-jobposting.html'),
            'effectiveUrl' => $url,
        ];
    };
    $client = previewClient($fetcher);
    $response = $client->request('POST', 'vacancy/preview', [], ['url' => 'https://career.habr.com/vacancies/1000170563?type=all']);
    T::status($response, 200, 'Автозаполнение Хабр Карьеры');
    T::same($requestedUrl, 'https://career.habr.com/vacancies/1000170563', 'Канонический адрес Хабр Карьеры');
    $preview = $response->body['preview'] ?? [];
    T::same($preview['source'] ?? null, 'Хабр Карьера', 'Источник Хабр Карьера');
    T::same($preview['company'] ?? null, 'Студия «Пиксель»', 'Компания');
    T::same($preview['position'] ?? null, 'Ведущий фронтенд-разработчик', 'Должность');
    T::same($preview['salaryMin'] ?? null, null, 'Зарплата от отсутствует');
    T::same($preview['salaryMax'] ?? null, null, 'Зарплата до отсутствует');
    T::same($preview['currency'] ?? null, 'RUB', 'Валюта по умолчанию');
    T::same($preview['location'] ?? null, 'Санкт-Петербург, можно удалённо', 'Локация с пометкой удалёнки');
    T::same($preview['stack'] ?? null, ['Vue.js', 'Nuxt.js', 'Node.js'], 'Стек из строки «Навыки»');
});

test('автозаполнение по ссылке: ошибки сети, редиректа и разметки', static function (): void {
    $mode = 'not-found';
    $fetcher = static function (string $url) use (&$mode): array {
        if ($mode === 'exception') {
            throw new RuntimeException('network is down');
        }
        if ($mode === 'redirect') {
            return ['status' => 200, 'body' => 'ok', 'effectiveUrl' => 'https://evil.example/vacancy'];
        }
        if ($mode === 'no-markup') {
            return ['status' => 200, 'body' => '<html><body>Вакансия закрыта</body></html>', 'effectiveUrl' => $url];
        }
        if ($mode === 'no-posting') {
            return [
                'status' => 200,
                'body' => '<script type="application/ld+json">{"@type":"WebSite","name":"hh.ru"}</script>',
                'effectiveUrl' => $url,
            ];
        }
        if ($mode === 'ok') {
            return ['status' => 200, 'body' => (string) file_get_contents(__DIR__ . '/fixtures/hh-jobposting.html'), 'effectiveUrl' => $url];
        }

        return ['status' => 404, 'body' => 'Not Found', 'effectiveUrl' => $url];
    };
    $client = previewClient($fetcher);
    $url = ['url' => 'https://hh.ru/vacancy/140591018'];

    T::error($client->request('POST', 'vacancy/preview', [], $url), 502, 'VACANCY_UNREACHABLE', 'Страница не найдена (404)');
    $mode = 'exception';
    T::error($client->request('POST', 'vacancy/preview', [], $url), 502, 'VACANCY_UNREACHABLE', 'Сетевая ошибка');
    $mode = 'redirect';
    T::error($client->request('POST', 'vacancy/preview', [], $url), 502, 'VACANCY_UNREACHABLE', 'Редирект на чужой домен');
    $mode = 'no-markup';
    T::error($client->request('POST', 'vacancy/preview', [], $url), 422, 'VACANCY_NOT_PARSED', 'Нет микроразметки');
    $mode = 'no-posting';
    T::error($client->request('POST', 'vacancy/preview', [], $url), 422, 'VACANCY_NOT_PARSED', 'Нет JobPosting');
    $mode = 'ok';
    T::status($client->request('POST', 'vacancy/preview', [], $url), 200, 'После ошибок сервис снова отвечает');
});

test('автозаполнение по ссылке: ограничение частоты запросов', static function (): void {
    $fetcher = static function (string $url): array {
        return ['status' => 200, 'body' => (string) file_get_contents(__DIR__ . '/fixtures/hh-jobposting.html'), 'effectiveUrl' => $url];
    };
    $client = previewClient($fetcher);
    for ($index = 0; $index < 30; $index++) {
        $response = $client->request('POST', 'vacancy/preview', [], ['url' => 'https://hh.ru/vacancy/140591018']);
        if ($response->status !== 200) {
            T::fail('Запрос №' . ($index + 1) . ' должен проходить до лимита');
            break;
        }
    }
    T::ok();
    $limited = $client->request('POST', 'vacancy/preview', [], ['url' => 'https://hh.ru/vacancy/140591018']);
    T::error($limited, 429, 'RATE_LIMITED', '31-й запрос за 10 минут упирается в лимит');
});

// ---------------------------------------------------------------------------
// Поиск вакансий hh.ru
// ---------------------------------------------------------------------------

/**
 * @param (callable(string, string, list<string>, string|null): array<string, mixed>)|null $transport
 */
function hhTestClient(HhVacancies $hh): TestClient
{
    static $counter = 0;
    $counter++;
    $path = sys_get_temp_dir() . '/otkliki-test-' . getmypid() . '-hh' . $counter . '-' . bin2hex(random_bytes(4)) . '.sqlite';
    $GLOBALS['__dbs'][] = $path;
    $client = new TestClient(new App($path, [
        'secureCookies' => false,
        'ip' => '10.3.0.' . $counter,
        'hhVacancies' => $hh,
    ]));
    $registered = $client->register('hh' . $counter . '@example.com');
    T::status($registered, 201, 'Регистрация для теста hh.ru');

    return $client;
}

/**
 * @return array<string, mixed>
 */
function hhTestFixture(): array
{
    $decoded = json_decode((string) file_get_contents(__DIR__ . '/fixtures/hh-vacancies.json'), true, 512, JSON_THROW_ON_ERROR);

    return is_array($decoded) ? $decoded : [];
}

test('hh.ru: поиск только для авторизованных и при настроенной интеграции', static function (): void {
    $calls = 0;
    $transport = static function () use (&$calls): array {
        $calls++;

        return ['status' => 500, 'body' => ''];
    };
    $unconfigured = new HhVacancies([], $transport);

    $guestPath = sys_get_temp_dir() . '/otkliki-test-' . getmypid() . '-hh-guest-' . bin2hex(random_bytes(4)) . '.sqlite';
    $GLOBALS['__dbs'][] = $guestPath;
    $guest = new TestClient(new App($guestPath, [
        'secureCookies' => false,
        'ip' => '10.4.0.1',
        'hhVacancies' => $unconfigured,
    ]));
    T::error($guest->request('GET', 'hh/vacancies', ['text' => 'React']), 401, 'UNAUTHORIZED', 'Гость не может искать вакансии hh.ru');

    $client = hhTestClient($unconfigured);
    $response = $client->request('GET', 'hh/vacancies', ['text' => 'React']);
    T::error($response, 503, 'HH_NOT_CONFIGURED', 'Без ключей поиск честно сообщает о настройке');
    T::same($calls, 0, 'Без настройки внешний запрос не выполняется');
});

test('hh.ru: валидация параметров поиска до обращения к API', static function (): void {
    $calls = 0;
    $transport = static function () use (&$calls): array {
        $calls++;

        return ['status' => 200, 'body' => '{}'];
    };
    $client = hhTestClient(new HhVacancies([
        'accessToken' => 'test-token',
        'baseUrl' => 'https://api.hh.test',
        'tokenCachePath' => sys_get_temp_dir() . '/otkliki-test-hh-unused-' . getmypid() . '.json',
    ], $transport));

    $cases = [
        [[], ['text']],
        [['text' => 'a'], ['text']],
        [['text' => '   a   '], ['text']],
        [['text' => str_repeat('я', 101)], ['text']],
        [['text' => ['React']], ['text']],
        [['text' => 'React', 'area' => 'Москва'], ['area']],
        [['text' => 'React', 'area' => '1234567'], ['area']],
        [['text' => 'React', 'salary' => '0'], ['salary']],
        [['text' => 'React', 'salary' => '10000001'], ['salary']],
        [['text' => 'React', 'salary' => '150000.5'], ['salary']],
        [['text' => 'React', 'onlyWithSalary' => 'maybe'], ['onlyWithSalary']],
        [['text' => 'React', 'experience' => 'senior'], ['experience']],
        [['text' => 'React', 'page' => '0'], ['page']],
        [['text' => 'React', 'page' => '101'], ['page']],
        [['text' => 'React', 'page' => 'abc'], ['page']],
        [
            ['text' => 'x', 'area' => 'Москва', 'salary' => '-1', 'onlyWithSalary' => 'нет', 'experience' => 'all', 'page' => '101'],
            ['area', 'experience', 'onlyWithSalary', 'page', 'salary', 'text'],
        ],
    ];
    foreach ($cases as $index => [$query, $keys]) {
        $response = $client->request('GET', 'hh/vacancies', $query);
        T::error($response, 422, 'VALIDATION_ERROR', 'Некорректные параметры поиска hh.ru #' . ($index + 1), $keys);
    }
    T::same($calls, 0, 'При ошибках валидации hh.ru не вызывается');
});

test('hh.ru: токен приложения, кэш, параметры запроса и нормализация ответа', static function (): void {
    $fixture = hhTestFixture();
    $cachePath = sys_get_temp_dir() . '/otkliki-test-hh-token-' . getmypid() . '-' . bin2hex(random_bytes(4)) . '.json';
    $calls = [];
    $transport = static function (string $method, string $url, array $headers, ?string $body) use (&$calls, &$fixture): array {
        $calls[] = ['method' => $method, 'url' => $url, 'headers' => $headers, 'body' => $body];
        if (str_ends_with($url, '/token')) {
            return [
                'status' => 200,
                'body' => json_encode(['access_token' => 'token-1', 'expires_in' => 3600], JSON_THROW_ON_ERROR),
            ];
        }

        return ['status' => 200, 'body' => json_encode($fixture, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)];
    };

    try {
        $hh = new HhVacancies([
            'clientId' => 'client-1',
            'clientSecret' => 'secret-1',
            'baseUrl' => 'https://api.hh.test/',
            'userAgent' => 'OtklikiTest/1.0 (dev@example.com)',
            'tokenCachePath' => $cachePath,
        ], $transport);
        $client = hhTestClient($hh);
        $tracked = $client->createApplication([
            'company' => 'Северный Ветер',
            'position' => 'Senior Frontend Engineer',
            'source' => 'hh.ru',
            'vacancyUrl' => 'https://hh.ru/vacancy/130002',
        ]);

        $query = [
            'text' => '  React   разработчик ',
            'area' => '1',
            'salary' => '150000',
            'onlyWithSalary' => 'true',
            'experience' => 'between1And3',
            'page' => '2',
        ];
        $response = $client->request('GET', 'hh/vacancies', $query);
        T::status($response, 200, 'Поиск hh.ru');
        T::same(count($calls), 2, 'Первый запрос: токен + поиск');

        $tokenCall = $calls[0] ?? [];
        T::same($tokenCall['method'] ?? null, 'POST', 'Токен запрашивается методом POST');
        T::same($tokenCall['url'] ?? null, 'https://api.hh.test/token', 'Адрес получения токена');
        T::true(in_array('Content-Type: application/x-www-form-urlencoded', $tokenCall['headers'] ?? [], true), 'Токен: Content-Type формы');
        T::true(in_array('HH-User-Agent: OtklikiTest/1.0 (dev@example.com)', $tokenCall['headers'] ?? [], true), 'Токен: HH-User-Agent');
        parse_str((string) ($tokenCall['body'] ?? ''), $tokenBody);
        T::same($tokenBody, [
            'grant_type' => 'client_credentials',
            'client_id' => 'client-1',
            'client_secret' => 'secret-1',
        ], 'Тело запроса токена');
        T::true(is_file($cachePath), 'Токен закэширован в файл');

        $searchCall = $calls[1] ?? [];
        T::same($searchCall['method'] ?? null, 'GET', 'Поиск вакансий методом GET');
        $parts = parse_url((string) ($searchCall['url'] ?? ''));
        T::same(
            ($parts['scheme'] ?? '') . '://' . ($parts['host'] ?? '') . ($parts['path'] ?? ''),
            'https://api.hh.test/vacancies',
            'Адрес поиска вакансий'
        );
        parse_str((string) ($parts['query'] ?? ''), $searchQuery);
        T::same($searchQuery, [
            'text' => 'React разработчик',
            'per_page' => '20',
            'page' => '1',
            'area' => '1',
            'salary' => '150000',
            'only_with_salary' => 'true',
            'experience' => 'between1And3',
        ], 'Параметры поиска нормализованы (страница UI 2 → страница API 1)');
        T::true(in_array('Authorization: Bearer token-1', $searchCall['headers'] ?? [], true), 'Поиск: Bearer-токен');
        T::true(in_array('HH-User-Agent: OtklikiTest/1.0 (dev@example.com)', $searchCall['headers'] ?? [], true), 'Поиск: HH-User-Agent');

        $body = is_array($response->body) ? $response->body : [];
        T::same($body['found'] ?? null, 23, 'Количество найденных вакансий');
        T::same($body['page'] ?? null, 2, 'Номер страницы из запроса');
        T::same($body['perPage'] ?? null, 20, 'Размер страницы');
        T::same($body['pages'] ?? null, 2, 'Всего страниц');
        $items = is_array($body['items'] ?? null) ? $body['items'] : [];
        T::same(count($items), 3, 'Количество вакансий на странице');

        $first = is_array($items[0] ?? null) ? $items[0] : [];
        T::same($first['id'] ?? null, '130001', 'id вакансии');
        T::same($first['name'] ?? null, 'Frontend-разработчик (React)', 'Название вакансии');
        T::same($first['company'] ?? null, 'Вектор Технологии', 'Компания');
        T::same($first['url'] ?? null, 'https://hh.ru/vacancy/130001', 'Ссылка на вакансию');
        T::same($first['area'] ?? null, 'Москва', 'Регион');
        T::same($first['salaryFrom'] ?? null, 150000, 'Зарплата от');
        T::same($first['salaryTo'] ?? null, 220000, 'Зарплата до');
        T::same($first['currency'] ?? null, 'RUB', 'Валюта RUR → RUB');
        T::same($first['gross'] ?? null, true, 'Признак gross');
        T::same($first['experience'] ?? null, 'От 1 до 3 лет', 'Опыт');
        T::same($first['employment'] ?? null, 'Полная занятость', 'Занятость');
        T::same($first['workFormat'] ?? null, 'Удалённо', 'Формат работы');
        T::same($first['publishedAt'] ?? null, '2026-12-23T10:00:00+0300', 'Дата публикации');
        T::same($first['snippetRequirement'] ?? null, 'React, TypeScript и опыт с REST API', 'Требования очищены от HTML');
        T::same($first['snippetResponsibility'] ?? null, 'Разработка интерфейсов личного кабинета', 'Обязанности');
        T::true(array_key_exists('trackedApplicationId', $first) && $first['trackedApplicationId'] === null, 'Несохранённая вакансия без id отклика');

        $second = is_array($items[1] ?? null) ? $items[1] : [];
        T::same($second['id'] ?? null, '130002', 'id второй вакансии');
        T::same($second['workFormat'] ?? null, 'Гибрид', 'Формат работы второй вакансии');
        T::same($second['trackedApplicationId'] ?? 'missing', $tracked['id'] ?? null, 'Сохранённая вакансия помечена id отклика');

        $third = is_array($items[2] ?? null) ? $items[2] : [];
        T::true(array_key_exists('salaryFrom', $third) && $third['salaryFrom'] === null, 'Без зарплаты: salaryFrom null');
        T::true(array_key_exists('salaryTo', $third) && $third['salaryTo'] === null, 'Без зарплаты: salaryTo null');
        T::true(array_key_exists('currency', $third) && $third['currency'] === null, 'Без зарплаты: валюта null');
        T::true(array_key_exists('gross', $third) && $third['gross'] === null, 'Без зарплаты: gross null');
        T::same($third['experience'] ?? null, 'Нет опыта', 'Опыт без стажа');
        T::same($third['workFormat'] ?? null, 'Офис', 'Офисный формат');

        $calls = [];
        $secondResponse = $client->request('GET', 'hh/vacancies', $query);
        T::status($secondResponse, 200, 'Повторный поиск hh.ru');
        T::same(count($calls), 1, 'Повторный запрос использует кэш токена');
        T::same($calls[0]['method'] ?? null, 'GET', 'Повторный запрос — только поиск');
        T::true(in_array('Authorization: Bearer token-1', $calls[0]['headers'] ?? [], true), 'Кэшированный токен в заголовке');
    } finally {
        @unlink($cachePath);
    }
});

test('hh.ru: ошибки API, токена и сети преобразуются в понятные коды', static function (): void {
    $upstreamStatus = 500;
    $malformed = false;
    $throw = false;
    $transport = static function (string $method, string $url) use (&$upstreamStatus, &$malformed, &$throw): array {
        if ($throw) {
            throw new RuntimeException('network is down');
        }
        if (str_ends_with($url, '/token')) {
            return [
                'status' => $upstreamStatus,
                'body' => $upstreamStatus === 200 ? '{"access_token":"token-1","expires_in":3600}' : '{"error":"token_failed"}',
            ];
        }
        if ($malformed) {
            return ['status' => 200, 'body' => '<html>not json</html>'];
        }

        return ['status' => $upstreamStatus, 'body' => '{"errors":[{"type":"bad"}]}'];
    };
    $cachePath = sys_get_temp_dir() . '/otkliki-test-hh-errors-' . getmypid() . '-' . bin2hex(random_bytes(4)) . '.json';

    try {
        $client = hhTestClient(new HhVacancies([
            'accessToken' => 'token-1',
            'baseUrl' => 'https://api.hh.test',
            'tokenCachePath' => $cachePath,
        ], $transport));

        foreach ([
            [401, 502, 'HH_AUTH_FAILED', 'hh.ru отклонил токен (401)'],
            [403, 502, 'HH_AUTH_FAILED', 'hh.ru отклонил доступ (403)'],
            [429, 429, 'HH_RATE_LIMITED', 'hh.ru ограничил частоту запросов'],
            [400, 422, 'HH_BAD_REQUEST', 'hh.ru не принял параметры поиска'],
            [500, 502, 'HH_UNAVAILABLE', 'Внутренняя ошибка hh.ru'],
        ] as [$upstream, $expectedStatus, $code, $message]) {
            $upstreamStatus = $upstream;
            T::error($client->request('GET', 'hh/vacancies', ['text' => 'React']), $expectedStatus, $code, $message);
        }

        $upstreamStatus = 200;
        $malformed = true;
        T::error($client->request('GET', 'hh/vacancies', ['text' => 'React']), 502, 'HH_UNAVAILABLE', 'Некорректный JSON от hh.ru');
        $malformed = false;
        $throw = true;
        T::error($client->request('GET', 'hh/vacancies', ['text' => 'React']), 502, 'HH_UNAVAILABLE', 'Сетевая ошибка при поиске');

        $throw = false;
        $upstreamStatus = 401;
        $badCredentials = hhTestClient(new HhVacancies([
            'clientId' => 'bad-client',
            'clientSecret' => 'bad-secret',
            'baseUrl' => 'https://api.hh.test',
            'tokenCachePath' => $cachePath,
        ], $transport));
        T::error($badCredentials->request('GET', 'hh/vacancies', ['text' => 'React']), 502, 'HH_AUTH_FAILED', 'Неверные client_id/client_secret');

        $upstreamStatus = 429;
        $rateLimitedToken = hhTestClient(new HhVacancies([
            'clientId' => 'rate-client',
            'clientSecret' => 'rate-secret',
            'baseUrl' => 'https://api.hh.test',
            'tokenCachePath' => $cachePath,
        ], $transport));
        T::error($rateLimitedToken->request('GET', 'hh/vacancies', ['text' => 'React']), 429, 'HH_RATE_LIMITED', 'Лимит при получении токена');

        $upstreamStatus = 503;
        $unavailableToken = hhTestClient(new HhVacancies([
            'clientId' => 'down-client',
            'clientSecret' => 'down-secret',
            'baseUrl' => 'https://api.hh.test',
            'tokenCachePath' => $cachePath,
        ], $transport));
        T::error($unavailableToken->request('GET', 'hh/vacancies', ['text' => 'React']), 502, 'HH_UNAVAILABLE', 'hh.ru недоступен при получении токена');
        T::true(!is_file($cachePath), 'При ошибках токен не кэшируется');
    } finally {
        @unlink($cachePath);
    }
});

test('неизвестные маршруты и методы', static function (): void {
    $client = client();
    $client->register();
    T::error($client->request('GET', 'unknown/route'), 404, 'NOT_FOUND', 'Неизвестный маршрут');
    $wrongMethod = $client->request('DELETE', 'applications');
    T::error($wrongMethod, 405, 'METHOD_NOT_ALLOWED', 'Неподдерживаемый метод');
    T::same($wrongMethod->headers['Allow'] ?? null, 'GET, POST', 'Заголовок Allow');
});

// ---------------------------------------------------------------------------
// Запуск
// ---------------------------------------------------------------------------

$started = microtime(true);
foreach ($GLOBALS['__tests'] as $name => $callback) {
    $failedBefore = T::$failed;
    try {
        $callback();
    } catch (Throwable $exception) {
        T::fail($name . ': необработанное исключение ' . $exception::class . ' — ' . $exception->getMessage() . ' в ' . $exception->getFile() . ':' . $exception->getLine());
    }
    $ok = T::$failed === $failedBefore;
    echo ($ok ? '  ok   ' : '  FAIL ') . $name . PHP_EOL;
}

echo PHP_EOL . 'Проверок пройдено: ' . T::$passed . ', провалено: ' . T::$failed . PHP_EOL;
if (T::$failures !== []) {
    echo PHP_EOL . 'Ошибки:' . PHP_EOL;
    foreach (T::$failures as $failure) {
        echo ' - ' . $failure . PHP_EOL;
    }
}
printf('Время: %.3f с%s', microtime(true) - $started, PHP_EOL);

foreach ($GLOBALS['__dbs'] as $db) {
    foreach (['', '-wal', '-shm'] as $suffix) {
        if (is_file($db . $suffix)) {
            @unlink($db . $suffix);
        }
    }
}

exit(T::$failed > 0 ? 1 : 0);
