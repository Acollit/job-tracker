/**
 * Логотип «Отклики»: галочка в квадрате со скруглением.
 */
export function Logo({ className = 'size-9' }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white shadow-sm shadow-indigo-600/20 ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-[62%]" focusable="false">
        <path
          d="M5 7.5h14M5 12h9M5 16.5h6"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          opacity=".9"
        />
        <path
          d="M13.5 16.2l2.4 2.4 4.4-5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

export function BrandLink() {
  return (
    <span className="inline-flex items-center gap-2.5 text-slate-900">
      <Logo />
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-tight">Отклики</span>
        <span className="mt-0.5 hidden text-[11px] font-medium text-slate-500 sm:block">
          трекер поиска работы
        </span>
      </span>
    </span>
  )
}
