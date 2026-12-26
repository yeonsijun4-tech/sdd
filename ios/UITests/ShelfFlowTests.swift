import XCTest

/// 실제 PC 서버(ci/serve.py)를 띄워 놓고 연결부터 웹앱, 콘솔까지 따라가 본다
final class ShelfFlowTests: XCTestCase {
    private let app = XCUIApplication()
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUp() {
        continueAfterFailure = true
        XCUIDevice.shared.orientation = .portrait
    }

    private func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    private func connect(byDiscovery: Bool) throws {
        let addr = try XCTUnwrap(env["APPSHELF_ADDR"]), pin = try XCTUnwrap(env["APPSHELF_PIN"])
        app.launchArguments = ["-startFresh"]
        app.launch()
        let found = app.buttons["found"].firstMatch
        if byDiscovery {
            let ok = found.waitForExistence(timeout: 20)
            shot("1-connect")
            XCTAssertTrue(ok, "같은 네트워크의 PC를 찾지 못함")
            guard ok else { throw XCTSkip("찾지 못해 이어서 시험하지 않음") }
            found.tap()
        } else {
            app.buttons["manual"].tap()
            let f = app.textFields["address"]
            XCTAssertTrue(f.waitForExistence(timeout: 5))
            f.typeText(addr)
            shot("1-address")
            app.buttons["address-next"].tap()
        }
        let code = app.textFields["code"]
        XCTAssertTrue(code.waitForExistence(timeout: 5))
        shot("2-code")
        code.typeText(pin)
        XCTAssertTrue(app.buttons["app-물 마시기"].waitForExistence(timeout: 15), "선반이 열리지 않음")
    }

    func testDiscoverOpenAndDebug() throws {
        XCUIDevice.shared.appearance = .light
        try connect(byDiscovery: true)
        sleep(5) // 다음 확인에서 보안 연결로 바뀔 시간
        print("STATUS:", app.staticTexts["status"].label)
        XCTAssertTrue(app.staticTexts["status"].label.contains("보안 연결"), "인증서 설치 없이 https로 연결되어야 함")
        shot("3-shelf")

        app.buttons["app-물 마시기"].tap()
        XCTAssertTrue(app.webViews.staticTexts["보안 연결로 열림"].waitForExistence(timeout: 15), "웹앱이 https로 열리지 않음")
        app.webViews.buttons["한 잔 추가"].tap()
        app.webViews.buttons["한 잔 추가"].tap()
        sleep(1)
        shot("4-webapp")

        app.buttons["handle"].tap()
        let open = app.buttons.matching(NSPredicate(format: "label BEGINSWITH '콘솔 보기'")).firstMatch
        XCTAssertTrue(open.waitForExistence(timeout: 5))
        print("MENU:", open.label)
        XCTAssertTrue(open.label.contains("오류 1개"))
        sleep(1)
        shot("5-menu")
        open.tap()
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS '앱 시작'")).firstMatch.waitForExistence(timeout: 5))
        let js = app.textFields["js"]
        js.tap()
        js.typeText("document.title + (1 + 2)\n")
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS '물 마시기3'")).firstMatch.waitForExistence(timeout: 5), "콘솔에서 실행한 결과가 나오지 않음")
        shot("6-console")
        app.buttons["닫기"].firstMatch.tap()

        app.buttons["handle"].tap()
        app.buttons["선반으로 돌아가기"].firstMatch.tap()
        XCTAssertTrue(app.buttons["app-todo-release.apk"].waitForExistence(timeout: 5))
        app.buttons["app-todo-release.apk"].tap()
        let share = app.otherElements["ActivityListView"]
        XCTAssertTrue(share.waitForExistence(timeout: 15), "공유 창이 뜨지 않음")
        sleep(1)
        shot("7-share")
    }

    func testManualAddressInDarkMode() throws {
        XCUIDevice.shared.appearance = .dark
        try connect(byDiscovery: false)
        sleep(1)
        shot("8-dark-shelf")
        // 껐다 켜도 연결이 남아 있어야 한다
        app.terminate()
        app.launchArguments = []
        app.launch()
        XCTAssertTrue(app.buttons["app-물 마시기"].waitForExistence(timeout: 15), "다시 켰을 때 연결이 사라짐")
        XCUIDevice.shared.appearance = .light
    }
}
