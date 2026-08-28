'use client'

import { useState, useSyncExternalStore, useTransition } from 'react'
import { castVote } from '@/app/actions/vote'
import { VOTERS, type CandidateWithVotes, type Reaction, type Voter } from '@/lib/types'

// "나는 누구인가"는 localStorage에 두는 클라이언트 전용 상태다. 서버 렌더에는 존재하지
// 않으므로, effect에서 읽어 setState하는 대신 useSyncExternalStore로 구독한다 — effect +
// setState 조합은 마운트 직후 연쇄 렌더를 만들고, 하이드레이션 중 값이 튀는 원인이 된다.
const STORAGE_KEY = 'meal-plan.voter'

const listeners = new Set<() => void>()

function subscribeVoter(callback: () => void): () => void {
  listeners.add(callback)
  // 다른 탭에서 바뀐 경우. 같은 탭 안의 변경은 writeVoter가 직접 알린다(storage 이벤트는
  // 자기 자신에게는 발생하지 않는다).
  window.addEventListener('storage', callback)
  return () => {
    listeners.delete(callback)
    window.removeEventListener('storage', callback)
  }
}

// 원시값(문자열 또는 null)을 돌려주므로 매 호출마다 참조가 바뀌지 않는다 —
// useSyncExternalStore가 요구하는 조건이다.
function readVoter(): Voter | null {
  const saved = window.localStorage.getItem(STORAGE_KEY)
  return saved && (VOTERS as readonly string[]).includes(saved) ? (saved as Voter) : null
}

function readVoterOnServer(): Voter | null {
  return null
}

function writeVoter(next: Voter | null): void {
  if (next) window.localStorage.setItem(STORAGE_KEY, next)
  else window.localStorage.removeItem(STORAGE_KEY)
  for (const notify of listeners) notify()
}

export function VoteBoard({
  token,
  candidates,
}: {
  token: string
  candidates: CandidateWithVotes[]
}) {
  const voter = useSyncExternalStore(subscribeVoter, readVoter, readVoterOnServer)

  if (!voter) {
    return (
      <div className="rounded-xl border border-line bg-card p-5">
        <h2 className="text-[17px] font-medium">누구세요?</h2>
        <p className="mt-1 text-[15px] text-muted">한 번만 고르면 다음부터는 안 물어봅니다.</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {VOTERS.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => writeVoter(v)}
              className="min-h-14 rounded-lg border border-line text-[17px] font-medium"
            >
              {v}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-[15px] text-muted">
          <span className="font-medium text-foreground">{voter}</span>로 참여 중
        </p>
        <button
          type="button"
          onClick={() => writeVoter(null)}
          className="min-h-11 text-sm text-muted underline"
        >
          다른 사람이에요
        </button>
      </div>

      <ul className="space-y-3">
        {candidates.map((candidate) => (
          <CandidateRow key={candidate.id} token={token} voter={voter} candidate={candidate} />
        ))}
      </ul>
    </div>
  )
}

function CandidateRow({
  token,
  voter,
  candidate,
}: {
  token: string
  voter: Voter
  candidate: CandidateWithVotes
}) {
  const serverReaction =
    candidate.votes.find((v) => v.voter === voter)?.reaction ?? null

  // 서버 상태를 그대로 쓰면 버튼을 눌렀을 때 라운드트립이 끝날 때까지 아무 반응이 없다.
  // 폰에서 12개를 빠르게 훑는 화면이라 그 지연이 그대로 답답함이 된다 — 로컬에서 먼저 바꾸고
  // 서버에 보낸다.
  const [reaction, setReaction] = useState<Reaction | null>(serverReaction)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState(false)

  function react(next: Reaction) {
    const value = reaction === next ? null : next
    const previous = reaction
    setReaction(value)
    setError(false)
    startTransition(async () => {
      try {
        await castVote({ token, candidateId: candidate.id, voter, reaction: value })
      } catch {
        setReaction(previous)
        setError(true)
      }
    })
  }

  const likes = candidate.votes.filter((v) => v.reaction === 'like')
  const dislikes = candidate.votes.filter((v) => v.reaction === 'dislike')

  return (
    <li className="rounded-xl border border-line bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[17px] font-medium">{candidate.name}</h3>
          <p className="mt-0.5 text-[15px] text-muted">{candidate.description}</p>
          <p className="mt-1.5 text-sm text-muted">
            {candidate.cuisine} · {candidate.cook_minutes}분 ·{' '}
            {candidate.main_ingredients.join(', ')}
          </p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <button
            type="button"
            onClick={() => react('like')}
            disabled={pending}
            aria-pressed={reaction === 'like'}
            aria-label={`${candidate.name} 좋아요`}
            className={`min-h-11 min-w-11 rounded-lg border text-lg ${
              reaction === 'like' ? 'border-accent bg-accent/10' : 'border-line'
            }`}
          >
            👍
          </button>
          <button
            type="button"
            onClick={() => react('dislike')}
            disabled={pending}
            aria-pressed={reaction === 'dislike'}
            aria-label={`${candidate.name} 싫어요`}
            className={`min-h-11 min-w-11 rounded-lg border text-lg ${
              reaction === 'dislike' ? 'border-accent bg-accent/10' : 'border-line'
            }`}
          >
            👎
          </button>
        </div>
      </div>

      {(likes.length > 0 || dislikes.length > 0 || error) && (
        <p className="mt-2 text-sm text-muted">
          {likes.length > 0 && `👍 ${likes.map((v) => v.voter).join(' ')}`}
          {likes.length > 0 && dislikes.length > 0 && '   '}
          {dislikes.length > 0 && `👎 ${dislikes.map((v) => v.voter).join(' ')}`}
          {error && <span className="text-accent">저장하지 못했습니다. 다시 눌러주세요.</span>}
        </p>
      )}
    </li>
  )
}
