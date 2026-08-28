'use client'

import { useEffect, useRef, useState } from 'react'
import { formatAmount } from '@/lib/quantity'
import type { Recipe, ReferenceLink } from '@/lib/types'

export function RecipeView({
  recipe,
  links,
}: {
  recipe: Recipe
  links: ReferenceLink[]
}) {
  const [doneSteps, setDoneSteps] = useState<Set<number>>(new Set())
  useWakeLock()

  function toggleStep(index: number) {
    setDoneSteps((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  return (
    <div className="space-y-8">
      {recipe.prep.length > 0 && (
        <section className="rounded-xl border border-accent/40 bg-accent/5 p-5">
          <h2 className="text-[15px] font-semibold text-accent">미리 해둘 것</h2>
          <ul className="mt-2 space-y-1.5">
            {recipe.prep.map((item) => (
              <li key={item} className="text-[18px] leading-relaxed">
                {item}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-sm font-medium tracking-wide text-muted">
          재료 · {recipe.servings}
        </h2>
        <ul className="overflow-hidden rounded-xl border border-line bg-card">
          {recipe.ingredients.map((ing) => (
            <li
              key={`${ing.name}-${ing.unit}`}
              className="flex items-baseline justify-between gap-4 border-b border-line px-5 py-3 last:border-0"
            >
              <span className="text-[18px]">{ing.name}</span>
              <span className="shrink-0 text-[18px] text-muted">
                {formatAmount(ing.quantity, ing.unit)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-medium tracking-wide text-muted">만들기</h2>
        <ol className="space-y-2">
          {recipe.steps.map((step, index) => {
            const done = doneSteps.has(index)
            return (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => toggleStep(index)}
                  aria-pressed={done}
                  className="flex w-full items-start gap-4 rounded-xl border border-line bg-card px-5 py-4 text-left"
                >
                  <span
                    aria-hidden
                    className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-[15px] font-semibold ${
                      done ? 'bg-accent text-background' : 'bg-line text-foreground'
                    }`}
                  >
                    {done ? '✓' : index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-[20px] leading-relaxed ${
                        done ? 'text-muted line-through' : ''
                      }`}
                    >
                      {step.text}
                    </span>
                    {step.minutes != null && (
                      <span className="mt-1 block text-[15px] text-muted">약 {step.minutes}분</span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </section>

      {recipe.tips.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-medium tracking-wide text-muted">알아두면 좋은 것</h2>
          <ul className="space-y-2 rounded-xl border border-line bg-card px-5 py-4">
            {recipe.tips.map((tip) => (
              <li key={tip} className="text-[18px] leading-relaxed">
                {tip}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 참고 링크가 없으면 섹션째 숨긴다 — 빈 상태 문구를 남기면 뭔가 고장 난 것처럼 보인다. */}
      {links.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-medium tracking-wide text-muted">참고할 만한 글</h2>
          <ul className="space-y-2">
            {links.map((link) => (
              <li key={link.url}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-xl border border-line bg-card px-5 py-4"
                >
                  <span className="block text-[17px]">{link.title}</span>
                  <span className="mt-0.5 block text-sm text-muted">{link.blogger}</span>
                  <span className="mt-1.5 block text-[15px] text-muted">{link.reason}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/**
 * 조리 중 화면이 꺼지지 않게 한다.
 *
 * 손에 물이나 기름이 묻은 채로 화면을 깨우려고 폰을 만지는 상황을 없애는 게 목적이다.
 * 지원하지 않는 브라우저(데스크톱 사파리 등)에서는 조용히 아무 일도 하지 않는다 —
 * 부가 편의라 실패를 사용자에게 알릴 이유가 없다.
 *
 * 탭을 벗어났다 돌아오면 잠금이 자동 해제되어 있으므로 visibilitychange에서 다시 잡는다.
 */
function useWakeLock() {
  const lockRef = useRef<WakeLockSentinel | null>(null)

  useEffect(() => {
    if (!('wakeLock' in navigator)) return

    let cancelled = false

    async function acquire() {
      if (document.visibilityState !== 'visible') return
      try {
        lockRef.current = await navigator.wakeLock.request('screen')
      } catch {
        // 배터리 절약 모드 등으로 거부될 수 있다. 무시한다.
      }
    }

    function onVisibility() {
      if (document.visibilityState === 'visible' && !cancelled) void acquire()
    }

    void acquire()
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      void lockRef.current?.release().catch(() => {})
      lockRef.current = null
    }
  }, [])
}
