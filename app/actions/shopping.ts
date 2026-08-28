'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/lib/supabase'

/**
 * 장보기 항목 체크 토글.
 *
 * 관리자 인증을 걸지 않는다 — 마트에서 장을 보는 사람이 부부 중 누구든, 혹은 심부름을 간
 * 아이일 수도 있다. 여기서 할 수 있는 최악의 일이 "체크박스가 잘못 켜지는 것"이라
 * 인증 부담을 지울 이유가 없다.
 */
export async function toggleShoppingItem(id: string, checked: boolean): Promise<void> {
  const updated = await db().from('shopping_items').update({ checked }).eq('id', id).select('week_start').maybeSingle()
  if (updated.error) throw new Error(`장보기 항목 저장 실패: ${updated.error.message}`)
  if (updated.data?.week_start) {
    revalidatePath(`/plan/${updated.data.week_start}`)
  }
}
