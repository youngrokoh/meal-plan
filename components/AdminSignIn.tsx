'use client'

import { useActionState } from 'react'
import { signInAction, type AdminFormState } from '@/app/actions/admin'

const initial: AdminFormState = { error: null }

export function AdminSignIn() {
  const [state, action, pending] = useActionState(signInAction, initial)

  return (
    <form action={action} className="rounded-xl border border-line bg-card p-5">
      <label htmlFor="passphrase" className="block text-[15px] font-medium">
        관리자 암호
      </label>
      <p className="mt-1 text-sm text-muted">
        후보 생성과 확정에만 필요합니다. 가족이 받는 링크는 암호 없이 열립니다.
      </p>
      <div className="mt-3 flex gap-2">
        <input
          id="passphrase"
          name="passphrase"
          type="password"
          autoComplete="current-password"
          className="min-h-11 flex-1 rounded-lg border border-line bg-background px-3 text-[15px]"
        />
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-lg bg-foreground px-4 text-[15px] font-medium text-background disabled:opacity-50"
        >
          {pending ? '확인 중' : '확인'}
        </button>
      </div>
      {state.error && <p className="mt-2 text-sm text-accent">{state.error}</p>}
    </form>
  )
}
