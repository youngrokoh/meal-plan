// lib/dates.ts — 이 프로젝트의 모든 날짜·시각 연산은 이 파일을 경유한다(SPEC 3.2).
// 컴포넌트나 서버 액션에서 `new Date(y, m, d)`나 `iso.slice(0, 10)`으로 직접 계산하지 않는다.
//
// 이유: Vercel 서버리스 함수는 UTC로 돌고 사용자는 KST다. 로컬 Date 생성자와 toISOString()은
// "지금 몇 시인지"를 프로세스 타임존 기준으로 읽거나 UTC로 고정해 버리므로, 자정 근처
// 몇 시간 동안 날짜 자체가 하루씩 어긋난다. 이 앱에서 그 어긋남은 곧 "엉뚱한 요일의 메뉴가
// 발송된다"를 뜻한다 — 화면 표시가 조금 이상한 정도가 아니라, 가족이 받는 메시지가 틀린다.
//
// 그래서 이 파일의 모든 함수는 Date.UTC(...)와 getUTC*()만 쓴다. KST 변환이 필요한 지점에서만
// 오프셋을 명시적으로 더하고 뺀다. 결과적으로 프로세스 타임존이 무엇이든 같은 값을 낸다 —
// `npm run test:tz`가 UTC·뉴욕 타임존으로도 테스트를 돌려 이를 강제한다.
//
// 용어:
//   - "날짜 문자열"은 항상 KST 벽시계 기준 'YYYY-MM-DD'다. DB의 `date` 컬럼과 같은 값.
//   - "순간(instant)"은 절대 시각이다. DB의 `timestamptz`, JS의 Date.
//   - 요일은 ISO 규약을 따른다: 1=월 … 7=일.
import { KST_OFFSET_MS } from '@/lib/kst'

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const

type CalendarDate = { y: number; m: number; d: number }

// 날짜 문자열을 파싱한다. 형식이 어긋나거나 달력에 없는 날짜(2026-02-30 등)면 예외를 던진다.
//
// 조용히 null이나 보정된 값을 돌려주지 않는 이유: 이 값들은 사용자 입력이 아니라 코드가
// 만들어 넘기는 내부 값이다. 여기서 잘못된 문자열이 들어왔다는 건 호출부에 버그가 있다는
// 뜻이므로, 잘못된 주의 식단을 조용히 만들어내는 것보다 즉시 실패하는 편이 낫다.
// (Date.UTC는 2026-02-30을 예외 없이 3월 2일로 넘겨버리므로 왕복 검증이 필요하다.)
function parseDateStr(dateStr: string): CalendarDate {
  const match = DATE_RE.exec(dateStr)
  if (!match) {
    throw new Error(`잘못된 날짜 형식입니다: ${JSON.stringify(dateStr)} ('YYYY-MM-DD' 필요)`)
  }
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  const check = new Date(Date.UTC(y, m - 1, d))
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    throw new Error(`달력에 없는 날짜입니다: ${dateStr}`)
  }
  return { y, m, d }
}

function toDateStr(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

// 날짜 문자열 자체의 산술은 타임존과 무관하다 — 이미 KST 달력 날짜이므로 순수한 달력 인덱스
// 연산으로 처리한다. 여기서 KST 오프셋을 더하면 오히려 이중 보정이 된다.
function dateStrToCalendarMs(dateStr: string): number {
  const { y, m, d } = parseDateStr(dateStr)
  return Date.UTC(y, m - 1, d)
}

function calendarMsToDateStr(ms: number): string {
  const dt = new Date(ms)
  return toDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

const DAY_MS = 24 * 60 * 60 * 1000

/** 날짜 문자열에 n일을 더한다. 월·연 경계를 자동으로 넘는다. */
export function addDays(dateStr: string, n: number): string {
  return calendarMsToDateStr(dateStrToCalendarMs(dateStr) + n * DAY_MS)
}

/** 주 시작(월요일) 문자열을 주 단위로 이동한다. */
export function shiftWeek(weekStart: string, weeks: number): string {
  return addDays(weekStart, weeks * 7)
}

/** 어떤 순간이 KST로 몇 일인지 — 'YYYY-MM-DD'. UTC 문자열을 slice하면 안 되는 자리에 쓴다. */
export function kstDay(iso: string | Date): string {
  const ms = (typeof iso === 'string' ? new Date(iso) : iso).getTime()
  return calendarMsToDateStr(ms + KST_OFFSET_MS)
}

/** 어떤 순간의 KST 기준 ISO 요일 (1=월 … 7=일). */
export function kstDayOfWeek(now: Date = new Date()): number {
  const shifted = new Date(now.getTime() + KST_OFFSET_MS)
  const jsDay = shifted.getUTCDay() // 0=일 … 6=토
  return jsDay === 0 ? 7 : jsDay
}

/** `now`가 속한 주의 월요일 (KST 기준). 평일에 이번 주 식단을 조회할 때 쓴다. */
export function currentWeekStart(now: Date = new Date()): string {
  const today = kstDay(now)
  return addDays(today, -(kstDayOfWeek(now) - 1))
}

/**
 * 지금 "식단을 짜야 할 주"의 월요일.
 *
 * 토·일에는 다음 주를 돌려준다 — 주말에 다음 주 5일치를 계획하는 것이 이 앱의 사용 흐름이기
 * 때문이다. 토요일에 후보를 생성하면서 이미 지나간 이번 주 월요일을 대상으로 잡으면,
 * 확정하자마자 모든 리마인더가 과거 시각이 되어 전량 만료 처리된다.
 */
export function planningWeekStart(now: Date = new Date()): string {
  const base = currentWeekStart(now)
  return kstDayOfWeek(now) >= 6 ? shiftWeek(base, 1) : base
}

/** 주 시작(월) → 월~금 5일의 날짜 문자열. */
export function weekdayDates(weekStart: string): string[] {
  return [0, 1, 2, 3, 4].map((offset) => addDays(weekStart, offset))
}

/** 주 시작 + ISO 요일(1=월 … 5=금) → 날짜 문자열. */
export function dateForDay(weekStart: string, dayOfWeek: number): string {
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
    throw new Error(`요일은 1~7이어야 합니다: ${dayOfWeek}`)
  }
  return addDays(weekStart, dayOfWeek - 1)
}

/**
 * KST 벽시계 시각을 절대 순간(Date)으로 바꾼다.
 *
 * `outbound_messages.scheduled_at`을 만드는 자리다. "8월 11일 16시 30분"은 KST 벽시계로
 * 읽어야 하는 값인데, `new Date('2026-08-11T16:30')`은 그 문자열을 프로세스 로컬 시각으로
 * 해석한다 — Vercel(UTC)에서 실행되면 실제로는 KST 새벽 1시 30분이 되어 리마인더가
 * 한밤중에 발송된다.
 */
export function kstWallClockToInstant(dateStr: string, hour: number, minute: number): Date {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error(`시(hour)는 0~23이어야 합니다: ${hour}`)
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new Error(`분(minute)은 0~59이어야 합니다: ${minute}`)
  }
  const { y, m, d } = parseDateStr(dateStr)
  return new Date(Date.UTC(y, m - 1, d, hour, minute, 0) - KST_OFFSET_MS)
}

/** 'YYYY-MM-DD' → 'M/D' (앞자리 0 없이). 메시지 본문과 화면 표시용. */
export function formatMonthDay(dateStr: string): string {
  const { m, d } = parseDateStr(dateStr)
  return `${m}/${d}`
}

/** 주 시작 → '8/10~8/14'. */
export function weekRangeLabel(weekStart: string): string {
  return `${formatMonthDay(weekStart)}~${formatMonthDay(addDays(weekStart, 4))}`
}

/** ISO 요일(1=월 … 7=일) → '월' … '일'. */
export function weekdayLabel(dayOfWeek: number): string {
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
    throw new Error(`요일은 1~7이어야 합니다: ${dayOfWeek}`)
  }
  return WEEKDAY_LABELS[dayOfWeek - 1]
}

/** 순간 → 'M/D HH:mm' (KST 벽시계). 발송 상태 표시 등에 쓴다. */
export function formatKstDateTime(iso: string | Date): string {
  const ms = (typeof iso === 'string' ? new Date(iso) : iso).getTime()
  const shifted = new Date(ms + KST_OFFSET_MS)
  const m = shifted.getUTCMonth() + 1
  const d = shifted.getUTCDate()
  const hh = String(shifted.getUTCHours()).padStart(2, '0')
  const mi = String(shifted.getUTCMinutes()).padStart(2, '0')
  return `${m}/${d} ${hh}:${mi}`
}
