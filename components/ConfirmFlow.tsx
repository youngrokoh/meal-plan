'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  buildShopping,
  confirmWeek,
  enqueueMessages,
  generateDay,
  type ConfirmProgress,
} from '@/app/actions/confirm'
import { weekdayLabel } from '@/lib/dates'
import type { CandidateWithVotes } from '@/lib/types'

const DAYS = [1, 2, 3, 4, 5]

type Phase = { label: string; done: number; total: number } | null

export function ConfirmFlow({
  weekStart,
  candidates,
  initialProgress,
}: {
  weekStart: string
  candidates: CandidateWithVotes[]
  initialProgress: ConfirmProgress
}) {
  const router = useRouter()
  const [progress, setProgress] = useState(initialProgress)
  const [assignment, setAssignment] = useState<Record<number, string>>({})
  const [phase, setPhase] = useState<Phase>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)

  /**
   * 2~4단계를 순차 실행한다. 한 요청에 몰면 Vercel 함수 시간 제한에 걸리므로 요일마다
   * 따로 부른다. generateDay는 이미 만들어진 요일을 건너뛰므로, 중간에 끊겼다 다시 눌러도
   * 남은 것부터 이어진다.
   */
  async function runPipeline(from: ConfirmProgress) {
    setRunning(true)
    setError(null)
    try {
      let current = from
      for (const day of DAYS) {
        setPhase({ label: `${weekdayLabel(day)}요일 레시피`, done: current.recipesDone, total: 5 })
        current = await generateDay({ weekStart, dayOfWeek: day })
        setProgress(current)
      }

      setPhase({ label: '장보기 리스트 합치는 중', done: 5, total: 5 })
      current = await buildShopping({ weekStart })
      setProgress(current)

      setPhase({ label: '보낼 메시지 준비 중', done: 5, total: 5 })
      current = await enqueueMessages({ weekStart })
      setProgress(current)

      setPhase(null)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '진행 중 문제가 생겼습니다.')
      setPhase(null)
    } finally {
      setRunning(false)
    }
  }

  async function submit() {
    const assignments = DAYS.map((day) => ({
      dayOfWeek: day,
      candidateId: assignment[day],
    })).filter((a): a is { dayOfWeek: number; candidateId: string } => Boolean(a.candidateId))

    if (assignments.length !== 5) {
      setError('월~금 5개를 모두 골라주세요.')
      return
    }

    setRunning(true)
    setError(null)
    try {
      const next = await confirmWeek({ weekStart, assignments })
      setProgress(next)
      await runPipeline(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : '확정에 실패했습니다.')
      setRunning(false)
    }
  }

  if (progress.queued) {
    return (
      <div className="rounded-xl border border-line bg-card p-5">
        <p className="text-[15px]">이 주는 확정이 끝났습니다. 메시지도 예약됐습니다.</p>
        <a href={`/plan/${weekStart}`} className="mt-3 inline-block text-[15px] text-accent">
          식단표 보기 →
        </a>
      </div>
    )
  }

  // 1단계는 끝났지만 나머지가 남은 상태 — 새로고침 후 돌아온 경우다.
  if (progress.assigned) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-line bg-card p-5">
          <p className="text-[15px]">
            요일 배정은 끝났고, 레시피 {progress.recipesDone}/{progress.recipesTotal}개가
            준비됐습니다.
          </p>
          {phase && (
            <p className="mt-2 text-[15px] text-muted">{phase.label}… 잠시만 기다려주세요.</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => runPipeline(progress)}
          disabled={running}
          className="min-h-12 w-full rounded-lg bg-foreground px-4 text-[15px] font-medium text-background disabled:opacity-50"
        >
          {running ? '진행 중…' : '이어서 진행'}
        </button>
        {error && <p className="text-sm text-accent">{error}</p>}
      </div>
    )
  }

  const chosen = new Set(Object.values(assignment).filter(Boolean))
  const sorted = [...candidates].sort(
    (a, b) => countLikes(b) - countLikes(a) || countDislikes(a) - countDislikes(b)
  )

  return (
    <div className="space-y-5">
      <ul className="space-y-2">
        {sorted.map((candidate) => {
          const assignedDay = DAYS.find((d) => assignment[d] === candidate.id)
          const likes = candidate.votes.filter((v) => v.reaction === 'like')
          const dislikes = candidate.votes.filter((v) => v.reaction === 'dislike')

          return (
            <li
              key={candidate.id}
              className={`rounded-xl border bg-card p-4 ${
                assignedDay ? 'border-accent' : 'border-line'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-[17px] font-medium">{candidate.name}</h3>
                  <p className="mt-0.5 text-sm text-muted">
                    {candidate.cuisine} · {candidate.cook_minutes}분
                  </p>
                  {(likes.length > 0 || dislikes.length > 0) && (
                    <p className="mt-1 text-sm">
                      {likes.length > 0 && (
                        <span className="text-accent">👍 {likes.map((v) => v.voter).join(' ')}</span>
                      )}
                      {likes.length > 0 && dislikes.length > 0 && '   '}
                      {dislikes.length > 0 && (
                        <span className="text-muted">👎 {dislikes.map((v) => v.voter).join(' ')}</span>
                      )}
                    </p>
                  )}
                </div>

                <select
                  value={assignedDay ?? ''}
                  aria-label={`${candidate.name} 요일 배정`}
                  onChange={(e) => {
                    const day = Number(e.target.value)
                    setAssignment((prev) => {
                      const next = { ...prev }
                      // 이 후보가 이미 다른 요일에 있으면 거기서 뺀다.
                      for (const d of DAYS) if (next[d] === candidate.id) delete next[d]
                      if (day) next[day] = candidate.id
                      return next
                    })
                  }}
                  className="min-h-11 shrink-0 rounded-lg border border-line bg-background px-2 text-[15px]"
                >
                  <option value="">—</option>
                  {DAYS.map((d) => (
                    <option
                      key={d}
                      value={d}
                      disabled={Boolean(assignment[d]) && assignment[d] !== candidate.id}
                    >
                      {weekdayLabel(d)}
                    </option>
                  ))}
                </select>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="sticky bottom-4 space-y-2">
        <button
          type="button"
          onClick={submit}
          disabled={running || chosen.size !== 5}
          className="min-h-12 w-full rounded-lg bg-foreground px-4 text-[15px] font-medium text-background disabled:opacity-50"
        >
          {running
            ? (phase?.label ?? '확정하는 중') + '… 3~5분 걸립니다'
            : `확정하기 (${chosen.size}/5)`}
        </button>
        {running && (
          <p className="rounded-lg bg-card px-3 py-2 text-sm text-muted">
            레시피를 하나씩 만드는 중입니다. 이 화면을 닫아도 지금까지 만든 것은 남아 있고,
            다시 들어오면 이어서 진행할 수 있습니다.
          </p>
        )}
        {error && <p className="text-sm text-accent">{error}</p>}
      </div>
    </div>
  )
}

function countLikes(c: CandidateWithVotes) {
  return c.votes.filter((v) => v.reaction === 'like').length
}

function countDislikes(c: CandidateWithVotes) {
  return c.votes.filter((v) => v.reaction === 'dislike').length
}
