import { configureStore } from '@reduxjs/toolkit'
import { api } from '../services/api'
import { uiReducer } from './uiSlice'

/** Фабрика стора: приложение использует один экземпляр, тесты — изолированный на каждый тест. */
export function createAppStore() {
  return configureStore({
    reducer: {
      [api.reducerPath]: api.reducer,
      ui: uiReducer,
    },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
  })
}

export const store = createAppStore()

export type AppStore = ReturnType<typeof createAppStore>
export type RootState = ReturnType<AppStore['getState']>
export type AppDispatch = AppStore['dispatch']
