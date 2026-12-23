<?php

declare(strict_types=1);

/**
 * Автозаполнение отклика по ссылке на вакансию.
 *
 * Загружаем страницу только с известных площадок (hh.ru и Хабр Карьера) по каноническому адресу,
 * который собираем сами из числового id вакансии, — поэтому произвольный URL пользователя
 * никогда не уходит наружу (защита от SSRF). Данные берём из микроразметки schema.org JobPosting.
 */
final class VacancyPreview
{
    private const MAX_BYTES = 2097152;
    private const TIMEOUT = 10;
    private const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    private const MAX_STACK = 20;

    /** @var (callable(string): array<string, mixed>)|null */
    private $fetcher;

    /**
     * @param (callable(string): array<string, mixed>)|null $fetcher
     */
    public function __construct(?callable $fetcher = null)
    {
        $this->fetcher = $fetcher;
    }

    /**
     * @return array{url: string, source: string, company: string, position: string, salaryMin: int|null, salaryMax: int|null, currency: string, stack: list<string>, location: string}
     */
    public function preview(string $url): array
    {
        $target = $this->detectTarget($url);
        if ($target === null) {
            throw new ApiException(
                422,
                'VACANCY_UNSUPPORTED',
                'Автозаполнение пока работает только для вакансий hh.ru и Хабр Карьеры. Ссылка сохранена — заполните поля вручную.'
            );
        }

        $response = $this->fetch($target['fetchUrl']);
        $status = (int) ($response['status'] ?? 0);
        $body = is_string($response['body'] ?? null) ? $response['body'] : '';
        $effectiveUrl = is_string($response['effectiveUrl'] ?? null) && $response['effectiveUrl'] !== ''
            ? $response['effectiveUrl']
            : $target['fetchUrl'];

        if ($status !== 200 || $body === '') {
            throw $this->unreachable();
        }
        if (!$this->isAllowedRedirect($effectiveUrl, $target['site'])) {
            throw $this->unreachable();
        }

        $posting = $this->findJobPosting($body);
        if ($posting === null) {
            throw new ApiException(
                422,
                'VACANCY_NOT_PARSED',
                'На странице не нашлась разметка вакансии. Ссылка сохранена — заполните поля вручную.'
            );
        }

        $position = $this->cleanText($posting['title'] ?? '', 120);
        $company = '';
        $organization = $posting['hiringOrganization'] ?? null;
        if (is_array($organization)) {
            $company = $this->cleanText($organization['name'] ?? '', 120);
        } elseif (is_string($organization)) {
            $company = $this->cleanText($organization, 120);
        }
        if ($position === '' && $company === '') {
            throw new ApiException(
                422,
                'VACANCY_NOT_PARSED',
                'На странице не нашлась разметка вакансии. Ссылка сохранена — заполните поля вручную.'
            );
        }

        $salary = $this->parseSalary($posting['baseSalary'] ?? null);

        return [
            'url' => $url,
            'source' => $target['source'],
            'company' => $company,
            'position' => $position,
            'salaryMin' => $salary['min'],
            'salaryMax' => $salary['max'],
            'currency' => $salary['currency'],
            'stack' => $this->parseStack($target['site'], $body, $posting),
            'location' => $this->parseLocation($posting),
        ];
    }

    /**
     * @return array{site: string, source: string, fetchUrl: string}|null
     */
    private function detectTarget(string $url): ?array
    {
        $host = strtolower((string) parse_url($url, PHP_URL_HOST));
        $path = (string) parse_url($url, PHP_URL_PATH);

        if ($host === 'hh.ru' || str_ends_with($host, '.hh.ru')) {
            if (preg_match('#^/vacancy/(\d+)#', $path, $matches) === 1) {
                return [
                    'site' => 'hh',
                    'source' => 'hh.ru',
                    'fetchUrl' => 'https://hh.ru/vacancy/' . $matches[1],
                ];
            }

            return null;
        }

        if ($host === 'career.habr.com') {
            if (preg_match('#^/vacancies/(\d+)#', $path, $matches) === 1) {
                return [
                    'site' => 'habr',
                    'source' => 'Хабр Карьера',
                    'fetchUrl' => 'https://career.habr.com/vacancies/' . $matches[1],
                ];
            }

            return null;
        }

        return null;
    }

    private function isAllowedRedirect(string $url, string $site): bool
    {
        $scheme = strtolower((string) parse_url($url, PHP_URL_SCHEME));
        $host = strtolower((string) parse_url($url, PHP_URL_HOST));
        if (!in_array($scheme, ['http', 'https'], true) || $host === '') {
            return false;
        }

        return $site === 'hh'
            ? ($host === 'hh.ru' || str_ends_with($host, '.hh.ru'))
            : $host === 'career.habr.com';
    }

    /**
     * @return array<string, mixed>
     */
    private function fetch(string $url): array
    {
        try {
            $response = $this->fetcher !== null ? ($this->fetcher)($url) : $this->fetchRemote($url);
        } catch (Throwable $exception) {
            error_log('[otkliki] vacancy preview fetch failed: ' . $exception->getMessage());

            throw $this->unreachable();
        }

        if (!is_array($response)) {
            throw $this->unreachable();
        }
        $body = $response['body'] ?? '';
        if (!is_string($body) || strlen($body) > self::MAX_BYTES) {
            throw $this->unreachable();
        }
        $response['body'] = $body;

        return $response;
    }

    /**
     * @return array{status: int, body: string, effectiveUrl: string}
     */
    private function fetchRemote(string $url): array
    {
        if (function_exists('curl_init')) {
            $body = '';
            $tooLarge = false;
            $handle = curl_init($url);
            if ($handle === false) {
                throw new RuntimeException('curl_init failed');
            }
            curl_setopt_array($handle, [
                CURLOPT_FOLLOWLOCATION => true,
                CURLOPT_MAXREDIRS => 3,
                CURLOPT_CONNECTTIMEOUT => 5,
                CURLOPT_TIMEOUT => self::TIMEOUT,
                CURLOPT_USERAGENT => self::USER_AGENT,
                CURLOPT_HTTPHEADER => [
                    'Accept: text/html,application/xhtml+xml',
                    'Accept-Language: ru-RU,ru;q=0.9,en;q=0.7',
                ],
                CURLOPT_ENCODING => '',
                CURLOPT_WRITEFUNCTION => static function ($curl, string $chunk) use (&$body, &$tooLarge): int {
                    if (strlen($body) + strlen($chunk) > self::MAX_BYTES) {
                        $tooLarge = true;

                        return 0;
                    }
                    $body .= $chunk;

                    return strlen($chunk);
                },
            ]);
            if (defined('CURLOPT_PROTOCOLS') && defined('CURLPROTO_HTTP') && defined('CURLPROTO_HTTPS')) {
                curl_setopt($handle, CURLOPT_PROTOCOLS, CURLPROTO_HTTP | CURLPROTO_HTTPS);
            }
            $ok = curl_exec($handle);
            $status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
            $effectiveUrl = (string) curl_getinfo($handle, CURLINFO_EFFECTIVE_URL);
            $error = curl_error($handle);
            curl_close($handle);

            if ($tooLarge) {
                throw new RuntimeException('vacancy page is too large');
            }
            if ($ok === false) {
                throw new RuntimeException('curl: ' . $error);
            }

            return [
                'status' => $status,
                'body' => $body,
                'effectiveUrl' => $effectiveUrl !== '' ? $effectiveUrl : $url,
            ];
        }

        $context = stream_context_create([
            'http' => [
                'method' => 'GET',
                'header' => "User-Agent: " . self::USER_AGENT . "\r\n"
                    . "Accept: text/html,application/xhtml+xml\r\n"
                    . "Accept-Language: ru-RU,ru;q=0.9,en;q=0.7\r\n",
                'timeout' => self::TIMEOUT,
                'follow_location' => 1,
                'max_redirects' => 3,
                'ignore_errors' => true,
            ],
        ]);
        $body = @file_get_contents($url, false, $context, 0, self::MAX_BYTES + 1);
        if ($body === false) {
            throw new RuntimeException('file_get_contents failed');
        }
        $status = 0;
        foreach ($http_response_header ?? [] as $line) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $line, $matches) === 1) {
                $status = (int) $matches[1];
            }
        }

        return ['status' => $status, 'body' => $body, 'effectiveUrl' => $url];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findJobPosting(string $html): ?array
    {
        $pattern = '#<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>#is';
        if (preg_match_all($pattern, $html, $matches) < 1) {
            return null;
        }

        foreach ($matches[1] as $raw) {
            $raw = trim($raw);
            if ($raw === '') {
                continue;
            }
            $data = json_decode($raw, true);
            if (!is_array($data)) {
                continue;
            }
            $nodes = array_is_list($data) ? $data : [$data];
            foreach ($nodes as $node) {
                if (!is_array($node)) {
                    continue;
                }
                if (isset($node['@graph']) && is_array($node['@graph'])) {
                    foreach ($node['@graph'] as $graphNode) {
                        if (is_array($graphNode) && self::isJobPosting($graphNode)) {
                            return $graphNode;
                        }
                    }
                }
                if (self::isJobPosting($node)) {
                    return $node;
                }
            }
        }

        return null;
    }

    /**
     * @param array<string, mixed> $node
     */
    private static function isJobPosting(array $node): bool
    {
        $type = $node['@type'] ?? null;
        $types = is_array($type) ? $type : [$type];

        return in_array('JobPosting', $types, true);
    }

    /**
     * @return array{min: int|null, max: int|null, currency: string}
     */
    private function parseSalary(mixed $baseSalary): array
    {
        $min = null;
        $max = null;
        $currency = 'RUB';

        if (is_int($baseSalary) || is_float($baseSalary)) {
            $min = self::salaryNumber($baseSalary);
        } elseif (is_array($baseSalary)) {
            $currency = self::currencyCode($baseSalary['currency'] ?? null);
            $value = $baseSalary['value'] ?? null;
            if (is_array($value)) {
                $min = self::salaryNumber($value['minValue'] ?? null);
                $max = self::salaryNumber($value['maxValue'] ?? null);
                if ($min === null && $max === null) {
                    $min = self::salaryNumber($value['value'] ?? null);
                }
            } else {
                $min = self::salaryNumber($value);
            }
        }

        if ($min !== null && $max !== null && $min > $max) {
            [$min, $max] = [$max, $min];
        }

        return ['min' => $min, 'max' => $max, 'currency' => $currency];
    }

    private static function salaryNumber(mixed $value): ?int
    {
        if (is_int($value) || is_float($value)) {
            $number = (int) round($value);
        } elseif (is_string($value) && preg_match('/^\d+$/', trim($value)) === 1) {
            $number = (int) trim($value);
        } else {
            return null;
        }

        return $number >= 0 && $number <= 100000000 ? $number : null;
    }

    private static function currencyCode(mixed $value): string
    {
        if (!is_string($value)) {
            return 'RUB';
        }
        $code = strtoupper(trim($value));
        if ($code === 'RUR') {
            $code = 'RUB';
        }

        return in_array($code, Validator::CURRENCIES, true) ? $code : 'RUB';
    }

    /**
     * @param array<string, mixed> $posting
     */
    private function parseLocation(array $posting): string
    {
        $remote = strtoupper(trim((string) ($posting['jobLocationType'] ?? ''))) === 'TELECOMMUTE';
        $location = '';
        $jobLocation = $posting['jobLocation'] ?? null;
        if (is_array($jobLocation) && array_is_list($jobLocation)) {
            $jobLocation = $jobLocation[0] ?? null;
        }

        if (is_string($jobLocation)) {
            $location = $jobLocation;
        } elseif (is_array($jobLocation)) {
            $address = $jobLocation['address'] ?? null;
            if (is_string($address)) {
                $location = $address;
            } elseif (is_array($address)) {
                foreach (['addressLocality', 'addressRegion', 'name'] as $key) {
                    $candidate = $address[$key] ?? null;
                    if (is_string($candidate) && trim($candidate) !== '') {
                        $location = $candidate;
                        break;
                    }
                }
            } elseif (is_string($jobLocation['name'] ?? null)) {
                $location = $jobLocation['name'];
            }
        }

        $location = $this->cleanText($location, 100);
        if ($remote) {
            $location = $location === '' ? 'Удалённо' : $location . ', можно удалённо';
        }

        return $this->cleanText($location, 120);
    }

    /**
     * @param array<string, mixed> $posting
     * @return list<string>
     */
    private function parseStack(string $site, string $html, array $posting): array
    {
        $items = [];
        if ($site === 'hh') {
            $pattern = '#<li[^>]*data-qa=["\']skills-element["\'][^>]*>(.*?)</li>#is';
            if (preg_match_all($pattern, $html, $matches) > 0) {
                foreach ($matches[1] as $raw) {
                    $items[] = $this->cleanText(strip_tags($raw), 40);
                }
            }
        }

        if ($items === []) {
            $description = $posting['description'] ?? null;
            if (is_string($description)) {
                $plain = str_replace(['</p>', '</li>', '<br>', '<br/>', '<br />'], ' ', $description);
                $text = html_entity_decode(strip_tags($plain), ENT_QUOTES | ENT_HTML5, 'UTF-8');
                if (preg_match('/Навыки:\s*(.{1,200}?)(?:\.\s|\.?$)/us', $text, $matches) === 1) {
                    foreach (explode(',', $matches[1]) as $part) {
                        $items[] = $this->cleanText($part, 40);
                    }
                }
            }
        }

        $result = [];
        $seen = [];
        foreach ($items as $item) {
            if ($item === '') {
                continue;
            }
            $key = mb_strtolower($item);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $result[] = $item;
            if (count($result) >= self::MAX_STACK) {
                break;
            }
        }

        return $result;
    }

    private function cleanText(mixed $value, int $maxLength): string
    {
        if (!is_string($value)) {
            return '';
        }
        $text = html_entity_decode(strip_tags($value), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = preg_replace('/[\s\x{00A0}]+/u', ' ', $text) ?? $text;
        $text = trim($text);
        if (mb_strlen($text) > $maxLength) {
            $text = rtrim(mb_substr($text, 0, $maxLength));
        }

        return $text;
    }

    private function unreachable(): ApiException
    {
        return new ApiException(
            502,
            'VACANCY_UNREACHABLE',
            'Не удалось открыть страницу вакансии: возможно, она удалена или сайт временно недоступен. Ссылка сохранена — заполните поля вручную.'
        );
    }
}
