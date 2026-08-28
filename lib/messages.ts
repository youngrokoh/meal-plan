// lib/messages.ts — iMessage 본문 조립(SPEC 8.4).
//
// 본문은 확정 시점에 완성해서 outbound_messages.body에 저장한다. 브리지는 이 문자열을
// 가공하지 않고 그대로 보낸다 — 전송 로직과 콘텐츠 로직을 섞지 않기 위해서다. 그래야
// 발송 전에 DB에서 본문을 눈으로 확인할 수 있고, 브리지를 고칠 때 문구가 깨질 걱정이 없다.
//
// iMessage는 마크다운을 렌더링하지 않는다. `**굵게**`는 별 두 개가 그대로 보인다. 전부
// 평문으로 쓰고, 이모지는 섹션 구분용으로만 절제해서 쓴다.
//
// 순수 함수로 두어(현재 시각·DB·환경변수를 안 읽는다) 테스트에서 본문을 그대로 검증한다.
import { formatMonthDay, weekRangeLabel, weekdayLabel } from '@/lib/dates'
import type { Category, Recipe, ShoppingItem } from '@/lib/types'

// 상비 양념은 맨 아래. 대개 집에 있어서 매번 살 필요가 없으므로, 마트에서 훑을 때 위쪽을
// 차지하면 방해가 된다.
const CATEGORY_ORDER: Category[] = ['채소', '육류', '수산', '유제품', '기타', '양념']

export type WeeklyMenuLine = { dayOfWeek: number; menuName: string }

export function buildWeeklyBody(params: {
  weekStart: string
  menus: WeeklyMenuLine[]
  shopping: Pick<ShoppingItem, 'name' | 'quantity_text' | 'category'>[]
  planUrl: string
}): string {
  const menuLines = [...params.menus]
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
    .map((m) => `${weekdayLabel(m.dayOfWeek)}  ${m.menuName}`)

  const byCategory = new Map<Category, string[]>()
  for (const item of params.shopping) {
    const list = byCategory.get(item.category) ?? []
    list.push(`${item.name} ${item.quantity_text}`)
    byCategory.set(item.category, list)
  }

  const shoppingLines = CATEGORY_ORDER.filter((c) => byCategory.has(c)).map(
    (c) => `[${c}] ${byCategory.get(c)!.join(', ')}`
  )

  // "이번 주"처럼 받는 시점에 따라 뜻이 달라지는 표현은 쓰지 않는다. 주간 식단표는 확정
  // 직후에 나가는데, 그 시점이 그 주가 시작되기 한참 전일 수 있다 — 다음 주 식단을 받고
  // "이번 주"라고 읽으면 무슨 요일 이야기인지 헷갈린다. 날짜 범위만으로 충분하다.
  const sections = [
    `🍽 ${weekRangeLabel(params.weekStart)} 저녁 식단`,
    '',
    ...menuLines,
  ]

  if (shoppingLines.length > 0) {
    sections.push('', `🛒 장보기 ${params.shopping.length}개`, ...shoppingLines)
  }

  sections.push('', '전체 보기', params.planUrl)

  return sections.join('\n')
}

export function buildDailyBody(params: {
  date: string
  menuName: string
  recipe: Recipe
  recipeUrl: string
}): string {
  const sections = [
    `🍳 ${formatMonthDay(params.date)} 저녁: ${params.menuName} (${params.recipe.cook_minutes}분)`,
  ]

  // 미리 해둘 것이 없는 요리도 있다. 빈 섹션 제목만 남기면 "뭔가 빠진 것 같은" 인상을 주므로
  // 섹션째 생략한다.
  if (params.recipe.prep.length > 0) {
    sections.push('', '미리 해둘 것', ...params.recipe.prep.map((p) => `· ${p}`))
  }

  sections.push('', '레시피', params.recipeUrl)

  return sections.join('\n')
}
