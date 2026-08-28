# 발송 브리지

웹앱(Vercel)은 보낼 메시지를 Supabase의 `outbound_messages` 테이블에 넣기만 합니다. 실제로
iMessage를 보내는 건 맥북에서 도는 이 스크립트입니다. Apple은 iMessage 발송 API를 제공하지
않기 때문에, macOS의 Messages.app을 AppleScript로 조작하는 방법밖에 없습니다.

```
Vercel (Next.js)  →  Supabase outbound_messages  ←  브리지 (launchd)  →  osascript  →  Messages.app
```

## 왜 정시에 안 올 수도 있나

맥북을 들고 다니는 환경이라 예약 시각에 맥이 꺼져 있거나 잠들어 있을 수 있습니다. 그때는
발송되지 않고 큐에 남았다가, 맥이 깨어난 뒤 다음 실행에서 나갑니다.

`cron`이 아니라 `launchd`를 쓰는 이유가 이것입니다. 잠자기로 예약 시각을 지나쳤을 때
`cron`은 그 실행을 그냥 건너뛰지만, `launchd`는 깨어난 직후 한 번 실행합니다.

너무 늦은 메시지는 보내지 않고 버립니다 — 데일리 리마인더는 6시간, 주간 식단표는 24시간이
기준입니다. 밤 11시에 도착하는 "오늘 저녁 뭐 하세요"는 도움이 안 되니까요.

## 설치

### 1. 보낼 대상 정하기

`IMESSAGE_CHAT_ID`는 두 형태를 받습니다. 세미콜론 포함 여부로 구분합니다.

**(가) 주소 — 1:1 대화라면 이쪽이 간단합니다**

```
IMESSAGE_CHAT_ID=yroh1@konai.com
IMESSAGE_CHAT_ID=+821012345678
```

상대의 iMessage 주소(Apple ID 이메일 또는 전화번호)를 그대로 씁니다. 대화방이 아직 없으면
첫 발송이 만들어줍니다. 대화방을 나중에 삭제해도 계속 동작한다는 게 장점입니다.

**(나) 대화방 GUID — 그룹 대화는 이 방법뿐입니다**

```bash
sqlite3 ~/Library/Messages/chat.db \
  "select guid, ifnull(display_name,'(이름없음)') from chat where style=43;"   # 43=그룹, 45=1:1
```

`guid` 값을 그대로 넣습니다. `unable to open database file`이 나오면 터미널에 **전체 디스크
접근 권한**이 필요합니다: 시스템 설정 → 개인정보 보호 및 보안 → 전체 디스크 접근 권한.

> **개발 중에는 본인 주소를 쓰세요.** 실제 발송 테스트는 상대방에게 진짜 메시지가 갑니다.
> 본인 주소로 동작을 확인한 뒤 실제 대상으로 바꾸세요.

### 2. `bridge/.env` 만들기

```
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
IMESSAGE_CHAT_ID=yroh1@konai.com
```

service role 키입니다(anon 키가 아닙니다). 이 파일은 맥북 안에만 두고 커밋하지 마세요 —
`.gitignore`에 이미 들어 있습니다.

### 3. 수동으로 한 번 돌려보기

```bash
node --env-file-if-exists=bridge/.env bridge/send.ts
```

- 첫 실행 때 **자동화 권한** 허용 창이 뜹니다. "터미널이 Messages를 제어하도록 허용"에
  동의해야 발송됩니다. 거부하면 계속 실패로 기록됩니다.
- 보낼 게 없으면 `보낼 메시지가 없습니다`만 찍고 끝납니다. 정상입니다.

### 4. launchd에 등록

```bash
bash bridge/install.sh
```

5분마다 실행됩니다. 로그는 `bridge/bridge.log`에 쌓입니다.

지금 바로 한 번 실행:

```bash
launchctl kickstart -p gui/$(id -u)/com.mealplan.bridge
```

해제:

```bash
bash bridge/install.sh --uninstall
```

## 문제가 생겼을 때

웹앱 메인 화면 하단에 이번 주 발송 상태가 나옵니다. `failed`가 보이면 원인이 함께 적혀
있습니다. 그다음은 `bridge/bridge.log`를 보세요.

| 증상 | 원인 |
|---|---|
| `AppleEvent 시간이 초과되었습니다 (-1712)` | 자동화 권한 창이 화면에서 응답을 기다리는 중입니다. 허용을 누르거나, 시스템 설정 → 개인정보 보호 및 보안 → 자동화에서 터미널 아래 Messages를 켜세요 |
| `Not authorized to send Apple events` | 위와 같음 |
| `Can't get chat id ...` | GUID가 틀렸거나 그 대화방이 사라짐. 주소 형태로 바꾸면 대화방이 없어도 동작합니다 |
| `Can't get participant ...` | 주소가 틀렸거나 상대가 iMessage 사용자가 아닙니다 |
| 계속 `pending`에 머묾 | launchd가 안 돌고 있음. `launchctl print gui/$(id -u)/com.mealplan.bridge`로 확인 |
| 로그가 비어 있음 | plist의 경로가 틀렸을 수 있음. `install.sh`를 다시 실행 |

3회 실패하면 `failed`로 바꾸고 재시도를 멈춥니다. 자동화 권한처럼 스스로 낫지 않는 문제를
5분마다 영원히 두드리지 않기 위해서입니다. 원인을 고친 뒤에는 해당 주를 다시 확정하면
큐가 새로 만들어집니다.
