import Link from 'next/link'
import { formatMonthDay, dateForDay, kstDayOfWeek, currentWeekStart, weekRangeLabel, weekdayLabel } from '@/lib/dates'
import { getMealPlans, getShoppingItems } from '@/lib/queries'
import { Card, Empty, Shell } from '@/components/Shell'
import { ShoppingList } from '@/components/ShoppingList'

// 인증 없이 열린다(SPEC 7절). iMessage로 받은 링크를 폰에서 바로 여는 화면이다.
export const dynamic = 'force-dynamic'

export default async function PlanPage({ params }: PageProps<'/plan/[week]'>) {
  const { week } = await params

  // 잘못된 주 문자열이면 dates 헬퍼가 예외를 던진다. 사용자에게는 스택 대신 안내를 보여준다.
  let rangeLabel: string
  try {
    rangeLabel = weekRangeLabel(week)
  } catch {
    return (
      <Shell title="주소를 확인해주세요" backHref="/">
        <Empty>올바른 주가 아닙니다.</Empty>
      </Shell>
    )
  }

  const [plans, shopping] = await Promise.all([getMealPlans(week), getShoppingItems(week)])

  if (plans.length === 0) {
    return (
      <Shell title="식단표" subtitle={rangeLabel} backHref="/">
        <Empty>이 주는 아직 확정되지 않았습니다.</Empty>
      </Shell>
    )
  }

  const today = week === currentWeekStart() ? kstDayOfWeek() : null

  return (
    <Shell title="이번 주 저녁" subtitle={rangeLabel} backHref="/">
      <div className="space-y-8">
        <section>
          <Card className="p-0">
            <ul className="divide-y divide-line">
              {plans.map((plan) => {
                const isToday = plan.day_of_week === today
                return (
                  <li key={plan.id}>
                    <Link
                      href={`/recipe/${plan.id}`}
                      className="flex min-h-16 items-center gap-4 px-5 py-4"
                    >
                      <span className="w-12 shrink-0">
                        <span
                          className={`block text-[15px] ${
                            isToday ? 'font-semibold text-accent' : 'text-muted'
                          }`}
                        >
                          {weekdayLabel(plan.day_of_week)}
                        </span>
                        <span className="block text-sm text-muted">
                          {formatMonthDay(dateForDay(week, plan.day_of_week))}
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[17px] ${isToday ? 'font-semibold' : ''}`}>
                          {plan.candidate.name}
                        </span>
                        <span className="block text-sm text-muted">
                          {plan.recipe
                            ? `${plan.recipe.cook_minutes}분`
                            : '레시피 준비 중'}
                        </span>
                      </span>
                      <span aria-hidden className="shrink-0 text-muted">
                        ›
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </Card>
        </section>

        <section>
          <h2 className="mb-3 text-sm font-medium tracking-wide text-muted">장보기</h2>
          {shopping.length === 0 ? (
            <Empty>장보기 리스트가 아직 만들어지지 않았습니다.</Empty>
          ) : (
            <ShoppingList items={shopping} />
          )}
        </section>
      </div>
    </Shell>
  )
}
