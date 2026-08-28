// lib/naver.ts — 네이버 블로그 검색(SPEC 6.4).
//
// 왜 네이버인가: 한국 가정식 레시피는 네이버 블로그에 압도적으로 많은데, 네이버 블로그는
// 외부 검색엔진 색인이 부실해서 일반 웹 검색으로는 잘 잡히지 않는다. 검색 API가 이 콘텐츠에
// 닿는, 안정적이면서 약관에도 맞는 경로다.
//
// 본문은 절대 긁지 않는다. 링크와 요약만 쓴다 — 네이버 블로그 본문은 iframe·봇 차단으로
// 안정적으로 가져올 수 없고, 한국 요리 블로그는 계량과 순서를 이미지에 박아두는 경우가 많아
// HTML을 얻어도 정작 레시피가 없다. 재배포는 저작권 문제도 된다.
import 'server-only'
import type { BlogSearchResult } from '@/lib/anthropic'

const ENDPOINT = 'https://openapi.naver.com/v1/search/blog.json'
const TIMEOUT_MS = 8000

type NaverItem = {
  title?: string
  link?: string
  description?: string
  bloggername?: string
  postdate?: string
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&nbsp;': ' ',
}

/**
 * 네이버 검색 결과의 title·description에서 강조 태그와 HTML 엔티티를 걷어낸다.
 *
 * 응답에는 검색어가 `<b>대파</b>`처럼 감싸여 오고 `&amp;` 같은 엔티티가 섞인다. 이걸 그대로
 * Claude에 넘기면 모델이 태그를 제목의 일부로 읽고, 그대로 화면에 뿌리면 사용자에게
 * `<b>` 문자가 보인다.
 */
export function stripHtml(raw: string): string {
  const withoutTags = raw.replace(/<[^>]*>/g, '')
  const decoded = withoutTags.replace(
    /&(?:amp|lt|gt|quot|apos|nbsp|#39);/g,
    (m) => ENTITIES[m] ?? m
  )
  return decoded.replace(/\s+/g, ' ').trim()
}

/** 'YYYYMMDD' → 'YYYY-MM-DD'. 형식이 다르면 원본을 그대로 돌려준다(표시용일 뿐이므로). */
export function formatPostdate(raw: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(raw)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : raw
}

/**
 * 메뉴 이름으로 블로그를 검색한다.
 *
 * 실패를 치명적으로 다루지 않는다(SPEC 6.4). 키가 없거나 API가 죽었거나 응답 형태가 바뀌어도
 * 예외를 던지지 않고 빈 배열을 돌려준다 — 참고 링크는 부가 기능이고, 이것 때문에 주간 확정
 * 전체가 실패하면 안 된다. 다만 원인을 모르면 고칠 수 없으므로 로그는 남긴다.
 */
export async function searchBlogs(menuName: string): Promise<BlogSearchResult[]> {
  const id = process.env.NAVER_CLIENT_ID
  const secret = process.env.NAVER_CLIENT_SECRET
  if (!id || !secret) {
    console.warn('[naver] NAVER_CLIENT_ID/SECRET 미설정 — 참고 링크를 건너뜁니다.')
    return []
  }

  const url = `${ENDPOINT}?query=${encodeURIComponent(`${menuName} 레시피`)}&display=20&sort=sim`

  try {
    const res = await fetch(url, {
      headers: { 'X-Naver-Client-Id': id, 'X-Naver-Client-Secret': secret },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })

    if (!res.ok) {
      console.warn(`[naver] 검색 실패 (${res.status}): ${await res.text().catch(() => '')}`)
      return []
    }

    const json: unknown = await res.json()
    const items = (json as { items?: NaverItem[] })?.items
    if (!Array.isArray(items)) {
      console.warn('[naver] 예상과 다른 응답 형태 — 참고 링크를 건너뜁니다.')
      return []
    }

    return items
      .filter((it): it is NaverItem & { link: string } => typeof it.link === 'string')
      .map((it) => ({
        title: stripHtml(it.title ?? ''),
        url: it.link,
        blogger: stripHtml(it.bloggername ?? ''),
        snippet: stripHtml(it.description ?? ''),
        postdate: formatPostdate(it.postdate ?? ''),
      }))
  } catch (err) {
    // AbortSignal.timeout은 TimeoutError를 던진다. 네트워크 오류도 여기로 온다.
    console.warn('[naver] 검색 중 오류 — 참고 링크를 건너뜁니다:', err)
    return []
  }
}
