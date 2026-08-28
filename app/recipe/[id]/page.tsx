import { dateForDay, formatMonthDay, weekdayLabel } from '@/lib/dates'
import { getMealPlan } from '@/lib/queries'
import { RecipeView } from '@/components/RecipeView'
import { Empty, Shell } from '@/components/Shell'

// 인증 없이 열린다(SPEC 7절). 데일리 리마인더의 링크가 바로 이 화면으로 온다.
export const dynamic = 'force-dynamic'

export default async function RecipePage({ params }: PageProps<'/recipe/[id]'>) {
  const { id } = await params
  const plan = await getMealPlan(id)

  if (!plan) {
    return (
      <Shell title="레시피를 찾을 수 없습니다" backHref="/">
        <Empty>주소가 정확한지 확인해주세요.</Empty>
      </Shell>
    )
  }

  const date = dateForDay(plan.week_start, plan.day_of_week)
  const subtitle = `${formatMonthDay(date)} ${weekdayLabel(plan.day_of_week)}요일 저녁${
    plan.recipe ? ` · ${plan.recipe.cook_minutes}분` : ''
  }`

  return (
    <Shell
      title={plan.candidate.name}
      subtitle={subtitle}
      backHref={`/plan/${plan.week_start}`}
    >
      {plan.recipe == null ? (
        <Empty>레시피를 만드는 중입니다. 잠시 뒤 다시 열어주세요.</Empty>
      ) : (
        <RecipeView recipe={plan.recipe} links={plan.reference_links} />
      )}
    </Shell>
  )
}
