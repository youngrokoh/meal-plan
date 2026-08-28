# 작업 지시: 가족 주간 저녁 식단 플래너 (meal-plan)

## 0. 이 문서의 사용법

이 문서 전체를 AI 코딩 에이전트(Claude Code 등)에게 그대로 전달하세요. 아래 명세는 이미 결정된 사항이며, 임의로 범위를 넓히거나 좁히지 마세요. 판단이 필요한 세부는 스스로 결정하되, 명세와 충돌하는 결정이 필요하면 먼저 물어보세요.

---

## 1. 해결할 문제

맞벌이 4인 가족의 실제 고충 두 가지를 없애는 것이 전부입니다.

1. **"오늘 저녁 뭐 하지"** — 매일 저녁 메뉴를 고민하는 부담
2. **"이 요리 레시피가 뭐였지"** — 요리할 때마다 검색해서 찾아 헤매는 부담

주말에 한 번 5일치를 정해두면, 평일에는 아무 고민 없이 정해진 메뉴를 만들기만 하면 되는 상태를 만듭니다.

## 2. 가족 컨텍스트 (AI 추천에 반드시 반영)

- 4인 가족: 부부(맞벌이) + 아들 2명 (고2, 중2)
- **식사량은 많지 않은 편입니다.** 분량은 일반적인 4인분 기준으로 잡으세요. 넉넉하게 늘리지 마세요
- 평일 저녁은 퇴근 후 조리이므로 **조리시간 40분 이내**가 기본. 주 1회 정도는 60분까지 허용
- 한식 중심이되 주 1~2회는 양식/중식/일식으로 변화

## 3. 기술 스택 (고정)

| 항목 | 선택 |
|---|---|
| 프레임워크 | Next.js 16 (App Router) |
| React | 19 |
| 언어 | TypeScript |
| 스타일 | Tailwind CSS 4 |
| DB / Auth | Supabase |
| 배포 | Vercel |
| 테스트 | Vitest |
| AI | Anthropic Claude API (`@anthropic-ai/sdk`) |

**신규 레포·신규 Vercel 프로젝트·신규 Supabase 프로젝트로 만듭니다.** 기존 `card-budget` 프로젝트와 코드를 공유하지 않습니다.

### 3.1 반드시 지킬 것 — Next.js 16

이 버전의 Next.js는 학습 데이터에 있는 것과 API·규약·파일 구조가 다를 수 있습니다. **코드를 작성하기 전에 `node_modules/next/dist/docs/`의 해당 가이드를 먼저 읽으세요.** deprecation 경고를 무시하지 마세요.

### 3.2 반드시 지킬 것 — 날짜 처리

`/Users/yroh1/Desktop/claude/card-budget/lib/dates.ts`와 `lib/kst.ts`를 새 프로젝트에 복사해서 시작하세요.

**규칙: 모든 날짜·시각 연산은 이 헬퍼를 경유합니다.** 컴포넌트나 API 라우트에서 `new Date()`로 직접 계산하지 마세요.

이유: Vercel 서버는 UTC로 돌고 사용자는 KST입니다. 이 프로젝트는 "이번 주 월~금 범위", "평일 오후 예약 시각", "최근 4주 이력 조회"처럼 날짜 연산이 핵심이라 시차 버그가 나면 잘못된 날짜의 메뉴가 전송됩니다. 실제로 같은 계열 버그가 반복 발생한 이력이 있습니다.

구체적으로:
- `week_start`는 **KST 기준 월요일**의 `date` 값
- `outbound_messages.scheduled_at`은 `timestamptz`로 저장하되, **KST 벽시계 시각으로부터 계산**
- DB에 저장되는 모든 시각은 `timestamptz`. `timestamp`(타임존 없음)를 쓰지 마세요

`lib/__tests__/`에 KST 경계 케이스 테스트를 작성하세요 (자정 전후, 주 경계, DST 없는 KST 특성 확인).

---

## 4. 핵심 사용자 흐름

### 4.1 토요일 — 후보 생성

시스템이 Claude API로 **메뉴 후보 12개**를 생성합니다. 트리거는 관리 화면의 버튼(수동) — 자동 스케줄링은 이번 범위에서 제외합니다.

생성 조건으로 넘길 것:
- 가족 구성 (2절 내용)
- **최근 4주간 확정된 메뉴 목록** — 겹치지 않게
- 현재 월 (제철 재료 반영)
- 평일 조리시간 상한

### 4.2 후보 선택 — 공유 링크

생성된 후보는 **로그인 없는 공유 링크**(`/vote/[token]`)로 열립니다. 가족 4명이 각자 폰으로 들어가 반응을 남깁니다.

- 첫 진입 시 "누구세요?" — 아빠 / 엄마 / 첫째 / 둘째 중 선택, `localStorage`에 저장
- 후보 카드마다 좋아요 / 싫어요 (토글, 변경 가능)
- 누가 뭘 눌렀는지 모두에게 실시간으로 보일 필요는 없습니다. 페이지 새로고침 시 반영되면 충분합니다
- 아이들이 폰으로 30초 안에 끝낼 수 있어야 합니다. 스크롤 한 번에 후보가 눈에 들어오는 밀도로

### 4.3 확정

부부 중 한 명이 `/confirm` 화면에서 반응을 보고 후보 12개 중 5개를 골라 월~금에 배정합니다.

**확정 처리는 반드시 여러 번의 짧은 요청으로 나누세요.** 한 서버 액션에서 전부 처리하면 Vercel 함수 실행 시간 제한에 걸립니다 — Claude 호출이 11회(레시피 5 + 링크 선별 5 + 장보기 1)이고 이 모델은 thinking이 기본 활성이라 호출당 수십 초가 걸립니다.

| 단계 | 요청 수 | 내용 |
|---|---|---|
| 1 | 1회 (즉시) | `meal_plans` 5행 생성. `recipe`는 `null`, `reference_links`는 `[]` |
| 2 | 5회 (요일별) | 레시피 생성 → 네이버 검색 → 링크 선별 → 해당 행 UPDATE |
| 3 | 1회 | 장보기 병합. 5행의 `recipe`가 모두 채워진 뒤 실행 |
| 4 | 1회 | 발송 큐 적재 (`outbound_messages` 6건) |

화면은 2~4단계를 순차 호출하면서 진행률을 보여줍니다 ("레시피 3/5 생성 중"). 진행률은 `recipe IS NOT NULL`인 행 수로 계산하면 되므로 별도 상태 테이블이 필요 없습니다.

**중간 실패 시 그 지점부터 재개할 수 있어야 합니다.** 이미 `recipe`가 채워진 요일은 다시 생성하지 마세요. 5개 중 3개까지 만들고 실패했는데 처음부터 다시 도는 건 시간과 API 비용 낭비입니다.

**재확정**: 같은 주를 다시 확정하면 기존 `meal_plans`·`shopping_items`와 **`status='pending'`인 `outbound_messages`만** 삭제하고 새로 만듭니다. 이미 `sent` 처리된 메시지는 건드리지 마세요.

### 4.4 iMessage 전송

| 종류 | 예약 시각 | 내용 |
|---|---|---|
| 주간 확정본 | 확정 직후 | 5일 식단표 + 장보기 리스트 + 웹 링크 |
| 데일리 리마인더 | 월~금 각 16:30 KST | 오늘 메뉴 + 조리시간 + 사전 준비 + 레시피 링크 |

### 4.5 평일 — 조리

주방에서 폰으로 레시피 화면(`/recipe/[id]`)을 봅니다. **이 화면의 품질이 제품 가치의 절반입니다.**

---

## 5. 데이터 모델 (Supabase)

```sql
-- 메뉴 후보
create table menu_candidates (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,              -- KST 기준 월요일
  name text not null,
  description text not null,             -- 한 줄 설명 (왜 이 메뉴인지)
  cuisine text not null,                 -- '한식' | '양식' | '중식' | '일식' | '기타'
  cook_minutes int not null,
  main_ingredients jsonb not null,       -- string[]
  created_at timestamptz not null default now()
);

-- 가족 반응
create table votes (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references menu_candidates(id) on delete cascade,
  voter text not null,                   -- '아빠' | '엄마' | '첫째' | '둘째'
  reaction text not null,                -- 'like' | 'dislike'
  created_at timestamptz not null default now(),
  unique (candidate_id, voter)           -- 1인 1반응, upsert로 변경
);

-- 확정된 식단
create table meal_plans (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  day_of_week int not null,              -- 1=월 ... 5=금
  candidate_id uuid not null references menu_candidates(id),
  recipe jsonb,                          -- RecipeSchema 형태. 확정 직후엔 null, 2단계에서 채움
  reference_links jsonb not null default '[]',  -- {title, url, blogger, reason}[] (최대 3, 빈 배열 허용)
  confirmed_at timestamptz not null default now(),
  unique (week_start, day_of_week)
);

-- 장보기 리스트
create table shopping_items (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  name text not null,
  quantity_text text not null,           -- '2단', '400g' 등 사람이 읽는 표기
  category text not null,                -- '채소'|'육류'|'수산'|'유제품'|'양념'|'기타'
  used_in jsonb not null,                -- int[] (day_of_week 배열)
  checked boolean not null default false,
  unique (week_start, name)              -- 재확정 시 중복 삽입 방지
);

-- 발송 큐
create table outbound_messages (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  kind text not null,                    -- 'weekly' | 'daily'
  scheduled_at timestamptz not null,
  body text not null,                    -- 완성된 평문 (브리지는 가공하지 않음)
  status text not null default 'pending',-- 'pending'|'sending'|'sent'|'failed'|'expired'
  attempts int not null default 0,
  sent_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create index on outbound_messages (status, scheduled_at);

-- 공유 링크
create table share_links (
  token text primary key,                -- URL-safe 랜덤 문자열 (crypto.randomUUID 등)
  week_start date not null,
  expires_at timestamptz not null
);
```

**`share_links` 생성 시점**: 후보 생성과 동시에 해당 주의 토큰을 1개 만듭니다. `expires_at`은 `week_start + 14일`. 만료된 토큰으로 접근하면 "이번 주 투표는 마감됐습니다" 안내만 보여주고 데이터는 노출하지 마세요.

**RLS**: `share_links`로 접근하는 투표 경로는 anon key로 읽기/쓰기가 가능해야 하고, 그 외 테이블의 쓰기는 service role만 허용하세요. 투표는 서버 액션을 경유시켜 토큰 유효성을 검증한 뒤 service role로 쓰는 방식이 가장 단순합니다.

---

## 6. AI 호출 명세

### 6.1 공통

```ts
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

const client = new Anthropic();  // ANTHROPIC_API_KEY 환경변수 자동 사용
```

- **모델: `claude-opus-5`** (정확히 이 문자열. 날짜 접미사 붙이지 마세요)
- **구조화 출력은 `client.messages.parse()` + `zodOutputFormat()`** 을 사용하세요. 응답을 직접 `JSON.parse`하거나 정규식으로 추출하는 코드를 짜지 마세요. `response.parsed_output`이 검증된 객체입니다 (실패 시 `null`이므로 가드 필요)
- **`temperature` / `top_p` / `top_k`를 넘기지 마세요.** 이 모델에서는 400 에러입니다. 다양성이 필요하면 프롬프트로(최근 이력 제외 조건 등) 해결하세요
- **`max_tokens`는 넉넉하게.** 이 모델은 thinking이 기본 활성이고 `max_tokens`가 thinking + 응답 텍스트를 합산해 제한합니다. 후보 생성 `16000`, 레시피 생성 `16000`, 장보기 병합 `8000`으로 시작하세요. 부족하면 늘리되 줄이지 마세요
- `output_config.effort`는 `"medium"`으로 시작. 결과 품질이 부족하면 `"high"`로 올리세요
- 시스템 프롬프트에 가족 컨텍스트를 넣고 `cache_control: { type: "ephemeral" }`로 캐싱하세요 (이 모델의 최소 캐시 크기는 512토큰)

### 6.2 후보 생성

```ts
const CandidatesSchema = z.object({
  candidates: z.array(z.object({
    name: z.string(),
    description: z.string(),          // 한 줄. 왜 이번 주에 어울리는지
    cuisine: z.enum(["한식", "양식", "중식", "일식", "기타"]),
    cook_minutes: z.number().int(),
    main_ingredients: z.array(z.string()),
  })).length(12),
});
```

프롬프트에 반드시 포함할 것: 가족 구성과 양 조건, 최근 4주 확정 메뉴 목록(제외 대상), 현재 월과 제철 재료, 조리시간 상한, 한식 비중.

### 6.3 레시피 생성 (확정된 5개, 병렬)

```ts
const RecipeSchema = z.object({
  servings: z.string(),               // 예: "4인분 (일반적인 4인 가정 기준)"
  cook_minutes: z.number().int(),
  ingredients: z.array(z.object({
    name: z.string(),                 // 정규화된 재료명 ('대파', '돼지고기 앞다리살')
    quantity: z.number(),
    unit: z.string(),                 // 'g', '개', '단', '큰술', '컵' 등
    category: z.enum(["채소", "육류", "수산", "유제품", "양념", "기타"]),
  })),
  prep: z.array(z.string()),          // 미리 해둘 것 (해동, 재우기, 불리기 등)
  steps: z.array(z.object({
    text: z.string(),
    minutes: z.number().int().nullable(),  // 이 단계 소요 시간, 없으면 null
  })),
  tips: z.array(z.string()),
});
```

`prep`은 데일리 리마인더에 들어가는 값이라 중요합니다. "닭 1kg 찬물에 30분 담가 핏물 빼기"처럼 **퇴근 전/직후에 미리 해두면 시간이 줄어드는 것**을 뽑아주세요. 없으면 빈 배열.

**참고 링크는 이 호출에서 만들지 않습니다.** 레시피 응답에 외부 URL을 생성하게 하지 마세요 — LLM은 그럴듯하게 생긴 죽은 링크를 지어냅니다. `reference_links`는 6.4절의 별도 경로로 채웁니다.

### 6.4 참고 링크 — 네이버 블로그 검색

**왜 네이버인가**: 한국 가정식 레시피는 네이버 블로그에 압도적으로 많은데, 네이버 블로그는 외부 검색엔진 색인이 부실해서 일반 웹 검색 도구로는 잘 잡히지 않습니다. 네이버 검색 API가 이 콘텐츠에 접근하는, 안정적이면서 약관에도 맞는 경로입니다.

확정 시 메뉴 5개 각각에 대해 수행합니다.

**1. 네이버 블로그 검색 API 호출**

```
GET https://openapi.naver.com/v1/search/blog.json?query={메뉴명}+레시피&display=20&sort=sim
헤더: X-Naver-Client-Id, X-Naver-Client-Secret
```

응답 `items[]`에서 `title`, `link`, `description`, `bloggername`, `postdate`를 씁니다. **`title`과 `description`에 `<b>` 강조 태그와 HTML 엔티티(`&amp;`, `&quot;` 등)가 섞여 오므로 반드시 제거하세요.**

**2. Claude로 3건 선별**

20건의 (제목 + 스니펫 + 블로거명 + 작성일) 목록을 넘겨 3건을 고르게 합니다. 구조화 출력을 씁니다.

```ts
const RefLinksSchema = z.object({
  links: z.array(z.object({
    title: z.string(),
    url: z.string(),
    blogger: z.string(),
    reason: z.string(),   // 왜 골랐는지 한 줄. 사용자에게 그대로 보여줌
  })).max(3),
});
```

선별 기준을 프롬프트에 명시하세요:
- 실제 조리 과정과 계량이 있는 글. **협찬·광고·맛집 방문기·제품 리뷰는 제외**
- 해당 메뉴와 정확히 일치하는 것 우선. 변형 레시피는 후순위
- 최신 글을 선호하되 절대 기준은 아님
- 조건에 맞는 글이 3건 미만이면 억지로 채우지 말고 그만큼만 반환

**3. `reference_links`에 저장**

**주의사항**

- **실패를 치명적으로 다루지 마세요.** API 오류·결과 0건·선별 실패 시 `reference_links`를 빈 배열로 두고 레시피 생성을 계속 진행합니다. 참고 링크 때문에 주간 확정 전체가 실패하면 안 됩니다
- **네이버 호출과 Claude 호출은 코드에서 분리하세요.** 네이버에서 결과를 받아 → Claude에 전달하는 순서입니다. Claude가 네이버를 직접 호출하게 만들지 마세요
- **블로그 본문을 스크래핑하지 마세요.** 링크와 스니펫만 씁니다. 네이버 블로그 본문은 iframe·봇 차단 때문에 안정적으로 가져올 수 없고, 한국 요리 블로그는 계량과 순서를 이미지에 박아두는 경우가 많아 HTML을 얻어도 정작 레시피가 없습니다. 재배포는 저작권 문제도 됩니다
- 검색 API는 하루 25,000회 무료입니다. 주당 5회 쓰는 용도라 여유롭지만 재시도를 무한 루프로 돌리지는 마세요

**사전 준비**: 네이버 개발자센터(developers.naver.com)에서 애플리케이션을 등록하고 **검색 API** 사용을 추가해야 `NAVER_CLIENT_ID` / `NAVER_CLIENT_SECRET`을 받습니다. 사용자가 직접 해야 하는 절차이므로, 해당 단계 작업 전에 키가 준비됐는지 확인하세요.

### 6.5 장보기 리스트 병합 (1회 호출)

5개 레시피의 `ingredients` 전체를 입력으로 주고, 병합된 리스트를 받습니다.

```ts
const ShoppingSchema = z.object({
  items: z.array(z.object({
    name: z.string(),
    quantity_text: z.string(),        // 합산 결과의 사람이 읽는 표기: '3단', '900g'
    category: z.enum(["채소", "육류", "수산", "유제품", "양념", "기타"]),
    used_in: z.array(z.number().int()),  // day_of_week 배열
  })),
});
```

**여기가 이 기능의 핵심입니다.** 대파가 세 요일에 걸쳐 나오면 한 줄로 합쳐야 실제로 쓸모가 있습니다. 단위가 다른 경우(`1/2단` vs `2대`)의 통합도 AI가 판단합니다. 단순 문자열 그룹핑으로 코드에서 처리하려 하지 마세요.

양념류(간장, 설탕, 소금 등 상비 품목)는 별도 카테고리로 묶어 리스트 맨 아래에 두세요 — 대개 집에 있어서 매번 살 필요가 없습니다.

---

## 7. 화면 명세

### 접근 제어 — 먼저 읽으세요

| 경로 | 인증 |
|---|---|
| `/vote/[token]` | **없음** (토큰만 검증) |
| `/plan/[week]` | **없음** |
| `/recipe/[id]` | **없음** |
| `/` 의 후보 생성 버튼, `/confirm` | `ADMIN_PASSPHRASE` |

**`/plan`과 `/recipe`에 인증을 걸지 마세요.** iMessage로 받은 링크를 폰에서 바로 열어야 하는 화면입니다. 여기에 암호를 걸면 제품이 동작하지 않습니다. 보호가 필요한 것은 "AI를 호출해 비용이 발생하는 액션"(후보 생성, 확정)뿐입니다.

`[week]`은 해당 주 월요일의 `YYYY-MM-DD` (KST 기준). `[id]`는 `meal_plans.id`.

### `/` — 이번 주 현황
확정 전이면 후보 생성 버튼과 공유 링크. 확정 후면 주간 식단표(`/plan/[이번주]`로 리다이렉트해도 됩니다). 오늘 요일을 강조.

이번 주 발송 큐 상태를 작게 표시하세요 — `pending` / `sent` / `failed` / `expired` 건수. 브리지는 맥북에서 조용히 도는 프로세스라, 안 왔을 때 원인을 확인할 곳이 여기밖에 없습니다.

### `/confirm` — 확정 (관리자)
- 후보 12개를 반응 수와 함께 표시. 좋아요가 많은 순으로 정렬하되, 누가 싫어요를 눌렀는지도 보이게
- 5개를 골라 월~금에 배정. 드래그까지 갈 필요 없이 각 후보에 요일 선택 드롭다운이면 충분합니다
- 확정 버튼 → 4.3절의 4단계를 순차 호출하며 진행률 표시
- 생성 중 이탈했다 돌아와도 이어서 진행할 수 있어야 합니다 (미완성 요일만 재개)

### `/vote/[token]` — 후보 선택 (공유 링크, 인증 없음)
- 첫 진입: 이름 선택 (아빠/엄마/첫째/둘째) → `localStorage`
- 후보 12개를 카드로. 메뉴명·설명·조리시간·주재료
- 좋아요/싫어요 토글
- 폰 세로 화면 기준으로 설계. 탭 타겟 최소 44px

### `/plan/[week]` — 주간 식단표 + 장보기 리스트
- 월~금 5개 메뉴, 각 카드에서 레시피로 이동
- 장보기 리스트: 카테고리별 그룹, 체크박스(서버 저장), 각 항목에 어느 요일에 쓰이는지 표시
- 마트에서 폰 들고 보는 화면입니다. 체크한 항목은 흐리게 처리하되 사라지지는 않게

### `/recipe/[id]` — 레시피 (주방용, 가장 중요)
- **큰 글씨.** 본문 최소 18px, 조리 단계 20px 이상
- 재료 섹션과 조리 단계 섹션을 명확히 분리
- 조리 단계는 번호 + 체크박스. 체크하면 흐려지고 다음 단계로 시선 유도
- 각 단계에 소요 시간이 있으면 표시
- **화면 꺼짐 방지** — Wake Lock API. 미지원 브라우저는 조용히 무시
- 상단에 "미리 해둘 것"(`prep`)을 눈에 띄게
- 하단에 참고 블로그 링크 최대 3건 — 제목, 블로거명, 선정 이유(`reason`)를 함께 표시. 새 탭으로 열기. `reference_links`가 비어 있으면 섹션 자체를 숨기세요 (빈 상태 문구 없이)
- 손에 물 묻은 채로 보는 화면입니다. 스크롤 외의 조작을 요구하지 마세요

### 관리자 인증
`ADMIN_PASSPHRASE`를 입력받아 httpOnly 쿠키를 굽는 방식으로 충분합니다. 사용자 계정 시스템을 만들지 마세요.

---

## 8. iMessage 전송 아키텍처

**전제**: 사용자는 맥북 1대를 들고 다니며, 상시 켜져 있는 Mac은 없습니다. 정시 도착은 보장되지 않으며, 이는 수용된 제약입니다.

### 8.1 구조

웹(Vercel)은 큐에 넣기만 하고, 맥북의 브리지가 꺼내서 보냅니다. 둘 사이의 유일한 접점은 `outbound_messages` 테이블입니다.

```
Vercel (Next.js)  →  Supabase outbound_messages  ←  맥북 브리지 (launchd)  →  osascript  →  Messages.app
```

### 8.2 브리지

레포 안에 `bridge/` 디렉터리로 둡니다. Vercel 배포 대상에서 제외하세요.

- `bridge/send.ts` — Node 스크립트. Supabase service role key로 접근
- 쿼리: `status = 'pending' AND scheduled_at <= now()`
- **중복 발송을 막으세요.** 꺼낸 즉시 `status='sending'`으로 원자적 UPDATE(조건부: `where status='pending'`)해서 선점한 뒤 발송하세요. launchd는 이전 인스턴스가 실행 중이면 새로 띄우지 않지만, 수동 실행과 겹칠 수 있습니다. 같은 메시지가 두 번 가는 건 눈에 띄는 버그입니다
- `sending` 상태로 10분 이상 멈춰 있는 행은 이전 실행이 죽은 것이므로 `pending`으로 되돌리세요
- 만료 규칙 — **보내지 않고 `expired`로 마킹**:
  - `kind = 'daily'`: `now() - scheduled_at > 6시간` (지난 저녁 메뉴는 무의미)
  - `kind = 'weekly'`: `now() - scheduled_at > 24시간` (식단표는 늦어도 유용하므로 관대하게)
- 발송:
  ```bash
  osascript -e 'tell application "Messages" to send "<body>" to chat id "<IMESSAGE_CHAT_ID>"'
  ```
  본문에 큰따옴표·백슬래시가 들어가므로 **셸 문자열 조립 대신 `execFile`로 인자를 분리해서 넘기세요.** AppleScript 문자열 이스케이프를 반드시 처리하세요
- 성공: `status='sent'`, `sent_at` 기록
- 실패: `attempts` 증가, 에러 저장. `attempts >= 3`이면 `status='failed'`
- 종료 코드와 로그를 남겨 문제 추적이 가능하게

### 8.3 스케줄링

`launchd` 사용. **`cron`을 쓰지 마세요.**

이유: 맥이 잠자기 상태로 예약 시각을 지나쳤을 때, `cron`은 그 실행을 그냥 건너뛰지만 `launchd`의 `StartInterval`/`StartCalendarInterval`은 **깨어난 직후 놓친 작업을 실행합니다.** 이 프로젝트에서는 이 차이가 "리마인더가 오냐 안 오냐"를 가릅니다.

- `bridge/com.yroh.mealplan.plist` 생성, `StartInterval` 300 (5분)
- `~/Library/LaunchAgents/`에 심볼릭 링크하고 `launchctl bootstrap` 하는 설치 스크립트(`bridge/install.sh`)를 함께 제공
- `bridge/README.md`에 설치 절차, `IMESSAGE_CHAT_ID` 찾는 법, 자동화 권한 허용 안내를 작성

`IMESSAGE_CHAT_ID` 찾는 법 (README에 포함):
```bash
sqlite3 ~/Library/Messages/chat.db \
  "select guid, ifnull(display_name,'(이름없음)') from chat where style=45;"
```
1:1 대화는 `style=45`, 그룹은 `style=43`입니다. `guid` 값이 그대로 `chat id`입니다. 터미널에 전체 디스크 접근 권한이 필요합니다.

### 8.4 메시지 본문

iMessage는 마크다운을 렌더링하지 않습니다. **평문으로 작성하세요.** 이모지는 섹션 구분 용도로만 절제해서 씁니다.

주간 확정본:
```
🍽 이번 주 저녁 (8/11~8/15)

월  소고기무국
화  닭볶음탕
수  제육볶음
목  김치찌개
금  카레라이스

🛒 장보기 18개
[채소] 무 1개, 대파 2단, 양파 3개, 감자 4개
[육류] 소고기 국거리 400g, 닭 1kg, 돼지 앞다리살 600g
[양념] 고춧가루, 다진마늘

전체 보기
https://...
```

데일리 리마인더:
```
🍳 오늘 저녁: 닭볶음탕 (40분)

미리 해둘 것
· 닭 1kg 찬물에 30분 담가 핏물 빼기
· 감자·당근 미리 썰어두면 20분 단축

레시피
https://...
```

본문은 **확정 시점에 완성해서 `body` 컬럼에 저장합니다.** 브리지는 문자열을 가공하지 않고 그대로 보냅니다. 전송 로직과 콘텐츠 로직을 섞지 마세요.

---

## 9. 범위에서 제외 (만들지 마세요)

- 재고 관리 / 냉장고 파먹기
- 영양소 분석, 칼로리 계산
- 가격 비교, 쇼핑몰 연동, 장보기 자동 주문
- 아침·점심 식단, 주말 식단
- 사용자 계정 시스템, 소셜 로그인
- 후보 자동 생성 스케줄러 (수동 버튼으로 충분)
- 알림 설정 화면 (시각은 코드 상수)
- 다국어

이 중 무엇도 없어도 1절의 문제는 해결됩니다. 넣으면 완성만 늦어집니다.

## 10. 환경 변수

```
# 웹 (Vercel)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
NAVER_CLIENT_ID=
NAVER_CLIENT_SECRET=
ADMIN_PASSPHRASE=
PUBLIC_BASE_URL=

# 브리지 (맥북 로컬, bridge/.env)
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
IMESSAGE_CHAT_ID=
```

`SUPABASE_SERVICE_ROLE_KEY`가 클라이언트 번들에 들어가지 않도록 주의하세요. `NEXT_PUBLIC_` 접두사가 붙은 것만 브라우저에 노출됩니다.

## 11. 작업 순서

한 번에 다 만들지 말고 아래 순서로 진행하고, 각 단계 끝에서 동작을 확인하세요.

1. 프로젝트 스캐폴딩, Supabase 스키마, `lib/dates.ts`·`lib/kst.ts` 이식 + KST 테스트 통과
2. 후보 생성 (Claude API + 구조화 출력) → DB 저장. 결과를 눈으로 확인
3. 공유 링크 투표 화면
4. 확정 화면(`/confirm`) + 4.3절의 4단계 생성 파이프라인. **한 요청에 몰아넣지 말 것**
5. 레시피 화면 (주방용). **여기에 가장 많은 시간을 쓰세요**
6. 식단표 + 장보기 리스트 화면
7. 발송 큐 적재 + 본문 생성
8. 브리지 스크립트 + launchd + 설치 문서
9. Vercel 배포

## 12. 완료 기준

- [ ] 후보 12개가 최근 4주 메뉴와 겹치지 않게 생성됨
- [ ] 공유 링크를 폰으로 열어 4명이 각자 반응을 남길 수 있음
- [ ] 확정 시 5개 레시피와 병합된 장보기 리스트가 생성됨
- [ ] 확정 진행 중 새로고침해도 이미 만들어진 요일은 다시 생성하지 않고 이어서 진행됨
- [ ] 같은 주를 재확정하면 이전 데이터가 정리되고, 이미 발송된 메시지는 남아 있음
- [ ] 장보기 리스트에서 동일 재료가 한 줄로 합쳐져 있음
- [ ] 레시피 하단의 참고 블로그 링크가 실제로 열리고, 광고성 글이 아닌 조리 과정이 있는 글임
- [ ] 네이버 API 키를 일부러 틀리게 넣어도 확정 절차가 완료되고 참고 링크만 비어 있음
- [ ] 레시피 화면이 주방에서 폰으로 보기에 충분히 크고, 화면이 꺼지지 않음
- [ ] `outbound_messages`에 6건이 올바른 KST 시각으로 적재됨
- [ ] 브리지 스크립트를 수동 실행하면 실제로 iMessage가 도착함
- [ ] iMessage로 받은 링크를 폰에서 열면 암호 입력 없이 바로 레시피가 보임
- [ ] 브리지를 두 번 연달아 실행해도 같은 메시지가 두 번 가지 않음
- [ ] 맥을 닫았다 열면 밀린 메시지가 전송되고, 6시간 초과한 데일리는 `expired` 처리됨
- [ ] `npm run test` 통과, `npm run build` 성공

## 13. 주의사항

- **실제 발송 테스트는 상대방에게 진짜 메시지가 갑니다.** 개발 중에는 본인 계정 1:1 대화방(`나에게 보내기`)의 `chat id`를 쓰고, 완성 후 실제 대화방으로 바꾸세요
- 마이그레이션 SQL은 파일로 작성만 하고 직접 실행하지 마세요. 사용자가 직접 실행합니다
- 조리 단계나 재료 분량을 하드코딩된 예시로 채우지 마세요. 전부 AI 생성 결과여야 합니다
