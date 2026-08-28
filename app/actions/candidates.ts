'use server'

import { revalidatePath } from 'next/cache'
import { assertAdmin } from '@/lib/admin'
import { runCandidateGeneration, type GenerateResult } from '@/lib/generate'
import { resolvePlanningWeek } from '@/lib/queries'

export type { GenerateResult }

/**
 * 다음 주(주말이면) 또는 이번 주(평일이면) 메뉴 후보를 생성하고 공유 링크를 만든다.
 *
 * 이 파일은 인증과 캐시 무효화만 담당한다. 실제 로직은 lib/generate.ts에 있다 —
 * `'use server'` 파일의 export는 전부 외부에서 호출 가능한 엔드포인트가 되므로,
 * 인증 없이 불려도 되는 함수만 여기 둔다.
 */
export async function generateCandidatesAction(): Promise<GenerateResult> {
  await assertAdmin()

  const result = await runCandidateGeneration(await resolvePlanningWeek())

  revalidatePath('/')
  revalidatePath('/confirm')
  return result
}
