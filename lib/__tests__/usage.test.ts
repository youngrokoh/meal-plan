// 비용 계산은 화면에 조용히 틀린 숫자를 띄우기 쉬운 종류의 코드다. 단위(100만 토큰당)를
// 한 번만 잘못 나눠도 100배가 어긋나는데, 로그만 봐서는 그럴듯해 보인다.
import { describe, expect, it } from 'vitest'
import { estimateCostUsd, formatUsage, formatUsd } from '@/lib/usage'

describe('estimateCostUsd', () => {
  it('입력 100만 토큰이면 $5', () => {
    expect(estimateCostUsd({ input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(5, 6)
  })

  it('출력 100만 토큰이면 $25', () => {
    expect(estimateCostUsd({ input_tokens: 0, output_tokens: 1_000_000 })).toBeCloseTo(25, 6)
  })

  it('캐시 읽기는 입력가의 10분의 1', () => {
    expect(
      estimateCostUsd({
        input_tokens: 0,
        output_tokens: 0,
        cache_read_input_tokens: 1_000_000,
      })
    ).toBeCloseTo(0.5, 6)
  })

  it('캐시 쓰기는 입력가의 1.25배', () => {
    expect(
      estimateCostUsd({
        input_tokens: 0,
        output_tokens: 0,
        cache_creation_input_tokens: 1_000_000,
      })
    ).toBeCloseTo(6.25, 6)
  })

  it('캐시 필드가 없거나 null이어도 계산된다', () => {
    expect(
      estimateCostUsd({
        input_tokens: 1000,
        output_tokens: 1000,
        cache_creation_input_tokens: null,
        cache_read_input_tokens: null,
      })
    ).toBeCloseTo(0.03, 6)
  })

  it('현실적인 한 번의 레시피 호출 규모', () => {
    // 입력 1K, 출력 7K(thinking 포함) 정도를 가정.
    const cost = estimateCostUsd({ input_tokens: 1000, output_tokens: 7000 })
    expect(cost).toBeGreaterThan(0.1)
    expect(cost).toBeLessThan(0.25)
  })
})

describe('formatUsd', () => {
  it('센트 단위까지 보여준다', () => {
    expect(formatUsd(1.234)).toBe('$1.23')
    expect(formatUsd(0)).toBe('$0.00')
  })

  it('1센트 미만은 0.00으로 반올림되지 않게 따로 표기한다', () => {
    expect(formatUsd(0.004)).toBe('<$0.01')
  })
})

describe('formatUsage', () => {
  it('라벨과 토큰 수, 비용을 한 줄로 담는다', () => {
    expect(formatUsage('후보 생성', { input_tokens: 1200, output_tokens: 6000 })).toBe(
      '[claude] 후보 생성 — 입력 1200, 출력 6000 · $0.16'
    )
  })

  it('캐시 읽기가 있을 때만 그 항목을 넣는다', () => {
    expect(
      formatUsage('레시피', {
        input_tokens: 100,
        output_tokens: 200,
        cache_read_input_tokens: 900,
      })
    ).toContain('캐시읽기 900')
    expect(formatUsage('레시피', { input_tokens: 100, output_tokens: 200 })).not.toContain('캐시읽기')
  })
})
