<?php

declare(strict_types=1);

final class App
{
    private PDO $pdo;
    private Auth $auth;
    private ApplicationRepository $applications;
    private Dashboard $dashboard;
    private VacancyPreview $vacancyPreview;
    private HhVacancies $hhVacancies;
    private string $ip;

    /**
     * @param array{
     *   secureCookies?: bool,
     *   ip?: string,
     *   vacancyFetcher?: (callable(string): array<string, mixed>)|null,
     *   hhVacancies?: HhVacancies,
     *   hhTransport?: (callable(string, string, list<string>, string|null): array<string, mixed>)|null
     * } $options
     */
    public function __construct(string $dbPath, array $options = [])
    {
        $this->pdo = Database::connect($dbPath);
        $secureCookies = (bool) ($options['secureCookies'] ?? true);
        $this->auth = new Auth($this->pdo, $secureCookies);
        $this->applications = new ApplicationRepository($this->pdo);
        $this->dashboard = new Dashboard($this->pdo, $this->applications);
        $this->vacancyPreview = new VacancyPreview($options['vacancyFetcher'] ?? null);
        $this->hhVacancies = $options['hhVacancies'] ?? HhVacancies::fromEnvironment($options['hhTransport'] ?? null);
        $this->ip = (string) ($options['ip'] ?? ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1'));
    }

    /**
     * @param array<string, mixed> $query
     * @param array<string, mixed> $body
     * @param array<string, mixed> $cookies
     */
    public function handle(string $method, string $route, array $query = [], array $body = [], array $cookies = []): Response
    {
        $method = strtoupper($method);
        $route = trim($route, '/');

        try {
            return $this->dispatch($method, $route, $query, $body, $cookies);
        } catch (ApiException $exception) {
            return $exception->toResponse();
        } catch (Throwable $exception) {
            error_log(sprintf(
                '[otkliki] %s: %s in %s:%d',
                $exception::class,
                $exception->getMessage(),
                $exception->getFile(),
                $exception->getLine()
            ));

            return (new ApiException(500, 'SERVER_ERROR', 'Внутренняя ошибка сервера. Попробуйте ещё раз.'))->toResponse();
        }
    }

    /**
     * @param array<string, mixed> $query
     * @param array<string, mixed> $body
     * @param array<string, mixed> $cookies
     */
    private function dispatch(string $method, string $route, array $query, array $body, array $cookies): Response
    {
        if ($method === 'OPTIONS') {
            return new Response(204, '');
        }

        if ($route === 'auth/register') {
            $this->allow($method, ['POST']);
            $data = Validator::registration($body);
            $result = $this->auth->register($data['email'], $data['password'], $data['name'], $this->ip);

            return Response::json(201, ['user' => $result['user']])
                ->withHeader('Set-Cookie', $this->auth->sessionCookie($result['token']));
        }

        if ($route === 'auth/login') {
            $this->allow($method, ['POST']);
            $data = Validator::login($body);
            $result = $this->auth->login($data['email'], $data['password'], $this->ip);

            return Response::json(200, ['user' => $result['user']])
                ->withHeader('Set-Cookie', $this->auth->sessionCookie($result['token']));
        }

        if ($route === 'auth/logout') {
            $this->allow($method, ['POST']);
            $this->auth->logout($this->token($cookies));

            return Response::json(200, ['ok' => true])
                ->withHeader('Set-Cookie', $this->auth->clearCookie());
        }

        if ($route === 'auth/me') {
            $this->allow($method, ['GET']);
            $user = $this->requireUser($cookies);

            return Response::json(200, ['user' => $user]);
        }

        if ($route === 'auth/demo') {
            $this->allow($method, ['POST']);
            $reset = true;
            if (array_key_exists('reset', $body)) {
                $parsed = filter_var($body['reset'], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
                $reset = $parsed ?? true;
            }
            $result = $this->auth->demo($reset, $this->ip);

            return Response::json(200, ['user' => $result['user']])
                ->withHeader('Set-Cookie', $this->auth->sessionCookie($result['token']));
        }

        if ($route === 'demo/reset') {
            $this->allow($method, ['POST']);
            $user = $this->requireUser($cookies);
            if (!$user['isDemo']) {
                throw new ApiException(403, 'FORBIDDEN', 'Сброс данных доступен только в демо-аккаунте');
            }
            (new DemoSeeder($this->pdo))->resetDemo((int) $user['id']);

            return Response::json(200, ['ok' => true]);
        }

        if ($route === 'dashboard') {
            $this->allow($method, ['GET']);
            $user = $this->requireUser($cookies);

            return Response::json(200, $this->dashboard->build((int) $user['id']));
        }

        if ($route === 'export') {
            $this->allow($method, ['GET']);
            $user = $this->requireUser($cookies);
            $format = strtolower(trim((string) ($query['format'] ?? 'json')));
            $applications = $this->applications->allForExport((int) $user['id']);
            $filename = 'otkliki-' . gmdate('Y-m-d');

            if ($format === 'json') {
                $payload = [
                    'version' => 1,
                    'exportedAt' => gmdate('c'),
                    'applications' => $applications,
                ];

                return Response::json(200, $payload, [
                    'Content-Disposition' => 'attachment; filename="' . $filename . '.json"',
                ]);
            }

            if ($format === 'csv') {
                return new Response(200, CsvExporter::export($applications), [
                    'Content-Type' => 'text/csv; charset=utf-8',
                    'Content-Disposition' => 'attachment; filename="' . $filename . '.csv"',
                    'Cache-Control' => 'no-store',
                ]);
            }

            throw new ApiException(422, 'VALIDATION_ERROR', 'Неизвестный формат экспорта', [
                'format' => 'Доступны форматы json и csv',
            ]);
        }

        if ($route === 'import') {
            $this->allow($method, ['POST']);
            $user = $this->requireUser($cookies);
            $imported = $this->applications->import((int) $user['id'], $body);

            return Response::json(201, ['imported' => $imported]);
        }

        if ($route === 'vacancy/preview') {
            $this->allow($method, ['POST']);
            $user = $this->requireUser($cookies);
            $url = Validator::vacancyPreviewUrl($body);
            $this->auth->throttle('vacancy_preview', (string) $user['id'], 30, 600);

            return Response::json(200, ['preview' => $this->vacancyPreview->preview($url)]);
        }

        if ($route === 'hh/vacancies') {
            $this->allow($method, ['GET']);
            $user = $this->requireUser($cookies);
            if (!$this->hhVacancies->isConfigured()) {
                throw new ApiException(
                    503,
                    'HH_NOT_CONFIGURED',
                    'Интеграция с hh.ru не настроена: задайте HH_ACCESS_TOKEN или HH_CLIENT_ID и HH_CLIENT_SECRET в окружении API.'
                );
            }
            $this->auth->throttle('hh_vacancies', (string) $user['id'], 30, 600);
            $result = $this->hhVacancies->search($query);
            $tracked = $this->applications->trackedByVacancyUrls(
                (int) $user['id'],
                array_map(static fn (array $item): string => (string) ($item['url'] ?? ''), $result['items'])
            );
            foreach ($result['items'] as $index => $item) {
                $result['items'][$index]['trackedApplicationId'] = $tracked[(string) $item['url']] ?? null;
            }

            return Response::json(200, $result);
        }

        if ($route === 'applications') {
            $this->allow($method, ['GET', 'POST']);
            $user = $this->requireUser($cookies);
            if ($method === 'GET') {
                return Response::json(200, $this->applications->list((int) $user['id'], $query));
            }

            return Response::json(201, [
                'application' => $this->applications->create((int) $user['id'], $body),
            ]);
        }

        if (preg_match('#^applications/(\d+)$#', $route, $matches) === 1) {
            $this->allow($method, ['GET', 'PATCH', 'DELETE']);
            $user = $this->requireUser($cookies);
            $id = (int) $matches[1];

            if ($method === 'GET') {
                return Response::json(200, ['application' => $this->applications->find((int) $user['id'], $id)]);
            }
            if ($method === 'PATCH') {
                return Response::json(200, [
                    'application' => $this->applications->update((int) $user['id'], $id, $body),
                ]);
            }

            $this->applications->delete((int) $user['id'], $id);

            return new Response(204, '');
        }

        if (preg_match('#^applications/(\d+)/status$#', $route, $matches) === 1) {
            $this->allow($method, ['POST']);
            $user = $this->requireUser($cookies);

            return Response::json(200, [
                'application' => $this->applications->changeStatus((int) $user['id'], (int) $matches[1], $body),
            ]);
        }

        throw new ApiException(404, 'NOT_FOUND', 'Метод API не найден');
    }

    /**
     * @param list<string> $allowed
     */
    private function allow(string $method, array $allowed): void
    {
        if (!in_array($method, $allowed, true)) {
            throw new ApiException(405, 'METHOD_NOT_ALLOWED', 'Метод не поддерживается', [], [
                'Allow' => implode(', ', $allowed),
            ]);
        }
    }

    /**
     * @param array<string, mixed> $cookies
     * @return array<string, mixed>
     */
    private function requireUser(array $cookies): array
    {
        $user = $this->auth->userByToken($this->token($cookies));
        if ($user === null) {
            throw new ApiException(401, 'UNAUTHORIZED', 'Требуется вход в аккаунт');
        }

        return $user;
    }

    /**
     * @param array<string, mixed> $cookies
     */
    private function token(array $cookies): ?string
    {
        $token = $cookies[Auth::COOKIE] ?? null;

        return is_string($token) && $token !== '' ? $token : null;
    }
}
