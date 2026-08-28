// 실제 생성된 레시피에서 나온 값들을 그대로 테스트한다. "당근 0.3개"는 집을 수 없는 양이고,
// 같은 페이지의 조리 단계에는 모델이 "당근 1/3개"라고 쓴다 — 그 불일치를 없애는 게 목적이다.
import { describe, expect, it } from 'vitest'
import { formatAmount, formatQuantity } from '@/lib/quantity'

describe('formatQuantity', () => {
  it('정수는 그대로', () => {
    expect(formatQuantity(1)).toBe('1')
    expect(formatQuantity(600)).toBe('600')
    expect(formatQuantity(0)).toBe('0')
  })

  it('1 미만은 분수로 (실제 생성 결과에서 나온 값들)', () => {
    expect(formatQuantity(0.5)).toBe('1/2') // 양파 0.5개
    expect(formatQuantity(0.3)).toBe('1/3') // 애호박·당근 0.3개
    expect(formatQuantity(0.25)).toBe('1/4') // 생강가루 0.25작은술
    expect(formatQuantity(0.33)).toBe('1/3')
    expect(formatQuantity(0.75)).toBe('3/4')
    expect(formatQuantity(0.67)).toBe('2/3')
    expect(formatQuantity(0.125)).toBe('1/8')
  })

  it('1/4과 1/3은 서로 침범하지 않는다', () => {
    expect(formatQuantity(0.25)).toBe('1/4')
    expect(formatQuantity(0.28)).not.toBe('1/3')
  })

  it('1 이상은 소수 그대로 — "2와 1/2큰술"보다 "2.5큰술"이 자연스럽다', () => {
    expect(formatQuantity(2.5)).toBe('2.5')
    expect(formatQuantity(1.5)).toBe('1.5')
    expect(formatQuantity(3.5)).toBe('3.5')
  })

  it('분수로 안 떨어지는 값은 소수로 두되 부동소수점 찌꺼기는 정리한다', () => {
    expect(formatQuantity(0.30000000000000004)).toBe('1/3')
    expect(formatQuantity(0.45)).toBe('0.45')
    expect(formatQuantity(1.2345)).toBe('1.23')
  })
})

describe('formatAmount', () => {
  it('단위를 붙인다', () => {
    expect(formatAmount(0.5, '개')).toBe('1/2개')
    expect(formatAmount(600, 'g')).toBe('600g')
    expect(formatAmount(2.5, '큰술')).toBe('2.5큰술')
    expect(formatAmount(0.25, '작은술')).toBe('1/4작은술')
  })
})
