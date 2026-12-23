import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { LogIn, Sparkles } from 'lucide-react'
import { loginSchema, type LoginValues } from '../lib/schemas'
import { normalizeApiError } from '../lib/errors'
import { applyServerFieldErrors } from '../lib/formErrors'
import { useDemoLoginMutation, useLoginMutation } from '../services/api'
import { useToast } from '../app/hooks'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/FormControls'
import { FormAlert } from '../components/ui/FormAlert'

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const notify = useToast().notify
  const [login, { isLoading }] = useLoginMutation()
  const [demoLogin, { isLoading: demoLoading }] = useDemoLoginMutation()
  const [formError, setFormError] = useState<string | null>(null)

  // Если на /login перенаправил guard защищённой страницы, после входа возвращаем туда же.
  const state = location.state as { from?: unknown } | null
  const from = typeof state?.from === 'string' && state.from.startsWith('/') ? state.from : '/'

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      await login(values).unwrap()
      notify('success', 'С возвращением!')
      navigate(from, { replace: true })
    } catch (error) {
      const applied = applyServerFieldErrors(error, setError, ['email', 'password'])
      if (!applied) setFormError(normalizeApiError(error).message)
    }
  })

  const handleDemo = async () => {
    setFormError(null)
    try {
      await demoLogin({ reset: true }).unwrap()
      notify('info', 'Вы вошли в демо-аккаунт: данные синтетические, их можно сбросить в настройках')
      navigate(from, { replace: true })
    } catch (error) {
      setFormError(normalizeApiError(error).message)
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Вход в аккаунт</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
        Продолжите работу со своими откликами и напоминаниями.
      </p>

      <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
        <FormAlert message={formError} />

        <Field id="email" label="Email" error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            autoFocus
            placeholder="you@example.com"
            aria-required="true"
            {...register('email')}
          />
        </Field>

        <Field id="password" label="Пароль" error={errors.password?.message}>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            aria-required="true"
            {...register('password')}
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" loading={isLoading} disabled={demoLoading}>
          {!isLoading && <LogIn className="size-4" aria-hidden="true" />}
          Войти
        </Button>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs font-medium tracking-wide text-slate-500 uppercase">
        <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
        или
        <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
      </div>

      <Button
        variant="secondary"
        size="lg"
        className="w-full"
        onClick={() => void handleDemo()}
        loading={demoLoading}
        disabled={isLoading}
      >
        {!demoLoading && <Sparkles className="size-4 text-indigo-600" aria-hidden="true" />}
        Войти в демо-аккаунт
      </Button>
      <p className="mt-2 text-center text-xs leading-relaxed text-slate-500">
        Синтетические данные для знакомства с сервисом. Сброс — в разделе «Настройки».
      </p>

      <p className="mt-6 text-center text-sm text-slate-600">
        Нет аккаунта?{' '}
        <Link
          to="/register"
          state={location.state}
          className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900"
        >
          Зарегистрироваться
        </Link>
      </p>
    </div>
  )
}
