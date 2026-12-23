import { render } from '@testing-library/react'
import { Provider } from 'react-redux'
import type { InitialEntry } from 'react-router'
import { RouterProvider } from 'react-router'
import { Toasts } from '../components/ui/Toasts'
import { createTestRouter } from '../routes'
import { createAppStore } from '../app/store'

/**
 * Рендерит всё приложение (стор + memory router + тосты) на заданном маршруте.
 * Каждый вызов получает свежий стор, поэтому тесты не делят кэш RTK Query.
 */
export function renderApp(initialEntries: InitialEntry[] = ['/']) {
  const store = createAppStore()
  const router = createTestRouter(initialEntries)
  const view = render(
    <Provider store={store}>
      <RouterProvider router={router} />
      <Toasts />
    </Provider>,
  )
  return { ...view, store, router }
}
