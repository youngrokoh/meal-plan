// bridge/send.ts — 발송 큐를 비우는 맥북 쪽 프로세스.
//
// 웹(Vercel)은 outbound_messages에 넣기만 하고, 이 스크립트가 꺼내서 Messages.app으로
// 보낸다. 둘 사이의 유일한 접점은 그 테이블이다.
//
// 실행: node --env-file-if-exists=bridge/.env bridge/send.ts
// (Node 25는 .ts를 그대로 실행한다. 별도 빌드 단계가 없다.)
//
// launchd가 5분마다 호출한다. 맥이 잠자기로 예약 시각을 지나쳤으면 깨어난 직후 한 번
// 실행되므로, 밀린 메시지가 그때 나간다.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import { isExpired, shouldReclaim, type MessageKind } from './policy.ts'

const execFileAsync = promisify(execFile)

// osascript에 본문을 argv로 넘긴다. AppleScript 문자열 리터럴에 본문을 끼워 넣으면
// 따옴표·백슬래시를 이스케이프해야 하고, 줄바꿈은 리터럴에 아예 들어가지 못한다.
// argv로 넘기면 그 문제가 전부 사라진다 — 본문을 손대지 않고 그대로 보낸다.
//
// 대상은 두 형태를 받는다:
//   - 대화방 GUID (`iMessage;-;+8210...`) — 이미 있는 대화방에 보낸다. 안정적이라 기본이다.
//   - 주소 (`someone@example.com`, `+8210...`) — 대화방이 아직 없을 때 쓴다. 첫 발송이
//     대화방을 만들어주므로, 그 뒤에는 GUID로 바꿔두는 편이 낫다.
// 세미콜론 포함 여부로 구분한다 — GUID에는 항상 들어가고 주소에는 들어갈 수 없다.
const APPLESCRIPT = `on run argv
  set msgText to item 1 of argv
  set target to item 2 of argv
  tell application "Messages"
    if target contains ";" then
      send msgText to chat id target
    else
      set acct to 1st account whose service type = iMessage
      send msgText to participant target of acct
    end if
  end tell
end run`

const SEND_TIMEOUT_MS = 30_000
const MAX_ATTEMPTS = 3

type Row = {
  id: string
  kind: MessageKind
  scheduled_at: string
  body: string
  attempts: number
  claimed_at: string | null
  status: string
}

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    console.error(`[bridge] 환경변수 ${name}가 없습니다. bridge/.env를 확인하세요.`)
    process.exit(1)
  }
  return value
}

const db = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
})
const CHAT_ID = requireEnv('IMESSAGE_CHAT_ID')

/**
 * 죽은 선점을 pending으로 되돌린다.
 *
 * 이전 실행이 발송 도중 죽으면(맥이 잠들거나 프로세스가 죽거나) 행이 'sending'인 채로 남아
 * 영영 처리되지 않는다. 다만 방금 선점한 것까지 되돌리면 동시 실행 시 같은 메시지를 두 번
 * 보내게 되므로, 충분히 오래된 것만 회수한다.
 */
async function reclaimStale(now: Date): Promise<void> {
  const { data, error } = await db
    .from('outbound_messages')
    .select('id, claimed_at')
    .eq('status', 'sending')
  if (error) throw new Error(`선점 회수 조회 실패: ${error.message}`)

  const stale = (data ?? []).filter((r) => shouldReclaim(r.claimed_at as string | null, now))
  if (stale.length === 0) return

  const { error: updateError } = await db
    .from('outbound_messages')
    .update({ status: 'pending', claimed_at: null })
    .in(
      'id',
      stale.map((r) => r.id)
    )
  if (updateError) throw new Error(`선점 회수 실패: ${updateError.message}`)
  console.log(`[bridge] 멈춰 있던 ${stale.length}건을 다시 대기 상태로 돌렸습니다.`)
}

/**
 * pending 한 건을 원자적으로 선점한다.
 *
 * `.eq('status', 'pending')` 조건이 붙은 UPDATE라, 두 프로세스가 같은 행을 동시에 노려도
 * 하나만 성공한다(진 쪽은 0행 반환). launchd는 이전 인스턴스가 살아 있으면 새로 띄우지
 * 않지만, 수동 실행과 겹칠 수 있어서 이 보호가 필요하다. 중복 발송은 눈에 띄는 버그다.
 */
async function claim(row: Row, now: Date): Promise<boolean> {
  const { data, error } = await db
    .from('outbound_messages')
    .update({ status: 'sending', claimed_at: now.toISOString() })
    .eq('id', row.id)
    .eq('status', 'pending')
    .select('id')
  if (error) throw new Error(`선점 실패: ${error.message}`)
  return (data ?? []).length > 0
}

async function sendOne(row: Row): Promise<void> {
  try {
    await execFileAsync('osascript', ['-e', APPLESCRIPT, row.body, CHAT_ID], {
      timeout: SEND_TIMEOUT_MS,
    })
    const { error } = await db
      .from('outbound_messages')
      .update({ status: 'sent', sent_at: new Date().toISOString(), error: null })
      .eq('id', row.id)
    if (error) throw new Error(`발송 후 상태 저장 실패: ${error.message}`)
    console.log(`[bridge] 발송 완료: ${row.kind} (${row.id})`)
  } catch (err) {
    const attempts = row.attempts + 1
    const message = err instanceof Error ? err.message : String(err)
    // 3회까지는 다음 주기에 다시 시도한다. 자동화 권한 미허용처럼 스스로 낫지 않는 문제도
    // 있으므로 무한히 재시도하지는 않는다 — failed로 두면 웹 화면의 발송 상태에 드러난다.
    const status = attempts >= MAX_ATTEMPTS ? 'failed' : 'pending'
    await db
      .from('outbound_messages')
      .update({ status, attempts, claimed_at: null, error: message.slice(0, 500) })
      .eq('id', row.id)
    console.error(`[bridge] 발송 실패 (${attempts}/${MAX_ATTEMPTS}, ${status}): ${message}`)
  }
}

async function main(): Promise<void> {
  const now = new Date()

  await reclaimStale(now)

  const { data, error } = await db
    .from('outbound_messages')
    .select('id, kind, scheduled_at, body, attempts, claimed_at, status')
    .eq('status', 'pending')
    .lte('scheduled_at', now.toISOString())
    .order('scheduled_at', { ascending: true })
  if (error) throw new Error(`발송 대상 조회 실패: ${error.message}`)

  const due = (data ?? []) as Row[]
  if (due.length === 0) {
    console.log('[bridge] 보낼 메시지가 없습니다.')
    return
  }

  const expired = due.filter((r) => isExpired(r.kind, r.scheduled_at, now))
  if (expired.length > 0) {
    const { error: expireError } = await db
      .from('outbound_messages')
      .update({ status: 'expired' })
      .in(
        'id',
        expired.map((r) => r.id)
      )
    if (expireError) throw new Error(`만료 처리 실패: ${expireError.message}`)
    console.log(`[bridge] 너무 오래된 ${expired.length}건은 보내지 않고 만료 처리했습니다.`)
  }

  const sendable = due.filter((r) => !isExpired(r.kind, r.scheduled_at, now))

  for (const row of sendable) {
    if (!(await claim(row, now))) {
      console.log(`[bridge] 다른 실행이 이미 가져간 메시지입니다: ${row.id}`)
      continue
    }
    await sendOne(row)
  }
}

main().catch((err) => {
  console.error('[bridge] 실행 중 오류:', err)
  process.exit(1)
})
