// bridge/policy.ts — 브리지의 판단 로직. 순수 함수라 테스트에서 시각을 고정해 검증한다.
//
// 이 파일은 웹앱이 아니라 맥북에서 node로 직접 실행된다. `@/` 별칭이 없으므로 상대 경로만
// 쓰고, 프로젝트 lib에 의존하지 않는다.

export type MessageKind = 'weekly' | 'daily'

const HOUR_MS = 60 * 60 * 1000

/**
 * 예약 시각이 얼마나 지나면 보내지 않고 버릴지.
 *
 * 데일리는 "오늘 저녁 이거 하세요"라서 저녁이 지나면 의미가 없다. 밤 11시에 도착하는
 * 오후 4시 반 리마인더는 알림 피로만 준다.
 *
 * 주간 식단표는 늦게 받아도 쓸모가 있다 — 이번 주 메뉴와 장보기 목록은 화요일에 봐도
 * 유효하다. 그래서 훨씬 관대하게 잡는다.
 */
export const EXPIRY_MS: Record<MessageKind, number> = {
  daily: 6 * HOUR_MS,
  weekly: 24 * HOUR_MS,
}

/** 죽은 선점을 회수하기까지의 시간. 이전 실행이 중간에 죽으면 'sending'인 채로 남는다. */
export const RECLAIM_AFTER_MS = 10 * 60 * 1000

export function isExpired(kind: MessageKind, scheduledAtIso: string, now: Date): boolean {
  const scheduled = Date.parse(scheduledAtIso)
  if (!Number.isFinite(scheduled)) {
    // 시각을 못 읽는 행을 "아직 유효함"으로 취급하면 매 주기마다 다시 집어 들어 무한히
    // 재시도한다. 만료로 보내 큐에서 빼낸다.
    return true
  }
  return now.getTime() - scheduled > EXPIRY_MS[kind]
}

export function shouldReclaim(claimedAtIso: string | null, now: Date): boolean {
  if (!claimedAtIso) return true
  const claimed = Date.parse(claimedAtIso)
  if (!Number.isFinite(claimed)) return true
  return now.getTime() - claimed > RECLAIM_AFTER_MS
}
