'use server'

import { revalidatePath } from 'next/cache'
import { signIn, signOut } from '@/lib/admin'

export type AdminFormState = { error: string | null }

export async function signInAction(
  _prev: AdminFormState,
  formData: FormData
): Promise<AdminFormState> {
  const passphrase = String(formData.get('passphrase') ?? '')
  if (!passphrase) return { error: '암호를 입력하세요.' }

  if (!(await signIn(passphrase))) {
    return { error: '암호가 맞지 않습니다.' }
  }

  revalidatePath('/', 'layout')
  return { error: null }
}

export async function signOutAction(): Promise<void> {
  await signOut()
  revalidatePath('/', 'layout')
}
