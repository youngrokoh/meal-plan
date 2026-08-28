'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { generateCandidatesAction } from '@/app/actions/candidates'

export function GenerateCandidatesButton({ hasCandidates }: { hasCandidates: boolean }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function run() {
    setError(null)
    startTransition(async () => {
      try {
        await generateCandidatesAction()
        router.refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : '후보 생성에 실패했습니다.')
      }
    })
  }

  return (
    <div>
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="min-h-12 w-full rounded-lg bg-foreground px-4 text-[15px] font-medium text-background disabled:opacity-50"
      >
        {pending
          ? '메뉴 후보를 고르는 중… (1분 정도 걸립니다)'
          : hasCandidates
            ? '후보 다시 뽑기'
            : '메뉴 후보 12개 생성'}
      </button>
      {hasCandidates && !pending && (
        <p className="mt-2 text-sm text-muted">
          다시 뽑으면 지금 후보와 지금까지의 반응이 모두 사라집니다.
        </p>
      )}
      {error && <p className="mt-2 text-sm text-accent">{error}</p>}
    </div>
  )
}
