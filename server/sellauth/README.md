# SellAuth Dynamic Delivery 백엔드

SellAuth에서 결제가 끝나면 SellAuth가 이 서버를 호출하고, 서버는 상품을 지급한 뒤 지급 내용을 응답으로 돌려줍니다. 그 응답이 구매자에게 그대로 전달됩니다(한 줄에 하나씩).

- 실행 환경: Cloudflare Workers + D1(SQLite), 무료 플랜으로 가능
- 엔드포인트: `POST /api/webhooks/sellauth`
- 지급 종류(변형 ID별로 지정): `license` 라이선스 키 발급, `credits` 크레딧 충전, `tier` 유료 등급 부여
- 구매자 매칭: 커스텀 필드 `user_id`(이름은 `USER_ID_FIELD`로 변경 가능)가 있으면 그 회원, 없으면 결제 이메일과 같은 회원. 라이선스 키는 회원이 없어도 이메일 기준으로 발급됩니다.

## 처리 순서

1. 본문 크기 제한(64KB) 확인
2. `X-Signature` 검증: 받은 본문 그대로를 `SELLAUTH_WEBHOOK_SECRET`로 HMAC-SHA256 한 값(hex)과 비교합니다. 상수 시간 비교를 쓰고, SellAuth 예제처럼 JSON을 다시 직렬화한 값도 허용합니다.
3. 타임스탬프 헤더가 있으면 5분(`TIMESTAMP_TOLERANCE_SEC`)이 지난 요청은 거절합니다.
4. 이벤트가 `INVOICE.ITEM.DELIVER-DYNAMIC`이 아니면 지급하지 않고 202를 돌려줍니다.
5. 페이로드에 인보이스 상태가 있고 `completed`/`paid` 계열이 아니면 409로 거절합니다(생성됨·대기·취소·실패·환불은 지급 안 함).
6. 필수 필드(인보이스 ID, 아이템 ID, 변형 ID, 이메일 또는 user_id, 수량 1–100)와 상품 매핑을 확인합니다.
7. 중복 방지: `인보이스ID:아이템ID`를 기본키로 `deliveries`에 먼저 자리를 잡습니다.
   - 이미 지급됨: 처음 지급한 내용을 그대로 다시 돌려줍니다. 새로 발급하지 않습니다.
   - 처리 중(동시 요청): 409를 돌려줍니다. SellAuth가 나중에 다시 시도합니다.
   - 실패했거나 2분 넘게 멈춘 기록: 다시 가져와 처리합니다.
8. 회원 조회 → 지급(키 생성, 크레딧 증가, 등급 변경) → 지급 이력과 `delivered` 상태 저장을 한 번의 D1 배치(트랜잭션)로 처리합니다. 하나라도 실패하면 전부 취소되고, 기록은 `failed`로 남습니다.
9. 모든 단계는 요청 ID(`X-Request-Id` 응답 헤더)와 함께 JSON 로그로 남습니다. `wrangler tail`이나 Workers Logs에서 볼 수 있습니다.

## 응답 상태 코드

| 코드 | 의미 | SellAuth에서 할 일 |
|---|---|---|
| 200 | 지급 완료(또는 같은 주문 재전송) | 없음 |
| 202 | 다른 이벤트라 무시 | 없음 |
| 400 | 필수 필드 누락, 잘못된 값 | 페이로드 확인 |
| 401 | 서명 없음, 서명 불일치, 오래된 요청 | 시크릿 확인 |
| 409 | 미결제 상태이거나 같은 주문을 처리하는 중 | 잠시 후 Redo Delivery |
| 413 | 본문이 너무 큼 | 없음 |
| 422 | 모르는 변형 ID, 회원 없음(크레딧·등급) | 매핑 추가나 회원가입 후 Redo Delivery |
| 500 | 서버 설정 오류, DB 오류 | 로그 확인 후 Redo Delivery |

200이 아니면 SellAuth는 그 아이템을 대기 상태로 두고, 대시보드의 Redo Delivery로 다시 호출할 수 있습니다. 같은 주문은 다시 호출되어도 한 번만 지급됩니다.

## 설치

```sh
cd server/sellauth
npm i -g wrangler
wrangler login
wrangler d1 create live-sellauth
```

출력된 `database_id`를 `wrangler.toml`의 `PUT_D1_DATABASE_ID_HERE` 자리에 넣습니다.

```sh
wrangler d1 execute live-sellauth --remote --file schema.sql
wrangler secret put SELLAUTH_WEBHOOK_SECRET
wrangler deploy
```

`wrangler.toml`의 `PRODUCTS`에 SellAuth 변형 ID별 지급 내용을 적습니다.

```json
{
  "111": { "kind": "license", "sku": "key-motions", "prefix": "LIVE" },
  "222": { "kind": "credits", "amount": 500 },
  "333": { "kind": "tier", "tier": "pro" }
}
```

비밀값(`SELLAUTH_WEBHOOK_SECRET`)은 코드나 `wrangler.toml`에 쓰지 말고 `wrangler secret put`으로만 넣으세요.

## 로컬 테스트

DB 없이 바로 돌려 보는 자동 테스트(Node 22 이상):

```sh
node --no-warnings test/run.mjs
```

실제 서버처럼 띄워서 보내 보기:

```sh
wrangler d1 execute live-sellauth --local --file schema.sql
wrangler d1 execute live-sellauth --local --command "INSERT INTO users (id, email, created_at) VALUES ('u_123', 'buyer@example.com', 0)"
echo 'SELLAUTH_WEBHOOK_SECRET=test_secret_123' > .dev.vars
wrangler dev
SELLAUTH_WEBHOOK_SECRET=test_secret_123 node test/send.mjs http://127.0.0.1:8787/api/webhooks/sellauth
```

curl로 보내기(서명은 openssl로 계산):

```sh
BODY=$(jq -c . test/sample.json)
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "test_secret_123" -hex | sed 's/^.* //')
curl -i -X POST http://127.0.0.1:8787/api/webhooks/sellauth \
  -H "Content-Type: application/json" \
  -H "X-Signature: $SIG" \
  -H "X-Timestamp: $(date +%s)" \
  --data "$BODY"
```

같은 명령을 두 번 보내면 두 번째도 첫 번째와 같은 키가 돌아오고, `licenses` 행 수는 늘지 않습니다.

## 꼭 확인할 것: 페이로드 필드 이름

이 코드는 SellAuth 공식 계약 문서를 직접 열지 못한 상태에서 만들었습니다. 그래서 필드를 여러 후보 경로로 읽습니다(`worker.js`의 `extract`).

- 인보이스 ID: `data.invoice.id`, `data.invoice_id`
- 아이템 ID: `data.item.id`, `data.invoice_item_id`
- 이메일: `data.invoice.email`, `data.email`
- 변형 ID: `data.item.variant.id`, `data.item.variant_id`
- 수량: `data.item.quantity`
- 상태: `data.invoice.status`
- 커스텀 필드: `data.item.custom_fields`, `data.invoice.custom_fields`

처음 테스트를 보낸 뒤 SellAuth 대시보드의 Webhook Logs에서 실제 본문을 열어 보고, 경로가 다르면 `extract`의 후보 목록에 추가하세요. 타임스탬프와 멱등 키 헤더 이름도 같은 방법으로 확인합니다. 지금은 `X-Timestamp`, `X-Sellauth-Timestamp`, `X-Webhook-Timestamp`와 `X-Idempotency-Key`, `Idempotency-Key`를 봅니다.

## SellAuth 대시보드 체크리스트

- [ ] 상점 설정에서 웹훅 시크릿을 만들고, 같은 값을 `wrangler secret put SELLAUTH_WEBHOOK_SECRET`에 넣었다
- [ ] 상품의 각 변형에서 배송 방식을 Dynamic으로 바꾸고, URL을 `https://<워커 주소>/api/webhooks/sellauth`로 넣었다
- [ ] 그 변형 ID를 `PRODUCTS`에 모두 매핑했다(없으면 422)
- [ ] 크레딧·등급 상품이면 결제 이메일이 사이트 회원 이메일과 같다는 걸 안내하거나, 체크아웃 커스텀 필드 `user_id`를 추가했다
- [ ] 무료 0원 테스트 상품이나 쿠폰으로 실제 결제를 한 번 해 보고, Webhook Logs에서 200과 응답 내용을 확인했다
- [ ] 같은 인보이스에 Redo Delivery를 눌러, 같은 키가 다시 나오고 중복 지급이 없는지 확인했다
- [ ] Cloudflare에서 이 워커 경로에 Bot Fight Mode나 WAF 차단이 걸리지 않는지 확인했다
- [ ] 워커가 SellAuth의 응답 대기 시간 안에 답하는지 Webhook Logs의 처리 시간으로 확인했다
- [ ] 환불·차지백이 생기면 `licenses.revoked`를 1로 바꾸거나 크레딧을 회수하는 절차를 정했다(이 서버는 지급만 합니다)
