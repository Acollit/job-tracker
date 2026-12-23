import { useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  FileUp,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import { exportUrl, useImportApplicationsMutation, useLogoutMutation, useResetDemoMutation } from '../services/api'
import { useAuthUser } from '../components/layout/authContext'
import { useToast } from '../app/hooks'
import { normalizeApiError } from '../lib/errors'
import { initials } from '../lib/format'
import { Button } from '../components/ui/Button'
import { buttonClasses } from '../components/ui/buttonStyles'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'

const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_IMPORT_ITEMS = 500

interface ChosenFile {
  name: string
  applications: unknown[]
}

interface ImportFeedback {
  kind: 'success' | 'error'
  title: string
  details: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export default function SettingsPage() {
  const user = useAuthUser()
  const notify = useToast().notify

  const [logout, { isLoading: loggingOut }] = useLogoutMutation()
  const [resetDemo, { isLoading: resetting }] = useResetDemoMutation()
  const [importApplications, { isLoading: importing }] = useImportApplicationsMutation()

  const [chosenFile, setChosenFile] = useState<ChosenFile | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<ImportFeedback | null>(null)
  const [confirmResetOpen, setConfirmResetOpen] = useState(false)
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false)

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target.files?.[0]
    // Сбрасываем значение, чтобы повторный выбор того же файла снова вызвал onChange.
    event.target.value = ''
    setFileError(null)
    setFeedback(null)
    setChosenFile(null)
    if (!input) return

    if (input.size > MAX_FILE_BYTES) {
      setFileError('Файл больше 2 МБ. Разбейте экспорт на части — за один импорт принимается до 500 откликов.')
      return
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(await input.text())
    } catch {
      setFileError('Не удалось прочитать JSON. Убедитесь, что это файл экспорта «Откликов» и он не повреждён.')
      return
    }

    const applications = isRecord(parsed) && Array.isArray(parsed.applications) ? parsed.applications : null
    if (!applications) {
      setFileError('В файле нет массива applications. Подойдёт JSON, скачанный в разделе «Экспорт данных».')
      return
    }
    if (applications.length === 0) {
      setFileError('В файле нет откликов для импорта.')
      return
    }
    if (applications.length > MAX_IMPORT_ITEMS) {
      setFileError(`В файле ${applications.length} откликов — за один раз можно импортировать не больше ${MAX_IMPORT_ITEMS}.`)
      return
    }

    setChosenFile({ name: input.name, applications })
  }

  const handleImport = async () => {
    if (!chosenFile) return
    setFileError(null)
    setFeedback(null)
    try {
      const result = await importApplications({ applications: chosenFile.applications }).unwrap()
      notify('success', `Импортировано откликов: ${result.imported}`)
      setFeedback({
        kind: 'success',
        title: `Импортировано откликов: ${result.imported}`,
        details: ['Новые записи добавлены к существующим и уже доступны в списке и на дашборде.'],
      })
      setChosenFile(null)
    } catch (error) {
      const normalized = normalizeApiError(error)
      const fieldDetails = Object.entries(normalized.fields)
        .slice(0, 8)
        .map(([field, message]) => `${field}: ${message}`)
      const details = [...fieldDetails]
      if (Object.keys(normalized.fields).length > 8) {
        details.push(`…и ещё ${Object.keys(normalized.fields).length - 8} ошибок полей.`)
      }
      setFeedback({ kind: 'error', title: normalized.message, details })
      notify('error', normalized.message)
    }
  }

  const handleResetDemo = async () => {
    try {
      await resetDemo().unwrap()
      setConfirmResetOpen(false)
      setChosenFile(null)
      setFileError(null)
      setFeedback(null)
      notify('success', 'Демо-данные сброшены к исходному набору')
    } catch (error) {
      setConfirmResetOpen(false)
      notify('error', normalizeApiError(error).message)
    }
  }

  const handleLogout = async () => {
    setConfirmLogoutOpen(false)
    try {
      await logout().unwrap()
    } catch {
      // Сессия уже могла истечь — состояние клиента всё равно сбрасывается.
    }
    notify('info', 'Вы вышли из аккаунта')
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Настройки</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">
          Профиль, резервная копия откликов и управление демо-данными.
        </p>
      </div>

      {/* grid-cols-1 = minmax(0, 1fr): колонка может сжиматься ниже min-content длинных строк (email, кнопки). */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {/* Профиль */}
        <section
          aria-labelledby="profile-title"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <h2 id="profile-title" className="text-base font-semibold text-slate-900">
            Профиль
          </h2>
          <div className="mt-4 flex min-w-0 items-center gap-3.5">
            <span
              className="flex size-12 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700"
              aria-hidden="true"
            >
              {initials(user.name, user.email)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-900">{user.name.trim() || 'Без имени'}</p>
              <p className="truncate text-sm text-slate-500">{user.email}</p>
            </div>
            {user.isDemo && (
              <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200 ring-inset">
                <Sparkles className="size-3.5" aria-hidden="true" />
                Демо
              </span>
            )}
          </div>
          <p className="mt-4 text-sm leading-relaxed text-slate-600">
            {user.isDemo
              ? 'Это общий демо-аккаунт: данные синтетические, их видят все посетители демо, а изменения можно в любой момент откатить.'
              : 'Отклики привязаны к вашему аккаунту на сервере: другие пользователи не видят и не могут изменить ваши записи.'}
          </p>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => setConfirmLogoutOpen(true)} loading={loggingOut}>
              {!loggingOut && <LogOut className="size-4" aria-hidden="true" />}
              Выйти из аккаунта
            </Button>
          </div>
        </section>

        {/* Приватность и сессия */}
        <section
          aria-labelledby="privacy-title"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <h2 id="privacy-title" className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ShieldCheck className="size-5 text-emerald-600" aria-hidden="true" />
            Данные и сессия
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-600">
            <li className="flex gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
              Вход хранится в HttpOnly-cookie: скрипты на странице не могут прочитать токен сессии.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
              Пароль хранится только в виде хеша, а все запросы к откликам фильтруются по владельцу.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
              Экспорт и импорт работают только с вашими данными и выполняются по вашему запросу.
            </li>
          </ul>
        </section>

        {/* Экспорт */}
        <section
          aria-labelledby="export-title"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <h2 id="export-title" className="text-base font-semibold text-slate-900">
            Экспорт данных
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            Скачайте копию всех откликов. Файл формируется на сервере и содержит только ваши записи.
          </p>

          <div className="mt-4 space-y-3 text-sm">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2.5 rounded-xl bg-slate-50 p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
              <FileJson className="mt-0.5 size-5 shrink-0 text-indigo-600" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-medium text-slate-900">JSON</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Полный набор полей и история статусов. Подходит для резервной копии и импорта обратно.
                </p>
              </div>
              <a
                href={exportUrl('json')}
                download="otkliki.json"
                className={buttonClasses({
                  variant: 'secondary',
                  size: 'sm',
                  className: 'col-start-2 row-start-2 justify-self-start sm:col-start-3 sm:row-start-1 sm:justify-self-end',
                })}
              >
                <Download className="size-4" aria-hidden="true" />
                Скачать{' '}
                <span className="sr-only">отклики в формате JSON</span>
              </a>
            </div>

            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2.5 rounded-xl bg-slate-50 p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
              <Download className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-medium text-slate-900">CSV</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Таблица для Excel и Google Таблиц: текущие поля отклика, разделитель — точка с запятой, кодировка
                  UTF-8 с BOM.
                </p>
              </div>
              <a
                href={exportUrl('csv')}
                download="otkliki.csv"
                className={buttonClasses({
                  variant: 'secondary',
                  size: 'sm',
                  className: 'col-start-2 row-start-2 justify-self-start sm:col-start-3 sm:row-start-1 sm:justify-self-end',
                })}
              >
                <Download className="size-4" aria-hidden="true" />
                Скачать{' '}
                <span className="sr-only">отклики в формате CSV</span>
              </a>
            </div>
          </div>
        </section>

        {/* Импорт */}
        <section
          aria-labelledby="import-title"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <h2 id="import-title" className="text-base font-semibold text-slate-900">
            Импорт из JSON
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            Загрузите файл, скачанный в разделе экспорта. Отклики добавятся к уже существующим — импорт ничего не
            удаляет. Если в файле есть история статусов, она тоже восстановится. Лимит: 2 МБ и 500 откликов за раз.
          </p>

          <div className="mt-4">
            <label
              htmlFor="import-file"
              className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'cursor-pointer' })}
            >
              <FileUp className="size-4" aria-hidden="true" />
              Выбрать JSON-файл
            </label>
            <input
              id="import-file"
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(event) => void handleFileChange(event)}
              disabled={importing}
              aria-describedby="import-file-hint"
            />
            <p id="import-file-hint" className="mt-2 text-xs leading-relaxed text-slate-500">
              Файл проверяется в браузере (структура и размер) и ещё раз на сервере — до записи в базу.
            </p>
          </div>

          {fileError && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm leading-relaxed text-rose-800"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>{fileError}</p>
            </div>
          )}

          {chosenFile && (
            <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{chosenFile.name}</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Откликов в файле: {chosenFile.applications.length}. Готовы к импорту.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setChosenFile(null)}
                  disabled={importing}
                  aria-label="Убрать выбранный файл"
                  className="-m-1 shrink-0 rounded-md p-1 text-slate-500 transition-colors hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-50"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
              <Button className="mt-3" size="sm" onClick={() => void handleImport()} loading={importing}>
                {!importing && <FileUp className="size-4" aria-hidden="true" />}
                Импортировать
              </Button>
            </div>
          )}

          {feedback && (
            <div
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={
                feedback.kind === 'success'
                  ? 'mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900'
                  : 'mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-900'
              }
            >
              <p className="flex items-start gap-2 font-medium">
                {feedback.kind === 'success' ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                )}
                {feedback.title}
              </p>
              {feedback.details.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-9 text-xs leading-relaxed">
                  {feedback.details.map((detail) => (
                    <li key={detail} className="break-words">
                      {detail}
                    </li>
                  ))}
                </ul>
              )}
              {feedback.kind === 'success' && (
                <Link
                  to="/applications"
                  className="mt-2 ml-6 inline-block rounded-md text-sm font-medium text-emerald-800 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                >
                  Открыть список откликов
                </Link>
              )}
            </div>
          )}
        </section>

        {/* Демо-данные */}
        {user.isDemo && (
          <section
            aria-labelledby="demo-title"
            className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs sm:p-5 lg:col-span-2"
          >
            <h2 id="demo-title" className="text-base font-semibold text-slate-900">
              Демо-данные
            </h2>
            <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-600">
              В демо-аккаунте хранится синтетический набор откликов для знакомства с сервисом. Сброс вернёт
              исходные записи и удалит всё, что вы успели добавить, изменить или импортировать в демо-аккаунте.
              Личные аккаунты сброс не затрагивает.
            </p>
            <div className="mt-4">
              <Button variant="dangerOutline" onClick={() => setConfirmResetOpen(true)} loading={resetting}>
                {!resetting && <RefreshCw className="size-4" aria-hidden="true" />}
                Сбросить демо-данные
              </Button>
            </div>
          </section>
        )}
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Сбросить демо-данные?"
        description="Все изменения в демо-аккаунте — добавленные и изменённые отклики, импорт, история статусов — будут заменены исходным синтетическим набором."
        confirmLabel="Сбросить"
        cancelLabel="Отмена"
        danger
        loading={resetting}
        onConfirm={() => void handleResetDemo()}
        onClose={() => setConfirmResetOpen(false)}
      />

      <ConfirmDialog
        open={confirmLogoutOpen}
        title="Выйти из аккаунта?"
        description={
          user.isDemo
            ? 'Вы выйдете из демо-аккаунта. Данные останутся доступны при следующем входе в демо.'
            : 'Отклики сохранятся на сервере — вы сможете войти снова с тем же email и паролем.'
        }
        confirmLabel="Выйти"
        cancelLabel="Остаться"
        loading={loggingOut}
        onConfirm={() => void handleLogout()}
        onClose={() => setConfirmLogoutOpen(false)}
      />
    </div>
  )
}
