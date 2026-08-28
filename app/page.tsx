import Link from 'next/link'
import { isAdmin } from '@/lib/admin'
import {
  currentWeekStart,
  formatKstDateTime,
  kstDayOfWeek,
  weekRangeLabel,
  weekdayLabel,
} from '@/lib/dates'
import { missingOptionalEnv } from '@/lib/env'
import {
  getCandidates,
  getMealPlans,
  getOutboundMessages,
  getShareLinkForWeek,
  resolvePlanningWeek,
  summarizeOutbound,
} from '@/lib/queries'
import { AdminSignIn } from '@/components/AdminSignIn'
import { GenerateCandidatesButton } from '@/components/GenerateCandidatesButton'
import { Card, Empty, Shell } from '@/components/Shell'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const thisWeek = currentWeekStart()
  const planWeek = await resolvePlanningWeek()
  const admin = await isAdmin()

  const [thisWeekPlans, planCandidates, shareLink, outbound] = await Promise.all([
    getMealPlans(thisWeek),
    getCandidates(planWeek),
    getShareLinkForWeek(planWeek),
    getOutboundMessages(thisWeek),
  ])

  const planWeekPlans =
    planWeek === thisWeek ? thisWeekPlans : await getMealPlans(planWeek)

  const today = kstDayOfWeek()
  const status = summarizeOutbound(outbound)

  return (
    <Shell title="우리집 저녁" subtitle={`${weekRangeLabel(thisWeek)} · 이번 주`}>
      <div className="space-y-8">
        <section>
          <h2 className="mb-3 text-sm font-medium tracking-wide text-muted">이번 주 식단</h2>
          {thisWeekPlans.length === 0 ? (
            <Empty>아직 이번 주 식단이 확정되지 않았습니다.</Empty>
          ) : (
            <Card className="p-0">
              <ul className="divide-y divide-line">
                {thisWeekPlans.map((plan) => {
                  const isToday = plan.day_of_week === today
                  return (
                    <li key={plan.id}>
                      <Link
                        href={`/recipe/${plan.id}`}
                        className="flex min-h-14 items-center gap-4 px-5 py-3.5"
                      >
                        <span
                          className={`w-6 shrink-0 text-[15px] ${
                            isToday ? 'font-semibold text-accent' : 'text-muted'
                          }`}
                        >
                          {weekdayLabel(plan.day_of_week)}
                        </span>
                        <span
                          className={`flex-1 text-[17px] ${isToday ? 'font-semibold' : ''}`}
                        >
                          {plan.candidate.name}
                        </span>
                        {plan.recipe == null && (
                          <span className="text-sm text-muted">레시피 준비 중</span>
                        )}
                      </Link>
                    </li>
                  )
                })}
              </ul>
              <div className="border-t border-line px-5 py-3">
                <Link href={`/plan/${thisWeek}`} className="text-[15px] text-accent">
                  식단표와 장보기 리스트 →
                </Link>
              </div>
            </Card>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-sm font-medium tracking-wide text-muted">
            {planWeek === thisWeek ? '이번 주 준비' : `다음 주 준비 (${weekRangeLabel(planWeek)})`}
          </h2>

          {planWeekPlans.length > 0 ? (
            <Card>
              <p className="text-[15px]">
                {weekRangeLabel(planWeek)} 식단이 확정되었습니다.
              </p>
              <Link
                href={`/plan/${planWeek}`}
                className="mt-3 inline-block text-[15px] text-accent"
              >
                확정된 식단 보기 →
              </Link>
            </Card>
          ) : (
            <div className="space-y-4">
              {planCandidates.length === 0 ? (
                <Empty>아직 메뉴 후보가 없습니다.</Empty>
              ) : (
                <Card>
                  <p className="text-[15px]">
                    메뉴 후보 {planCandidates.length}개가 준비되어 있습니다.
                  </p>
                  {shareLink && (
                    <p className="mt-2 text-sm text-muted">
                      가족에게 이 링크를 보내 골라달라고 하세요.
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-4">
                    {shareLink && (
                      <Link href={`/vote/${shareLink.token}`} className="text-[15px] text-accent">
                        투표 화면 열기 →
                      </Link>
                    )}
                    {admin && (
                      <Link href="/confirm" className="text-[15px] text-accent">
                        확정하기 →
                      </Link>
                    )}
                  </div>
                </Card>
              )}

              {admin ? (
                <GenerateCandidatesButton hasCandidates={planCandidates.length > 0} />
              ) : (
                <AdminSignIn />
              )}
            </div>
          )}
        </section>

        {outbound.length > 0 && (
          <section>
            <h2 className="mb-3 text-sm font-medium tracking-wide text-muted">발송 상태</h2>
            <Card>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
                <span>대기 {status.pending}</span>
                <span>보냄 {status.sent}</span>
                {status.sending > 0 && <span>전송 중 {status.sending}</span>}
                {status.failed > 0 && <span className="text-accent">실패 {status.failed}</span>}
                {status.expired > 0 && <span className="text-muted">만료 {status.expired}</span>}
              </div>
              <ul className="mt-3 space-y-1 text-sm text-muted">
                {outbound.map((m) => (
                  <li key={m.id}>
                    {m.kind === 'weekly' ? '주간 식단표' : '데일리'} ·{' '}
                    {formatKstDateTime(m.scheduled_at)} · {m.status}
                    {m.error ? ` · ${m.error}` : ''}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-muted">
                맥북이 꺼져 있으면 대기 상태로 남아 있다가, 켜지면 밀린 것부터 발송됩니다.
              </p>
            </Card>
          </section>
        )}

        {admin && <OptionalEnvNotice />}
      </div>
    </Shell>
  )
}

function OptionalEnvNotice() {
  const missing = missingOptionalEnv()
  if (missing.length === 0) return null
  return (
    <p className="text-sm text-muted">
      {missing.join(', ')}가 설정되지 않아 레시피의 참고 블로그 링크는 비어 있습니다. 그 외
      기능은 정상 동작합니다.
    </p>
  )
}


