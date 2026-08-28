// 브리지의 만료 판단은 "맥북이 꺼져 있었다"는 정상 상황에서 매번 작동하는 로직이다.
// 여기가 틀리면 한밤중에 지난 저녁 메뉴가 도착하거나, 반대로 멀쩡한 식단표가 조용히 버려진다.
import { describe, expect, it } from 'vitest'
import { isExpired, shouldReclaim } from '../policy'

const now = new Date('2026-08-11T12:00:00Z') // KST 8/11 21:00
const hoursAgo = (h: number) => new Date(now.getTime() - h * 60 * 60 * 1000).toISOString()

describe('isExpired', () => {
  it('데일리는 6시간이 지나면 버린다 (지난 저녁 메뉴는 의미가 없다)', () => {
    expect(isExpired('daily', hoursAgo(5), now)).toBe(false)
    expect(isExpired('daily', hoursAgo(7), now)).toBe(true)
  })

  it('주간 식단표는 24시간까지 보낸다 (늦게 받아도 이번 주 내내 쓸모가 있다)', () => {
    expect(isExpired('weekly', hoursAgo(20), now)).toBe(false)
    expect(isExpired('weekly', hoursAgo(25), now)).toBe(true)
  })

  it('아직 예약 시각이 오지 않은 것은 만료가 아니다', () => {
    const future = new Date(now.getTime() + 60 * 60 * 1000).toISOString()
    expect(isExpired('daily', future, now)).toBe(false)
  })

  it('경계에서는 아직 살아 있다', () => {
    expect(isExpired('daily', hoursAgo(6), now)).toBe(false)
  })

  it('읽을 수 없는 시각은 만료로 처리한다 (무한 재시도를 막는다)', () => {
    expect(isExpired('daily', 'not-a-date', now)).toBe(true)
  })
})

describe('shouldReclaim', () => {
  it('10분 넘게 sending으로 멈춰 있으면 이전 실행이 죽은 것으로 본다', () => {
    const stale = new Date(now.getTime() - 11 * 60 * 1000).toISOString()
    expect(shouldReclaim(stale, now)).toBe(true)
  })

  it('방금 선점한 것은 건드리지 않는다 (동시 실행 시 중복 발송이 된다)', () => {
    const fresh = new Date(now.getTime() - 60 * 1000).toISOString()
    expect(shouldReclaim(fresh, now)).toBe(false)
  })

  it('선점 시각이 없거나 깨져 있으면 회수한다', () => {
    expect(shouldReclaim(null, now)).toBe(true)
    expect(shouldReclaim('???', now)).toBe(true)
  })
})
