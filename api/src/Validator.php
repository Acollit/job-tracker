<?php

declare(strict_types=1);

final class Validator
{
    public const STATUSES = ['found', 'applied', 'test', 'screening', 'interview', 'offer', 'rejected', 'withdrawn'];
    public const CURRENCIES = ['RUB', 'USD', 'EUR', 'KZT', 'BYN'];
    public const DEMO_EMAIL = 'demo@otkliki.local';
    public const MAX_IMPORT_ITEMS = 500;

    /**
     * @return array<string, mixed>
     */
    public static function defaults(): array
    {
        return [
            'company' => '',
            'position' => '',
            'source' => '',
            'vacancyUrl' => '',
            'salaryMin' => null,
            'salaryMax' => null,
            'currency' => 'RUB',
            'stack' => [],
            'location' => '',
            'contacts' => '',
            'notes' => '',
            'appliedAt' => null,
            'nextActionAt' => null,
            'nextActionNote' => '',
        ];
    }

    /**
     * @param array<string, mixed> $input
     * @return array{email: string, password: string, name: string}
     */
    public static function registration(array $input): array
    {
        $fields = [];
        $email = self::email($input['email'] ?? null, $fields);
        if ($email === self::DEMO_EMAIL) {
            $fields['email'] = 'Этот email зарезервирован для демо-аккаунта';
        }

        $password = $input['password'] ?? null;
        if (!is_string($password) || strlen($password) < 8 || strlen($password) > 72) {
            $fields['password'] = 'Пароль должен быть от 8 до 72 символов';
        }

        $name = $input['name'] ?? '';
        if (!is_string($name)) {
            $fields['name'] = 'Некорректное имя';
            $name = '';
        }
        $name = trim((string) preg_replace('/\s+/u', ' ', $name));
        if (mb_strlen($name) > 80) {
            $fields['name'] = 'Не более 80 символов';
        }

        if ($fields !== []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Проверьте правильность заполнения полей', $fields);
        }

        return ['email' => $email, 'password' => (string) $password, 'name' => $name];
    }

    /**
     * @param array<string, mixed> $input
     * @return array{email: string, password: string}
     */
    public static function login(array $input): array
    {
        $fields = [];
        $email = self::email($input['email'] ?? null, $fields);
        $password = $input['password'] ?? null;
        if (!is_string($password) || $password === '') {
            $fields['password'] = 'Введите пароль';
        }

        if ($fields !== []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Проверьте правильность заполнения полей', $fields);
        }

        return ['email' => $email, 'password' => (string) $password];
    }

    /**
     * @param array<string, mixed> $input
     */
    public static function vacancyPreviewUrl(array $input): string
    {
        $fields = [];
        $url = $input['url'] ?? null;
        if (!is_string($url) || trim($url) === '') {
            $fields['url'] = 'Вставьте ссылку на вакансию';
            $url = '';
        } else {
            $url = trim($url);
            $scheme = strtolower((string) parse_url($url, PHP_URL_SCHEME));
            $host = (string) parse_url($url, PHP_URL_HOST);
            if (strlen($url) > 500) {
                $fields['url'] = 'Не более 500 символов';
            } elseif (!filter_var($url, FILTER_VALIDATE_URL) || !in_array($scheme, ['http', 'https'], true) || $host === '') {
                $fields['url'] = 'Укажите корректную ссылку (http:// или https://)';
            }
        }

        if ($fields !== []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Проверьте правильность заполнения полей', $fields);
        }

        return $url;
    }

    /**
     * @param array<string, mixed> $input
     * @param array<string, mixed> $existing
     * @return array<string, mixed>
     */
    public static function application(array $input, array $existing = [], bool $creating = true): array
    {
        $existing = array_merge(self::defaults(), $existing);
        $fields = [];

        $raw = static fn (string $key): mixed => array_key_exists($key, $input) ? $input[$key] : $existing[$key];

        $text = static function (string $key, int $max, bool $required = false, string $requiredMessage = '') use ($raw, &$fields): string {
            $value = $raw($key);
            if ($value === null) {
                $value = '';
            }
            if (!is_string($value)) {
                $fields[$key] = 'Ожидается строка';

                return '';
            }
            $value = trim($value);
            if ($required && $value === '') {
                $fields[$key] = $requiredMessage;

                return '';
            }
            if (mb_strlen($value) > $max) {
                $fields[$key] = "Не более {$max} символов";

                return '';
            }

            return $value;
        };

        $data = [];
        $data['company'] = $text('company', 120, true, 'Укажите компанию');
        $data['position'] = $text('position', 120, true, 'Укажите должность');
        $data['source'] = $text('source', 60);
        $data['location'] = $text('location', 120);
        $data['contacts'] = $text('contacts', 1000);
        $data['notes'] = $text('notes', 5000);
        $data['nextActionNote'] = $text('nextActionNote', 200);

        $url = $raw('vacancyUrl');
        if ($url === null) {
            $url = '';
        }
        if (!is_string($url)) {
            $fields['vacancyUrl'] = 'Ожидается строка';
            $url = '';
        }
        $url = trim($url);
        if ($url !== '') {
            $scheme = strtolower((string) parse_url($url, PHP_URL_SCHEME));
            $host = (string) parse_url($url, PHP_URL_HOST);
            if (strlen($url) > 500) {
                $fields['vacancyUrl'] = 'Не более 500 символов';
            } elseif (!filter_var($url, FILTER_VALIDATE_URL) || !in_array($scheme, ['http', 'https'], true) || $host === '') {
                $fields['vacancyUrl'] = 'Укажите корректную ссылку (http:// или https://)';
            }
        }
        $data['vacancyUrl'] = $url;

        $salary = static function (string $key) use ($raw, &$fields): ?int {
            $value = $raw($key);
            if ($value === null || $value === '') {
                return null;
            }
            if (is_string($value)) {
                $value = trim($value);
                if ($value === '') {
                    return null;
                }
                if (!preg_match('/^-?\d+$/', $value)) {
                    $fields[$key] = 'Введите целое число';

                    return null;
                }
                $value = (int) $value;
            }
            if (!is_int($value)) {
                $fields[$key] = 'Введите целое число';

                return null;
            }
            if ($value < 0 || $value > 100000000) {
                $fields[$key] = 'Допустимо от 0 до 100 000 000';

                return null;
            }

            return $value;
        };
        $data['salaryMin'] = $salary('salaryMin');
        $data['salaryMax'] = $salary('salaryMax');

        $currency = $raw('currency');
        $currency = is_string($currency) ? strtoupper(trim($currency)) : '';
        if (!in_array($currency, self::CURRENCIES, true)) {
            $fields['currency'] = 'Выберите валюту';
            $currency = 'RUB';
        }
        $data['currency'] = $currency;

        $stack = $raw('stack');
        if (is_string($stack)) {
            $stack = $stack === '' ? [] : explode(',', $stack);
        }
        if (!is_array($stack)) {
            $fields['stack'] = 'Ожидается список технологий';
            $stack = [];
        }
        $cleanStack = [];
        $stackError = null;
        foreach ($stack as $item) {
            if (!is_string($item)) {
                $stackError = 'Ожидается список строк';
                break;
            }
            $item = trim($item);
            if ($item === '') {
                continue;
            }
            if (mb_strlen($item) > 40) {
                $stackError = 'Каждая технология — не более 40 символов';
                break;
            }
            $cleanStack[mb_strtolower($item)] ??= $item;
        }
        if ($stackError !== null) {
            $fields['stack'] = $stackError;
        } elseif (count($cleanStack) > 30) {
            $fields['stack'] = 'Не более 30 технологий';
        }
        $data['stack'] = array_values($cleanStack);

        $date = static function (string $key) use ($raw, &$fields): ?string {
            $value = $raw($key);
            if ($value === null || $value === '') {
                return null;
            }
            if (!is_string($value) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
                $fields[$key] = 'Дата в формате ГГГГ-ММ-ДД';

                return null;
            }

            return $value;
        };
        $data['appliedAt'] = $date('appliedAt');
        $data['nextActionAt'] = $date('nextActionAt');

        if (
            !isset($fields['salaryMin'], $fields['salaryMax'])
            && $data['salaryMin'] !== null
            && $data['salaryMax'] !== null
            && $data['salaryMin'] > $data['salaryMax']
        ) {
            $fields['salaryMax'] = 'Минимум не может быть больше максимума';
        }

        if ($fields !== []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Проверьте правильность заполнения полей', $fields);
        }

        return $data;
    }

    /**
     * @param array<string, string> $fields
     */
    public static function statusValue(mixed $raw, array &$fields, string $key = 'status'): ?string
    {
        if (!is_string($raw) || !in_array($raw, self::STATUSES, true)) {
            $fields[$key] = 'Недопустимый статус';

            return null;
        }

        return $raw;
    }

    /**
     * @param array<string, mixed> $input
     * @return array{status: string, note: string}
     */
    public static function statusChange(array $input): array
    {
        $fields = [];
        $status = self::statusValue($input['status'] ?? null, $fields);
        $note = $input['note'] ?? '';
        if ($note === null) {
            $note = '';
        }
        if (!is_string($note)) {
            $fields['note'] = 'Ожидается строка';
            $note = '';
        }
        $note = trim($note);
        if (mb_strlen($note) > 300) {
            $fields['note'] = 'Не более 300 символов';
        }

        if ($fields !== [] || $status === null) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Проверьте правильность заполнения полей', $fields);
        }

        return ['status' => $status, 'note' => $note];
    }

    /**
     * @param array<string, mixed> $input
     * @return list<array<string, mixed>>
     */
    public static function import(array $input): array
    {
        $rows = $input['applications'] ?? null;
        if (!is_array($rows) || !array_is_list($rows)) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Ожидается JSON с массивом applications', [
                'applications' => 'Ожидается массив откликов',
            ]);
        }
        if ($rows === []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Файл не содержит откликов', [
                'applications' => 'Массив откликов пуст',
            ]);
        }
        if (count($rows) > self::MAX_IMPORT_ITEMS) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Слишком много откликов для одного импорта', [
                'applications' => 'Не более ' . self::MAX_IMPORT_ITEMS . ' откликов за раз',
            ]);
        }

        $normalized = [];
        $errors = [];
        foreach ($rows as $index => $row) {
            if (!is_array($row)) {
                $errors["applications.{$index}"] = 'Ожидается объект отклика';
                continue;
            }

            $rowErrors = [];
            $data = null;
            try {
                $data = self::application($row, self::defaults(), true);
            } catch (ApiException $exception) {
                $rowErrors = $exception->fields;
            }

            $statusFields = [];
            $status = array_key_exists('status', $row)
                ? self::statusValue($row['status'], $statusFields)
                : 'found';
            $rowErrors = array_merge($rowErrors, $statusFields);

            $history = null;
            if (array_key_exists('history', $row) && $row['history'] !== null) {
                $historyError = null;
                $history = self::importHistory($row['history'], $status ?? '', $historyError);
                if ($historyError !== null) {
                    $rowErrors['history'] = $historyError;
                }
            }

            if ($rowErrors !== [] || $data === null || $status === null) {
                foreach ($rowErrors as $field => $message) {
                    $errors["applications.{$index}.{$field}"] = $message;
                }
                continue;
            }

            $data['status'] = $status;
            $data['history'] = $history;
            $normalized[] = $data;
        }

        if ($errors !== []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Импорт не выполнен: исправьте ошибки в данных', $errors);
        }

        return $normalized;
    }

    /**
     * @return list<array{fromStatus: ?string, toStatus: string, note: string, changedAt: string}>|null
     */
    private static function importHistory(mixed $raw, string $status, ?string &$error): ?array
    {
        if (!is_array($raw) || !array_is_list($raw) || $raw === []) {
            $error = 'История должна быть непустым массивом';

            return null;
        }
        if (count($raw) > 200) {
            $error = 'В истории не может быть больше 200 событий';

            return null;
        }

        $events = [];
        $previousTs = null;
        foreach ($raw as $event) {
            if (!is_array($event)) {
                $error = 'Каждое событие истории должно быть объектом';

                return null;
            }
            $toFields = [];
            $to = isset($event['toStatus']) ? self::statusValue($event['toStatus'], $toFields, 'toStatus') : null;
            if ($to === null) {
                $error = 'Недопустимый статус в истории';

                return null;
            }
            $from = $event['fromStatus'] ?? null;
            if ($from !== null) {
                $fromFields = [];
                $from = self::statusValue($from, $fromFields, 'fromStatus');
                if ($from === null) {
                    $error = 'Недопустимый предыдущий статус в истории';

                    return null;
                }
            }
            $changedAt = $event['changedAt'] ?? null;
            if (
                !is_string($changedAt)
                || !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/', $changedAt)
                || strtotime($changedAt) === false
            ) {
                $error = 'Дата события истории должна быть в формате ISO 8601';

                return null;
            }
            $timestamp = (int) strtotime($changedAt);
            if ($previousTs !== null && $timestamp < $previousTs) {
                $error = 'События истории должны идти по возрастанию даты';

                return null;
            }
            $previousTs = $timestamp;

            $note = $event['note'] ?? '';
            if (!is_string($note) || mb_strlen(trim($note)) > 300) {
                $error = 'Комментарий к событию истории — строка до 300 символов';

                return null;
            }

            $events[] = [
                'fromStatus' => $from,
                'toStatus' => $to,
                'note' => trim($note),
                'changedAt' => $changedAt,
            ];
        }

        if ($events[count($events) - 1]['toStatus'] !== $status) {
            $error = 'Последний статус в истории должен совпадать со статусом отклика';

            return null;
        }

        return $events;
    }

    /**
     * @param array<string, string> $fields
     */
    private static function email(mixed $raw, array &$fields): string
    {
        if (!is_string($raw)) {
            $fields['email'] = 'Введите корректный email';

            return '';
        }
        $email = mb_strtolower(trim($raw));
        if ($email === '' || mb_strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            $fields['email'] = 'Введите корректный email';

            return '';
        }

        return $email;
    }
}
