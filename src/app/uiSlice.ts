import { createSlice, type PayloadAction } from '@reduxjs/toolkit'

export type ToastKind = 'success' | 'error' | 'info'

export interface Toast {
  id: string
  kind: ToastKind
  message: string
}

interface UiState {
  toasts: Toast[]
  nextToastId: number
}

const initialState: UiState = {
  toasts: [],
  nextToastId: 1,
}

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    toastShown(state, action: PayloadAction<{ kind: ToastKind; message: string }>) {
      const id = `toast-${state.nextToastId++}`
      state.toasts.push({ id, kind: action.payload.kind, message: action.payload.message })
      if (state.toasts.length > 4) {
        state.toasts.splice(0, state.toasts.length - 4)
      }
    },
    toastDismissed(state, action: PayloadAction<string>) {
      state.toasts = state.toasts.filter((toast) => toast.id !== action.payload)
    },
  },
})

export const { toastShown, toastDismissed } = uiSlice.actions
export const uiReducer = uiSlice.reducer
