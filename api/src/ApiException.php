<?php

declare(strict_types=1);

final class ApiException extends RuntimeException
{
    /**
     * @param array<string, string> $fields
     */
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message,
        public readonly array $fields = [],
        public readonly array $headers = [],
    ) {
        parent::__construct($message);
    }

    public function toResponse(): Response
    {
        $error = [
            'code' => $this->errorCode,
            'message' => $this->getMessage(),
        ];
        if ($this->fields !== []) {
            $error['fields'] = $this->fields;
        }

        $response = Response::json($this->status, ['error' => $error]);
        foreach ($this->headers as $name => $value) {
            $response = $response->withHeader($name, $value);
        }

        return $response;
    }
}
