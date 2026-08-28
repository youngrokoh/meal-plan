// 메시지 본문은 사용자가 실제로 읽는 최종 산출물이다. 여기서 깨지면 화면은 멀쩡한데
// 가족이 받는 메시지만 이상해지고, 그건 발송된 뒤에야 알게 된다. 그래서 전체 문자열을
// 그대로 비교한다 — 부분 문자열 검사로는 줄바꿈이나 섹션 순서가 틀어진 걸 못 잡는다.
import { describe, expect, it } from 'vitest'
import { buildDailyBody, buildWeeklyBody } from '@/lib/messages'
import type { Recipe } from '@/lib/types'

const shopping = [
  { name: '무', quantity_text: '1개', category: '채소' as const },
  { name: '대파', quantity_text: '2단', category: '채소' as const },
  { name: '소고기 국거리', quantity_text: '400g', category: '육류' as const },
  { name: '고춧가루', quantity_text: '3큰술', category: '양념' as const },
]

const menus = [
  { dayOfWeek: 2, menuName: '닭볶음탕' },
  { dayOfWeek: 1, menuName: '소고기무국' },
  { dayOfWeek: 5, menuName: '카레라이스' },
]

describe('buildWeeklyBody', () => {
  it('요일 순으로 정렬하고 카테고리별로 장보기를 묶는다', () => {
    expect(
      buildWeeklyBody({
        weekStart: '2026-08-10',
        menus,
        shopping,
        planUrl: 'https://example.com/plan/2026-08-10',
      })
    ).toBe(
      [
        '🍽 8/10~8/14 저녁 식단',
        '',
        '월  소고기무국',
        '화  닭볶음탕',
        '금  카레라이스',
        '',
        '🛒 장보기 4개',
        '[채소] 무 1개, 대파 2단',
        '[육류] 소고기 국거리 400g',
        '[양념] 고춧가루 3큰술',
        '',
        '전체 보기',
        'https://example.com/plan/2026-08-10',
      ].join('\n')
    )
  })

  it('양념은 항상 맨 아래에 온다 (집에 있는 것들이라 마트에서 먼저 볼 필요가 없다)', () => {
    const body = buildWeeklyBody({
      weekStart: '2026-08-10',
      menus,
      shopping: [
        { name: '소금', quantity_text: '약간', category: '양념' },
        { name: '양파', quantity_text: '3개', category: '채소' },
      ],
      planUrl: 'https://example.com/p',
    })
    expect(body.indexOf('[채소]')).toBeLessThan(body.indexOf('[양념]'))
  })

  it('장보기가 비면 그 섹션을 통째로 뺀다', () => {
    const body = buildWeeklyBody({
      weekStart: '2026-08-10',
      menus,
      shopping: [],
      planUrl: 'https://example.com/p',
    })
    expect(body).not.toContain('🛒')
    expect(body).toContain('전체 보기')
  })

  it('마크다운을 쓰지 않는다 (iMessage는 렌더링하지 않는다)', () => {
    const body = buildWeeklyBody({
      weekStart: '2026-08-10',
      menus,
      shopping,
      planUrl: 'https://example.com/p',
    })
    expect(body).not.toMatch(/\*\*|^#|^- /m)
  })
})

const recipe: Recipe = {
  servings: '4인분',
  cook_minutes: 40,
  ingredients: [],
  prep: ['닭 1kg 찬물에 30분 담가 핏물 빼기', '감자·당근 미리 썰어두면 20분 단축'],
  steps: [],
  tips: [],
}

describe('buildDailyBody', () => {
  it('오늘 메뉴와 미리 해둘 것을 담는다', () => {
    expect(
      buildDailyBody({
        date: '2026-08-11',
        menuName: '닭볶음탕',
        recipe,
        recipeUrl: 'https://example.com/recipe/abc',
      })
    ).toBe(
      [
        '🍳 8/11 저녁: 닭볶음탕 (40분)',
        '',
        '미리 해둘 것',
        '· 닭 1kg 찬물에 30분 담가 핏물 빼기',
        '· 감자·당근 미리 썰어두면 20분 단축',
        '',
        '레시피',
        'https://example.com/recipe/abc',
      ].join('\n')
    )
  })

  it('미리 해둘 것이 없으면 섹션 제목도 남기지 않는다', () => {
    const body = buildDailyBody({
      date: '2026-08-11',
      menuName: '카레라이스',
      recipe: { ...recipe, prep: [] },
      recipeUrl: 'https://example.com/r',
    })
    expect(body).not.toContain('미리 해둘 것')
    expect(body).toBe(
      ['🍳 8/11 저녁: 카레라이스 (40분)', '', '레시피', 'https://example.com/r'].join('\n')
    )
  })
})
