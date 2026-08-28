import 'server-only'

/**
 * 필수 환경변수 점검.
 *
 * 설정 전에 앱을 열면 Supabase 클라이언트 생성에서 예외가 터지고, 화면에는 스택 트레이스만
 * 남는다. 처음 띄워보는 사람에게 그건 "뭘 해야 하는지 모르겠는" 화면이라, 무엇이 빠졌는지
 * 먼저 보여준다.
 */
const REQUIRED = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'ANTHROPIC_API_KEY',
  'ADMIN_PASSPHRASE',
  'PUBLIC_BASE_URL',
] as const

/** 없어도 앱은 돌아간다 — 참고 링크만 비게 된다(SPEC 6.4). */
const OPTIONAL = ['NAVER_CLIENT_ID', 'NAVER_CLIENT_SECRET'] as const

export function missingRequiredEnv(): string[] {
  return REQUIRED.filter((key) => !process.env[key])
}

export function missingOptionalEnv(): string[] {
  return OPTIONAL.filter((key) => !process.env[key])
}
