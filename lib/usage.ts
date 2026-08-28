// lib/usage.ts — Claude 호출 비용 추적.
//
// 확정 한 번에 11번을 호출하므로, 실제로 얼마를 쓰는지 눈에 보이지 않으면 추산만 하게 된다.
// 응답의 usage를 그대로 버리지 않고 비용으로 환산해 로그에 남긴다.
//
// 가격은 하드코딩이다 — 언젠가 바뀐다. 아래 PRICING의 날짜를 보고, 실제 청구액과 로그가
// 크게 어긋나면 이 값을 먼저 의심할 것.

/** claude-opus-5, 100만 토큰당 USD (2026-06 기준) */
const PRICING = {
  input: 5,
  output: 25,
  // 캐시 쓰기는 입력가의 1.25배(5분 TTL), 캐시 읽기는 0.1배.
  cacheWrite: 6.25,
  cacheRead: 0.5,
} as const

export type TokenUsage = {
  input_tokens: number
  output_tokens: number
  cache_creation_input_tokens?: number | null
  cache_read_input_tokens?: number | null
}

export function estimateCostUsd(usage: TokenUsage): number {
  const cacheWrite = usage.cache_creation_input_tokens ?? 0
  const cacheRead = usage.cache_read_input_tokens ?? 0
  return (
    (usage.input_tokens * PRICING.input +
      usage.output_tokens * PRICING.output +
      cacheWrite * PRICING.cacheWrite +
      cacheRead * PRICING.cacheRead) /
    1_000_000
  )
}

/** 소수점 아래가 길어 읽기 어려우므로 센트 단위까지만. 아주 작은 값은 '<$0.01'로. */
export function formatUsd(amount: number): string {
  if (amount > 0 && amount < 0.01) return '<$0.01'
  return `$${amount.toFixed(2)}`
}

// 프로세스가 사는 동안의 누계. 확정 한 번이 총 얼마인지 보려고 둔다.
//
// 모듈 수준 가변 상태라 Next 서버에서는 요청을 넘나들며 쌓인다 — 그래서 이 값은 터미널
// 스크립트에서만 읽는다. 화면에 노출하거나 과금 근거로 쓰지 않는다(그건 콘솔의 실제
// 사용량이 기준이다).
let runningCostUsd = 0
let runningCalls = 0

export function recordUsage(usage: TokenUsage): void {
  runningCostUsd += estimateCostUsd(usage)
  runningCalls += 1
}

export function totalUsage(): { calls: number; costUsd: number } {
  return { calls: runningCalls, costUsd: runningCostUsd }
}

export function formatTotalUsage(): string {
  const { calls, costUsd } = totalUsage()
  return `[claude] 합계 — ${calls}회 호출 · ${formatUsd(costUsd)}`
}

export function formatUsage(label: string, usage: TokenUsage): string {
  const cacheRead = usage.cache_read_input_tokens ?? 0
  const cachePart = cacheRead > 0 ? `, 캐시읽기 ${cacheRead}` : ''
  return (
    `[claude] ${label} — 입력 ${usage.input_tokens}${cachePart}, ` +
    `출력 ${usage.output_tokens} · ${formatUsd(estimateCostUsd(usage))}`
  )
}
