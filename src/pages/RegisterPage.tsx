import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { UserPlus } from 'lucide-react'
import { registerSchema, type RegisterValues } from '../lib/schemas'
import { normalizeApiError } from '../lib/errors'
import { applyServerFieldErrors } from '../lib/formErrors'
import { useRegisterMutation } from '../services/api'
import { useToast } from '../app/hooks'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/FormControls'
import { FormAlert } from '../components/ui/FormAlert'

export default function RegisterPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const notify = useToast().notify
  // Если на /register перенаправил guard защищённой страницы, после регистрации возвращаем туда же.
  const state = location.state as { from?: unknown } | null
  const from = typeof state?.from === 'string' && state.from.startsWith('/') ? state.from : '/'
  const [registerUser, { isLoading }] = useRegisterMutation()
  const [formError, setFormError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      await registerUser({ name: values.name.trim(), email: values.email.trim(), password: values.password }).unwrap()
      notify('success', 'Аккаунт создан. Добро пожаловать!')
      navigate(from, { replace: true })
    } catch (error) {
      const applied = applyServerFieldErrors(error, setError, ['name', 'email', 'password'])
      if (!applied) setFormError(normalizeApiError(error).message)
    }
  })

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Создать аккаунт</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
        Данные видны только вам: отклики привязаны к аккаунту на сервере.
      </p>

      <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
        <FormAlert message={formError} />

        <Field id="name" label="Имя" error={errors.name?.message} hint="Необязательно — показывается в шапке.">
          <Input id="name" autoComplete="name" placeholder="Как к вам обращаться" maxLength={80} {...register('name')} />
        </Field>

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

        <Field
          id="password"
          label="Пароль"
          error={errors.password?.message}
          hint="От 8 до 72 символов."
        >
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
            aria-required="true"
            {...register('password')}
          />
        </Field>

        <Field id="confirmPassword" label="Повторите пароль" error={errors.confirmPassword?.message}>
          <Input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
            aria-required="true"
            {...register('confirmPassword')}
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" loading={isLoading}>
          {!isLoading && <UserPlus className="size-4" aria-hidden="true" />}
          Зарегистрироваться
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-600">
        Уже есть аккаунт?{' '}
        <Link
          to="/login"
          className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900"
        >
          Войти
        </Link>
      </p>
    </div>
  )
}
