// lib/admin.ts — 관리자(부부) 인증.
//
// 보호 대상은 "AI를 호출해 비용이 발생하는 액션"뿐이다: 후보 생성과 확정. 가족이 iMessage로
// 받은 링크로 여는 화면(/plan, /recipe)과 공유 링크 투표(/vote)에는 절대 걸지 않는다 —
// 거기에 암호를 걸면 폰에서 링크를 눌렀을 때 로그인 화면이 떠서 제품이 동작하지 않는다.
// (SPEC 7절 접근 제어 표)
import 'server-only'
import { cookies } from 'next/headers'
import { timingSafeEqual } from 'node:crypto'

const COOKIE_NAME = 'meal_admin'
const MAX_AGE_SEC = 60 * 60 * 24 * 30 // 30일

function requirePassphrase(): string {
  const value = process.env.ADMIN_PASSPHRASE
  if (!value) {
    throw new Error('환경변수 ADMIN_PASSPHRASE가 설정되지 않았습니다.')
  }
  return value
}

// 길이가 다르면 timingSafeEqual이 예외를 던지므로 길이부터 비교한다. 이 앱의 위협 모델에서
// 타이밍 공격이 현실적인 위험은 아니지만, 문자열 비교를 상수 시간으로 두는 비용이 거의 없다.
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export async function isAdmin(): Promise<boolean> {
  const store = await cookies()
  const token = store.get(COOKIE_NAME)?.value
  if (!token) return false
  return safeEqual(token, requirePassphrase())
}

/**
 * 관리자 액션의 첫 줄에서 호출한다.
 *
 * 서버 액션은 UI를 거치지 않고 POST로 직접 호출될 수 있으므로(Next.js 문서의 경고),
 * 화면에서 버튼을 숨기는 것만으로는 보호가 되지 않는다. 액션 안에서 매번 확인한다.
 */
export async function assertAdmin(): Promise<void> {
  if (!(await isAdmin())) {
    throw new Error('관리자 인증이 필요합니다.')
  }
}

export async function signIn(passphrase: string): Promise<boolean> {
  if (!safeEqual(passphrase, requirePassphrase())) return false
  const store = await cookies()
  store.set(COOKIE_NAME, passphrase, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE_SEC,
  })
  return true
}

export async function signOut(): Promise<void> {
  const store = await cookies()
  store.delete(COOKIE_NAME)
}
