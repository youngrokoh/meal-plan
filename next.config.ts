import path from 'node:path'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  turbopack: {
    // 홈 디렉터리에 package-lock.json이 있으면 Turbopack이 그쪽을 워크스페이스 루트로
    // 잡으려다 경고를 내고 물러선다. 루트를 명시해 빌드가 실행 위치에 좌우되지 않게 한다.
    root: path.resolve(import.meta.dirname),
  },
  // bridge/는 맥북에서 돌아가는 별도 Node 스크립트다. Next 번들링 대상이 아니다.
  outputFileTracingExcludes: {
    '*': ['./bridge/**'],
  },
}

export default nextConfig
