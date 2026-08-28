'use server'

import { revalidatePath } from 'next/cache'
import { assertAdmin } from '@/lib/admin'
import {
  getProgress,
  runBuildShopping,
  runConfirmWeek,
  runEnqueueMessages,
  runGenerateDay,
  type ConfirmProgress,
} from '@/lib/confirm'

export type { ConfirmProgress }

// 이 파일은 인증과 캐시 무효화만 담당한다. 실제 로직은 lib/confirm.ts에 있다 —
// `'use server'` 파일의 export는 전부 외부에서 POST로 호출 가능한 엔드포인트가 되므로,
// 모든 함수가 예외 없이 인증을 거쳐야 한다(진행률 조회 포함).

export async function getConfirmProgress(weekStart: string): Promise<ConfirmProgress> {
  await assertAdmin()
  return getProgress(weekStart)
}

export async function confirmWeek(params: {
  weekStart: string
  assignments: { dayOfWeek: number; candidateId: string }[]
}): Promise<ConfirmProgress> {
  await assertAdmin()
  const progress = await runConfirmWeek(params)
  revalidatePath('/')
  revalidatePath(`/plan/${params.weekStart}`)
  return progress
}

export async function generateDay(params: {
  weekStart: string
  dayOfWeek: number
}): Promise<ConfirmProgress> {
  await assertAdmin()
  const progress = await runGenerateDay(params)
  revalidatePath(`/plan/${params.weekStart}`)
  return progress
}

export async function buildShopping(params: { weekStart: string }): Promise<ConfirmProgress> {
  await assertAdmin()
  const progress = await runBuildShopping(params.weekStart)
  revalidatePath(`/plan/${params.weekStart}`)
  return progress
}

export async function enqueueMessages(params: { weekStart: string }): Promise<ConfirmProgress> {
  await assertAdmin()
  const progress = await runEnqueueMessages(params.weekStart)
  revalidatePath('/')
  revalidatePath(`/plan/${params.weekStart}`)
  return progress
}
