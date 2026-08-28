// "이번 주를 이미 확정했는데 월요일에 다음 주를 미리 짜려는" 상황에서 막다른 길이 생겼다.
// 달력만 보는 규칙은 이번 주를 가리키고, 이번 주는 확정돼 있어 후보 생성이 거부된다.
import { describe, expect, it } from 'vitest'
import { nextUnconfirmedWeek, weeklySendTime } from '@/lib/planning'

const confirmedWeeks = (...weeks: string[]) => (w: string) => weeks.includes(w)

describe('nextUnconfirmedWeek', () => {
  it('출발점이 비어 있으면 그대로 쓴다', () => {
    expect(nextUnconfirmedWeek('2026-08-10', confirmedWeeks())).toBe('2026-08-10')
  })

  it('이미 확정된 주는 건너뛴다 (월요일에 다음 주를 짜는 경우)', () => {
    expect(nextUnconfirmedWeek('2026-08-10', confirmedWeeks('2026-08-10'))).toBe('2026-08-17')
  })

  it('연속으로 확정돼 있으면 계속 건너뛴다', () => {
    expect(
      nextUnconfirmedWeek('2026-08-10', confirmedWeeks('2026-08-10', '2026-08-17', '2026-08-24'))
    ).toBe('2026-08-31')
  })

  it('월 경계를 넘어서도 정확히 이동한다', () => {
    expect(nextUnconfirmedWeek('2026-08-31', confirmedWeeks('2026-08-31'))).toBe('2026-09-07')
  })

  it('상한에 도달하면 무한히 돌지 않고 마지막 후보를 돌려준다', () => {
    // 전부 확정된 비정상 상황. 여기서 멈추지 않으면 요청이 영원히 끝나지 않는다.
    const always = () => true
    expect(nextUnconfirmedWeek('2026-08-10', always, 3)).toBe('2026-08-31')
  })
})

// 주간 식단표는 확정한 순간이 아니라 그 주 시작 전 토요일 오전에 나가야 한다. 일주일 전에
// 받으면 정작 장 보러 갈 때 대화 목록 저 아래로 밀려 있다.
describe('weeklySendTime', () => {
  // 2026-08-17은 월요일 → 직전 토요일은 2026-08-15. KST 10:00 == UTC 01:00.
  const saturday10 = '2026-08-15T01:00:00.000Z'

  it('그 주 시작 전 토요일 오전 10시(KST)를 고른다', () => {
    const now = new Date('2026-08-10T08:00:00Z') // 한참 전에 확정
    expect(weeklySendTime('2026-08-17', now).toISOString()).toBe(saturday10)
  })

  it('토요일 오전 직전에 확정해도 그 시각을 지킨다', () => {
    const now = new Date('2026-08-15T00:59:00Z') // KST 8/15 09:59
    expect(weeklySendTime('2026-08-17', now).toISOString()).toBe(saturday10)
  })

  it('그 시각이 지난 뒤 확정하면 지금 보낸다', () => {
    // 화요일에 이번 주를 뒤늦게 확정하는 경우. 과거 시각을 그대로 두면 24시간 만료 규칙에
    // 걸려 영영 발송되지 않는다.
    const now = new Date('2026-08-18T05:00:00Z')
    expect(weeklySendTime('2026-08-17', now)).toBe(now)
  })

  it('토요일 10시 정각에는 지금을 쓴다 (경계)', () => {
    const now = new Date(saturday10)
    expect(weeklySendTime('2026-08-17', now)).toBe(now)
  })

  it('월 경계를 넘는 주도 정확히 계산한다', () => {
    // 2026-08-31(월) → 직전 토요일 2026-08-29
    const now = new Date('2026-08-20T00:00:00Z')
    expect(weeklySendTime('2026-08-31', now).toISOString()).toBe('2026-08-29T01:00:00.000Z')
  })
})
