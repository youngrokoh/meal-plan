// scripts/resend-weekly.ts — 어떤 주의 주간 식단표를 지금 다시 발송 큐에 넣는다.
//
// 실행: npm run resend:weekly            (이번 주)
//       npm run resend:weekly -- 2026-08-17
//
// 이미 보낸 메시지를 되돌릴 수는 없지만, 다시 보낼 일은 생긴다 — 받는 사람을 바꿨거나,
// 상대가 지웠거나, 링크가 잘못 나갔던 경우다.
//
// 확정을 다시 돌리지 않는 이유: 그러면 대기 중인 평일 리마인더까지 지웠다 다시 만들고,
// 이미 지나간 시각의 리마인더가 되살아나 중복 발송된다. 여기서는 주간 1건만 새로 넣는다.
import { currentWeekStart, formatKstDateTime, weekRangeLabel } from '@/lib/dates'
import { buildWeeklyBody } from '@/lib/messages'
import { weeklySendTime } from '@/lib/planning'
import { getMealPlans, getShoppingItems } from '@/lib/queries'
import { db } from '@/lib/supabase'

// --now를 주면 즉시, 아니면 평소 규칙(그 주 시작 전 토요일 오전)을 따른다.
const args = process.argv.slice(2)
const sendNow = args.includes('--now')
const weekStart = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? currentWeekStart()

const baseUrl = process.env.PUBLIC_BASE_URL
if (!baseUrl) {
  console.error('환경변수 PUBLIC_BASE_URL이 없습니다.')
  process.exit(1)
}

const [plans, shopping] = await Promise.all([getMealPlans(weekStart), getShoppingItems(weekStart)])

if (plans.length === 0) {
  console.error(`${weekStart} 주에 확정된 식단이 없습니다.`)
  process.exit(1)
}

// 본문은 지금 시점의 DB에서 다시 만든다. 예전에 보낸 본문을 복사하면 그때의 잘못된 링크나
// 옛 메뉴가 그대로 따라온다.
const body = buildWeeklyBody({
  weekStart,
  menus: plans.map((p) => ({ dayOfWeek: p.day_of_week, menuName: p.candidate.name })),
  shopping,
  planUrl: `${baseUrl.replace(/\/$/, '')}/plan/${weekStart}`,
})

const inserted = await db()
  .from('outbound_messages')
  .insert({
    week_start: weekStart,
    kind: 'weekly',
    scheduled_at: (sendNow ? new Date() : weeklySendTime(weekStart)).toISOString(),
    body,
  })
  .select('id')
  .single()

if (inserted.error) {
  console.error(`발송 큐 저장 실패: ${inserted.error.message}`)
  process.exit(1)
}

const when = sendNow ? new Date() : weeklySendTime(weekStart)
console.log(`${weekStart} (${weekRangeLabel(weekStart)}) 주간 식단표를 발송 큐에 넣었습니다.`)
console.log(`발송 예정: ${formatKstDateTime(when)} KST${sendNow ? ' (즉시)' : ''}\n`)
console.log('─'.repeat(60))
console.log(body)
console.log('─'.repeat(60))
if (sendNow) {
  console.log('\n브리지가 다음 주기(최대 5분)에 발송합니다. 지금 바로 보내려면:')
  console.log('  node --env-file-if-exists=bridge/.env bridge/send.ts')
} else {
  console.log('\n예정 시각이 되면 브리지가 자동으로 발송합니다.')
  console.log('즉시 보내려면 --now 를 붙여 다시 실행하세요.')
}
