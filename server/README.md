# LIVE. 인증 서버 (Cloudflare Workers)

복사 전에 IP를 확인하고, 확인된 사람에게만 코드를 내려주는 서버입니다. 무료 플랜으로 운영할 수 있습니다.

## 하는 일

- `POST /verify` `{ "ip": "203.0.113.7" }`
  입력한 IPv4와 실제 접속 IP(`CF-Connecting-IP`)를 서버에서 비교합니다. 맞으면 30분짜리 서명 토큰을 줍니다.
- `GET /code/<모션 id>/react.jsx` (또는 `js.html`), 헤더 `Authorization: Bearer <토큰>`
  토큰 서명, 만료, IP를 다시 확인한 뒤 KV에 저장된 코드를 돌려줍니다.
- `GET /health` 상태 확인용입니다.
- 같은 IP에서 1분에 20번이 넘게 요청하면 막습니다 (`RL` KV가 있을 때).

IP는 비교에만 쓰고 저장하지 않습니다. 요청 횟수 제한용 키만 60초 동안 남습니다.

## 설치

```sh
cd server
npm i -g wrangler
wrangler login
wrangler kv namespace create CODE
wrangler kv namespace create RL
```

두 명령이 출력한 `id`를 `wrangler.toml`의 `PUT_..._HERE` 자리에 넣습니다.

```sh
wrangler secret put SECRET
wrangler deploy
sh upload.sh
```

`SECRET`은 길고 무작위인 문자열을 넣으세요. 토큰 서명에 쓰입니다.
`upload.sh`는 `../motions/*/`의 코드를 KV에 올립니다. 다른 폴더를 올리려면 `sh upload.sh /경로/폴더`처럼 지정합니다. 키 전용 모션(Code Assemble, Earth Link, Rain Reveal)은 공개 저장소에 없으니, 그 폴더를 따로 지정해서 올리면 됩니다.

## 사이트와 연결

`motions/index.html`의 `const API_BASE = "";`에 배포된 주소를 넣습니다.

```js
const API_BASE = "https://live-gate.<계정>.workers.dev";
```

- 비어 있으면: 지금처럼 브라우저에서 ipify로 확인하고, 코드는 공개 파일에서 읽습니다.
- 넣으면: 서버로 확인하고, 코드는 인증 후 서버에서만 받아옵니다. 인증 전에는 코드 박스가 비어 있습니다.

서버 모드로 바꾸면 코드가 공개 파일에 남아 있을 필요가 없습니다. 진짜로 막으려면 `motions/<id>/react.jsx`, `js.html`을 저장소에서 빼고, 미리보기용 파일은 코드 일부만 보이도록 따로 두세요. 개인정보 처리방침 3번도 "우리 서버가 IP를 비교한다"로 고쳐야 합니다.

## 주의

- 접속이 IPv6로 들어오면 `CF-Connecting-IP`가 IPv6가 되어, 사용자가 입력한 IPv4와 맞지 않습니다. 커스텀 도메인(예: `gate.csrift.xyz`)에 붙이고 그 영역의 IPv6 호환을 끄면 IPv4로만 들어옵니다. 대시보드 Network 메뉴에 없으면 API로 끌 수 있습니다: `PATCH /zones/<zone_id>/settings/ipv6` `{"value":"off"}`.
- VPN, 회사·학교처럼 IP를 여럿이 공유하는 환경에서는 인증이 되더라도 같은 IP의 다른 사람도 통과합니다.
- AI 프롬프트 버튼은 공개 파일 주소를 넣어 줍니다. 서버 모드에서 공개 파일을 빼면 프롬프트에 코드를 직접 넣는 방식으로 바꿔야 합니다.
