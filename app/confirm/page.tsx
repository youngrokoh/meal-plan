import { isAdmin } from '@/lib/admin'
import { getConfirmProgress } from '@/app/actions/confirm'
import { weekRangeLabel } from '@/lib/dates'
import { getCandidates, resolvePlanningWeek } from '@/lib/queries'
import { AdminSignIn } from '@/components/AdminSignIn'
import { ConfirmFlow } from '@/components/ConfirmFlow'
import { Empty, Shell } from '@/components/Shell'

export const dynamic = 'force-dynamic'

export default async function ConfirmPage() {
  const weekStart = await resolvePlanningWeek()

  if (!(await isAdmin())) {
    return (
      <Shell title="확정하기" subtitle="관리자만 사용할 수 있습니다." backHref="/">
        <AdminSignIn />
      </Shell>
    )
  }

  const [candidates, progress] = await Promise.all([
    getCandidates(weekStart),
    getConfirmProgress(weekStart),
  ])

  return (
    <Shell
      title="확정하기"
      subtitle={`${weekRangeLabel(weekStart)} · 월~금 5개를 고르세요`}
      backHref="/"
    >
      {candidates.length === 0 && !progress.assigned ? (
        <Empty>먼저 메인 화면에서 메뉴 후보를 생성하세요.</Empty>
      ) : (
        <ConfirmFlow
          weekStart={weekStart}
          candidates={candidates}
          initialProgress={progress}
        />
      )}
    </Shell>
  )
}
