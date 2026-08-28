import type { Metadata, Viewport } from 'next'
import { missingRequiredEnv } from '@/lib/env'
import { SetupGuide } from '@/components/SetupGuide'
import './globals.css'

export const metadata: Metadata = {
  title: '우리집 저녁',
  description: '주간 저녁 식단, 레시피, 장보기 리스트',
}

export const viewport: Viewport = {
  // 주방에서 폰으로 보는 화면이 있다. 사용자가 확대할 수 있어야 하므로 maximumScale을
  // 막지 않는다 — 접근성을 위해 확대를 잠그는 것은 하지 않는다.
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfaf7' },
    { media: '(prefers-color-scheme: dark)', color: '#1c1917' },
  ],
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  // 이 앱의 모든 화면이 DB를 읽는다. 환경변수가 없으면 페이지마다 다른 곳에서 예외가 터지므로
  // 여기서 한 번에 잡아 안내 화면으로 바꾼다.
  const missing = missingRequiredEnv()

  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full">
        {missing.length > 0 ? <SetupGuide missing={missing} /> : children}
      </body>
    </html>
  )
}
