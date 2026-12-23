<?php

declare(strict_types=1);

final class Auth
{
    public const COOKIE = 'otkliki_session';
    private const SESSION_TTL = 60 * 60 * 24 * 30;

    public function __construct(private PDO $pdo, private bool $secureCookies = true)
    {
    }

    /**
     * @return array{user: array<string, mixed>, token: string}
     */
    public function register(string $email, string $password, string $name, string $ip): array
    {
        $this->enforceRateLimit('register', $ip, 10, 3600);
        $this->recordAttempt('register', $ip);

        $existing = $this->findByEmail($email);
        if ($existing !== null) {
            throw new ApiException(409, 'EMAIL_TAKEN', 'Пользователь с таким email уже зарегистрирован', [
                'email' => 'Этот email уже занят',
            ]);
        }

        $statement = $this->pdo->prepare(
            'INSERT INTO users (email, password_hash, name, is_demo, created_at) VALUES (?, ?, ?, 0, ?)'
        );
        $statement->execute([$email, password_hash($password, PASSWORD_DEFAULT), $name, $this->now()]);
        $userId = (int) $this->pdo->lastInsertId();

        return [
            'user' => $this->publicUser($this->findById($userId)),
            'token' => $this->issueSession($userId),
        ];
    }

    /**
     * @return array{user: array<string, mixed>, token: string}
     */
    public function login(string $email, string $password, string $ip): array
    {
        $key = $ip . '|' . $email;
        $this->enforceRateLimit('login', $key, 8, 900);
        $this->recordAttempt('login', $key);

        $user = $this->findByEmail($email);
        if ($user === null || !password_verify($password, (string) $user['password_hash'])) {
            throw new ApiException(401, 'INVALID_CREDENTIALS', 'Неверный email или пароль');
        }

        $this->pdo->prepare('DELETE FROM rate_limits WHERE action = ? AND rate_key = ?')->execute(['login', $key]);

        return [
            'user' => $this->publicUser($user),
            'token' => $this->issueSession((int) $user['id']),
        ];
    }

    /**
     * @return array{user: array<string, mixed>, token: string}
     */
    public function demo(bool $reset, string $ip): array
    {
        $this->enforceRateLimit('demo', $ip, 30, 900);
        $this->recordAttempt('demo', $ip);

        $user = $this->ensureDemoUser();
        $seeder = new DemoSeeder($this->pdo);
        if ($reset) {
            $seeder->resetDemo((int) $user['id']);
        } else {
            $seeder->seedIfEmpty((int) $user['id']);
        }

        return [
            'user' => $this->publicUser($user),
            'token' => $this->issueSession((int) $user['id']),
        ];
    }

    public function logout(?string $token): void
    {
        if ($token === null || $token === '') {
            return;
        }
        $this->pdo->prepare('DELETE FROM sessions WHERE token_hash = ?')->execute([hash('sha256', $token)]);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function userByToken(?string $token): ?array
    {
        if ($token === null || $token === '') {
            return null;
        }
        $statement = $this->pdo->prepare(
            'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?'
        );
        $statement->execute([hash('sha256', $token), $this->now()]);
        $row = $statement->fetch();

        return $row === false ? null : $this->publicUser($row);
    }

    public function isDemo(?string $token): bool
    {
        $user = $this->userByToken($token);

        return $user !== null && $user['isDemo'] === true;
    }

    public function sessionCookie(string $token): string
    {
        $expires = time() + self::SESSION_TTL;
        $cookie = rawurlencode(self::COOKIE) . '=' . rawurlencode($token)
            . '; Expires=' . gmdate('D, d M Y H:i:s', $expires) . ' GMT'
            . '; Max-Age=' . self::SESSION_TTL
            . '; Path=/; HttpOnly; SameSite=Lax';

        return $this->secureCookies ? $cookie . '; Secure' : $cookie;
    }

    public function clearCookie(): string
    {
        $cookie = rawurlencode(self::COOKIE) . '=; Expires=Thu, 01 Jan 1970 00:00:00 GMT'
            . '; Max-Age=0; Path=/; HttpOnly; SameSite=Lax';

        return $this->secureCookies ? $cookie . '; Secure' : $cookie;
    }

    /**
     * @return array<string, mixed>
     */
    private function ensureDemoUser(): array
    {
        $demo = $this->findByEmail(Validator::DEMO_EMAIL);
        if ($demo !== null) {
            if ((int) $demo['is_demo'] !== 1) {
                $this->pdo->prepare('UPDATE users SET is_demo = 1 WHERE id = ?')->execute([(int) $demo['id']]);
                $demo['is_demo'] = 1;
            }

            return $demo;
        }

        try {
            $statement = $this->pdo->prepare(
                'INSERT INTO users (email, password_hash, name, is_demo, created_at) VALUES (?, ?, ?, 1, ?)'
            );
            $statement->execute([
                Validator::DEMO_EMAIL,
                password_hash(bin2hex(random_bytes(24)), PASSWORD_DEFAULT),
                'Демо-пользователь',
                $this->now(),
            ]);
        } catch (PDOException $exception) {
            // Параллельный запрос уже создал демо-пользователя.
            if ($this->findByEmail(Validator::DEMO_EMAIL) === null) {
                throw $exception;
            }
        }

        $demo = $this->findByEmail(Validator::DEMO_EMAIL);
        if ($demo === null) {
            throw new RuntimeException('Не удалось создать демо-пользователя');
        }

        return $demo;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findByEmail(string $email): ?array
    {
        $statement = $this->pdo->prepare('SELECT * FROM users WHERE email = ?');
        $statement->execute([$email]);
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }

    /**
     * @return array<string, mixed>
     */
    private function findById(int $id): array
    {
        $statement = $this->pdo->prepare('SELECT * FROM users WHERE id = ?');
        $statement->execute([$id]);
        $row = $statement->fetch();
        if ($row === false) {
            throw new RuntimeException('Пользователь не найден');
        }

        return $row;
    }

    private function issueSession(int $userId): string
    {
        $token = bin2hex(random_bytes(32));
        $now = time();
        $statement = $this->pdo->prepare(
            'INSERT INTO sessions (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)'
        );
        $statement->execute([
            $userId,
            hash('sha256', $token),
            gmdate('c', $now + self::SESSION_TTL),
            gmdate('c', $now),
        ]);

        // Иногда подчищаем истёкшие сессии, чтобы таблица не росла бесконечно.
        if (random_int(1, 50) === 1) {
            $this->pdo->prepare('DELETE FROM sessions WHERE expires_at <= ?')->execute([$this->now()]);
        }

        return $token;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function publicUser(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'email' => (string) $row['email'],
            'name' => (string) $row['name'],
            'isDemo' => (int) $row['is_demo'] === 1,
        ];
    }

    /**
     * Публичная обёртка над ограничителем частоты для действий вне Auth (например, автозаполнения).
     */
    public function throttle(string $action, string $key, int $max, int $windowSeconds): void
    {
        $this->enforceRateLimit($action, $key, $max, $windowSeconds);
        $this->recordAttempt($action, $key);
    }

    private function enforceRateLimit(string $action, string $key, int $max, int $windowSeconds): void
    {
        $cutoff = gmdate('c', time() - $windowSeconds);
        $statement = $this->pdo->prepare(
            'SELECT COUNT(*) FROM rate_limits WHERE action = ? AND rate_key = ? AND attempted_at >= ?'
        );
        $statement->execute([$action, $key, $cutoff]);
        if ((int) $statement->fetchColumn() >= $max) {
            throw new ApiException(429, 'RATE_LIMITED', 'Слишком много попыток. Попробуйте позже.');
        }
    }

    private function recordAttempt(string $action, string $key): void
    {
        $now = time();
        $this->pdo->prepare('INSERT INTO rate_limits (action, rate_key, attempted_at) VALUES (?, ?, ?)')
            ->execute([$action, $key, gmdate('c', $now)]);
        $this->pdo->prepare('DELETE FROM rate_limits WHERE attempted_at < ?')
            ->execute([gmdate('c', $now - 86400)]);
    }

    private function now(): string
    {
        return gmdate('c');
    }
}
