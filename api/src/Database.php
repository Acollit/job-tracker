<?php

declare(strict_types=1);

final class Database
{
    public const SCHEMA_VERSION = 2;

    public static function connect(string $path): PDO
    {
        $dir = dirname($path);
        if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) {
            throw new RuntimeException('Не удалось создать каталог для базы данных');
        }

        $isNew = !is_file($path);
        $pdo = new PDO('sqlite:' . $path, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $pdo->exec('PRAGMA foreign_keys = ON');
        $pdo->exec('PRAGMA busy_timeout = 5000');
        $pdo->exec('PRAGMA journal_mode = WAL');

        self::migrate($pdo);

        if ($isNew) {
            @chmod($path, 0600);
        }

        return $pdo;
    }

    public static function migrate(PDO $pdo): void
    {
        $version = (int) $pdo->query('PRAGMA user_version')->fetchColumn();
        if ($version >= self::SCHEMA_VERSION) {
            return;
        }

        $pdo->beginTransaction();
        try {
            if ($version < 1) {
                $pdo->exec(<<<'SQL'
                    CREATE TABLE IF NOT EXISTS users (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        email TEXT NOT NULL UNIQUE,
                        password_hash TEXT NOT NULL,
                        name TEXT NOT NULL DEFAULT '',
                        is_demo INTEGER NOT NULL DEFAULT 0,
                        created_at TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS sessions (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        token_hash TEXT NOT NULL UNIQUE,
                        expires_at TEXT NOT NULL,
                        created_at TEXT NOT NULL
                    );
                    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

                    CREATE TABLE IF NOT EXISTS applications (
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
                    CREATE INDEX IF NOT EXISTS idx_applications_user ON applications(user_id);

                    CREATE TABLE IF NOT EXISTS status_history (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
                        from_status TEXT,
                        to_status TEXT NOT NULL,
                        note TEXT NOT NULL DEFAULT '',
                        changed_at TEXT NOT NULL
                    );
                    CREATE INDEX IF NOT EXISTS idx_history_application ON status_history(application_id);

                    CREATE TABLE IF NOT EXISTS rate_limits (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        action TEXT NOT NULL,
                        rate_key TEXT NOT NULL,
                        attempted_at TEXT NOT NULL
                    );
                    CREATE INDEX IF NOT EXISTS idx_rate_limits_lookup ON rate_limits(action, rate_key, attempted_at);
                    SQL);
            }

            if ($version < 2) {
                // FTS5-индекс по текстовым полям отклика. Внешнее содержимое остаётся в applications,
                // а триггеры синхронизируют индекс при создании, изменении и удалении (включая импорт).
                $pdo->exec(<<<'SQL'
                    CREATE VIRTUAL TABLE IF NOT EXISTS applications_fts USING fts5(
                        company, position, source, stack, location, contacts, notes,
                        content='applications', content_rowid='id', tokenize='unicode61'
                    );

                    CREATE TRIGGER IF NOT EXISTS applications_fts_ai AFTER INSERT ON applications BEGIN
                        INSERT INTO applications_fts(rowid, company, position, source, stack, location, contacts, notes)
                        VALUES (new.id, new.company, new.position, new.source, new.stack, new.location, new.contacts, new.notes);
                    END;

                    CREATE TRIGGER IF NOT EXISTS applications_fts_ad AFTER DELETE ON applications BEGIN
                        INSERT INTO applications_fts(applications_fts, rowid, company, position, source, stack, location, contacts, notes)
                        VALUES ('delete', old.id, old.company, old.position, old.source, old.stack, old.location, old.contacts, old.notes);
                    END;

                    CREATE TRIGGER IF NOT EXISTS applications_fts_au AFTER UPDATE ON applications BEGIN
                        INSERT INTO applications_fts(applications_fts, rowid, company, position, source, stack, location, contacts, notes)
                        VALUES ('delete', old.id, old.company, old.position, old.source, old.stack, old.location, old.contacts, old.notes);
                        INSERT INTO applications_fts(rowid, company, position, source, stack, location, contacts, notes)
                        VALUES (new.id, new.company, new.position, new.source, new.stack, new.location, new.contacts, new.notes);
                    END;

                    INSERT INTO applications_fts(applications_fts) VALUES('rebuild');
                    SQL);
            }

            $pdo->exec('PRAGMA user_version = ' . self::SCHEMA_VERSION);
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }
}
