// lib/anthropic.ts — Claude API 호출. 구조화 출력만 쓴다(SPEC 6절).
//
// 규칙 요약:
//   - 모델은 claude-opus-5 고정. 날짜 접미사를 붙이지 않는다.
//   - 응답 파싱은 client.messages.parse() + zodOutputFormat()에 맡긴다. JSON.parse나 정규식
//     추출을 직접 짜지 않는다.
//   - temperature/top_p/top_k를 넘기지 않는다 — 이 모델에서는 400이다. 다양성이 필요하면
//     프롬프트(최근 이력 제외 등)로 해결한다.
//   - max_tokens는 넉넉하게. 이 모델은 thinking이 기본 활성이고 max_tokens가 thinking과
//     응답 텍스트를 합산해 제한하므로, 빠듯하게 잡으면 응답이 중간에 잘린다.
import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { CATEGORIES, CUISINES, type Recipe, type ReferenceLink } from '@/lib/types'
import { formatUsage, recordUsage } from '@/lib/usage'

const MODEL = 'claude-opus-5'

let cached: Anthropic | null = null

function client(): Anthropic {
  if (cached) return cached
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('환경변수 ANTHROPIC_API_KEY가 설정되지 않았습니다.')
  }
  cached = new Anthropic()
  return cached
}

// 모든 호출이 공유하는 가족 컨텍스트(SPEC 2절). 시스템 프롬프트 앞자리에 두고 캐싱을
// 건다 — 다만 이 모델의 최소 캐시 크기는 512토큰이라, 이 정도 길이에서는 캐시가 실제로
// 걸리지 않을 수 있다. 걸리지 않아도 조용히 무시될 뿐 동작에는 영향이 없다.
const FAMILY_CONTEXT = `당신은 한국 가정의 저녁 식단을 설계하는 요리 플래너입니다.

이 가족:
- 4인 가족입니다. 맞벌이 부부와 아들 둘(고등학교 2학년, 중학교 2학년).
- 식사량은 많지 않은 편입니다. 분량은 일반적인 4인분 기준으로 잡으세요. 아이들이 크다고
  넉넉하게 늘리지 마세요.
- 평일 저녁은 퇴근 후에 만듭니다. 조리시간 40분 이내가 기본이고, 주 1회 정도는 60분까지
  괜찮습니다.
- 한식이 중심이지만 주 1~2회는 양식·중식·일식으로 변화를 줍니다.

한국 가정에서 실제로 구할 수 있는 재료만 씁니다. 특수한 향신료나 대형마트에도 없는 재료를
전제하지 마세요.`

type StructuredOptions<T extends z.ZodType> = {
  /** 로그에 찍히는 이름. 확정 한 번에 11번 호출되므로 어느 호출인지 구분이 필요하다. */
  label: string
  schema: T
  system?: string
  user: string
  maxTokens: number
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
}

async function structured<T extends z.ZodType>(opts: StructuredOptions<T>): Promise<z.infer<T>> {
  const started = Date.now()
  const response = await client().messages.parse({
    model: MODEL,
    max_tokens: opts.maxTokens,
    system: [
      {
        type: 'text',
        text: opts.system ?? FAMILY_CONTEXT,
        cache_control: { type: 'ephemeral' },
      },
    ],
    output_config: {
      effort: opts.effort ?? 'medium',
      format: zodOutputFormat(opts.schema),
    },
    messages: [{ role: 'user', content: opts.user }],
  })

  // 실패한 호출도 토큰은 쓴다. 그래서 파싱 검사보다 먼저 기록한다 — 안 그러면 실패가
  // 반복될 때 정작 비용이 나가는 구간이 로그에 안 남는다.
  recordUsage(response.usage)
  console.log(
    `${formatUsage(opts.label, response.usage)} · ${((Date.now() - started) / 1000).toFixed(1)}초`
  )

  // parsed_output은 스키마 검증에 실패하면 null이다. 호출부가 null을 그대로 DB에 넣지
  // 않도록 여기서 끊는다 — stop_reason을 함께 붙여야 "max_tokens에 걸려 잘린 것"과
  // "모델이 거부한 것"을 로그만 보고 구분할 수 있다.
  if (response.parsed_output == null) {
    throw new Error(
      `Claude 응답을 스키마로 파싱하지 못했습니다 (stop_reason: ${response.stop_reason}). ` +
        `max_tokens에 걸려 잘렸을 수 있습니다.`
    )
  }
  return response.parsed_output
}

// 후보 생성 ------------------------------------------------------------------

// 배열 길이를 zod 스키마의 .length()/.min()으로 강제하지 않는다. 이 제약들은 JSON Schema로
// 전달되지 않고 SDK가 클라이언트 측에서 검증하므로, 모델이 12개 대신 11개를 주면 파싱 자체가
// 실패해 확정 전체가 멈춘다. 개수는 프롬프트로 요청하고, 부족하면 호출부가 판단한다.
const CandidatesSchema = z.object({
  candidates: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      cuisine: z.enum(CUISINES),
      cook_minutes: z.number().int(),
      main_ingredients: z.array(z.string()),
    })
  ),
})

export type GeneratedCandidate = z.infer<typeof CandidatesSchema>['candidates'][number]

export async function generateCandidates(params: {
  month: number
  recentMenus: string[]
}): Promise<GeneratedCandidate[]> {
  const exclusions =
    params.recentMenus.length > 0
      ? `최근 4주간 이미 먹은 메뉴입니다. 이 목록에 있는 것과 같거나 사실상 같은 메뉴(예: '김치찌개'와 '돼지고기 김치찌개')는 제외하세요:\n${params.recentMenus.map((m) => `- ${m}`).join('\n')}`
      : '최근 식단 이력이 없습니다. 자유롭게 제안하세요.'

  const result = await structured({
    label: '후보 생성',
    schema: CandidatesSchema,
    maxTokens: 16000,
    user: `다음 주 평일 저녁 메뉴 후보를 12개 제안해주세요.

지금은 ${params.month}월입니다. 제철 재료를 살리되, 계절과 무관하게 늘 좋은 메뉴도 섞어주세요.

${exclusions}

각 후보에 대해:
- name: 메뉴 이름. 가족이 바로 알아볼 수 있는 일반적인 이름으로.
- description: 한 줄 설명. 왜 이번 주에 어울리는지, 또는 이 메뉴의 좋은 점.
- cuisine: 한식/양식/중식/일식/기타
- cook_minutes: 실제 조리 시간(분). 재료 손질부터 완성까지.
- main_ingredients: 주재료 3~5개.

12개 전체가 서로 충분히 달라야 합니다. 국물 요리만 잔뜩 있거나 볶음만 늘어놓지 마세요.
가족이 고르는 재미가 있도록 익숙한 메뉴와 조금 새로운 메뉴를 섞어주세요.`,
  })

  return result.candidates
}

// 레시피 생성 ----------------------------------------------------------------

const RecipeSchema = z.object({
  servings: z.string(),
  cook_minutes: z.number().int(),
  ingredients: z.array(
    z.object({
      name: z.string(),
      quantity: z.number(),
      unit: z.string(),
      category: z.enum(CATEGORIES),
    })
  ),
  prep: z.array(z.string()),
  steps: z.array(
    z.object({
      text: z.string(),
      minutes: z.number().int().nullable(),
    })
  ),
  tips: z.array(z.string()),
})

export async function generateRecipe(params: {
  name: string
  description: string
  cookMinutes: number
}): Promise<Recipe> {
  return structured({
    label: `레시피: ${params.name}`,
    schema: RecipeSchema,
    maxTokens: 16000,
    user: `"${params.name}" 레시피를 작성해주세요.
(메뉴 설명: ${params.description} / 목표 조리시간: 약 ${params.cookMinutes}분)

- servings: 분량 표기. 일반적인 4인분 기준입니다.
- ingredients: 재료명을 정규화해서 쓰세요. '대파 1대'가 아니라 name='대파', quantity=1,
  unit='대'. 나중에 5개 요리의 재료를 합쳐 장보기 리스트를 만들기 때문에, 같은 재료는 항상
  같은 이름이어야 합니다('파'와 '대파'를 섞어 쓰지 마세요).
- prep: 퇴근 전이나 조리 직전에 미리 해두면 시간이 줄어드는 것만 적으세요. 해동, 핏물 빼기,
  재우기, 불리기 같은 것들입니다. 그런 게 없는 요리면 빈 배열로 두세요. 억지로 채우지 마세요.
- steps: 주방에서 폰으로 보면서 따라 할 순서입니다. 한 단계에 한 가지 일만 담고, 불 세기와
  시간을 구체적으로 쓰세요. minutes는 그 단계에 걸리는 시간이고, 딱히 없으면 null.
- tips: 실패하기 쉬운 지점이나 맛을 끌어올리는 요령. 1~3개면 충분합니다.

이 레시피는 요리에 아주 익숙하지는 않은 사람이 보고 따라 합니다. 모호한 표현("적당히",
"기호에 따라")보다 구체적인 양과 시간을 쓰세요.`,
  })
}

// 참고 링크 선별 --------------------------------------------------------------

// 모델에게 URL을 받아 적게 하지 않는다. 번호만 고르게 하고 제목·URL·블로거는 코드가
// 검색 결과에서 가져온다.
//
// 처음에는 모델이 url을 그대로 옮겨 적게 했는데, 정작 프롬프트의 목록에 URL을 넣지 않아
// 매번 빈 문자열이 돌아왔다. URL을 목록에 넣어 고치는 방법도 있지만, 번호 방식이 더 낫다 —
// 모델이 URL을 한 글자라도 다르게 옮길 여지가 없고, 입력 토큰도 줄어든다. 모델은 판단만
// 하고 사실은 코드가 나른다.
const RefLinksSchema = z.object({
  picks: z.array(
    z.object({
      index: z.number().int(),
      reason: z.string(),
    })
  ),
})

export type BlogSearchResult = {
  title: string
  url: string
  blogger: string
  snippet: string
  postdate: string
}

export async function selectReferenceLinks(params: {
  menuName: string
  results: BlogSearchResult[]
}): Promise<ReferenceLink[]> {
  if (params.results.length === 0) return []

  const listing = params.results
    .map(
      (r, i) =>
        `[${i}] 제목: ${r.title}\n    블로거: ${r.blogger}\n    작성일: ${r.postdate}\n    요약: ${r.snippet}`
    )
    .join('\n')

  const result = await structured({
    label: `링크 선별: ${params.menuName}`,
    schema: RefLinksSchema,
    maxTokens: 8000,
    effort: 'low',
    system:
      '당신은 요리 블로그 검색 결과에서 실제로 도움이 되는 레시피 글만 골라내는 큐레이터입니다.',
    user: `"${params.menuName}" 레시피를 찾는 사람에게 보여줄 블로그 글을 최대 3개 고르세요.

검색 결과:
${listing}

기준:
- 실제 조리 과정과 계량이 담긴 글만 고르세요. 협찬·광고글, 맛집 방문기, 제품 리뷰,
  밀키트 후기는 제외합니다.
- "${params.menuName}"과 정확히 일치하는 레시피를 우선합니다. 변형 레시피는 후순위입니다.
- 최신 글을 조금 선호하되, 그것만으로 고르지는 마세요.
- 기준에 맞는 글이 3개보다 적으면 억지로 채우지 말고 그만큼만 반환하세요. 하나도 없으면
  빈 배열이 정답입니다.

index에는 위 목록의 번호를 그대로 적으세요.
reason에는 왜 이 글을 골랐는지 한 줄로 적으세요 — 사용자에게 그대로 보여줍니다.`,
  })

  // 범위를 벗어난 번호와 중복은 버린다. 화면 계약(최대 3건)도 코드에서 지킨다.
  const seen = new Set<number>()
  return result.picks
    .filter((p) => {
      if (p.index < 0 || p.index >= params.results.length) return false
      if (seen.has(p.index)) return false
      seen.add(p.index)
      return true
    })
    .slice(0, 3)
    .map((p) => {
      const source = params.results[p.index]
      return {
        title: source.title,
        url: source.url,
        blogger: source.blogger,
        reason: p.reason,
      }
    })
}

// 장보기 리스트 병합 ----------------------------------------------------------

const ShoppingSchema = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      quantity_text: z.string(),
      category: z.enum(CATEGORIES),
      used_in: z.array(z.number().int()),
    })
  ),
})

export type MergedShoppingItem = z.infer<typeof ShoppingSchema>['items'][number]

export async function mergeShoppingList(params: {
  perDay: { dayOfWeek: number; menuName: string; recipe: Recipe }[]
}): Promise<MergedShoppingItem[]> {
  const listing = params.perDay
    .map(
      (d) =>
        `[요일 ${d.dayOfWeek}] ${d.menuName}\n` +
        d.recipe.ingredients
          .map((i) => `  - ${i.name} ${i.quantity}${i.unit} (${i.category})`)
          .join('\n')
    )
    .join('\n\n')

  const result = await structured({
    label: '장보기 병합',
    schema: ShoppingSchema,
    maxTokens: 8000,
    system:
      '당신은 주간 식단의 재료를 합쳐 실제로 장 보기 좋은 리스트로 만드는 사람입니다.',
    user: `다음은 이번 주 평일 저녁 5개 요리의 재료입니다. 이걸 하나의 장보기 리스트로 합쳐주세요.

${listing}

해야 할 일:
- 같은 재료는 한 줄로 합치세요. 대파가 세 요일에 나오면 세 줄이 아니라 한 줄이어야 합니다.
- 단위가 다르면 판단해서 통합하세요('1/2단'과 '2대'처럼). quantity_text는 마트에서 보고
  집을 수 있는 표기여야 합니다 — '3단', '900g', '2개'처럼.
- used_in에는 그 재료가 쓰이는 요일 번호를 모두 넣으세요(1=월 … 5=금).
- 간장·설탕·소금·식용유처럼 집에 늘 있는 상비 양념은 category를 '양념'으로 두세요.
  화면에서 맨 아래로 내려 보여줄 것입니다. 매번 살 필요가 없는 것들이니까요.
- 재료명은 마트에서 찾는 이름으로 정리하세요. '돼지고기 앞다리살'처럼 부위까지 적어야
  살 수 있는 것은 부위를 남기세요.`,
  })

  return result.items
}
