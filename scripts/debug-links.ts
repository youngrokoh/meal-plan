// scripts/debug-links.ts — 참고 링크가 0건으로 나오는 원인을 좁힌다.
//
// 실행: npm run debug:links -- "닭볶음탕"
//
// selectReferenceLinks 내부는 검색 → 모델 선별 → URL 화이트리스트 필터 순인데, 최종 결과가
// 0건이면 셋 중 어디서 비었는지 알 수 없다. 각 단계를 따로 찍어본다.
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { searchBlogs } from '@/lib/naver'
import { formatUsage } from '@/lib/usage'

const menuName = process.argv[2] ?? '닭볶음탕'

console.log(`메뉴: ${menuName}\n`)

// 1단계 — 네이버 검색
const results = await searchBlogs(menuName)
console.log(`[1] 네이버 검색 결과: ${results.length}건`)
if (results.length === 0) {
  console.log('    검색이 비었습니다. 여기가 원인입니다.')
  process.exit(0)
}
for (const r of results.slice(0, 3)) {
  console.log(`    - ${r.title.slice(0, 40)}`)
  console.log(`      ${r.url}`)
}

// 2단계 — 모델 선별 (lib/anthropic.ts와 같은 프롬프트, 필터 전 원본을 본다)
const Schema = z.object({
  links: z.array(
    z.object({ title: z.string(), url: z.string(), blogger: z.string(), reason: z.string() })
  ),
})

const listing = results
  .map(
    (r, i) =>
      `[${i}] 제목: ${r.title}\n    블로거: ${r.blogger}\n    작성일: ${r.postdate}\n    요약: ${r.snippet}`
  )
  .join('\n')

const client = new Anthropic()
const response = await client.messages.parse({
  model: 'claude-opus-5',
  max_tokens: 8000,
  system: [
    {
      type: 'text',
      text: '당신은 요리 블로그 검색 결과에서 실제로 도움이 되는 레시피 글만 골라내는 큐레이터입니다.',
      cache_control: { type: 'ephemeral' },
    },
  ],
  output_config: { effort: 'low', format: zodOutputFormat(Schema) },
  messages: [
    {
      role: 'user',
      content: `"${menuName}" 레시피를 찾는 사람에게 보여줄 블로그 글을 최대 3개 고르세요.

검색 결과:
${listing}

기준:
- 실제 조리 과정과 계량이 담긴 글만 고르세요. 협찬·광고글, 맛집 방문기, 제품 리뷰,
  밀키트 후기는 제외합니다.
- "${menuName}"과 정확히 일치하는 레시피를 우선합니다. 변형 레시피는 후순위입니다.
- 최신 글을 조금 선호하되, 그것만으로 고르지는 마세요.
- 기준에 맞는 글이 3개보다 적으면 억지로 채우지 말고 그만큼만 반환하세요. 하나도 없으면
  빈 배열이 정답입니다.

각 항목의 url은 위 목록에 있는 url을 **그대로** 옮겨 적으세요. 새로 만들거나 고치지 마세요.
reason에는 왜 이 글을 골랐는지 한 줄로 적으세요 — 사용자에게 그대로 보여줍니다.`,
    },
  ],
})

console.log(`\n${formatUsage('링크 선별', response.usage)}`)
console.log(`    stop_reason: ${response.stop_reason}`)

const raw = response.parsed_output
console.log(`\n[2] 모델이 고른 것: ${raw == null ? '(파싱 실패)' : `${raw.links.length}건`}`)
if (raw == null) {
  console.log('    parsed_output이 null입니다. 여기가 원인입니다.')
  process.exit(0)
}
for (const l of raw.links) {
  console.log(`    - ${l.title.slice(0, 40)}`)
  console.log(`      ${l.url}`)
  console.log(`      이유: ${l.reason}`)
}

// 3단계 — URL 화이트리스트 필터
const allowed = new Set(results.map((r) => r.url))
const kept = raw.links.filter((l) => allowed.has(l.url))
console.log(`\n[3] 화이트리스트 통과: ${kept.length}건 / ${raw.links.length}건`)

const dropped = raw.links.filter((l) => !allowed.has(l.url))
if (dropped.length > 0) {
  console.log('\n    걸러진 URL — 검색 결과에 없는 값입니다:')
  for (const d of dropped) {
    console.log(`      모델: ${d.url}`)
    // 가장 비슷한 원본을 찾아 어디가 다른지 보여준다.
    const close = results.find((r) => r.url.includes(d.url.slice(-12)) || d.url.includes(r.url.slice(-12)))
    if (close) console.log(`      원본: ${close.url}`)
  }
}
