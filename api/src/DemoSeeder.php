<?php

declare(strict_types=1);

/**
 * Генератор демонстрационных данных.
 * Все компании, зарплаты, заметки и события здесь вымышлены и нужны только для демо-аккаунта.
 */
final class DemoSeeder
{
    public function __construct(private PDO $pdo)
    {
    }

    public function seedIfEmpty(int $userId): void
    {
        $statement = $this->pdo->prepare('SELECT COUNT(*) FROM applications WHERE user_id = ?');
        $statement->execute([$userId]);
        if ((int) $statement->fetchColumn() === 0) {
            $this->resetDemo($userId);
        }
    }

    public function resetDemo(int $userId): void
    {
        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare(
                'DELETE FROM status_history WHERE application_id IN (SELECT id FROM applications WHERE user_id = ?)'
            )->execute([$userId]);
            $this->pdo->prepare('DELETE FROM applications WHERE user_id = ?')->execute([$userId]);
            $this->seed($userId);
            $this->pdo->commit();
        } catch (Throwable $exception) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $exception;
        }
    }

    private function seed(int $userId): void
    {
        $utc = new DateTimeZone('UTC');
        $today = new DateTimeImmutable('today', $utc);

        $insertApplication = $this->pdo->prepare(
            'INSERT INTO applications (user_id, company, position, status, source, vacancy_url, salary_min, salary_max,
             currency, stack, location, contacts, notes, applied_at, next_action_at, next_action_note, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $insertHistory = $this->pdo->prepare(
            'INSERT INTO status_history (application_id, from_status, to_status, note, changed_at) VALUES (?, ?, ?, ?, ?)'
        );

        foreach ($this->seedApplications() as $index => $seed) {
            $previous = null;
            $createdAt = null;
            $updatedAt = null;
            $appliedAt = null;
            $events = [];
            foreach ($seed['timeline'] as $stepIndex => $step) {
                [$toStatus, $daysAgo] = $step;
                $note = $step[2] ?? '';
                // Время событий разводим по минутам, чтобы история шла строго по порядку.
                $at = $today->modify("-{$daysAgo} days")->setTime(9, 0)->modify('+' . ($index * 3 + $stepIndex) . ' minutes');
                $timestamp = $at->format('c');
                $createdAt ??= $timestamp;
                $updatedAt = $timestamp;
                if ($toStatus === 'applied' && $appliedAt === null) {
                    $appliedAt = $at->format('Y-m-d');
                }
                $events[] = ['from' => $previous, 'to' => $toStatus, 'note' => $note, 'at' => $timestamp];
                $previous = $toStatus;
            }

            $status = (string) $previous;
            $nextActionAt = null;
            $nextActionNote = '';
            if (($seed['nextAction'] ?? null) !== null) {
                [$offset, $nextActionNote] = $seed['nextAction'];
                $nextActionAt = $today->modify(($offset >= 0 ? '+' : '') . $offset . ' days')->format('Y-m-d');
            }

            $insertApplication->execute([
                $userId,
                $seed['company'],
                $seed['position'],
                $status,
                $seed['source'] ?? '',
                $seed['vacancyUrl'] ?? '',
                $seed['salaryMin'] ?? null,
                $seed['salaryMax'] ?? null,
                $seed['currency'] ?? 'RUB',
                json_encode($seed['stack'] ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                $seed['location'] ?? '',
                $seed['contacts'] ?? '',
                $seed['notes'] ?? '',
                $appliedAt,
                $nextActionAt,
                $nextActionNote,
                $createdAt,
                $updatedAt,
            ]);
            $applicationId = (int) $this->pdo->lastInsertId();

            foreach ($events as $event) {
                $insertHistory->execute([
                    $applicationId,
                    $event['from'],
                    $event['to'],
                    $event['note'],
                    $event['at'],
                ]);
            }
        }
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function seedApplications(): array
    {
        return [
            [
                'company' => 'Альфа Код',
                'position' => 'Frontend-разработчик (React)',
                'source' => 'hh.ru',
                'vacancyUrl' => 'https://example.com/demo/alfa-kod',
                'salaryMin' => 180000,
                'salaryMax' => 220000,
                'stack' => ['React', 'TypeScript', 'Redux Toolkit'],
                'location' => 'Москва · удалённо',
                'contacts' => 'Ирина, HR (демо) — Telegram @demo_irina',
                'notes' => 'Демо-запись: продуктовая команда, интервью в два этапа, есть тестовое задание.',
                'timeline' => [
                    ['found', 32],
                    ['applied', 31, 'Отклик с сопроводительным письмом'],
                    ['test', 24, 'Тестовое: SPA-дашборд на React'],
                    ['screening', 18],
                    ['interview', 9, 'Техническое интервью с тимлидом'],
                    ['offer', 2, 'Оффер получен, обсуждаем условия'],
                ],
                'nextAction' => null,
            ],
            [
                'company' => 'Северный Ветер',
                'position' => 'React-разработчик',
                'source' => 'Хабр Карьера',
                'salaryMin' => 160000,
                'salaryMax' => 200000,
                'stack' => ['React', 'TypeScript', 'React Router'],
                'location' => 'Санкт-Петербург · гибрид',
                'contacts' => 'Алексей, тимлид (демо)',
                'notes' => 'Демо-запись: обещали обратную связь в течение недели после интервью.',
                'timeline' => [
                    ['found', 25],
                    ['applied', 24],
                    ['test', 17, 'Тестовое: таблица с фильтрами'],
                    ['screening', 12],
                    ['interview', 5],
                    ['rejected', 1, 'Отказ после интервью: не хватило опыта с SSR'],
                ],
                'nextAction' => null,
            ],
            [
                'company' => 'Полярная Студия',
                'position' => 'Frontend-разработчик (React)',
                'source' => 'hh.ru',
                'vacancyUrl' => 'https://example.com/demo/polyarnaya-studiya',
                'salaryMin' => 150000,
                'salaryMax' => 190000,
                'stack' => ['React', 'TypeScript', 'RTK Query', 'Tailwind CSS'],
                'location' => 'Удалённо',
                'contacts' => 'Мария, рекрутер (демо)',
                'notes' => 'Демо-запись: студия делает интерфейсы для маркетплейсов.',
                'timeline' => [
                    ['found', 15],
                    ['applied', 14],
                    ['test', 9, 'Тестовое: карточка товара с корзиной'],
                    ['screening', 6],
                    ['interview', 2, 'Интервью с руководителем направления'],
                ],
                'nextAction' => [1, 'Поблагодарить за интервью и уточнить сроки решения'],
            ],
            [
                'company' => 'Квант Софт',
                'position' => 'Junior Frontend Developer',
                'source' => 'Telegram',
                'salaryMin' => 90000,
                'salaryMax' => 120000,
                'stack' => ['React', 'JavaScript', 'SCSS'],
                'location' => 'Казань · удалённо',
                'contacts' => 'Дмитрий, HR (демо) — @demo_dmitry',
                'notes' => 'Демо-запись: вакансия из дружественного канала, отклик без резюме.',
                'timeline' => [
                    ['found', 10],
                    ['applied', 9],
                    ['screening', 4, 'Созвон с рекрутером на 20 минут'],
                    ['interview', 1, 'Интервью с командой'],
                ],
                'nextAction' => [0, 'Отправить тестовое задание (дедлайн сегодня)'],
            ],
            [
                'company' => 'Маяк Диджитал',
                'position' => 'Frontend-разработчик (React)',
                'source' => 'Хабр Карьера',
                'vacancyUrl' => 'https://example.com/demo/mayak-digital',
                'salaryMin' => 120000,
                'salaryMax' => 150000,
                'stack' => ['React', 'TypeScript', 'Zod'],
                'location' => 'Удалённо',
                'contacts' => 'Ольга, рекрутер (демо)',
                'notes' => 'Демо-запись: тестовое на React Hook Form и валидацию.',
                'timeline' => [
                    ['found', 8],
                    ['applied', 7],
                    ['test', 3, 'Отправил тестовое задание'],
                ],
                'nextAction' => [2, 'Созвон по тестовому заданию'],
            ],
            [
                'company' => 'Атлас Технологии',
                'position' => 'Frontend-инженер',
                'source' => 'Сайт компании',
                'salaryMin' => 140000,
                'salaryMax' => 170000,
                'stack' => ['React', 'TypeScript', 'Vite'],
                'location' => 'Москва · гибрид',
                'contacts' => 'Пётр, Hiring Manager (демо)',
                'notes' => 'Демо-запись: отклик через форму на карьерном сайте.',
                'timeline' => [
                    ['found', 7],
                    ['applied', 6],
                    ['screening', 2, 'Ответила HR, задала вопросы по опыту'],
                ],
                'nextAction' => [1, 'Ответить на вопросы рекрутера'],
            ],
            [
                'company' => 'Синяя Птица',
                'position' => 'React-разработчик (международный проект)',
                'source' => 'LinkedIn',
                'salaryMin' => 1500,
                'salaryMax' => 2500,
                'currency' => 'USD',
                'stack' => ['React', 'TypeScript', 'Next.js'],
                'location' => 'Удалённо',
                'contacts' => 'Anna, recruiter (демо)',
                'notes' => 'Демо-запись: английский B2, созвон в Zoom.',
                'timeline' => [
                    ['found', 5],
                    ['applied', 4],
                ],
                'nextAction' => [2, 'Напомнить рекрутеру о себе'],
            ],
            [
                'company' => 'ТехноПолис',
                'position' => 'Junior Frontend Developer',
                'source' => 'hh.ru',
                'salaryMin' => 80000,
                'salaryMax' => 110000,
                'stack' => ['React', 'JavaScript', 'HTML', 'CSS'],
                'location' => 'Екатеринбург · удалённо',
                'contacts' => 'Служба подбора (демо)',
                'notes' => 'Демо-запись: быстрое собеседование, без тестового.',
                'timeline' => [
                    ['found', 4],
                    ['applied', 3],
                ],
                'nextAction' => [-1, 'Уточнить статус отклика'],
            ],
            [
                'company' => 'Облачный Берег',
                'position' => 'Frontend-разработчик (React)',
                'source' => 'hh.ru',
                'salaryMin' => 150000,
                'salaryMax' => 180000,
                'stack' => ['React', 'TypeScript'],
                'location' => 'Удалённо',
                'contacts' => '',
                'notes' => 'Демо-запись: вакансия закрылась через два дня после отклика.',
                'timeline' => [
                    ['found', 6],
                    ['applied', 5],
                    ['rejected', 2, 'Автоотказ: вакансия закрыта'],
                ],
                'nextAction' => null,
            ],
            [
                'company' => 'Умный Склад',
                'position' => 'Frontend-разработчик',
                'source' => 'Рекомендация',
                'salaryMin' => 120000,
                'salaryMax' => 140000,
                'stack' => ['React', 'Redux', 'SCSS'],
                'location' => 'Новосибирск · офис',
                'contacts' => 'Рекомендация от однокурсника (демо)',
                'notes' => 'Демо-запись: передумал после уточнения условий.',
                'timeline' => [
                    ['found', 12],
                    ['applied', 11, 'Отклик по рекомендации'],
                    ['withdrawn', 8, 'Передумал: офис в другом городе'],
                ],
                'nextAction' => null,
            ],
            [
                'company' => 'Студия Пиксель',
                'position' => 'Junior React Developer',
                'source' => 'Telegram',
                'vacancyUrl' => 'https://example.com/demo/studiya-piksel',
                'salaryMin' => 70000,
                'salaryMax' => 90000,
                'stack' => ['React', 'TypeScript', 'Figma'],
                'location' => 'Удалённо',
                'contacts' => 'Канал вакансий (демо)',
                'notes' => 'Демо-запись: небольшая студия, портфолио важнее резюме.',
                'timeline' => [
                    ['found', 3],
                ],
                'nextAction' => [1, 'Отправить резюме и ссылку на портфолио'],
            ],
            [
                'company' => 'Финтех Лаб',
                'position' => 'Frontend-разработчик (TypeScript)',
                'source' => 'Хабр Карьера',
                'salaryMin' => 170000,
                'salaryMax' => 210000,
                'stack' => ['TypeScript', 'React', 'Redux Toolkit', 'REST API'],
                'location' => 'Москва · удалённо',
                'contacts' => 'Екатерина, HR (демо)',
                'notes' => 'Демо-запись: банковский продукт, высокие требования к тестам.',
                'timeline' => [
                    ['found', 2],
                    ['applied', 1],
                ],
                'nextAction' => [5, 'Проверить, прочитано ли резюме'],
            ],
            [
                'company' => 'Роботика Плюс',
                'position' => 'Frontend-разработчик',
                'source' => 'Сайт компании',
                'salaryMin' => 130000,
                'salaryMax' => 160000,
                'stack' => ['React', 'JavaScript', 'WebSocket'],
                'location' => 'Удалённо',
                'contacts' => 'Отдел подбора (демо)',
                'notes' => 'Демо-запись: интерфейс оператора для роботов.',
                'timeline' => [
                    ['found', 22],
                    ['applied', 21],
                    ['test', 14],
                    ['screening', 10],
                    ['rejected', 7, 'После скрининга выбрали другого кандидата'],
                ],
                'nextAction' => null,
            ],
            [
                'company' => 'Медиа Кухня',
                'position' => 'Frontend-разработчик (React)',
                'source' => 'hh.ru',
                'vacancyUrl' => 'https://example.com/demo/media-kuhnya',
                'salaryMin' => 100000,
                'salaryMax' => 130000,
                'stack' => ['React', 'TypeScript', 'CSS'],
                'location' => 'Москва · офис',
                'contacts' => 'Антон, тимлид (демо)',
                'notes' => 'Демо-запись: медиапроект, много вёрстки.',
                'timeline' => [
                    ['found', 28],
                    ['applied', 27],
                    ['screening', 23],
                    ['interview', 15],
                    ['withdrawn', 11, 'Не устроили условия: офис 5 дней в неделю'],
                ],
                'nextAction' => null,
            ],
            [
                'company' => 'Вектор Данных',
                'position' => 'Junior Frontend Developer (React)',
                'source' => 'hh.ru',
                'salaryMin' => 110000,
                'salaryMax' => 140000,
                'stack' => ['React', 'TypeScript', 'REST API'],
                'location' => 'Удалённо',
                'contacts' => 'HR-отдел (демо)',
                'notes' => 'Демо-запись: аналитическая платформа, тестовое на 4 часа.',
                'timeline' => [
                    ['found', 9],
                    ['applied', 8],
                    ['test', 5],
                    ['screening', 3],
                    ['rejected', 1, 'Не прошёл по срокам выполнения тестового'],
                ],
                'nextAction' => null,
            ],
            [
                'company' => 'Гиперборея',
                'position' => 'Frontend-разработчик (React)',
                'source' => 'Рекомендация',
                'salaryMin' => 140000,
                'salaryMax' => 180000,
                'stack' => ['React', 'TypeScript', 'React Router', 'Redux Toolkit'],
                'location' => 'Санкт-Петербург · удалённо',
                'contacts' => 'Рекомендация от бывшего коллеги (демо)',
                'notes' => 'Демо-запись: отклик по рекомендации, резюме передали напрямую.',
                'timeline' => [
                    ['found', 2],
                    ['applied', 0, 'Отклик отправлен сегодня'],
                ],
                'nextAction' => [3, 'Дождаться ответа после рекомендации'],
            ],
            [
                'company' => 'Орбита Софт',
                'position' => 'Frontend-разработчик',
                'source' => 'hh.ru',
                'salaryMin' => 110000,
                'salaryMax' => 140000,
                'stack' => ['React', 'JavaScript', 'jQuery'],
                'location' => 'Удалённо',
                'contacts' => '',
                'notes' => 'Демо-запись: старая кодовая база, отказали без объяснения причин.',
                'timeline' => [
                    ['found', 48],
                    ['applied', 47],
                    ['rejected', 40, 'Отказ без объяснения причин'],
                ],
                'nextAction' => null,
            ],
            [
                'company' => 'Зелёный Код',
                'position' => 'React-разработчик',
                'source' => 'Хабр Карьера',
                'salaryMin' => 120000,
                'salaryMax' => 150000,
                'stack' => ['React', 'TypeScript', 'Vite'],
                'location' => 'Удалённо',
                'contacts' => 'HR-служба (демо)',
                'notes' => 'Демо-запись: экологичный стартап, тестовое на 3 дня.',
                'timeline' => [
                    ['found', 41],
                    ['applied', 40],
                    ['test', 34],
                    ['rejected', 30, 'Тестовое не засчитали'],
                ],
                'nextAction' => null,
            ],
        ];
    }
}
