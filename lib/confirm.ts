// lib/confirm.ts — 확정 파이프라인의 실제 로직(SPEC 4.3).
//
// 서버 액션과 분리하는 이유는 두 가지다.
//   1. `'use server'` 파일의 export는 전부 클라이언트에서 호출 가능한 엔드포인트가 된다.
//      인증을 거치지 않는 함수를 거기 두면 안 된다.
//   2. revalidatePath는 요청 컨텍스트가 있어야 동작한다. 여기에 섞어두면 터미널 스크립트에서
//      같은 코드를 실행할 수 없다. 캐시 무효화는 액션이 맡는다.
import 'server-only'
import { generateRecipe, mergeShoppingList, selectReferenceLinks } from '@/lib/anthropic'
import { dateForDay, kstWallClockToInstant } from '@/lib/dates'
import { buildDailyBody, buildWeeklyBody } from '@/lib/messages'
import { searchBlogs } from '@/lib/naver'
import { weeklySendTime } from '@/lib/planning'
import { getMealPlans, getShoppingItems } from '@/lib/queries'
import { db } from '@/lib/supabase'
import type { Recipe } from '@/lib/types'

// 평일 리마인더 발송 시각(KST). 퇴근길에 보고 움직일 수 있는 시간.
const DAILY_HOUR = 16
const DAILY_MINUTE = 30

/**
 * iMessage 본문에 넣을 링크의 기준 주소.
 *
 * `NEXT_PUBLIC_` 접두사를 쓰지 않는다. 이 값은 서버에서만 읽히는데, 그 접두사를 붙이면
 * 브라우저 번들에 실리고 빌드 시점에 값이 박힌다 — 도메인을 바꿀 때마다 재배포해야 한다는
 * 뜻이다. 접두사가 없으면 런타임에 읽으므로 환경변수만 바꾸면 된다.
 *
 * 그리고 이 값은 로컬에서 실행하더라도 **항상 공개 도메인**이어야 한다. 여기서 만든 본문은
 * 결국 가족 폰으로 발송되므로, localhost 링크가 박히면 눌러도 아무것도 열리지 않는다.
 */
function baseUrl(): string {
  const url = process.env.PUBLIC_BASE_URL
  if (!url) {
    throw new Error('환경변수 PUBLIC_BASE_URL이 설정되지 않았습니다 (메시지에 넣을 링크).')
  }
  return url.replace(/\/$/, '')
}

export type ConfirmProgress = {
  weekStart: string
  assigned: boolean
  recipesDone: number
  recipesTotal: number
  shoppingDone: boolean
  queued: boolean
}

/** 확정 파이프라인의 현재 지점. 새로고침 후 이어서 진행하려면 이 값이 필요하다. */
export async function getProgress(weekStart: string): Promise<ConfirmProgress> {
  const [plans, shopping, queued] = await Promise.all([
    getMealPlans(weekStart),
    getShoppingItems(weekStart),
    db().from('outbound_messages').select('id').eq('week_start', weekStart).limit(1),
  ])
  if (queued.error) throw new Error(`발송 큐 조회 실패: ${queued.error.message}`)

  return {
    weekStart,
    assigned: plans.length > 0,
    recipesDone: plans.filter((p) => p.recipe != null).length,
    recipesTotal: plans.length,
    shoppingDone: shopping.length > 0,
    queued: (queued.data ?? []).length > 0,
  }
}

/**
 * 1단계 — 요일 배정을 저장한다. AI를 부르지 않으므로 즉시 끝난다.
 *
 * 재확정이면 이 주의 기존 식단·장보기·미발송 메시지를 지우고 새로 만든다. 이미 발송된
 * 메시지(sent)는 건드리지 않는다 — 가족이 이미 받아 본 것을 없던 일로 만들 수는 없고,
 * 발송 이력은 남아야 무엇이 나갔는지 확인할 수 있다.
 */
export async function runConfirmWeek(params: {
  weekStart: string
  assignments: { dayOfWeek: number; candidateId: string }[]
}): Promise<ConfirmProgress> {
  const days = params.assignments.map((a) => a.dayOfWeek)
  if (days.length !== 5 || new Set(days).size !== 5 || days.some((d) => d < 1 || d > 5)) {
    throw new Error('월~금 5개 요일에 각각 하나씩 배정해야 합니다.')
  }
  if (new Set(params.assignments.map((a) => a.candidateId)).size !== 5) {
    throw new Error('같은 메뉴를 두 요일에 배정할 수 없습니다.')
  }

  const wipe = await Promise.all([
    db().from('meal_plans').delete().eq('week_start', params.weekStart),
    db().from('shopping_items').delete().eq('week_start', params.weekStart),
    db()
      .from('outbound_messages')
      .delete()
      .eq('week_start', params.weekStart)
      .in('status', ['pending', 'sending', 'failed', 'expired']),
  ])
  for (const w of wipe) {
    if (w.error) throw new Error(`이전 확정 정리 실패: ${w.error.message}`)
  }

  const inserted = await db()
    .from('meal_plans')
    .insert(
      params.assignments.map((a) => ({
        week_start: params.weekStart,
        day_of_week: a.dayOfWeek,
        candidate_id: a.candidateId,
        recipe: null,
        reference_links: [],
      }))
    )
  if (inserted.error) throw new Error(`식단 저장 실패: ${inserted.error.message}`)

  return getProgress(params.weekStart)
}

/**
 * 2단계 — 요일 하나의 레시피와 참고 링크를 만든다.
 *
 * 이 함수를 5번 나눠 호출하는 이유는 Vercel 함수 실행 시간 제한 때문이다. 레시피 생성은
 * thinking이 붙어 호출당 수십 초가 걸리므로, 5개를 한 요청에 몰면 타임아웃에 걸린다.
 *
 * 이미 레시피가 있는 요일은 그대로 둔다 — 중간에 실패해 재개할 때 3개까지 만든 것을 버리고
 * 처음부터 다시 돌면 시간과 API 비용이 두 배로 든다.
 */
export async function runGenerateDay(params: {
  weekStart: string
  dayOfWeek: number
}): Promise<ConfirmProgress> {
  const plans = await getMealPlans(params.weekStart)
  const plan = plans.find((p) => p.day_of_week === params.dayOfWeek)
  if (!plan) throw new Error(`${params.dayOfWeek}요일 배정을 찾을 수 없습니다.`)
  if (plan.recipe != null) return getProgress(params.weekStart)

  const recipe = await generateRecipe({
    name: plan.candidate.name,
    description: plan.candidate.description,
    cookMinutes: plan.candidate.cook_minutes,
  })

  // 참고 링크는 부가 기능이다. 네이버가 죽어도 레시피는 저장되어야 하므로 여기서 삼킨다.
  let links: Awaited<ReturnType<typeof selectReferenceLinks>> = []
  try {
    const results = await searchBlogs(plan.candidate.name)
    links = await selectReferenceLinks({ menuName: plan.candidate.name, results })
  } catch (err) {
    console.warn(`[confirm] ${plan.candidate.name} 참고 링크 생성 실패 — 건너뜁니다:`, err)
  }

  const saved = await db()
    .from('meal_plans')
    .update({ recipe, reference_links: links })
    .eq('id', plan.id)
  if (saved.error) throw new Error(`레시피 저장 실패: ${saved.error.message}`)

  return getProgress(params.weekStart)
}

/** 3단계 — 5개 레시피의 재료를 하나의 장보기 리스트로 병합한다. */
export async function runBuildShopping(weekStart: string): Promise<ConfirmProgress> {
  const plans = await getMealPlans(weekStart)
  const ready = plans.filter((p) => p.recipe != null)
  if (plans.length === 0 || ready.length !== plans.length) {
    throw new Error('아직 레시피가 다 만들어지지 않았습니다.')
  }

  const items = await mergeShoppingList({
    perDay: ready.map((p) => ({
      dayOfWeek: p.day_of_week,
      menuName: p.candidate.name,
      recipe: p.recipe as Recipe,
    })),
  })

  const cleared = await db().from('shopping_items').delete().eq('week_start', weekStart)
  if (cleared.error) throw new Error(`이전 장보기 정리 실패: ${cleared.error.message}`)

  if (items.length > 0) {
    const saved = await db()
      .from('shopping_items')
      .insert(
        items.map((i) => ({
          week_start: weekStart,
          name: i.name,
          quantity_text: i.quantity_text,
          category: i.category,
          used_in: i.used_in,
        }))
      )
    if (saved.error) throw new Error(`장보기 저장 실패: ${saved.error.message}`)
  }

  return getProgress(weekStart)
}

/** 4단계 — 주간 확정본 1건과 평일 리마인더 5건을 발송 큐에 넣는다. */
export async function runEnqueueMessages(weekStart: string): Promise<ConfirmProgress> {
  const [plans, shopping] = await Promise.all([getMealPlans(weekStart), getShoppingItems(weekStart)])
  if (plans.length === 0 || plans.some((p) => p.recipe == null)) {
    throw new Error('레시피가 모두 준비된 뒤에 발송 큐를 만들 수 있습니다.')
  }

  const url = baseUrl()

  const weekly = {
    week_start: weekStart,
    kind: 'weekly' as const,
    // 그 주 시작 전 토요일 오전에 발송한다(이미 지났으면 지금). 확정은 언제든 미리 할 수
    // 있는데 그때 바로 보내면, 정작 장 보러 가는 주말에는 대화 목록 저 아래로 밀려 있다.
    scheduled_at: weeklySendTime(weekStart).toISOString(),
    body: buildWeeklyBody({
      weekStart,
      menus: plans.map((p) => ({ dayOfWeek: p.day_of_week, menuName: p.candidate.name })),
      shopping,
      planUrl: `${url}/plan/${weekStart}`,
    }),
  }

  const dailies = plans.map((p) => ({
    week_start: weekStart,
    kind: 'daily' as const,
    scheduled_at: kstWallClockToInstant(
      dateForDay(weekStart, p.day_of_week),
      DAILY_HOUR,
      DAILY_MINUTE
    ).toISOString(),
    body: buildDailyBody({
      date: dateForDay(weekStart, p.day_of_week),
      menuName: p.candidate.name,
      recipe: p.recipe as Recipe,
      recipeUrl: `${url}/recipe/${p.id}`,
    }),
  }))

  // 이 주의 미발송 메시지만 걷어내고 다시 넣는다. 이미 나간 것은 남긴다.
  const cleared = await db()
    .from('outbound_messages')
    .delete()
    .eq('week_start', weekStart)
    .in('status', ['pending', 'sending', 'failed', 'expired'])
  if (cleared.error) throw new Error(`이전 발송 큐 정리 실패: ${cleared.error.message}`)

  const saved = await db().from('outbound_messages').insert([weekly, ...dailies])
  if (saved.error) throw new Error(`발송 큐 저장 실패: ${saved.error.message}`)

  return getProgress(weekStart)
}
