import { Suspense } from 'react'
import { Outlet } from 'react-router'
import { BrandLink } from './Brand'
import { PageLoader } from '../ui/Skeleton'

const bullets = [
  'Все отклики, статусы и напоминания — в одном месте',
  'Воронка, конверсия и среднее время до ответа',
  'Экспорт в JSON и CSV, импорт без потерь',
]

export function AuthLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:px-8">
        <section className="hidden lg:block">
          <BrandLink />
          <p className="mt-10 text-4xl leading-tight font-semibold tracking-tight text-slate-900">
            Поиск работы под контролем — от первого отклика до оффера
          </p>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-slate-600">
            «Отклики» — личный трекер для тех, кто ищет работу во фронтенде. Записывайте вакансии, ведите
            статусы, ставьте напоминания и смотрите, что реально работает.
          </p>
          <ul className="mt-8 space-y-3">
            {bullets.map((item) => (
              <li key={item} className="flex items-start gap-3 text-sm leading-relaxed text-slate-700">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-indigo-500" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <BrandLink />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <Suspense fallback={<PageLoader label="Загружаем форму…" />}>
              <Outlet />
            </Suspense>
          </div>
          <p className="mt-4 text-center text-xs leading-relaxed text-slate-500">
            Демо-аккаунт использует синтетические данные и общий для всех посетителей.
          </p>
        </section>
      </main>
    </div>
  )
}
