# 우리집 저녁 (meal-plan)

맞벌이 4인 가족의 평일 저녁 식단을 주말에 한 번 정해두는 웹앱입니다.

없애려는 고충은 두 개입니다.

1. **"오늘 저녁 뭐 하지"** — 매일 저녁 메뉴를 고민하는 부담
2. **"이 요리 레시피가 뭐였지"** — 요리할 때마다 검색해서 찾아 헤매는 부담

전체 명세는 [`docs/SPEC.md`](docs/SPEC.md)에 있습니다.

## 흐름

```
주말   후보 12개 생성 (Claude)  →  가족이 공유 링크로 👍👎  →  월~금 5개 확정
         ↓
       레시피 5개 + 참고 블로그 링크(네이버) + 장보기 리스트 병합
         ↓
       발송 큐 (Supabase)  ←  맥북 브리지(launchd, 5분)  →  iMessage
         ↓
평일   16:30 "오늘 저녁 OO, 미리 해둘 것 …"  →  주방에서 레시피 화면
```

## 화면

| 경로 | 용도 | 인증 |
|---|---|---|
| `/` | 이번 주 현황, 후보 생성, 발송 상태 | 액션만 관리자 |
| `/vote/[token]` | 가족이 후보에 반응 | 없음 (토큰) |
| `/confirm` | 월~금 배정하고 확정 | 관리자 |
| `/plan/[week]` | 주간 식단표 + 장보기 리스트 | 없음 |
| `/recipe/[id]` | 주방용 레시피 | 없음 |

`/plan`과 `/recipe`에 인증을 걸지 마세요. iMessage로 받은 링크를 폰에서 바로 여는 화면이라,
암호를 걸면 제품이 동작하지 않습니다. 보호가 필요한 건 AI를 호출해 비용이 드는 액션뿐입니다.

## 시작하기

```bash
npm install
cp .env.example .env.local   # 값 채우기
npm run dev
```

환경변수가 비어 있으면 앱이 무엇이 빠졌는지 안내 화면으로 알려줍니다.

### 1. Supabase

프로젝트를 만들고 SQL Editor에서 `supabase/migrations/0001_init.sql`을 실행하세요.
`.env.local`에는 **service role 키**를 넣습니다(anon 키가 아닙니다) — 이 앱은 브라우저에서
DB에 직접 붙지 않고 전부 서버를 경유하므로 anon 키를 쓰지 않습니다.

### 2. Anthropic

[console.anthropic.com](https://console.anthropic.com)에서 API 키를 발급받아
`ANTHROPIC_API_KEY`에 넣습니다.

### 3. 네이버 (선택)

[developers.naver.com](https://developers.naver.com)에서 앱을 등록하고 **검색** API를 추가하면
`NAVER_CLIENT_ID` / `NAVER_CLIENT_SECRET`이 나옵니다. 없어도 앱은 정상 동작하고, 레시피의
참고 블로그 링크만 비게 됩니다.

### 4. iMessage 브리지

맥북에서 도는 별도 프로세스입니다. [`bridge/README.md`](bridge/README.md)를 보세요.

## 개발

```bash
npm run dev        # 개발 서버
npm run test       # 유닛 테스트
npm run test:tz    # UTC·뉴욕·서울 세 타임존에서 테스트 (아래 참고)
npm run build      # 프로덕션 빌드
npx eslint .       # 린트
```

### 날짜 코드 규칙

**모든 날짜·시각 연산은 `lib/dates.ts`를 경유합니다.** 컴포넌트나 서버 액션에서
`new Date(y, m, d)`나 `iso.slice(0, 10)`으로 직접 계산하지 마세요.

Vercel 함수는 UTC로 돌고 사용자는 KST입니다. 로컬 Date 생성자와 `toISOString()`은 프로세스
타임존에 따라 결과가 달라지므로, 자정 근처에서 날짜가 하루씩 어긋납니다. 이 앱에서 그
어긋남은 곧 **엉뚱한 요일의 메뉴가 발송된다**는 뜻입니다 — 화면이 조금 이상한 정도가 아니라
가족이 받는 메시지가 틀립니다.

`npm run test:tz`가 날짜 테스트를 세 타임존에서 돌려 이 규율을 강제합니다.

### Next.js 16

이 버전은 API와 규약이 이전과 다릅니다. 코드를 쓰기 전에
`node_modules/next/dist/docs/`의 해당 가이드를 읽으세요. 특히 `params`·`cookies()`는
비동기이고, `middleware`는 `proxy`로 개명됐습니다.

## 구조

```
app/
  actions/        서버 액션 (쓰기)
  page.tsx        이번 주 현황
  vote/[token]/   공유 링크 투표
  confirm/        확정 파이프라인
  plan/[week]/    식단표 + 장보기
  recipe/[id]/    주방용 레시피
lib/
  dates.ts        KST 날짜 연산 (모든 날짜 코드가 여기를 경유)
  anthropic.ts    Claude 호출 (구조화 출력)
  naver.ts        블로그 검색
  messages.ts     iMessage 본문 조립
  queries.ts      읽기 전용 조회
bridge/           맥북 발송 프로세스 (Next 번들 대상 아님)
supabase/         마이그레이션 SQL
docs/SPEC.md      전체 명세
```

## 확정이 오래 걸리는 이유

확정 한 번에 Claude를 11번 부릅니다 — 레시피 5, 참고 링크 선별 5, 장보기 병합 1. 이 모델은
thinking이 기본으로 켜져 있어 호출당 수십 초가 걸리므로, 전체는 3~5분입니다.

그래서 한 요청에 몰지 않고 **요일마다 따로 호출**합니다. 한 번에 처리하면 Vercel 함수 실행
시간 제한에 걸립니다. 중간에 끊겨도 이미 만들어진 요일은 건너뛰고 남은 것부터 이어집니다.
