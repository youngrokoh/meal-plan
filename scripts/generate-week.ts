// scripts/generate-week.ts — 후보 생성을 터미널에서 실행한다.
//
// 실행: npm run generate:week
//
// 앱의 버튼이 하는 일과 정확히 같은 코드 경로(lib/generate.ts)를 탄다. 인증만 건너뛴다 —
// 터미널에 접근할 수 있다는 것 자체가 이미 그 이상의 권한이기 때문이다.
//
// vite-node로 실행하는 이유: 이 코드가 `@/` 별칭과 `server-only`를 쓰는데, 둘 다 순수 node가
// 해석하지 못한다. vitest 설정의 별칭을 그대로 재사용한다.
import { weekRangeLabel } from '@/lib/dates'
import { runCandidateGeneration } from '@/lib/generate'
import { getCandidates, resolvePlanningWeek } from '@/lib/queries'

const weekStart = process.argv[2] ?? (await resolvePlanningWeek())

console.log(`대상 주: ${weekStart} (${weekRangeLabel(weekStart)})`)
console.log('후보를 생성합니다. 1분 정도 걸립니다…\n')

const started = Date.now()
const result = await runCandidateGeneration(weekStart)
const elapsed = ((Date.now() - started) / 1000).toFixed(1)

console.log(`\n후보 ${result.count}개 생성 (${elapsed}초)`)
console.log(`공유 링크: ${process.env.PUBLIC_BASE_URL}/vote/${result.token}\n`)

const saved = await getCandidates(weekStart)
for (const c of saved) {
  console.log(`  ${c.name}  [${c.cuisine} · ${c.cook_minutes}분]`)
  console.log(`    ${c.description}`)
  console.log(`    재료: ${c.main_ingredients.join(', ')}\n`)
}
