// 네이버 검색 응답은 검색어를 <b>로 감싸고 HTML 엔티티를 섞어서 준다. 이걸 안 걷어내면
// Claude가 태그를 제목의 일부로 읽고, 화면에는 `<b>` 문자가 그대로 보인다.
import { describe, expect, it } from 'vitest'
import { formatPostdate, stripHtml } from '@/lib/naver'

describe('stripHtml', () => {
  it('강조 태그를 제거한다', () => {
    expect(stripHtml('맛있는 <b>닭볶음탕</b> 만들기')).toBe('맛있는 닭볶음탕 만들기')
  })

  it('HTML 엔티티를 되돌린다', () => {
    expect(stripHtml('제육 &amp; 쌈밥')).toBe('제육 & 쌈밥')
    expect(stripHtml('&quot;진짜&quot; 비법')).toBe('"진짜" 비법')
    expect(stripHtml('엄마&#39;s 레시피')).toBe("엄마's 레시피")
  })

  it('연속 공백과 앞뒤 공백을 정리한다', () => {
    expect(stripHtml('  닭볶음탕   레시피  ')).toBe('닭볶음탕 레시피')
    expect(stripHtml('한줄\n두줄')).toBe('한줄 두줄')
  })

  it('태그와 엔티티가 섞여 있어도 처리한다', () => {
    expect(stripHtml('<b>김치찌개</b> &amp; <b>계란말이</b>')).toBe('김치찌개 & 계란말이')
  })

  it('빈 문자열을 안전하게 처리한다', () => {
    expect(stripHtml('')).toBe('')
  })
})

describe('formatPostdate', () => {
  it('YYYYMMDD를 YYYY-MM-DD로 바꾼다', () => {
    expect(formatPostdate('20260810')).toBe('2026-08-10')
  })

  it('형식이 다르면 원본을 그대로 둔다 (표시용일 뿐이라 실패시키지 않는다)', () => {
    expect(formatPostdate('')).toBe('')
    expect(formatPostdate('2026-08-10')).toBe('2026-08-10')
  })
})
