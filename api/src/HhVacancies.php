<?php

declare(strict_types=1);

/**
 * Поиск вакансий через официальный API hh.ru.
 *
 * Запросы уходят только на фиксированный адрес API (https://api.hh.ru или HH_API_BASE для тестов),
 * пользовательские строки попадают лишь в параметры поиска и никогда — в URL хоста. Авторизация —
 * токен приложения: либо готовый HH_ACCESS_TOKEN, либо обмен HH_CLIENT_ID + HH_CLIENT_SECRET
 * (client_credentials) с кэшем токена в приватном временном файле.
 */
final class HhVacancies
{
    private const DEFAULT_BASE_URL = 'https://api.hh.ru';
    private const DEFAULT_USER_AGENT = 'Otkliki/1.0 (https://otkliki.acollit.ru)';
    private const TIMEOUT = 10;
    private const MAX_BYTES = 2097152;
    private const PER_PAGE = 20;
    private const MAX_PAGE = 100;
    private const TOKEN_TTL = 604800;
    private const EXPERIENCES = ['noExperience', 'between1And3', 'between3And6', 'moreThan6'];

    private string $accessToken;
    private string $clientId;
    private string $clientSecret;
    private string $baseUrl;
    private string $userAgent;
    private string $tokenCachePath;
    /** @var (callable(string, string, list<string>, string|null): array<string, mixed>)|null */
    private $transport;

    /**
     * @param array{
     *   accessToken?: string,
     *   clientId?: string,
     *   clientSecret?: string,
     *   baseUrl?: string,
     *   userAgent?: string,
     *   tokenCachePath?: string
     * } $config
     * @param (callable(string, string, list<string>, string|null): array<string, mixed>)|null $transport
     */
    public function __construct(array $config = [], ?callable $transport = null)
    {
        $this->accessToken = trim((string) ($config['accessToken'] ?? ''));
        $this->clientId = trim((string) ($config['clientId'] ?? ''));
        $this->clientSecret = trim((string) ($config['clientSecret'] ?? ''));
        $this->baseUrl = rtrim((string) ($config['baseUrl'] ?? self::DEFAULT_BASE_URL), '/');
        $userAgent = trim((string) ($config['userAgent'] ?? self::DEFAULT_USER_AGENT));
        $this->userAgent = $userAgent !== '' ? $userAgent : self::DEFAULT_USER_AGENT;
        $cachePath = trim((string) ($config['tokenCachePath'] ?? ''));
        $this->tokenCachePath = $cachePath !== '' ? $cachePath : $this->defaultTokenCachePath();
        $this->transport = $transport;
    }

    /**
     * @param (callable(string, string, list<string>, string|null): array<string, mixed>)|null $transport
     */
    public static function fromEnvironment(?callable $transport = null): self
    {
        $env = static function (string $name): string {
            $value = getenv($name);

            return is_string($value) ? trim($value) : '';
        };

        return new self([
            'accessToken' => $env('HH_ACCESS_TOKEN'),
            'clientId' => $env('HH_CLIENT_ID'),
            'clientSecret' => $env('HH_CLIENT_SECRET'),
            'baseUrl' => $env('HH_API_BASE'),
            'userAgent' => $env('HH_USER_AGENT'),
            'tokenCachePath' => $env('HH_TOKEN_CACHE'),
        ], $transport);
    }

    public function isConfigured(): bool
    {
        return $this->accessToken !== '' || ($this->clientId !== '' && $this->clientSecret !== '');
    }

    /**
     * @param array<string, mixed> $query
     * @return array{items: list<array<string, mixed>>, found: int, page: int, perPage: int, pages: int}
     */
    public function search(array $query): array
    {
        if (!$this->isConfigured()) {
            throw self::notConfigured();
        }

        $filters = $this->validateQuery($query);
        try {
            $token = $this->accessToken();
        } catch (ApiException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            error_log('[otkliki] hh.ru token request failed: ' . $exception->getMessage());

            throw self::unavailable();
        }

        $params = [
            'text' => $filters['text'],
            'per_page' => self::PER_PAGE,
            'page' => $filters['page'] - 1,
        ];
        if ($filters['area'] !== '') {
            $params['area'] = $filters['area'];
        }
        if ($filters['salary'] !== null) {
            $params['salary'] = $filters['salary'];
        }
        if ($filters['onlyWithSalary']) {
            $params['only_with_salary'] = 'true';
        }
        if ($filters['experience'] !== '') {
            $params['experience'] = $filters['experience'];
        }
        $url = $this->baseUrl . '/vacancies?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);

        try {
            $response = $this->send('GET', $url, [
                'Accept: application/json',
                'Authorization: Bearer ' . $token,
                'HH-User-Agent: ' . $this->userAgent,
            ]);
        } catch (Throwable $exception) {
            error_log('[otkliki] hh.ru search request failed: ' . $exception->getMessage());

            throw self::unavailable();
        }

        $status = $response['status'];
        $body = $response['body'];
        if ($status === 401 || $status === 403) {
            $this->forgetCachedToken();
            error_log('[otkliki] hh.ru search unauthorized: HTTP ' . $status);
            throw new ApiException(
                502,
                'HH_AUTH_FAILED',
                'hh.ru отклонил авторизацию приложения. Проверьте HH_ACCESS_TOKEN или HH_CLIENT_ID с HH_CLIENT_SECRET.'
            );
        }
        if ($status === 429) {
            throw new ApiException(429, 'HH_RATE_LIMITED', 'hh.ru ограничил частоту запросов. Попробуйте позже.');
        }
        if ($status === 400) {
            error_log('[otkliki] hh.ru rejected query: ' . mb_substr($body, 0, 300));
            throw new ApiException(422, 'HH_BAD_REQUEST', 'hh.ru не принял параметры поиска. Измените запрос и попробуйте снова.');
        }
        if ($status !== 200) {
            error_log('[otkliki] hh.ru search error: HTTP ' . $status . ' ' . mb_substr($body, 0, 300));
            throw self::unavailable();
        }

        $decoded = json_decode($body, true);
        if (!is_array($decoded)) {
            error_log('[otkliki] hh.ru search returned invalid JSON');

            throw self::unavailable();
        }

        $items = [];
        $rawItems = $decoded['items'] ?? [];
        if (is_array($rawItems)) {
            foreach ($rawItems as $rawItem) {
                if (!is_array($rawItem)) {
                    continue;
                }
                $item = $this->mapItem($rawItem);
                if ($item !== null) {
                    $items[] = $item;
                }
            }
        }

        return [
            'items' => $items,
            'found' => max(0, (int) ($decoded['found'] ?? count($items))),
            'page' => $filters['page'],
            'perPage' => max(1, (int) ($decoded['per_page'] ?? self::PER_PAGE)),
            'pages' => max(0, (int) ($decoded['pages'] ?? 0)),
        ];
    }

    /**
     * @param array<string, mixed> $query
     * @return array{text: string, area: string, salary: int|null, onlyWithSalary: bool, experience: string, page: int}
     */
    private function validateQuery(array $query): array
    {
        $fields = [];

        $rawText = $query['text'] ?? '';
        $text = '';
        if (!is_string($rawText)) {
            $fields['text'] = 'Введите поисковый запрос';
        } else {
            $text = trim((string) (preg_replace('/\s+/u', ' ', $rawText) ?? $rawText));
            if (mb_strlen($text) < 2) {
                $fields['text'] = 'Введите минимум 2 символа';
            } elseif (mb_strlen($text) > 100) {
                $fields['text'] = 'Не более 100 символов';
            }
        }

        $rawArea = $query['area'] ?? '';
        $area = is_int($rawArea) ? (string) $rawArea : (is_string($rawArea) ? trim($rawArea) : '');
        if ($area !== '' && preg_match('/^\d{1,6}$/', $area) !== 1) {
            $fields['area'] = 'Укажите числовой id региона hh.ru';
        }

        $rawSalary = $query['salary'] ?? '';
        if (is_int($rawSalary)) {
            $rawSalary = (string) $rawSalary;
        }
        $salary = null;
        if (!is_string($rawSalary)) {
            $fields['salary'] = 'Укажите зарплату числом';
        } else {
            $salaryText = trim($rawSalary);
            if ($salaryText !== '') {
                if (preg_match('/^\d{1,8}$/', $salaryText) !== 1 || (int) $salaryText < 1 || (int) $salaryText > 10000000) {
                    $fields['salary'] = 'Укажите сумму от 1 до 10 000 000 ₽';
                } else {
                    $salary = (int) $salaryText;
                }
            }
        }

        $rawFlag = $query['onlyWithSalary'] ?? '';
        $onlyWithSalary = false;
        if (is_bool($rawFlag)) {
            $onlyWithSalary = $rawFlag;
        } elseif ($rawFlag !== '' && $rawFlag !== null) {
            $parsedFlag = filter_var($rawFlag, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
            if ($parsedFlag === null) {
                $fields['onlyWithSalary'] = 'Ожидается true или false';
            } else {
                $onlyWithSalary = $parsedFlag;
            }
        }

        $rawExperience = $query['experience'] ?? '';
        $experience = is_string($rawExperience) ? trim($rawExperience) : '';
        if ($experience !== '' && !in_array($experience, self::EXPERIENCES, true)) {
            $fields['experience'] = 'Неизвестный опыт работы';
        }

        $rawPage = $query['page'] ?? 1;
        $page = 0;
        if (is_int($rawPage) || (is_string($rawPage) && preg_match('/^\d{1,3}$/', $rawPage) === 1)) {
            $page = (int) $rawPage;
        }
        if ($page < 1 || $page > self::MAX_PAGE) {
            $fields['page'] = 'Страница должна быть от 1 до ' . self::MAX_PAGE;
            $page = 1;
        }

        if ($fields !== []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Проверьте параметры поиска', $fields);
        }

        return [
            'text' => $text,
            'area' => $area,
            'salary' => $salary,
            'onlyWithSalary' => $onlyWithSalary,
            'experience' => $experience,
            'page' => $page,
        ];
    }

    /**
     * @param array<string, mixed> $raw
     * @return array<string, mixed>|null
     */
    private function mapItem(array $raw): ?array
    {
        $id = $raw['id'] ?? '';
        $id = is_string($id) || is_int($id) ? (string) $id : '';
        if (preg_match('/^\d+$/', $id) !== 1) {
            return null;
        }
        $name = $this->cleanText($raw['name'] ?? '', 120);
        if ($name === '') {
            return null;
        }

        $employer = is_array($raw['employer'] ?? null) ? $raw['employer'] : [];
        $company = $this->cleanText($employer['name'] ?? '', 120);
        if ($company === '') {
            $company = 'Компания не указана';
        }

        $area = is_array($raw['area'] ?? null) ? (string) ($raw['area']['name'] ?? '') : '';
        $salary = is_array($raw['salary'] ?? null) ? $raw['salary'] : null;
        $currency = $salary !== null ? self::mapCurrency($salary['currency'] ?? null) : null;
        $salaryFrom = null;
        $salaryTo = null;
        $gross = null;
        if ($salary !== null && $currency !== null) {
            $from = is_int($salary['from'] ?? null) || is_float($salary['from'] ?? null) ? (int) $salary['from'] : null;
            $to = is_int($salary['to'] ?? null) || is_float($salary['to'] ?? null) ? (int) $salary['to'] : null;
            $salaryFrom = $from !== null ? max(0, $from) : null;
            $salaryTo = $to !== null ? max(0, $to) : null;
            $gross = is_bool($salary['gross'] ?? null) ? $salary['gross'] : null;
        }

        $workFormats = [];
        $rawFormats = $raw['work_format'] ?? [];
        if (is_array($rawFormats)) {
            foreach ($rawFormats as $format) {
                if (is_array($format)) {
                    $formatName = $this->cleanText($format['name'] ?? '', 60);
                    if ($formatName !== '') {
                        $workFormats[$formatName] = true;
                    }
                }
            }
        }
        if ($workFormats === [] && is_array($raw['schedule'] ?? null)) {
            $scheduleName = $this->cleanText($raw['schedule']['name'] ?? '', 60);
            if ($scheduleName !== '') {
                $workFormats[$scheduleName] = true;
            }
        }

        $snippet = is_array($raw['snippet'] ?? null) ? $raw['snippet'] : [];
        $publishedAt = $raw['published_at'] ?? '';

        return [
            'id' => $id,
            'name' => $name,
            'company' => $company,
            'url' => 'https://hh.ru/vacancy/' . $id,
            'area' => $this->cleanText($area, 120),
            'salaryFrom' => $salaryFrom,
            'salaryTo' => $salaryTo,
            'currency' => $currency,
            'gross' => $gross,
            'experience' => is_array($raw['experience'] ?? null) ? $this->cleanText($raw['experience']['name'] ?? '', 80) : '',
            'employment' => is_array($raw['employment'] ?? null) ? $this->cleanText($raw['employment']['name'] ?? '', 80) : '',
            'workFormat' => $this->cleanText(implode(', ', array_keys($workFormats)), 120),
            'publishedAt' => is_string($publishedAt) ? $publishedAt : '',
            'snippetRequirement' => $this->cleanText($snippet['requirement'] ?? '', 300),
            'snippetResponsibility' => $this->cleanText($snippet['responsibility'] ?? '', 300),
        ];
    }

    private static function mapCurrency(mixed $currency): ?string
    {
        if (!is_string($currency)) {
            return null;
        }

        return match (strtoupper(trim($currency))) {
            'RUR', 'RUB' => 'RUB',
            'BYR', 'BYN' => 'BYN',
            'USD' => 'USD',
            'EUR' => 'EUR',
            'KZT' => 'KZT',
            default => null,
        };
    }

    private function cleanText(mixed $value, int $max): string
    {
        if (!is_string($value)) {
            return '';
        }
        $text = html_entity_decode(strip_tags($value), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = str_replace("\xC2\xA0", ' ', $text);
        $text = preg_replace('/\s+/u', ' ', $text) ?? $text;
        $text = trim($text);
        if (mb_strlen($text) > $max) {
            $text = rtrim(mb_substr($text, 0, $max - 1)) . '…';
        }

        return $text;
    }

    private function accessToken(): string
    {
        if ($this->accessToken !== '') {
            return $this->accessToken;
        }

        $cached = $this->readCachedToken();
        if ($cached !== null) {
            return $cached;
        }

        $body = http_build_query([
            'grant_type' => 'client_credentials',
            'client_id' => $this->clientId,
            'client_secret' => $this->clientSecret,
        ], '', '&', PHP_QUERY_RFC3986);
        $response = $this->send('POST', $this->baseUrl . '/token', [
            'Accept: application/json',
            'Content-Type: application/x-www-form-urlencoded',
            'HH-User-Agent: ' . $this->userAgent,
        ], $body);

        $decoded = json_decode($response['body'], true);
        $token = is_array($decoded) && is_string($decoded['access_token'] ?? null) ? trim($decoded['access_token']) : '';
        if ($response['status'] !== 200 || $token === '') {
            error_log('[otkliki] hh.ru token error: HTTP ' . $response['status'] . ' ' . mb_substr($response['body'], 0, 300));
            if ($response['status'] === 429) {
                throw new ApiException(429, 'HH_RATE_LIMITED', 'hh.ru ограничил частоту запросов. Попробуйте позже.');
            }
            if (in_array($response['status'], [400, 401, 403], true)) {
                throw new ApiException(
                    502,
                    'HH_AUTH_FAILED',
                    'hh.ru отклонил авторизацию приложения. Проверьте HH_CLIENT_ID и HH_CLIENT_SECRET.'
                );
            }

            throw self::unavailable();
        }

        $expiresIn = is_int($decoded['expires_in'] ?? null) ? $decoded['expires_in'] : null;
        $this->storeCachedToken($token, $expiresIn);

        return $token;
    }

    private function clientHash(): string
    {
        return sha1($this->clientId . "\0" . $this->clientSecret);
    }

    private function defaultTokenCachePath(): string
    {
        return rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR)
            . DIRECTORY_SEPARATOR . 'otkliki-hh-token-' . substr($this->clientHash(), 0, 16) . '.json';
    }

    private function readCachedToken(): ?string
    {
        if (!is_file($this->tokenCachePath)) {
            return null;
        }
        $raw = @file_get_contents($this->tokenCachePath);
        if (!is_string($raw) || $raw === '') {
            return null;
        }
        $data = json_decode($raw, true);
        if (!is_array($data)) {
            return null;
        }
        $token = is_string($data['accessToken'] ?? null) ? $data['accessToken'] : '';
        $expiresAt = is_int($data['expiresAt'] ?? null) ? $data['expiresAt'] : 0;
        $clientHash = is_string($data['clientHash'] ?? null) ? $data['clientHash'] : '';
        if ($token === '' || $expiresAt <= time() || !hash_equals($this->clientHash(), $clientHash)) {
            return null;
        }

        return $token;
    }

    private function storeCachedToken(string $token, ?int $expiresIn): void
    {
        $ttl = $expiresIn !== null && $expiresIn > 60 ? $expiresIn : self::TOKEN_TTL;
        $payload = json_encode([
            'clientHash' => $this->clientHash(),
            'accessToken' => $token,
            'expiresAt' => time() + $ttl,
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($payload === false) {
            return;
        }
        $written = @file_put_contents($this->tokenCachePath, $payload, LOCK_EX);
        if ($written !== false) {
            @chmod($this->tokenCachePath, 0600);
        }
    }

    private function forgetCachedToken(): void
    {
        if (is_file($this->tokenCachePath)) {
            @unlink($this->tokenCachePath);
        }
    }

    /**
     * @param list<string> $headers
     * @return array{status: int, body: string}
     */
    private function send(string $method, string $url, array $headers, ?string $body = null): array
    {
        if ($this->transport !== null) {
            $response = ($this->transport)($method, $url, $headers, $body);
            if (!is_array($response)) {
                throw new RuntimeException('hh transport returned invalid response');
            }
            $responseBody = $response['body'] ?? '';
            if (!is_string($responseBody) || strlen($responseBody) > self::MAX_BYTES) {
                throw new RuntimeException('hh transport returned an invalid body');
            }

            return ['status' => (int) ($response['status'] ?? 0), 'body' => $responseBody];
        }

        return $this->sendRemote($method, $url, $headers, $body);
    }

    /**
     * @param list<string> $headers
     * @return array{status: int, body: string}
     */
    private function sendRemote(string $method, string $url, array $headers, ?string $body): array
    {
        if (function_exists('curl_init')) {
            $responseBody = '';
            $tooLarge = false;
            $handle = curl_init($url);
            if ($handle === false) {
                throw new RuntimeException('curl_init failed');
            }
            curl_setopt_array($handle, [
                CURLOPT_CUSTOMREQUEST => $method,
                CURLOPT_FOLLOWLOCATION => false,
                CURLOPT_CONNECTTIMEOUT => 5,
                CURLOPT_TIMEOUT => self::TIMEOUT,
                CURLOPT_USERAGENT => $this->userAgent,
                CURLOPT_HTTPHEADER => $headers,
                CURLOPT_ENCODING => '',
                CURLOPT_WRITEFUNCTION => static function ($curl, string $chunk) use (&$responseBody, &$tooLarge): int {
                    if (strlen($responseBody) + strlen($chunk) > self::MAX_BYTES) {
                        $tooLarge = true;

                        return 0;
                    }
                    $responseBody .= $chunk;

                    return strlen($chunk);
                },
            ]);
            if ($body !== null) {
                curl_setopt($handle, CURLOPT_POSTFIELDS, $body);
            }
            if (defined('CURLOPT_PROTOCOLS') && defined('CURLPROTO_HTTPS')) {
                curl_setopt($handle, CURLOPT_PROTOCOLS, CURLPROTO_HTTPS);
            }
            $ok = curl_exec($handle);
            $status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
            $error = curl_error($handle);
            if ($tooLarge) {
                throw new RuntimeException('hh.ru response is too large');
            }
            if ($ok === false) {
                throw new RuntimeException('curl: ' . $error);
            }

            return ['status' => $status, 'body' => $responseBody];
        }

        $context = stream_context_create([
            'http' => [
                'method' => $method,
                'header' => implode("\r\n", array_merge($headers, ['User-Agent: ' . $this->userAgent])),
                'content' => $body ?? '',
                'timeout' => self::TIMEOUT,
                'follow_location' => 0,
                'max_redirects' => 0,
                'ignore_errors' => true,
            ],
        ]);
        $responseBody = @file_get_contents($url, false, $context, 0, self::MAX_BYTES + 1);
        if ($responseBody === false) {
            throw new RuntimeException('file_get_contents failed');
        }
        if (strlen($responseBody) > self::MAX_BYTES) {
            throw new RuntimeException('hh.ru response is too large');
        }
        $status = 0;
        foreach ($http_response_header ?? [] as $line) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $line, $matches) === 1) {
                $status = (int) $matches[1];
            }
        }

        return ['status' => $status, 'body' => $responseBody];
    }

    private static function notConfigured(): ApiException
    {
        return new ApiException(
            503,
            'HH_NOT_CONFIGURED',
            'Интеграция с hh.ru не настроена: задайте HH_ACCESS_TOKEN или HH_CLIENT_ID и HH_CLIENT_SECRET в окружении API.'
        );
    }

    private static function unavailable(): ApiException
    {
        return new ApiException(502, 'HH_UNAVAILABLE', 'Сервис hh.ru временно недоступен. Попробуйте позже.');
    }
}
