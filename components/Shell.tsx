import Link from 'next/link'
import type { ReactNode } from 'react'

/** 모든 화면의 바깥 틀. 폰 세로 화면을 기준 폭으로 잡는다. */
export function Shell({
  title,
  subtitle,
  children,
  backHref,
}: {
  title: string
  subtitle?: string
  children: ReactNode
  backHref?: string
}) {
  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-8 sm:px-6">
      <header className="mb-8">
        {backHref && (
          <Link
            href={backHref}
            className="mb-3 inline-flex min-h-11 items-center text-[15px] text-muted hover:text-foreground"
          >
            ← 돌아가기
          </Link>
        )}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-[15px] text-muted">{subtitle}</p>}
      </header>
      {children}
    </div>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-line bg-card p-5 ${className}`}>{children}</div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line px-5 py-10 text-center text-[15px] text-muted">
      {children}
    </div>
  )
}
