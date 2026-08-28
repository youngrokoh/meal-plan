// lib/queries.ts — 읽기 전용 조회. 서버 컴포넌트에서 직접 호출한다.
//
// 쓰기는 app/actions/* 에 있다. 읽기와 쓰기를 갈라두면 "이 함수가 부작용이 있나"를
// import 경로만 보고 알 수 있다.
import 'server-only'
import { db } from '@/lib/supabase'
import { planningWeekStart, shiftWeek } from '@/lib/dates'
import { nextUnconfirmedWeek } from '@/lib/planning'
import type {
  CandidateWithVotes,
  MealPlanWithCandidate,
  MessageStatus,
  OutboundMessage,
  ShareLink,
  ShoppingItem,
} from '@/lib/types'

// Supabase 오류를 조용히 삼키면 화면에 빈 목록이 뜨고, 사용자는 "아직 안 만들었나 보다"로
// 오해한다. 데이터가 없는 것과 못 읽은 것은 다르므로 후자는 예외로 올린다.
function unwrap<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) {
    throw new Error(`${what} 조회에 실패했습니다: ${result.error.message}`)
  }
  if (result.data == null) {
    throw new Error(`${what} 조회 결과가 비어 있습니다.`)
  }
  return result.data
}

/**
 * 지금 식단을 짜야 할 주.
 *
 * 달력이 정한 출발점(토·일이면 다음 주, 평일이면 이번 주)에서 시작해 이미 확정된 주를
 * 건너뛴다. 이번 주를 확정해둔 월요일에 "다음 주를 미리 짜자"고 들어와도 막히지 않는다.
 */
export async function resolvePlanningWeek(now?: Date): Promise<string> {
  const base = planningWeekStart(now)
  const result = await db().from('meal_plans').select('week_start').gte('week_start', base)
  if (result.error) throw new Error(`확정된 주 조회 실패: ${result.error.message}`)

  const confirmed = new Set((result.data ?? []).map((r) => r.week_start as string))
  return nextUnconfirmedWeek(base, (week) => confirmed.has(week))
}

export async function getCandidates(weekStart: string): Promise<CandidateWithVotes[]> {
  const result = await db()
    .from('menu_candidates')
    .select('*, votes(*)')
    .eq('week_start', weekStart)
    .order('created_at', { ascending: true })
  return unwrap(result, '메뉴 후보') as CandidateWithVotes[]
}

export async function getShareLinkForWeek(weekStart: string): Promise<ShareLink | null> {
  const result = await db()
    .from('share_links')
    .select('*')
    .eq('week_start', weekStart)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (result.error) throw new Error(`공유 링크 조회 실패: ${result.error.message}`)
  return result.data as ShareLink | null
}

/**
 * 토큰으로 공유 링크를 찾고, 지금 쓸 수 있는지까지 함께 판정한다.
 *
 * 만료 여부를 화면에서 계산하지 않고 여기서 붙이는 이유: 렌더 본문에서 현재 시각을 읽는 건
 * 순수하지 않아 렌더 결과가 호출 시점에 따라 달라진다. "이 링크가 지금 유효한가"는 데이터에
 * 대한 질문이므로 조회와 같은 자리에서 답한다.
 */
export async function getShareLinkByToken(
  token: string
): Promise<(ShareLink & { expired: boolean }) | null> {
  const result = await db().from('share_links').select('*').eq('token', token).maybeSingle()
  if (result.error) throw new Error(`공유 링크 조회 실패: ${result.error.message}`)
  const link = result.data as ShareLink | null
  if (!link) return null
  return { ...link, expired: new Date(link.expires_at).getTime() < Date.now() }
}

export async function getMealPlans(weekStart: string): Promise<MealPlanWithCandidate[]> {
  const result = await db()
    .from('meal_plans')
    .select('*, candidate:menu_candidates(*)')
    .eq('week_start', weekStart)
    .order('day_of_week', { ascending: true })
  return unwrap(result, '주간 식단') as MealPlanWithCandidate[]
}

export async function getMealPlan(id: string): Promise<MealPlanWithCandidate | null> {
  const result = await db()
    .from('meal_plans')
    .select('*, candidate:menu_candidates(*)')
    .eq('id', id)
    .maybeSingle()
  if (result.error) throw new Error(`식단 조회 실패: ${result.error.message}`)
  return result.data as MealPlanWithCandidate | null
}

export async function getShoppingItems(weekStart: string): Promise<ShoppingItem[]> {
  const result = await db()
    .from('shopping_items')
    .select('*')
    .eq('week_start', weekStart)
    .order('category', { ascending: true })
    .order('name', { ascending: true })
  return unwrap(result, '장보기 리스트') as ShoppingItem[]
}

export async function getOutboundMessages(weekStart: string): Promise<OutboundMessage[]> {
  const result = await db()
    .from('outbound_messages')
    .select('*')
    .eq('week_start', weekStart)
    .order('scheduled_at', { ascending: true })
  return unwrap(result, '발송 큐') as OutboundMessage[]
}

export function summarizeOutbound(messages: OutboundMessage[]): Record<MessageStatus, number> {
  const summary: Record<MessageStatus, number> = {
    pending: 0,
    sending: 0,
    sent: 0,
    failed: 0,
    expired: 0,
  }
  for (const m of messages) summary[m.status] += 1
  return summary
}

/**
 * 최근 N주간 확정된 메뉴 이름들. 후보 생성 시 "이건 빼줘" 목록으로 넘긴다.
 *
 * 이게 없으면 매주 비슷한 메뉴가 돌아오고, 그러면 이 앱을 쓸 이유가 없어진다.
 */
export async function getRecentMenuNames(weekStart: string, weeks = 4): Promise<string[]> {
  const from = shiftWeek(weekStart, -weeks)
  const result = await db()
    .from('meal_plans')
    .select('candidate:menu_candidates(name)')
    .gte('week_start', from)
    .lt('week_start', weekStart)
  if (result.error) throw new Error(`최근 식단 조회 실패: ${result.error.message}`)

  // PostgREST는 다대일 임베드를 단일 객체로 돌려주지만, supabase-js의 타입 추론은 배열로
  // 본다. 둘 다 받아 정규화한다 — 여기서 형태를 단정하면 타입만 맞고 런타임에 조용히
  // 빈 목록이 되어, "최근에 먹은 메뉴"가 항상 비는 버그가 된다(그러면 매주 같은 메뉴가 나온다).
  type Embedded = { candidate: { name: string } | { name: string }[] | null }
  const rows = (result.data ?? []) as unknown as Embedded[]

  const names = rows.flatMap((row) => {
    const c = row.candidate
    if (!c) return []
    return (Array.isArray(c) ? c : [c]).map((x) => x.name)
  })

  return [...new Set(names.filter((n) => typeof n === 'string' && n.length > 0))]
}
