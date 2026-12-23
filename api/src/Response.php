<?php

declare(strict_types=1);

final class Response
{
    /**
     * @param array<string, mixed>|string $body
     * @param array<string, string|list<string>> $headers
     */
    public function __construct(
        public int $status,
        public array|string $body,
        public array $headers = [],
    ) {
    }

    /**
     * @param array<string, mixed> $body
     * @param array<string, string|list<string>> $headers
     */
    public static function json(int $status, array $body, array $headers = []): self
    {
        return new self($status, $body, $headers + [
            'Content-Type' => 'application/json; charset=utf-8',
            'Cache-Control' => 'no-store',
        ]);
    }

    public function withHeader(string $name, string|array $value): self
    {
        $clone = clone $this;
        $clone->headers[$name] = $value;

        return $clone;
    }

    public function send(): void
    {
        http_response_code($this->status);
        foreach ($this->headers as $name => $value) {
            foreach ((array) $value as $headerValue) {
                header($name . ': ' . $headerValue, false);
            }
        }

        if (is_array($this->body)) {
            echo json_encode($this->body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        } else {
            echo $this->body;
        }
    }
}
