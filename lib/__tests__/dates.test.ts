// 이 프로젝트의 모든 날짜 연산은 lib/dates.ts를 경유한다(SPEC 3.2). 그 규율이 실제로
// 지켜지는지를 여기서 검증한다.
//
// 검증의 핵심은 "프로세스 타임존과 무관하게 항상 같은 답을 내는가"다. Vercel 함수는 UTC로
// 돌고 개발 기기는 KST이므로, 로컬 Date 생성자(new Date(y, m, d))나 toISOString().slice()에
// 의존하는 구현은 개발 기기에서만 우연히 통과한다. `npm run test:tz`가 이 파일을 UTC·뉴욕
// 타임존으로도 돌려 그 우연을 걷어낸다.
//
// 기준 날짜(실제 요일 확인 완료):
//   2026-08-08 토 / 08-09 일 / 08-10 월 / 08-14 금
//   2026-08-31 월 ~ 09-04 금  (월 경계를 넘는 주)
//   2026-12-28 월 ~ 2027-01-01 금 (연 경계를 넘는 주)
import { describe, it, expect } from 'vitest'
import {
  addDays,
  currentWeekStart,
  dateForDay,
  formatKstDateTime,
  formatMonthDay,
  kstDay,
  kstDayOfWeek,
  kstWallClockToInstant,
  planningWeekStart,
  shiftWeek,
  weekRangeLabel,
  weekdayDates,
  weekdayLabel,
} from '@/lib/dates'

// KST 벽시계를 UTC 순간으로: KST 00:00 == 전날 15:00Z
const at = (iso: string) => new Date(iso)

describe('kstDayOfWeek', () => {
  it('월요일은 1, 일요일은 7 (ISO 요일)', () => {
    expect(kstDayOfWeek(at('2026-08-09T15:00:00Z'))).toBe(1) // KST 8/10 00:00 월
    expect(kstDayOfWeek(at('2026-08-13T15:00:00Z'))).toBe(5) // KST 8/14 00:00 금
    expect(kstDayOfWeek(at('2026-08-14T15:00:00Z'))).toBe(6) // KST 8/15 00:00 토
    expect(kstDayOfWeek(at('2026-08-15T15:00:00Z'))).toBe(7) // KST 8/16 00:00 일
  })

  it('KST 자정 경계에서 요일이 바뀐다', () => {
    // 같은 UTC 날짜(8/9)지만 KST로는 자정을 사이에 두고 일→월로 넘어간다.
    expect(kstDayOfWeek(at('2026-08-09T14:59:59.999Z'))).toBe(7) // KST 8/9 23:59 일
    expect(kstDayOfWeek(at('2026-08-09T15:00:00.000Z'))).toBe(1) // KST 8/10 00:00 월
  })
})

describe('currentWeekStart', () => {
  it('그 주 월요일을 반환한다', () => {
    expect(currentWeekStart(at('2026-08-09T15:00:00Z'))).toBe('2026-08-10') // 월
    expect(currentWeekStart(at('2026-08-12T03:00:00Z'))).toBe('2026-08-10') // 수
    expect(currentWeekStart(at('2026-08-15T15:00:00Z'))).toBe('2026-08-10') // 일 → 같은 주 월
  })

  it('KST 자정 경계에서 주가 넘어간다', () => {
    // 일요일 23:59(KST)는 아직 지난 주, 1ms 뒤 월요일 00:00은 새 주.
    expect(currentWeekStart(at('2026-08-09T14:59:59.999Z'))).toBe('2026-08-03')
    expect(currentWeekStart(at('2026-08-09T15:00:00.000Z'))).toBe('2026-08-10')
  })
})

describe('planningWeekStart', () => {
  it('토·일에는 다음 주 월요일을 반환한다 (주말에 다음 주 식단을 짠다)', () => {
    expect(planningWeekStart(at('2026-08-07T15:00:00Z'))).toBe('2026-08-10') // KST 토 8/8
    expect(planningWeekStart(at('2026-08-08T15:00:00Z'))).toBe('2026-08-10') // KST 일 8/9
  })

  it('평일에는 이번 주 월요일을 반환한다', () => {
    expect(planningWeekStart(at('2026-08-09T15:00:00Z'))).toBe('2026-08-10') // KST 월 8/10
    expect(planningWeekStart(at('2026-08-13T15:00:00Z'))).toBe('2026-08-10') // KST 금 8/14
  })
})

describe('weekdayDates', () => {
  it('월~금 5일을 반환한다', () => {
    expect(weekdayDates('2026-08-10')).toEqual([
      '2026-08-10',
      '2026-08-11',
      '2026-08-12',
      '2026-08-13',
      '2026-08-14',
    ])
  })

  it('월 경계를 넘는 주', () => {
    expect(weekdayDates('2026-08-31')).toEqual([
      '2026-08-31',
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
    ])
  })

  it('연 경계를 넘는 주', () => {
    expect(weekdayDates('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
    ])
  })
})

describe('addDays / shiftWeek / dateForDay', () => {
  it('addDays는 월·연 경계를 넘는다', () => {
    expect(addDays('2026-08-31', 1)).toBe('2026-09-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
  })

  it('shiftWeek은 주 단위로 이동한다', () => {
    expect(shiftWeek('2026-08-10', -1)).toBe('2026-08-03')
    expect(shiftWeek('2026-08-10', -4)).toBe('2026-07-13')
    expect(shiftWeek('2026-08-10', 1)).toBe('2026-08-17')
  })

  it('dateForDay는 1=월 … 5=금으로 매핑한다', () => {
    expect(dateForDay('2026-08-10', 1)).toBe('2026-08-10')
    expect(dateForDay('2026-08-10', 5)).toBe('2026-08-14')
  })

  it('잘못된 날짜 문자열은 조용히 넘기지 않고 예외를 던진다', () => {
    expect(() => addDays('2026-13-01', 1)).toThrow()
    expect(() => addDays('2026-02-30', 1)).toThrow()
    expect(() => addDays('오늘', 1)).toThrow()
  })
})

describe('kstWallClockToInstant', () => {
  it('KST 벽시계를 절대 순간으로 바꾼다 (16:30 KST == 07:30Z)', () => {
    expect(kstWallClockToInstant('2026-08-11', 16, 30).toISOString()).toBe(
      '2026-08-11T07:30:00.000Z'
    )
  })

  it('KST 자정은 전날 15:00Z', () => {
    expect(kstWallClockToInstant('2026-08-10', 0, 0).toISOString()).toBe(
      '2026-08-09T15:00:00.000Z'
    )
  })

  it('kstDay와 왕복한다', () => {
    const instant = kstWallClockToInstant('2026-09-01', 16, 30)
    expect(kstDay(instant.toISOString())).toBe('2026-09-01')
  })
})

describe('kstDay', () => {
  it('UTC 문자열을 KST 벽시계 날짜로 읽는다', () => {
    // 이 순간을 그냥 slice(0,10)하면 '2026-08-10'이 나온다 — 하루 밀리는 전형적 버그.
    expect(kstDay('2026-08-10T15:00:00.000Z')).toBe('2026-08-11')
    expect(kstDay('2026-08-10T14:59:59.999Z')).toBe('2026-08-10')
  })
})

describe('표시용 포맷', () => {
  it('formatMonthDay', () => {
    expect(formatMonthDay('2026-08-11')).toBe('8/11')
    expect(formatMonthDay('2026-12-05')).toBe('12/5')
  })

  it('weekRangeLabel은 월~금 범위를 보여준다', () => {
    expect(weekRangeLabel('2026-08-10')).toBe('8/10~8/14')
    expect(weekRangeLabel('2026-08-31')).toBe('8/31~9/4')
  })

  it('weekdayLabel', () => {
    expect(weekdayLabel(1)).toBe('월')
    expect(weekdayLabel(5)).toBe('금')
  })

  it('formatKstDateTime은 KST 벽시계로 보여준다', () => {
    expect(formatKstDateTime('2026-08-11T07:30:00.000Z')).toBe('8/11 16:30')
  })
})
