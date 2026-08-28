// lib/generate.ts — 후보 생성의 실제 로직.
//
// 서버 액션(app/actions/candidates.ts)이 아니라 여기에 두는 이유: `'use server'` 파일의
// 모든 export는 클라이언트에서 직접 호출 가능한 엔드포인트가 된다. 인증을 거치지 않는
// 내부 함수를 그 파일에 두면 누구나 POST로 호출해 API 비용을 태울 수 있다.
// 인증은 액션이 맡고, 이 파일은 순수하게 일만 한다.
import 'server-only'
import { randomBytes } from 'node:crypto'
import { generateCandidates } from '@/lib/anthropic'
import { addDays, kstWallClockToInstant } from '@/lib/dates'
import { getRecentMenuNames } from '@/lib/queries'
import { db } from '@/lib/supabase'

const SHARE_LINK_DAYS = 14

function newToken(): string {
  // base64url이라 URL에 그대로 실을 수 있다. 16바이트면 추측으로 맞힐 수 없고,
  // 문자열이 짧아 폰에서 링크를 공유하기에도 부담이 없다.
  return randomBytes(16).toString('base64url')
}

export type GenerateResult = { weekStart: string; count: number; token: string }

export async function runCandidateGeneration(weekStart: string): Promise<GenerateResult> {
  const existingPlans = await db()
    .from('meal_plans')
    .select('id')
    .eq('week_start', weekStart)
    .limit(1)
  if (existingPlans.error) {
    throw new Error(`확정 여부 확인 실패: ${existingPlans.error.message}`)
  }
  if ((existingPlans.data ?? []).length > 0) {
    throw new Error(
      '이미 확정된 주입니다. 후보를 다시 뽑으려면 확정 화면에서 재확정을 먼저 진행하세요.'
    )
  }

  const recentMenus = await getRecentMenuNames(weekStart)
  const month = Number(weekStart.slice(5, 7))
  const generated = await generateCandidates({ month, recentMenus })

  if (generated.length === 0) {
    throw new Error('후보가 하나도 생성되지 않았습니다. 잠시 후 다시 시도해주세요.')
  }

  // AI 호출이 성공한 뒤에 지운다. 먼저 지우면 생성이 실패했을 때 기존 후보까지 잃는다.
  const cleared = await db().from('menu_candidates').delete().eq('week_start', weekStart)
  if (cleared.error) throw new Error(`이전 후보 삭제 실패: ${cleared.error.message}`)

  const inserted = await db()
    .from('menu_candidates')
    .insert(
      generated.map((c) => ({
        week_start: weekStart,
        name: c.name,
        description: c.description,
        cuisine: c.cuisine,
        cook_minutes: c.cook_minutes,
        main_ingredients: c.main_ingredients,
      }))
    )
  if (inserted.error) throw new Error(`후보 저장 실패: ${inserted.error.message}`)

  // 공유 링크는 주당 하나면 충분하다. 이미 있으면 재사용해서, 가족에게 이미 보낸 링크가
  // 후보를 다시 뽑았다고 죽어버리는 일을 막는다.
  const existingLink = await db()
    .from('share_links')
    .select('token')
    .eq('week_start', weekStart)
    .limit(1)
    .maybeSingle()
  if (existingLink.error) throw new Error(`공유 링크 조회 실패: ${existingLink.error.message}`)

  let token = existingLink.data?.token as string | undefined
  if (!token) {
    token = newToken()
    const link = await db().from('share_links').insert({
      token,
      week_start: weekStart,
      expires_at: kstWallClockToInstant(addDays(weekStart, SHARE_LINK_DAYS), 0, 0).toISOString(),
    })
    if (link.error) throw new Error(`공유 링크 생성 실패: ${link.error.message}`)
  }

  return { weekStart, count: generated.length, token }
}
