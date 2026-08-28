// scripts/backfill-links.ts — 이번 주 식단의 참고 링크만 다시 채운다.
//
// 실행: npm run backfill:links
//
// 레시피는 그대로 두고 reference_links만 갱신한다. 링크 선별 로직을 고쳤을 때 레시피
// 5개를 다시 만들면 시간과 비용이 그만큼 또 든다.
import { planningWeekStart, weekRangeLabel, weekdayLabel } from '@/lib/dates'
import { selectReferenceLinks } from '@/lib/anthropic'
import { searchBlogs } from '@/lib/naver'
import { getMealPlans } from '@/lib/queries'
import { db } from '@/lib/supabase'
import { formatTotalUsage } from '@/lib/usage'

const weekStart = process.argv[2] ?? planningWeekStart()
const plans = await getMealPlans(weekStart)

if (plans.length === 0) {
  console.error(`${weekStart} 주에 확정된 식단이 없습니다.`)
  process.exit(1)
}

console.log(`${weekStart} (${weekRangeLabel(weekStart)}) 참고 링크 재생성\n`)

for (const plan of plans) {
  const name = plan.candidate.name
  const results = await searchBlogs(name)
  const links = await selectReferenceLinks({ menuName: name, results })

  const saved = await db()
    .from('meal_plans')
    .update({ reference_links: links })
    .eq('id', plan.id)
  if (saved.error) {
    console.error(`  ${name}: 저장 실패 — ${saved.error.message}`)
    continue
  }

  console.log(`\n  ${weekdayLabel(plan.day_of_week)} · ${name} — 검색 ${results.length}건 → 선정 ${links.length}건`)
  for (const l of links) {
    console.log(`     ${l.title}`)
    console.log(`     ${l.blogger} · ${l.url}`)
    console.log(`     ${l.reason}`)
  }
}

console.log(`\n${formatTotalUsage()}`)
