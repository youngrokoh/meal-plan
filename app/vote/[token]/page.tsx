import { weekRangeLabel } from '@/lib/dates'
import { getCandidates, getShareLinkByToken } from '@/lib/queries'
import { Empty, Shell } from '@/components/Shell'
import { VoteBoard } from '@/components/VoteBoard'

// 인증 없이 열리는 화면이다(SPEC 7절). iMessage나 카톡으로 받은 링크를 폰에서 바로 여는
// 경로이므로 여기에 암호를 걸면 제품이 동작하지 않는다. 보호는 토큰 하나로 한다.
export const dynamic = 'force-dynamic'

export default async function VotePage({ params }: PageProps<'/vote/[token]'>) {
  const { token } = await params
  const link = await getShareLinkByToken(token)

  if (!link) {
    return (
      <Shell title="링크를 찾을 수 없습니다">
        <Empty>주소가 정확한지 확인해주세요.</Empty>
      </Shell>
    )
  }

  // 만료된 링크로는 후보를 보여주지 않는다 — 지난 주 투표 화면이 계속 열려 있으면
  // 가족이 엉뚱한 주에 반응을 남기게 된다.
  if (link.expired) {
    return (
      <Shell title="투표가 마감됐습니다" subtitle={weekRangeLabel(link.week_start)}>
        <Empty>이 주의 투표는 끝났습니다.</Empty>
      </Shell>
    )
  }

  const candidates = await getCandidates(link.week_start)

  return (
    <Shell
      title="이번엔 뭐 먹을까"
      subtitle={`${weekRangeLabel(link.week_start)} 저녁 · 먹고 싶은 것에 👍, 싫은 것에 👎`}
    >
      {candidates.length === 0 ? (
        <Empty>아직 후보가 준비되지 않았습니다.</Empty>
      ) : (
        <VoteBoard token={token} candidates={candidates} />
      )}
    </Shell>
  )
}
