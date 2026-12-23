<?php

declare(strict_types=1);

final class CsvExporter
{
    /**
     * @param list<array<string, mixed>> $applications
     */
    public static function export(array $applications): string
    {
        $statusLabels = ApplicationRepository::statusLabels();
        $lines = [self::row([
            'Компания',
            'Должность',
            'Статус',
            'Источник',
            'Ссылка на вакансию',
            'Зарплата от',
            'Зарплата до',
            'Валюта',
            'Стек',
            'Локация',
            'Контакты',
            'Заметки',
            'Дата отклика',
            'Напоминание',
            'Текст напоминания',
            'Создан',
            'Обновлён',
        ])];

        foreach ($applications as $application) {
            $lines[] = self::row([
                $application['company'],
                $application['position'],
                $statusLabels[$application['status']] ?? $application['status'],
                $application['source'],
                $application['vacancyUrl'],
                $application['salaryMin'],
                $application['salaryMax'],
                $application['currency'],
                implode(', ', $application['stack']),
                $application['location'],
                $application['contacts'],
                $application['notes'],
                $application['appliedAt'],
                $application['nextActionAt'],
                $application['nextActionNote'],
                $application['createdAt'],
                $application['updatedAt'],
            ]);
        }

        // BOM нужен, чтобы Excel корректно открыл кириллицу в UTF-8.
        return "\xEF\xBB\xBF" . implode("\r\n", $lines) . "\r\n";
    }

    /**
     * @param list<mixed> $values
     */
    private static function row(array $values): string
    {
        return implode(';', array_map([self::class, 'cell'], $values));
    }

    private static function cell(mixed $value): string
    {
        if ($value === null) {
            return '';
        }
        $text = (string) $value;

        // Защита от формул в таблицах: значения, начинающиеся с = + - @, не должны выполниться в Excel.
        if ($text !== '' && in_array($text[0], ['=', '+', '-', '@'], true) && !is_numeric($text)) {
            $text = "'" . $text;
        }

        if (strpbrk($text, ";\"\r\n") !== false) {
            return '"' . str_replace('"', '""', $text) . '"';
        }

        return $text;
    }
}
