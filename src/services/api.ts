import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from '@reduxjs/toolkit/query'
import type {
  Application,
  ApplicationInput,
  ApplicationPayload,
  ApplicationWithHistory,
  ApplicationsQuery,
  Dashboard,
  HhVacanciesQuery,
  HhVacanciesResult,
  PaginatedApplications,
  Status,
  User,
  VacancyPreview,
} from '../types'
import type { RootState } from '../app/store'

type QueryValue = string | number | boolean | undefined | null

/**
 * Единая точка входа в API: /api/index.php?r=<маршрут>.
 * Такой формат работает и на Apache reg.ru без mod_rewrite, и в PHP built-in server.
 */
export function apiUrl(route: string, params: Record<string, QueryValue> = {}): string {
  const search = new URLSearchParams({ r: route })
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  }
  return `/api/index.php?${search.toString()}`
}

export function exportUrl(format: 'json' | 'csv'): string {
  return apiUrl('export', { format })
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: window.location.origin,
  credentials: 'include',
})

const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = (args, api, extraOptions) =>
  rawBaseQuery(args, api, extraOptions)

interface UserResponse {
  user: User
}

interface ApplicationResponse {
  application: ApplicationWithHistory
}

export const api = createApi({
  reducerPath: 'api',
  baseQuery,
  tagTypes: ['Auth', 'Application', 'Dashboard', 'HhVacancies'],
  endpoints: (builder) => ({
    getMe: builder.query<User, void>({
      query: () => apiUrl('auth/me'),
      transformResponse: (response: UserResponse) => response.user,
      providesTags: ['Auth'],
    }),

    login: builder.mutation<User, { email: string; password: string }>({
      query: (body) => ({ url: apiUrl('auth/login'), method: 'POST', body }),
      transformResponse: (response: UserResponse) => response.user,
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(api.util.upsertQueryData('getMe', undefined, data))
        } catch {
          // Ошибку показывает вызывающая форма через unwrap().
        }
      },
      invalidatesTags: ['Application', 'Dashboard'],
    }),

    register: builder.mutation<User, { email: string; password: string; name: string }>({
      query: (body) => ({ url: apiUrl('auth/register'), method: 'POST', body }),
      transformResponse: (response: UserResponse) => response.user,
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(api.util.upsertQueryData('getMe', undefined, data))
        } catch {
          // Ошибку показывает вызывающая форма через unwrap().
        }
      },
      invalidatesTags: ['Application', 'Dashboard'],
    }),

    demoLogin: builder.mutation<User, { reset?: boolean } | void>({
      query: (arg) => ({
        url: apiUrl('auth/demo'),
        method: 'POST',
        body: { reset: arg?.reset ?? true },
      }),
      transformResponse: (response: UserResponse) => response.user,
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(api.util.upsertQueryData('getMe', undefined, data))
        } catch {
          // Ошибку показывает вызывающая форма через unwrap().
        }
      },
      invalidatesTags: ['Application', 'Dashboard'],
    }),

    logout: builder.mutation<{ ok: boolean }, void>({
      query: () => ({ url: apiUrl('auth/logout'), method: 'POST', body: {} }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled
          dispatch(api.util.resetApiState())
        } catch {
          // Если сессия уже истекла, клиент всё равно выходит из аккаунта на своей стороне.
        }
      },
    }),

    getApplications: builder.query<PaginatedApplications, ApplicationsQuery>({
      query: (params) =>
        apiUrl('applications', {
          q: params.q,
          status: params.status,
          source: params.source,
          sort: params.sort,
          order: params.order,
          page: params.page,
          perPage: params.perPage,
        }),
      providesTags: (result) =>
        result
          ? [
              ...result.items.map((application) => ({ type: 'Application' as const, id: application.id })),
              { type: 'Application' as const, id: 'LIST' },
            ]
          : [{ type: 'Application' as const, id: 'LIST' }],
    }),

    getApplication: builder.query<ApplicationWithHistory, number>({
      query: (id) => apiUrl(`applications/${id}`),
      transformResponse: (response: ApplicationResponse) => response.application,
      providesTags: (_result, _error, id) => [{ type: 'Application', id }],
    }),

    createApplication: builder.mutation<ApplicationWithHistory, ApplicationInput>({
      query: (body) => ({ url: apiUrl('applications'), method: 'POST', body }),
      transformResponse: (response: ApplicationResponse) => response.application,
      invalidatesTags: [
        { type: 'Application', id: 'LIST' },
        'Dashboard',
        'HhVacancies',
      ],
    }),

    updateApplication: builder.mutation<ApplicationWithHistory, ApplicationPayload & { id: number }>({
      query: ({ id, ...body }) => ({ url: apiUrl(`applications/${id}`), method: 'PATCH', body }),
      transformResponse: (response: ApplicationResponse) => response.application,
      invalidatesTags: (_result, _error, arg) => [
        { type: 'Application', id: arg.id },
        { type: 'Application', id: 'LIST' },
        'Dashboard',
        'HhVacancies',
      ],
    }),

    deleteApplication: builder.mutation<void, number>({
      query: (id) => ({ url: apiUrl(`applications/${id}`), method: 'DELETE' }),
      invalidatesTags: (_result, _error, id) => [
        { type: 'Application', id },
        { type: 'Application', id: 'LIST' },
        'Dashboard',
        'HhVacancies',
      ],
    }),

    changeStatus: builder.mutation<ApplicationWithHistory, { id: number; status: Status; note?: string }>({
      query: ({ id, status, note }) => ({
        url: apiUrl(`applications/${id}/status`),
        method: 'POST',
        body: { status, note },
      }),
      transformResponse: (response: ApplicationResponse) => response.application,
      async onQueryStarted({ id, status }, { dispatch, getState, queryFulfilled }) {
        // Оптимистичное обновление: карточка/строка меняет статус сразу, при ошибке откатываем.
        const patches: Array<{ undo: () => void }> = []
        const cachedArgs = api.util.selectCachedArgsForQuery(getState() as RootState, 'getApplications')
        for (const arg of cachedArgs) {
          patches.push(
            dispatch(
              api.util.updateQueryData('getApplications', arg, (draft) => {
                const item: Application | undefined = draft.items.find((candidate) => candidate.id === id)
                if (item) item.status = status
              }),
            ),
          )
        }
        patches.push(
          dispatch(
            api.util.updateQueryData('getApplication', id, (draft) => {
              draft.status = status
            }),
          ),
        )

        try {
          const { data } = await queryFulfilled
          dispatch(api.util.updateQueryData('getApplication', id, () => data))
        } catch {
          for (const patch of patches) patch.undo()
        }
      },
      invalidatesTags: (_result, _error, arg) => [
        { type: 'Application', id: arg.id },
        { type: 'Application', id: 'LIST' },
        'Dashboard',
      ],
    }),

    previewVacancy: builder.mutation<VacancyPreview, { url: string }>({
      query: (body) => ({ url: apiUrl('vacancy/preview'), method: 'POST', body }),
      transformResponse: (response: { preview: VacancyPreview }) => response.preview,
    }),

    searchHhVacancies: builder.query<HhVacanciesResult, HhVacanciesQuery>({
      query: (params) =>
        apiUrl('hh/vacancies', {
          text: params.text,
          area: params.area,
          salary: params.salary,
          onlyWithSalary: params.onlyWithSalary ? true : undefined,
          experience: params.experience,
          page: params.page,
        }),
      providesTags: ['HhVacancies'],
    }),

    getDashboard: builder.query<Dashboard, void>({
      query: () => apiUrl('dashboard'),
      providesTags: ['Dashboard'],
    }),

    importApplications: builder.mutation<{ imported: number }, { applications: unknown[] }>({
      query: (body) => ({ url: apiUrl('import'), method: 'POST', body }),
      invalidatesTags: [
        { type: 'Application', id: 'LIST' },
        'Dashboard',
        'HhVacancies',
      ],
    }),

    resetDemo: builder.mutation<{ ok: boolean }, void>({
      query: () => ({ url: apiUrl('demo/reset'), method: 'POST', body: {} }),
      invalidatesTags: [
        { type: 'Application', id: 'LIST' },
        'Dashboard',
        'HhVacancies',
      ],
    }),
  }),
})

export const {
  useGetMeQuery,
  useLoginMutation,
  useRegisterMutation,
  useDemoLoginMutation,
  useLogoutMutation,
  useGetApplicationsQuery,
  useGetApplicationQuery,
  useCreateApplicationMutation,
  useUpdateApplicationMutation,
  useDeleteApplicationMutation,
  useChangeStatusMutation,
  usePreviewVacancyMutation,
  useSearchHhVacanciesQuery,
  useGetDashboardQuery,
  useImportApplicationsMutation,
  useResetDemoMutation,
} = api
