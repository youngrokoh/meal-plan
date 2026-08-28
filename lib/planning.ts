// lib/planning.ts — "지금 어느 주의 식단을 짜야 하는가"를 정한다.
//
// lib/dates.ts의 planningWeekStart()는 달력만 보고 판단한다: 토·일이면 다음 주, 평일이면
// 이번 주. 대부분의 경우 맞지만, 이미 확정한 주를 다시 가리키는 문제가 있다 — 월요일에
// "다음 주 식단을 미리 짜두자"고 들어오면 이번 주를 내밀고, 이번 주는 이미 확정돼 있어서
// 후보 생성이 거부된다. 막다른 길이다.
//
// 그래서 달력이 정한 출발점에서 시작해 이미 확정된 주를 건너뛴다.
import { addDays, kstWallClockToInstant, shiftWeek } from '@/lib/dates'

/** 주간 식단표를 보낼 요일·시각(KST). 그 주가 시작되기 전 토요일 오전. */
const WEEKLY_SEND_DAYS_BEFORE = 2 // 월요일 기준 -2일 = 토요일
const WEEKLY_SEND_HOUR = 10
const WEEKLY_SEND_MINUTE = 0

/**
 * 주간 식단표를 언제 보낼지.
 *
 * 확정한 순간이 아니라 **그 주 시작 전 토요일 오전**에 보낸다. 확정은 언제든 미리 할 수
 * 있는데, 그때 바로 보내면 다음 주 장보기 목록을 일주일 전에 받게 되어 정작 장 보러 갈 때는
 * 대화 목록 저 아래로 밀려 있다.
 *
 * 그 토요일이 이미 지났다면(예: 화요일에 이번 주를 뒤늦게 확정) 지금 보낸다. 과거 시각을
 * 그대로 두면 브리지의 24시간 만료 규칙에 걸려 아예 발송되지 않는다 — 늦게라도 받는 편이
 * 안 받는 것보다 낫다.
 */
export function weeklySendTime(weekStart: string, now: Date = new Date()): Date {
  const ideal = kstWallClockToInstant(
    addDays(weekStart, -WEEKLY_SEND_DAYS_BEFORE),
    WEEKLY_SEND_HOUR,
    WEEKLY_SEND_MINUTE
  )
  return ideal.getTime() > now.getTime() ? ideal : now
}

/** 몇 주까지 건너뛸지. 이 이상은 사용자가 의도한 상황이 아니라 데이터 이상으로 본다. */
const MAX_HOPS = 8

/**
 * 확정되지 않은 첫 주를 찾는다.
 *
 * `isConfirmed`를 주입받는 순수 함수다 — DB를 직접 보지 않아 테스트에서 상황을 그대로
 * 만들어볼 수 있다.
 */
export function nextUnconfirmedWeek(
  base: string,
  isConfirmed: (weekStart: string) => boolean,
  maxHops: number = MAX_HOPS
): string {
  let week = base
  for (let hop = 0; hop < maxHops; hop += 1) {
    if (!isConfirmed(week)) return week
    week = shiftWeek(week, 1)
  }
  // 8주가 연달아 확정돼 있으면 뭔가 잘못된 것이다. 무한히 돌기보다 마지막 후보를 돌려주고
  // 호출부가 "이미 확정된 주입니다" 오류로 막게 둔다.
  return week
}
