// lib/supabase.ts — 서버 전용 Supabase 클라이언트.
//
// 이 앱은 브라우저에서 Supabase에 직접 붙지 않는다. 모든 읽기·쓰기가 서버 컴포넌트와 서버
// 액션을 거치며 service role 키를 쓴다(0001_init.sql의 RLS 방침 참고). 그래서 anon 키가
// 필요 없고, 브라우저 번들에 DB 자격증명이 실릴 여지도 없다.
//
// `import 'server-only'`는 이 모듈이 실수로 클라이언트 컴포넌트에 딸려 들어가면 빌드가
// 깨지게 만든다. service role 키가 번들에 실리는 사고는 조용히 일어나므로, 런타임 규율이
// 아니라 컴파일 타임에 막는다.
import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let cached: SupabaseClient | null = null

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(
      `환경변수 ${name}가 설정되지 않았습니다. .env.local을 확인하세요 (.env.example 참고).`
    )
  }
  return value
}

export function db(): SupabaseClient {
  if (cached) return cached
  cached = createClient(
    requireEnv('SUPABASE_URL'),
    requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } }
  )
  return cached
}
