// lib/types.ts — DB 행과 jsonb 컬럼의 형태. 스키마는 supabase/migrations/0001_init.sql.

export const CUISINES = ['한식', '양식', '중식', '일식', '기타'] as const
export type Cuisine = (typeof CUISINES)[number]

export const CATEGORIES = ['채소', '육류', '수산', '유제품', '양념', '기타'] as const
export type Category = (typeof CATEGORIES)[number]

export const VOTERS = ['아빠', '엄마', '첫째', '둘째'] as const
export type Voter = (typeof VOTERS)[number]

export type Reaction = 'like' | 'dislike'

export type MessageStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'expired'

export type MenuCandidate = {
  id: string
  week_start: string
  name: string
  description: string
  cuisine: Cuisine
  cook_minutes: number
  main_ingredients: string[]
  created_at: string
}

export type Vote = {
  id: string
  candidate_id: string
  voter: Voter
  reaction: Reaction
  created_at: string
}

export type Ingredient = {
  name: string
  quantity: number
  unit: string
  category: Category
}

export type RecipeStep = {
  text: string
  minutes: number | null
}

export type Recipe = {
  servings: string
  cook_minutes: number
  ingredients: Ingredient[]
  prep: string[]
  steps: RecipeStep[]
  tips: string[]
}

export type ReferenceLink = {
  title: string
  url: string
  blogger: string
  reason: string
}

export type MealPlan = {
  id: string
  week_start: string
  day_of_week: number
  candidate_id: string
  recipe: Recipe | null
  reference_links: ReferenceLink[]
  confirmed_at: string
}

export type ShoppingItem = {
  id: string
  week_start: string
  name: string
  quantity_text: string
  category: Category
  used_in: number[]
  checked: boolean
}

export type OutboundMessage = {
  id: string
  week_start: string
  kind: 'weekly' | 'daily'
  scheduled_at: string
  body: string
  status: MessageStatus
  attempts: number
  claimed_at: string | null
  sent_at: string | null
  error: string | null
  created_at: string
}

export type ShareLink = {
  token: string
  week_start: string
  expires_at: string
  created_at: string
}

/** 후보 + 그 후보에 달린 반응. 투표 화면과 확정 화면에서 함께 쓴다. */
export type CandidateWithVotes = MenuCandidate & { votes: Vote[] }

/** 식단 한 칸 + 메뉴 정보. 조인해서 화면에 넘긴다. */
export type MealPlanWithCandidate = MealPlan & { candidate: MenuCandidate }
