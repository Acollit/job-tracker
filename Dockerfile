FROM php:8.3-cli

WORKDIR /app

COPY . /app

EXPOSE 8787

# pdo_sqlite и sqlite3 уже включены в официальный образ php:cli.
CMD ["php", "-S", "0.0.0.0:8787", "scripts/dev-router.php"]
