<?php

declare(strict_types=1);

final class ApplicationRepository
{
    public const ACTIVE_STATUSES = ['found', 'applied', 'test', 'screening', 'interview'];
    public const APPLIED_PLUS_STATUSES = ['applied', 'test', 'screening', 'interview', 'offer'];
    private const SORT_FIELDS = ['relevance', 'updatedAt', 'createdAt', 'company', 'position', 'status', 'nextActionAt', 'appliedAt', 'salaryMin', 'salaryMax'];
    private const DEFAULT_ASC_SORTS = ['company', 'position', 'nextActionAt', 'appliedAt'];

    public function __construct(private PDO $pdo)
    {
    }

    /**
     * @return array<string, string>
     */
    public static function statusLabels(): array
    {
        return [
            'found' => 'Найдено',
            'applied' => 'Отклик отправлен',
            'test' => 'Тестовое задание',
            'screening' => 'Скрининг',
            'interview' => 'Интервью',
            'offer' => 'Оффер',
            'rejected' => 'Отказ',
            'withdrawn' => 'Отозван',
        ];
    }

    public static function canTransition(string $from, string $to): bool
    {
        if ($from === $to || !in_array($to, Validator::STATUSES, true) || !in_array($from, Validator::STATUSES, true)) {
            return false;
        }
        if ($from === 'offer') {
            return $to === 'withdrawn';
        }
        if (in_array($from, ['rejected', 'withdrawn'], true)) {
            return in_array($to, self::ACTIVE_STATUSES, true);
        }
        if ($to === 'offer') {
            return in_array($from, ['screening', 'interview'], true);
        }

        // Внутри активной воронки можно двигаться вперёд и назад, а также закрыть отклик.
        return true;
    }

    /**
     * @param array<string, mixed> $query
     * @return array<string, mixed>
     */
    public function list(int $userId, array $query): array
    {
        $all = $this->fetchAll($userId);

        $sources = [];
        foreach ($all as $application) {
            if ($application['source'] !== '') {
                $sources[$application['source']] = true;
            }
        }
        $sourceList = array_keys($sources);
        sort($sourceList, SORT_NATURAL | SORT_FLAG_CASE);

        $search = isset($query['q']) && is_string($query['q']) ? trim($query['q']) : '';
        if (mb_strlen($search) > 100) {
            $search = mb_substr($search, 0, 100);
        }
        $searchTerms = $search !== '' ? self::searchTerms($search) : [];
        $searchMatches = $search !== '' ? $this->searchMatches($userId, $searchTerms) : [];

        $statusFilter = [];
        $rawStatus = $query['status'] ?? '';
        if (is_string($rawStatus) && trim($rawStatus) !== '') {
            foreach (explode(',', $rawStatus) as $status) {
                $status = trim($status);
                if (in_array($status, Validator::STATUSES, true)) {
                    $statusFilter[$status] = true;
                }
            }
        }

        $source = isset($query['source']) && is_string($query['source']) ? trim($query['source']) : '';

        $filtered = [];
        foreach ($all as $application) {
            if ($search !== '' && !isset($searchMatches[$application['id']])) {
                continue;
            }
            if ($statusFilter !== [] && !isset($statusFilter[$application['status']])) {
                continue;
            }
            if ($source !== '' && $application['source'] !== $source) {
                continue;
            }
            $filtered[] = $application;
        }

        $sort = isset($query['sort']) && is_string($query['sort']) && in_array($query['sort'], self::SORT_FIELDS, true)
            ? $query['sort']
            : ($search !== '' ? 'relevance' : 'updatedAt');
        if ($sort === 'relevance' && $search === '') {
            $sort = 'updatedAt';
        }
        $order = isset($query['order']) && is_string($query['order']) ? strtolower($query['order']) : '';
        if (!in_array($order, ['asc', 'desc'], true)) {
            $order = in_array($sort, self::DEFAULT_ASC_SORTS, true) ? 'asc' : 'desc';
        }

        if ($sort === 'relevance') {
            // bm25 в SQLite тем меньше, чем выше совпадение; при order=desc лучшие идут первыми.
            usort($filtered, fn (array $a, array $b): int => $this->compareRelevance($a, $b, $searchMatches, $order));
        } else {
            usort($filtered, fn (array $a, array $b): int => $this->compare($a, $b, $sort, $order));
        }

        $total = count($filtered);
        $perPageRaw = $query['perPage'] ?? $query['per_page'] ?? 20;
        $perPage = is_numeric($perPageRaw) ? (int) $perPageRaw : 20;
        $perPage = max(1, min(200, $perPage));
        $page = isset($query['page']) && is_numeric($query['page']) ? max(1, (int) $query['page']) : 1;
        $pages = max(1, (int) ceil($total / $perPage));
        $page = min($page, $pages);

        $items = array_slice($filtered, ($page - 1) * $perPage, $perPage);

        $result = [
            'items' => $items,
            'total' => $total,
            'page' => $page,
            'perPage' => $perPage,
            'pages' => $pages,
            'facets' => ['sources' => $sourceList],
        ];

        if ($search !== '') {
            $snippets = [];
            foreach ($items as $application) {
                $match = $searchMatches[$application['id']] ?? null;
                if (is_array($match) && $match['notesSnippet'] !== null) {
                    $snippets[(string) $application['id']] = $match['notesSnippet'];
                }
            }
            $result['search'] = [
                'terms' => $searchTerms,
                'snippets' => (object) $snippets,
            ];
        }

        return $result;
    }

    /**
     * @return array<string, mixed>
     */
    public function find(int $userId, int $id): array
    {
        $statement = $this->pdo->prepare('SELECT * FROM applications WHERE id = ? AND user_id = ?');
        $statement->execute([$id, $userId]);
        $row = $statement->fetch();
        if ($row === false) {
            throw new ApiException(404, 'NOT_FOUND', 'Отклик не найден');
        }

        $application = $this->mapRow($row);
        $application['history'] = $this->history($id);

        return $application;
    }

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function create(int $userId, array $input): array
    {
        $fieldErrors = [];
        $data = null;
        try {
            $data = Validator::application($input, Validator::defaults(), true);
        } catch (ApiException $exception) {
            $fieldErrors = $exception->fields;
        }

        $status = 'found';
        if (array_key_exists('status', $input)) {
            $status = Validator::statusValue($input['status'], $fieldErrors);
        }
        if ($fieldErrors !== [] || $data === null || $status === null) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Проверьте правильность заполнения полей', $fieldErrors);
        }

        $now = gmdate('c');
        if ($data['appliedAt'] === null && in_array($status, self::APPLIED_PLUS_STATUSES, true)) {
            $data['appliedAt'] = gmdate('Y-m-d');
        }

        $this->pdo->beginTransaction();
        try {
            $this->insertApplication($userId, $status, $data, $now, $now);
            $id = (int) $this->pdo->lastInsertId();
            $this->insertHistory($id, null, $status, '', $now);
            $this->pdo->commit();
        } catch (Throwable $exception) {
            $this->pdo->rollBack();
            throw $exception;
        }

        return $this->find($userId, $id);
    }

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function update(int $userId, int $id, array $input): array
    {
        $existing = $this->find($userId, $id);
        if (array_key_exists('status', $input)) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Статус меняется отдельным действием', [
                'status' => 'Используйте смену статуса',
            ]);
        }

        $data = Validator::application($input, $existing, false);
        $now = gmdate('c');

        $statement = $this->pdo->prepare(
            'UPDATE applications SET company = ?, position = ?, source = ?, vacancy_url = ?, salary_min = ?, salary_max = ?,
             currency = ?, stack = ?, location = ?, contacts = ?, notes = ?, applied_at = ?, next_action_at = ?,
             next_action_note = ?, updated_at = ? WHERE id = ? AND user_id = ?'
        );
        $statement->execute([
            $data['company'],
            $data['position'],
            $data['source'],
            $data['vacancyUrl'],
            $data['salaryMin'],
            $data['salaryMax'],
            $data['currency'],
            json_encode($data['stack'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            $data['location'],
            $data['contacts'],
            $data['notes'],
            $data['appliedAt'],
            $data['nextActionAt'],
            $data['nextActionNote'],
            $now,
            $id,
            $userId,
        ]);

        return $this->find($userId, $id);
    }

    public function delete(int $userId, int $id): void
    {
        $statement = $this->pdo->prepare('DELETE FROM applications WHERE id = ? AND user_id = ?');
        $statement->execute([$id, $userId]);
        if ($statement->rowCount() === 0) {
            throw new ApiException(404, 'NOT_FOUND', 'Отклик не найден');
        }
    }

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function changeStatus(int $userId, int $id, array $input): array
    {
        $payload = Validator::statusChange($input);
        $existing = $this->find($userId, $id);
        $from = (string) $existing['status'];
        $to = $payload['status'];

        if ($from === $to) {
            throw new ApiException(422, 'SAME_STATUS', 'Отклик уже находится в этом статусе', [
                'status' => 'Статус уже выбран',
            ]);
        }
        if (!self::canTransition($from, $to)) {
            $labels = self::statusLabels();
            throw new ApiException(
                422,
                'INVALID_TRANSITION',
                'Нельзя перевести отклик из статуса «' . ($labels[$from] ?? $from) . '» в «' . ($labels[$to] ?? $to) . '»',
                ['status' => 'Недопустимый переход статуса']
            );
        }

        $now = gmdate('c');
        $appliedAt = $existing['appliedAt'];
        if ($appliedAt === null && in_array($to, self::APPLIED_PLUS_STATUSES, true)) {
            $appliedAt = gmdate('Y-m-d');
        }

        $this->pdo->beginTransaction();
        try {
            $statement = $this->pdo->prepare(
                'UPDATE applications SET status = ?, applied_at = ?, updated_at = ? WHERE id = ? AND user_id = ?'
            );
            $statement->execute([$to, $appliedAt, $now, $id, $userId]);
            $this->insertHistory($id, $from, $to, $payload['note'], $now);
            $this->pdo->commit();
        } catch (Throwable $exception) {
            $this->pdo->rollBack();
            throw $exception;
        }

        return $this->find($userId, $id);
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function allForExport(int $userId): array
    {
        $applications = $this->fetchAll($userId);
        usort($applications, static fn (array $a, array $b): int => $a['id'] <=> $b['id']);

        return array_map(function (array $application): array {
            $history = array_map(static fn (array $event): array => [
                'fromStatus' => $event['fromStatus'],
                'toStatus' => $event['toStatus'],
                'note' => $event['note'],
                'changedAt' => $event['changedAt'],
            ], $this->history($application['id']));
            unset($application['id']);
            $application['history'] = $history;

            return $application;
        }, $applications);
    }

    /**
     * Ищет уже сохранённые отклики пользователя по ссылкам на вакансии.
     * Нужно поиску hh.ru, чтобы помечать вакансии, которые уже есть в трекере.
     *
     * @param list<string> $urls
     * @return array<string, int> ссылка на вакансию => id отклика
     */
    public function trackedByVacancyUrls(int $userId, array $urls): array
    {
        $urls = array_values(array_unique(array_filter($urls, static fn (mixed $url): bool => is_string($url) && $url !== '')));
        if ($urls === []) {
            return [];
        }
        $urls = array_slice($urls, 0, 100);
        $placeholders = implode(', ', array_fill(0, count($urls), '?'));
        $statement = $this->pdo->prepare(
            "SELECT id, vacancy_url FROM applications WHERE user_id = ? AND vacancy_url IN ({$placeholders}) ORDER BY id ASC"
        );
        $statement->execute(array_merge([$userId], $urls));

        $tracked = [];
        foreach ($statement->fetchAll() as $row) {
            $url = (string) $row['vacancy_url'];
            if (!isset($tracked[$url])) {
                $tracked[$url] = (int) $row['id'];
            }
        }

        return $tracked;
    }

    /**
     * @param array<string, mixed> $input
     */
    public function import(int $userId, array $input): int
    {
        $items = Validator::import($input);
        $now = gmdate('c');
        $today = gmdate('Y-m-d');

        $this->pdo->beginTransaction();
        try {
            foreach ($items as $data) {
                $status = $data['status'];
                $history = $data['history'] ?? null;
                unset($data['status'], $data['history']);

                $createdAt = $now;
                $updatedAt = $now;
                $appliedAt = $data['appliedAt'];
                if (is_array($history) && $history !== []) {
                    $createdAt = $history[0]['changedAt'];
                    $updatedAt = $history[count($history) - 1]['changedAt'];
                    if ($appliedAt === null) {
                        foreach ($history as $event) {
                            if ($event['toStatus'] === 'applied') {
                                $appliedAt = substr($event['changedAt'], 0, 10);
                                break;
                            }
                        }
                    }
                }
                if ($appliedAt === null && in_array($status, self::APPLIED_PLUS_STATUSES, true)) {
                    $appliedAt = $today;
                }
                $data['appliedAt'] = $appliedAt;

                $this->insertApplication($userId, $status, $data, $createdAt, $updatedAt);
                $id = (int) $this->pdo->lastInsertId();

                if (is_array($history) && $history !== []) {
                    foreach ($history as $event) {
                        $this->insertHistory($id, $event['fromStatus'], $event['toStatus'], $event['note'], $event['changedAt']);
                    }
                } else {
                    $this->insertHistory($id, null, $status, '', $now);
                }
            }
            $this->pdo->commit();
        } catch (Throwable $exception) {
            $this->pdo->rollBack();
            throw $exception;
        }

        return count($items);
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function fetchAll(int $userId): array
    {
        $statement = $this->pdo->prepare('SELECT * FROM applications WHERE user_id = ? ORDER BY id DESC');
        $statement->execute([$userId]);

        return array_map(fn (array $row): array => $this->mapRow($row), $statement->fetchAll());
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function history(int $applicationId): array
    {
        $statement = $this->pdo->prepare(
            'SELECT id, from_status, to_status, note, changed_at FROM status_history WHERE application_id = ? ORDER BY changed_at ASC, id ASC'
        );
        $statement->execute([$applicationId]);

        return array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'fromStatus' => $row['from_status'],
            'toStatus' => (string) $row['to_status'],
            'note' => (string) $row['note'],
            'changedAt' => (string) $row['changed_at'],
        ], $statement->fetchAll());
    }

    /**
     * @param array<string, mixed> $data
     */
    private function insertApplication(int $userId, string $status, array $data, string $createdAt, string $updatedAt): void
    {
        $statement = $this->pdo->prepare(
            'INSERT INTO applications (user_id, company, position, status, source, vacancy_url, salary_min, salary_max,
             currency, stack, location, contacts, notes, applied_at, next_action_at, next_action_note, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $statement->execute([
            $userId,
            $data['company'],
            $data['position'],
            $status,
            $data['source'],
            $data['vacancyUrl'],
            $data['salaryMin'],
            $data['salaryMax'],
            $data['currency'],
            json_encode(array_values($data['stack']), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            $data['location'],
            $data['contacts'],
            $data['notes'],
            $data['appliedAt'],
            $data['nextActionAt'],
            $data['nextActionNote'],
            $createdAt,
            $updatedAt,
        ]);
    }

    private function insertHistory(int $applicationId, ?string $from, string $to, string $note, string $changedAt): void
    {
        $statement = $this->pdo->prepare(
            'INSERT INTO status_history (application_id, from_status, to_status, note, changed_at) VALUES (?, ?, ?, ?, ?)'
        );
        $statement->execute([$applicationId, $from, $to, $note, $changedAt]);
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function mapRow(array $row): array
    {
        $stack = json_decode((string) $row['stack'], true);

        return [
            'id' => (int) $row['id'],
            'company' => (string) $row['company'],
            'position' => (string) $row['position'],
            'status' => (string) $row['status'],
            'source' => (string) $row['source'],
            'vacancyUrl' => (string) $row['vacancy_url'],
            'salaryMin' => $row['salary_min'] !== null ? (int) $row['salary_min'] : null,
            'salaryMax' => $row['salary_max'] !== null ? (int) $row['salary_max'] : null,
            'currency' => (string) $row['currency'],
            'stack' => is_array($stack) ? array_values(array_map('strval', $stack)) : [],
            'location' => (string) $row['location'],
            'contacts' => (string) $row['contacts'],
            'notes' => (string) $row['notes'],
            'appliedAt' => $row['applied_at'],
            'nextActionAt' => $row['next_action_at'],
            'nextActionNote' => (string) $row['next_action_note'],
            'createdAt' => (string) $row['created_at'],
            'updatedAt' => (string) $row['updated_at'],
        ];
    }

    /**
     * Токены запроса в нижнем регистре: FTS5 ищет слова и их начало, а не произвольные подстроки.
     *
     * @return list<string>
     */
    private static function searchTerms(string $search): array
    {
        preg_match_all('/[\p{L}\p{N}]+/u', mb_strtolower($search), $matches);
        $terms = [];
        foreach ($matches[0] ?? [] as $token) {
            if (!isset($terms[$token])) {
                $terms[$token] = true;
            }
        }

        return array_keys($terms);
    }

    /**
     * @param list<string> $terms
     * @return array<int, array{relevance: float, notesSnippet: string|null}>
     */
    private function searchMatches(int $userId, array $terms): array
    {
        if ($terms === []) {
            return [];
        }

        // Каждый токен заключён в кавычки и получает префиксный поиск; кавычки внутри невозможны,
        // потому что searchTerms оставляет только буквы и цифры. Несколько слов ищутся по AND.
        $match = implode(' AND ', array_map(static fn (string $term): string => '"' . $term . '"*', $terms));
        $statement = $this->pdo->prepare(<<<'SQL'
            SELECT a.id,
                   bm25(applications_fts, 10.0, 8.0, 2.0, 3.0, 3.0, 1.0, 4.0) AS relevance,
                   snippet(applications_fts, 6, char(1), char(2), '…', 16) AS notes_snippet
            FROM applications_fts
            JOIN applications a ON a.id = applications_fts.rowid
            WHERE applications_fts MATCH ? AND a.user_id = ?
            ORDER BY relevance ASC, a.updated_at DESC, a.id DESC
            SQL);
        $statement->execute([$match, $userId]);

        $matches = [];
        foreach ($statement->fetchAll() as $row) {
            $snippet = (string) $row['notes_snippet'];
            $matches[(int) $row['id']] = [
                'relevance' => (float) $row['relevance'],
                // Маркеры char(1)/char(2) есть только тогда, когда совпадение попало в заметки.
                'notesSnippet' => str_contains($snippet, "\x01")
                    ? trim(str_replace(["\x01", "\x02"], '', $snippet))
                    : null,
            ];
        }

        return $matches;
    }

    /**
     * @param array<string, mixed> $a
     * @param array<string, mixed> $b
     * @param array<int, array{relevance: float, notesSnippet: string|null}> $matches
     */
    private function compareRelevance(array $a, array $b, array $matches, string $order): int
    {
        $ra = $matches[$a['id']]['relevance'] ?? 0.0;
        $rb = $matches[$b['id']]['relevance'] ?? 0.0;
        if ($ra !== $rb) {
            $cmp = $ra <=> $rb;

            return $order === 'asc' ? -$cmp : $cmp;
        }

        $time = strcmp((string) $b['updatedAt'], (string) $a['updatedAt']);
        if ($time !== 0) {
            return $time;
        }

        return $b['id'] <=> $a['id'];
    }

    /**
     * @param array<string, mixed> $a
     * @param array<string, mixed> $b
     */
    private function compare(array $a, array $b, string $field, string $order): int
    {
        $va = $a[$field] ?? null;
        $vb = $b[$field] ?? null;
        if ($va === null && $vb === null) {
            return $b['id'] <=> $a['id'];
        }
        if ($va === null) {
            return 1;
        }
        if ($vb === null) {
            return -1;
        }

        if (in_array($field, ['company', 'position', 'status'], true)) {
            $cmp = strcmp(mb_strtolower((string) $va), mb_strtolower((string) $vb));
            if ($cmp === 0) {
                $cmp = strcmp((string) $va, (string) $vb);
            }
        } elseif (is_int($va) && is_int($vb)) {
            $cmp = $va <=> $vb;
        } else {
            $cmp = strcmp((string) $va, (string) $vb);
        }

        if ($cmp === 0) {
            return $b['id'] <=> $a['id'];
        }

        return $order === 'desc' ? -$cmp : $cmp;
    }
}
