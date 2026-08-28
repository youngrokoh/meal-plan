'use client'

import { useState, useTransition } from 'react'
import { toggleShoppingItem } from '@/app/actions/shopping'
import { weekdayLabel } from '@/lib/dates'
import type { Category, ShoppingItem } from '@/lib/types'

// 상비 양념은 맨 아래. 대개 집에 있어서 매번 살 필요가 없으므로, 마트에서 훑을 때 위쪽을
// 차지하면 방해가 된다.
const ORDER: Category[] = ['채소', '육류', '수산', '유제품', '기타', '양념']

export function ShoppingList({ items }: { items: ShoppingItem[] }) {
  const [checked, setChecked] = useState<Record<string, boolean>>(
    Object.fromEntries(items.map((i) => [i.id, i.checked]))
  )
  const [, startTransition] = useTransition()

  function toggle(item: ShoppingItem) {
    const next = !checked[item.id]
    // 마트에서 한 손으로 빠르게 체크하는 화면이다. 서버 응답을 기다리면 탭할 때마다 멈칫한다.
    setChecked((prev) => ({ ...prev, [item.id]: next }))
    startTransition(async () => {
      try {
        await toggleShoppingItem(item.id, next)
      } catch {
        setChecked((prev) => ({ ...prev, [item.id]: !next }))
      }
    })
  }

  const groups = ORDER.map((category) => ({
    category,
    items: items.filter((i) => i.category === category),
  })).filter((g) => g.items.length > 0)

  const remaining = items.filter((i) => !checked[i.id]).length

  return (
    <div>
      <p className="mb-3 text-sm text-muted">
        {remaining > 0 ? `${remaining}개 남음` : '다 담았습니다'}
      </p>

      <div className="space-y-5">
        {groups.map((group) => (
          <div key={group.category}>
            <h3 className="mb-1.5 text-sm font-medium text-muted">{group.category}</h3>
            <ul className="overflow-hidden rounded-xl border border-line bg-card">
              {group.items.map((item) => {
                const isChecked = checked[item.id]
                return (
                  <li key={item.id} className="border-b border-line last:border-0">
                    <button
                      type="button"
                      onClick={() => toggle(item)}
                      aria-pressed={isChecked}
                      className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
                    >
                      <span
                        aria-hidden
                        className={`flex size-6 shrink-0 items-center justify-center rounded-md border text-sm ${
                          isChecked ? 'border-accent bg-accent text-background' : 'border-line'
                        }`}
                      >
                        {isChecked ? '✓' : ''}
                      </span>
                      <span className={`flex-1 text-[17px] ${isChecked ? 'text-muted line-through' : ''}`}>
                        {item.name}{' '}
                        <span className="text-[15px] text-muted">{item.quantity_text}</span>
                      </span>
                      {item.used_in.length > 0 && (
                        <span className="shrink-0 text-sm text-muted">
                          {item.used_in.map((d) => weekdayLabel(d)).join('')}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}
