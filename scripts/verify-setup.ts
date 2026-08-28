// scripts/verify-setup.ts — 환경변수·DB 스키마·외부 API 연결을 실제로 찔러본다.
//
// 실행: npm run verify
//
// 화면으로 "테이블이 보인다"를 확인하는 것과, 앱이 실제로 쓰는 경로로 읽고 쓰는 것이
// 확인되는 것은 다르다. 이 스크립트는 후자를 한다. 환경변수를 바꾼 뒤 언제든 다시 돌릴 수
// 있게 프로젝트에 남겨둔다.
//
// 비밀 값은 절대 그대로 출력하지 않는다 — 터미널 스크롤백과 로그에 남는다.
import { createClient } from '@supabase/supabase-js'
import Anthropic from '@anthropic-ai/sdk'

const TABLES = [
  'menu_candidates',
  'votes',
  'meal_plans',
  'shopping_items',
  'outbound_messages',
  'share_links',
] as const

let failures = 0

function ok(label: string, detail = '') {
  console.log(`  ✓ ${label}${detail ? ` — ${detail}` : ''}`)
}

function fail(label: string, detail: string) {
  failures += 1
  console.log(`  ✗ ${label} — ${detail}`)
}

function warn(label: string, detail: string) {
  console.log(`  ! ${label} — ${detail}`)
}

function mask(value: string): string {
  if (value.length <= 12) return `${value.slice(0, 2)}… (${value.length}자)`
  return `${value.slice(0, 8)}…${value.slice(-4)} (${value.length}자)`
}

function section(title: string) {
  console.log(`\n${title}`)
}

async function main() {
  console.log('meal-plan 설정 검증\n' + '='.repeat(40))

  // 1. 환경변수 -------------------------------------------------------------
  section('환경변수')
  const required = [
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'ANTHROPIC_API_KEY',
    'ADMIN_PASSPHRASE',
    'PUBLIC_BASE_URL',
  ]
  for (const key of required) {
    const value = process.env[key]
    if (!value) fail(key, '없음')
    else ok(key, key.includes('KEY') || key.includes('PASS') ? mask(value) : value)
  }

  for (const key of ['NAVER_CLIENT_ID', 'NAVER_CLIENT_SECRET']) {
    if (!process.env[key]) warn(key, '없음 — 참고 블로그 링크만 비게 됩니다 (선택 항목)')
    else ok(key, mask(process.env[key]!))
  }

  const url = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    console.log('\nSupabase 값이 없어 여기서 중단합니다.')
    process.exit(1)
  }

  // service role 키를 넣어야 할 자리에 anon 키를 넣는 실수는 흔하고, 증상이 "읽기는 되는데
  // 쓰기만 조용히 실패"로 나타나 원인을 찾기 어렵다. JWT라면 role 클레임을 미리 본다.
  if (serviceKey.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(Buffer.from(serviceKey.split('.')[1], 'base64').toString())
      if (payload.role === 'service_role') ok('키 종류', 'service_role 확인')
      else fail('키 종류', `role이 '${payload.role}'입니다. service_role 키가 필요합니다`)
    } catch {
      warn('키 종류', 'JWT를 해석하지 못했습니다. 그대로 진행합니다')
    }
  } else {
    ok('키 종류', '신형 secret 키 형식으로 보입니다')
  }

  // 2. Supabase 연결과 스키마 ------------------------------------------------
  section('Supabase 스키마')
  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  for (const table of TABLES) {
    const { error } = await db.from(table).select('*', { count: 'exact', head: true })
    if (error) fail(table, error.message)
    else ok(table)
  }

  // 3. 쓰기 왕복 -------------------------------------------------------------
  // 앱이 실제로 쓰는 경로(삽입 → 조회 → 삭제)를 그대로 밟는다. 읽기만 되고 쓰기가 막힌
  // 상태를 스키마 확인만으로는 못 잡는다.
  section('읽기·쓰기 왕복')
  const probeWeek = '1900-01-01' // 실제 데이터와 절대 겹치지 않는 값
  try {
    const inserted = await db
      .from('menu_candidates')
      .insert({
        week_start: probeWeek,
        name: '__검증용__',
        description: '검증 스크립트가 만든 행입니다. 곧 삭제됩니다.',
        cuisine: '기타',
        cook_minutes: 1,
        main_ingredients: [],
      })
      .select('id')
      .single()

    if (inserted.error) throw new Error(inserted.error.message)
    ok('삽입')

    const read = await db.from('menu_candidates').select('name').eq('id', inserted.data.id).single()
    if (read.error) throw new Error(read.error.message)
    ok('조회', read.data.name)

    const removed = await db.from('menu_candidates').delete().eq('id', inserted.data.id)
    if (removed.error) throw new Error(removed.error.message)
    ok('삭제')

    const leftover = await db.from('menu_candidates').select('id').eq('week_start', probeWeek)
    if ((leftover.data ?? []).length > 0) {
      fail('정리', '검증용 행이 남아 있습니다. 수동으로 지워주세요')
    } else {
      ok('정리', '검증용 행 없음')
    }
  } catch (err) {
    fail('쓰기 왕복', err instanceof Error ? err.message : String(err))
  }

  // 4. 제약 조건이 실제로 걸려 있는지 ----------------------------------------
  // CHECK 제약은 마이그레이션이 제대로 실행됐는지를 보여주는 지표다. 스키마만 만들어지고
  // 제약이 빠지면 나중에 이상한 값이 조용히 들어간다.
  section('제약 조건')
  const bad = await db.from('menu_candidates').insert({
    week_start: probeWeek,
    name: '__검증용__',
    description: 'x',
    cuisine: '프랑스식', // 허용 목록에 없는 값
    cook_minutes: 1,
    main_ingredients: [],
  })
  if (bad.error) ok('cuisine CHECK', '잘못된 값이 거부됨')
  else {
    fail('cuisine CHECK', '잘못된 값이 들어갔습니다. 마이그레이션을 다시 확인하세요')
    await db.from('menu_candidates').delete().eq('week_start', probeWeek)
  }

  // 5. Anthropic ------------------------------------------------------------
  // count_tokens는 과금 없이 인증과 모델 접근 권한을 확인한다. 실제 생성 호출은
  // 후보 생성 버튼을 누를 때 검증된다.
  section('Anthropic API')
  try {
    const anthropic = new Anthropic()
    const counted = await anthropic.messages.countTokens({
      model: 'claude-opus-5',
      messages: [{ role: 'user', content: '안녕' }],
    })
    ok('claude-opus-5 접근', `토큰 계산 응답 ${counted.input_tokens}`)
  } catch (err) {
    fail('Anthropic', err instanceof Error ? err.message : String(err))
  }

  // 6. 네이버 검색 ----------------------------------------------------------
  // 키가 들어 있는 것과 실제로 검색이 되는 것은 다르다. 키가 틀리면 앱은 예외 없이
  // 참고 링크만 조용히 비우므로(그게 의도된 동작이다), 여기서 직접 찔러보지 않으면
  // 잘못된 키를 눈치챌 방법이 없다.
  section('네이버 블로그 검색')
  const naverId = process.env.NAVER_CLIENT_ID
  const naverSecret = process.env.NAVER_CLIENT_SECRET
  if (!naverId || !naverSecret) {
    warn('건너뜀', '키가 없습니다 (선택 항목)')
  } else {
    try {
      const res = await fetch(
        `https://openapi.naver.com/v1/search/blog.json?query=${encodeURIComponent('닭볶음탕 레시피')}&display=5&sort=sim`,
        {
          headers: { 'X-Naver-Client-Id': naverId, 'X-Naver-Client-Secret': naverSecret },
          signal: AbortSignal.timeout(8000),
        }
      )
      if (!res.ok) {
        const body = await res.text().catch(() => '')
        fail('검색 호출', `HTTP ${res.status} ${body.slice(0, 200)}`)
      } else {
        const json = (await res.json()) as { items?: { title?: string }[] }
        const items = json.items ?? []
        if (items.length === 0) {
          fail('검색 결과', '0건 — 응답 형태를 확인하세요')
        } else {
          const sample = (items[0].title ?? '').replace(/<[^>]*>/g, '').slice(0, 30)
          ok('검색 호출', `${items.length}건, 예: "${sample}…"`)
        }
      }
    } catch (err) {
      fail('네이버', err instanceof Error ? err.message : String(err))
    }
  }

  // 7. 결과 -----------------------------------------------------------------
  console.log('\n' + '='.repeat(40))
  if (failures === 0) {
    console.log('모두 통과했습니다.')
  } else {
    console.log(`${failures}건 실패. 위 ✗ 항목을 확인하세요.`)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('\n검증 중 예상치 못한 오류:', err)
  process.exit(1)
})
