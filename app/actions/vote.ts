'use server'

import { revalidatePath } from 'next/cache'
import { getShareLinkByToken } from '@/lib/queries'
import { db } from '@/lib/supabase'
import { VOTERS, type Reaction, type Voter } from '@/lib/types'

/**
 * 공유 링크 투표. 인증은 토큰 하나뿐이므로 여기서 꼼꼼히 검증한다.
 *
 * 서버 액션은 화면을 거치지 않고 POST로 직접 호출될 수 있다. "투표 화면을 열 수 있는
 * 사람만 투표할 수 있다"는 보장은 이 함수 안에서만 성립하므로, 토큰 유효성과 후보가
 * 그 토큰의 주에 속하는지를 매번 확인한다 — 후자를 빼먹으면 만료되지 않은 아무 토큰으로
 * 다른 주의 후보에 투표할 수 있게 된다.
 */
export async function castVote(params: {
  token: string
  candidateId: string
  voter: string
  reaction: Reaction | null
}): Promise<void> {
  const link = await getShareLinkByToken(params.token)
  if (!link) throw new Error('유효하지 않은 링크입니다.')
  if (link.expired) throw new Error('만료된 링크입니다.')

  if (!VOTERS.includes(params.voter as Voter)) {
    throw new Error('알 수 없는 사용자입니다.')
  }

  const candidate = await db()
    .from('menu_candidates')
    .select('id, week_start')
    .eq('id', params.candidateId)
    .maybeSingle()
  if (candidate.error) throw new Error(`후보 조회 실패: ${candidate.error.message}`)
  if (!candidate.data || candidate.data.week_start !== link.week_start) {
    throw new Error('이 링크로 투표할 수 없는 후보입니다.')
  }

  if (params.reaction === null) {
    // 같은 버튼을 다시 누른 경우 — 반응 취소.
    const removed = await db()
      .from('votes')
      .delete()
      .eq('candidate_id', params.candidateId)
      .eq('voter', params.voter)
    if (removed.error) throw new Error(`반응 취소 실패: ${removed.error.message}`)
  } else {
    // 마음이 바뀌면 행을 쌓지 않고 덮어쓴다(unique (candidate_id, voter)).
    const saved = await db()
      .from('votes')
      .upsert(
        {
          candidate_id: params.candidateId,
          voter: params.voter,
          reaction: params.reaction,
        },
        { onConflict: 'candidate_id,voter' }
      )
    if (saved.error) throw new Error(`반응 저장 실패: ${saved.error.message}`)
  }

  revalidatePath(`/vote/${params.token}`)
  revalidatePath('/confirm')
}
