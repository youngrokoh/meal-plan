-- 0001_init.sql — meal-plan 초기 스키마
--
-- 실행: Supabase 대시보드 > SQL Editor에 붙여넣고 실행하세요.
-- (SPEC 13절: 마이그레이션은 파일로만 작성하고 직접 실행하지 않습니다.)
--
-- RLS 방침: 모든 테이블에 RLS를 켜되 정책은 하나도 만들지 않습니다. 즉 anon·authenticated
-- 역할은 어떤 행도 읽거나 쓸 수 없습니다. 이 앱의 DB 접근은 전부 서버(서버 컴포넌트·서버
-- 액션)에서 service role 키로 이뤄지며, service role은 RLS를 우회합니다.
--
-- 공유 링크로 열리는 투표 화면도 마찬가지입니다 — 브라우저가 Supabase에 직접 붙지 않고,
-- 서버가 토큰을 검증한 뒤 대신 읽고 씁니다. 브라우저에 DB 자격증명을 내보내지 않으므로
-- "토큰을 아는 사람만 그 주의 후보를 본다"는 규칙을 정책 언어가 아니라 서버 코드 한 곳에서
-- 강제할 수 있고, 정책을 잘못 써서 다른 주의 데이터까지 열리는 사고가 생길 여지가 없습니다.

-- 메뉴 후보 ------------------------------------------------------------------
create table if not exists menu_candidates (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,                    -- KST 기준 월요일
  name text not null,
  description text not null,                   -- 한 줄 설명 (왜 이 메뉴인지)
  cuisine text not null check (cuisine in ('한식', '양식', '중식', '일식', '기타')),
  cook_minutes int not null check (cook_minutes > 0),
  main_ingredients jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists menu_candidates_week_idx on menu_candidates (week_start);

-- 가족 반응 ------------------------------------------------------------------
create table if not exists votes (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references menu_candidates (id) on delete cascade,
  voter text not null check (voter in ('아빠', '엄마', '첫째', '둘째')),
  reaction text not null check (reaction in ('like', 'dislike')),
  created_at timestamptz not null default now(),
  -- 1인 1반응. 마음이 바뀌면 새 행을 쌓지 않고 upsert로 덮어쓴다.
  unique (candidate_id, voter)
);
create index if not exists votes_candidate_idx on votes (candidate_id);

-- 확정된 식단 ----------------------------------------------------------------
create table if not exists meal_plans (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  day_of_week int not null check (day_of_week between 1 and 5),  -- 1=월 … 5=금
  candidate_id uuid not null references menu_candidates (id),
  -- 확정 직후에는 null이고, 요일별 생성 단계(SPEC 4.3의 2단계)에서 채워진다.
  -- 진행률은 이 컬럼이 null이 아닌 행 수로 계산하므로 별도 상태 테이블이 필요 없다.
  recipe jsonb,
  reference_links jsonb not null default '[]'::jsonb,
  confirmed_at timestamptz not null default now(),
  unique (week_start, day_of_week)
);
create index if not exists meal_plans_week_idx on meal_plans (week_start);

-- 장보기 리스트 --------------------------------------------------------------
create table if not exists shopping_items (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  name text not null,
  quantity_text text not null,                 -- '2단', '400g' 등 사람이 읽는 표기
  category text not null check (category in ('채소', '육류', '수산', '유제품', '양념', '기타')),
  used_in jsonb not null default '[]'::jsonb,  -- int[] (day_of_week 배열)
  checked boolean not null default false,
  -- 재확정 시 같은 재료가 중복 삽입되지 않도록. upsert 대상 제약이기도 하다.
  unique (week_start, name)
);
create index if not exists shopping_items_week_idx on shopping_items (week_start);

-- 발송 큐 --------------------------------------------------------------------
create table if not exists outbound_messages (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  kind text not null check (kind in ('weekly', 'daily')),
  scheduled_at timestamptz not null,
  body text not null,                          -- 완성된 평문. 브리지는 가공하지 않는다.
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed', 'expired')),
  attempts int not null default 0,
  claimed_at timestamptz,                      -- 'sending'으로 선점한 시각 (죽은 선점 회수용)
  sent_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
-- 브리지가 5분마다 도는 쿼리(status + scheduled_at)를 그대로 태운다.
create index if not exists outbound_messages_due_idx
  on outbound_messages (status, scheduled_at);
create index if not exists outbound_messages_week_idx on outbound_messages (week_start);

-- 공유 링크 ------------------------------------------------------------------
create table if not exists share_links (
  token text primary key,                      -- URL-safe 랜덤 문자열
  week_start date not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists share_links_week_idx on share_links (week_start);

-- RLS ------------------------------------------------------------------------
-- 정책을 만들지 않는다 = anon/authenticated는 전부 차단. service role만 통과한다.
alter table menu_candidates enable row level security;
alter table votes enable row level security;
alter table meal_plans enable row level security;
alter table shopping_items enable row level security;
alter table outbound_messages enable row level security;
alter table share_links enable row level security;
