import { Card, Shell } from '@/components/Shell'

/**
 * 환경변수가 채워지기 전 화면.
 *
 * 이게 없으면 첫 실행에서 Supabase 클라이언트 생성이 터지고 화면엔 스택 트레이스만 남는다.
 * 처음 띄워보는 사람에게 그건 "뭘 해야 하는지 알 수 없는" 화면이라, 무엇이 빠졌는지와
 * 다음에 할 일을 보여준다.
 */
export function SetupGuide({ missing }: { missing: string[] }) {
  return (
    <Shell title="설정이 필요합니다" subtitle="시작하려면 아래 두 가지를 먼저 해주세요.">
      <div className="space-y-4">
        <Card>
          <h2 className="text-[17px] font-medium">1. 환경변수</h2>
          <p className="mt-1 text-[15px] text-muted">
            <code>.env.example</code>을 <code>.env.local</code>로 복사하고 아래 값을 채운 뒤
            개발 서버를 다시 시작하세요.
          </p>
          <ul className="mt-3 space-y-1 font-mono text-[15px]">
            {missing.map((key) => (
              <li key={key}>{key}</li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="text-[17px] font-medium">2. 데이터베이스</h2>
          <p className="mt-1 text-[15px] text-muted">
            Supabase 대시보드의 SQL Editor에서{' '}
            <code>supabase/migrations/0001_init.sql</code>을 실행하세요.
          </p>
        </Card>
      </div>
    </Shell>
  )
}
