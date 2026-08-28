// lib/quantity.ts — 재료 분량을 사람이 읽는 표기로.
//
// 레시피 스키마의 quantity는 숫자다(5개 요리의 재료를 합산해야 하므로 문자열이면 곤란하다).
// 그런데 그 숫자를 화면에 그대로 쓰면 "당근 0.3개"가 된다. 당근 0.3개는 집을 수 없는 양이고,
// 같은 화면의 조리 단계 본문에는 모델이 "당근 1/3개"라고 자연스럽게 쓴다 — 한 페이지 안에서
// 두 표기가 엇갈린다.
//
// 그래서 저장은 숫자로 하고, 보여줄 때만 분수로 바꾼다.

// 한국 레시피에서 실제로 쓰이는 분수만 다룬다. 1/5이나 3/8 같은 건 요리에서 안 쓴다.
const FRACTIONS: [value: number, label: string][] = [
  [1 / 8, '1/8'],
  [1 / 4, '1/4'],
  [1 / 3, '1/3'],
  [1 / 2, '1/2'],
  [2 / 3, '2/3'],
  [3 / 4, '3/4'],
]

// 모델은 1/3을 0.33으로도 0.3으로도 준다. 둘 다 1/3으로 읽어야 하므로 넉넉하게 잡는다.
// 0.04면 0.3(1/3과 0.033 차이)은 잡고 0.25와 0.33은 서로 침범하지 않는다.
const TOLERANCE = 0.04

/**
 * 1 미만의 값만 분수로 바꾼다.
 *
 * 1 이상은 그대로 둔다 — "2.5큰술"은 한국 레시피에서 흔히 쓰는 표기이고, "2와 1/2큰술"로
 * 바꾸면 오히려 길고 어색하다. 문제가 되는 건 "0.5개"나 "0.3개"처럼 1을 넘지 않는 값이다.
 */
export function formatQuantity(quantity: number): string {
  if (!Number.isFinite(quantity)) return String(quantity)
  if (Number.isInteger(quantity)) return String(quantity)

  if (quantity > 0 && quantity < 1) {
    for (const [value, label] of FRACTIONS) {
      if (Math.abs(quantity - value) <= TOLERANCE) return label
    }
  }

  // 분수로 떨어지지 않으면 소수 그대로. 부동소수점 찌꺼기(0.30000000000000004)는 정리한다.
  return String(Number(quantity.toFixed(2)))
}

/** 화면에 그대로 넣을 '분량 + 단위' 문자열. */
export function formatAmount(quantity: number, unit: string): string {
  return `${formatQuantity(quantity)}${unit}`
}
