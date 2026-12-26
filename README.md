# 앱 선반 (AppShelf)

윈도우 PC에서 만든 앱을 iPhone에서 바로 열어 봅니다.

- `windows/` PC 프로그램 (Go). 사용법은 [windows/README.md](windows/README.md)
- `ios/` iPhone 앱 (SwiftUI, iOS 16 이상)
- `ci/` 자동 시험용 예제와 스크립트

## iPhone 앱이 하는 일

- 같은 Wi-Fi의 PC를 저절로 찾고, 공유기가 주소를 바꿔도 따라갑니다. QR 코드와 주소 입력도 됩니다.
- 올려 둔 웹앱을 주소창 없이 전체 화면으로 엽니다. 떠 있는 손잡이를 누르면 메뉴가 나옵니다.
- 콘솔에서 `console.log`와 오류를 보고, JavaScript를 바로 실행합니다. Mac이 없어도 됩니다.
- PC에서 보안 연결을 켜면 https로 엽니다. 인증서를 iPhone에 설치할 필요가 없습니다.

## .ipa 받기

`appshelf` 브랜치에 올릴 때마다 GitHub Actions가 빌드하고, iPhone 시뮬레이터와 윈도우에서 시험합니다.
Actions 탭에서 가장 최근 실행을 열고 아래쪽 **AppShelf-ipa**를 받으세요. 시험하면서 찍은 화면도 함께 있습니다.
서명이 없는 파일이므로 iPhone에 넣기 전에 내 Apple 계정으로 서명해야 합니다.
