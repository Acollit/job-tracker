import { Link } from 'react-router'
import { Compass } from 'lucide-react'
import { buttonClasses } from '../components/ui/buttonStyles'

export default function NotFoundPage() {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
        <Compass className="size-7" aria-hidden="true" />
      </span>
      <p className="mt-5 text-sm font-semibold tracking-wide text-indigo-600 uppercase">Ошибка 404</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Страница не найдена</h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
        Возможно, ссылка устарела или в адресе опечатка. Вернитесь на дашборд или откройте список откликов.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Link to="/" className={buttonClasses({ variant: 'primary' })}>
          На дашборд
        </Link>
        <Link to="/applications" className={buttonClasses({ variant: 'secondary' })}>
          К откликам
        </Link>
      </div>
    </div>
  )
}
