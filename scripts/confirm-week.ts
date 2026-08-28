// scripts/confirm-week.ts — 확정 파이프라인을 터미널에서 실행한다.
//
// 후보 목록 보기:  npm run confirm:week
// 확정 실행:      npm run confirm:week -- 11 8 5 7 3      (월 화 수 목 금 순서의 후보 번호)
//
// 앱의 확정 버튼과 정확히 같은 코드 경로(lib/confirm.ts)를 탄다. 인증만 건너뛴다.
import { formatKstDateTime, weekRangeLabel, weekdayLabel } from '@/lib/dates'
import {
  getProgress,
  runBuildShopping,
  runConfirmWeek,
  runEnqueueMessages,
  runGenerateDay,
} from '@/lib/confirm'
import {
  getCandidates,
  getMealPlans,
  getOutboundMessages,
  getShoppingItems,
  resolvePlanningWeek,
} from '@/lib/queries'
import { formatTotalUsage } from '@/lib/usage'

// 첫 인자가 'YYYY-MM-DD'면 대상 주, 아니면 후보 번호로 본다.
const args = process.argv.slice(2)
const weekArg = args[0] && /^\d{4}-\d{2}-\d{2}$/.test(args[0]) ? args.shift()! : null
const weekStart = weekArg ?? (await resolvePlanningWeek())
const picks = args.map(Number)

const candidates = await getCandidates(weekStart)
if (candidates.length === 0) {
  console.error(`${weekStart} 주의 후보가 없습니다. 먼저 npm run generate:week을 실행하세요.`)
  process.exit(1)
}

if (picks.length !== 5) {
  console.log(`${weekStart} (${weekRangeLabel(weekStart)}) 후보\n`)
  candidates.forEach((c, i) => {
    console.log(`  ${String(i).padStart(2)}  ${c.name}  [${c.cuisine} · ${c.cook_minutes}분]`)
  })
  console.log('\n월~금 순서로 5개를 골라 실행하세요:')
  console.log('  npm run confirm:week -- 0 1 2 3 4')
  process.exit(0)
}

if (picks.some((i) => !Number.isInteger(i) || i < 0 || i >= candidates.length)) {
  console.error(`후보 번호는 0~${candidates.length - 1} 사이여야 합니다.`)
  process.exit(1)
}

const assignments = picks.map((idx, i) => ({
  dayOfWeek: i + 1,
  candidateId: candidates[idx].id,
}))

console.log(`${weekStart} (${weekRangeLabel(weekStart)}) 확정\n`)
for (const [i, idx] of picks.entries()) {
  console.log(`  ${weekdayLabel(i + 1)}  ${candidates[idx].name}`)
}
console.log()

const started = Date.now()

console.log('[1/4] 요일 배정 저장…')
await runConfirmWeek({ weekStart, assignments })

for (let day = 1; day <= 5; day += 1) {
  console.log(`\n[2/4] ${weekdayLabel(day)}요일 레시피 + 참고 링크`)
  const p = await runGenerateDay({ weekStart, dayOfWeek: day })
  console.log(`      진행률 ${p.recipesDone}/${p.recipesTotal}`)
}

console.log('\n[3/4] 장보기 리스트 병합')
await runBuildShopping(weekStart)

console.log('\n[4/4] 발송 큐 적재')
await runEnqueueMessages(weekStart)

const elapsed = ((Date.now() - started) / 1000).toFixed(0)
console.log(`\n${'='.repeat(60)}\n확정 완료 (${elapsed}초)\n${formatTotalUsage()}\n${'='.repeat(60)}`)

// 결과 확인 -------------------------------------------------------------------
const plans = await getMealPlans(weekStart)
console.log('\n■ 레시피')
for (const p of plans) {
  const r = p.recipe!
  console.log(`\n  ${weekdayLabel(p.day_of_week)} · ${p.candidate.name} (${r.cook_minutes}분, ${r.servings})`)
  console.log(`     재료 ${r.ingredients.length}종 / 단계 ${r.steps.length}개 / 팁 ${r.tips.length}개`)
  console.log(`     미리 해둘 것: ${r.prep.length > 0 ? r.prep.join(' · ') : '없음'}`)
  console.log(`     참고 링크: ${p.reference_links.length}건`)
}

const shopping = await getShoppingItems(weekStart)
console.log(`\n■ 장보기 리스트 (${shopping.length}개)`)
const byCategory = new Map<string, string[]>()
for (const item of shopping) {
  const list = byCategory.get(item.category) ?? []
  list.push(`${item.name} ${item.quantity_text} (${item.used_in.map(weekdayLabel).join('')})`)
  byCategory.set(item.category, list)
}
for (const [category, items] of byCategory) {
  console.log(`  [${category}] ${items.join(', ')}`)
}

const messages = await getOutboundMessages(weekStart)
console.log(`\n■ 발송 큐 (${messages.length}건)`)
for (const m of messages) {
  console.log(`  ${m.kind === 'weekly' ? '주간' : '데일리'} · ${formatKstDateTime(m.scheduled_at)} · ${m.status}`)
}

const weeklyMsg = messages.find((m) => m.kind === 'weekly')
if (weeklyMsg) {
  console.log(`\n■ 주간 메시지 본문\n${'-'.repeat(60)}\n${weeklyMsg.body}\n${'-'.repeat(60)}`)
}
const dailyMsg = messages.find((m) => m.kind === 'daily')
if (dailyMsg) {
  console.log(`\n■ 데일리 메시지 본문 (월)\n${'-'.repeat(60)}\n${dailyMsg.body}\n${'-'.repeat(60)}`)
}

const final = await getProgress(weekStart)
console.log(`\n최종 상태: ${JSON.stringify(final)}`)
