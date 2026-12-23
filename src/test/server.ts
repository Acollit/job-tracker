import { setupServer } from 'msw/node'
import { handlers } from './handlers'

/** MSW-сервер для компонентных тестов: перехватывает запросы к /api/index.php. */
export const server = setupServer(...handlers)
