"""시험용: PC 프로그램의 서버를 띄우고 예제 앱을 올린 뒤, 접속 정보를 env 파일에 적는다."""
import http.cookiejar, json, os, pathlib, plistlib, subprocess, sys, tempfile, time, urllib.request, zipfile

binary, env_file = sys.argv[1], sys.argv[2]
here = pathlib.Path(__file__).parent
tmp = pathlib.Path(tempfile.mkdtemp())
ipa = tmp / "MyApp.ipa"
with zipfile.ZipFile(ipa, "w") as z:
    z.writestr("Payload/A.app/Info.plist", plistlib.dumps({"CFBundleIdentifier": "test.a", "CFBundleDisplayName": "내 iOS 앱", "CFBundleShortVersionString": "0.3"}))
apk = tmp / "todo-release.apk"
apk.write_bytes(os.urandom(300_000))
picks = [ipa, apk, here / "samples/dice.html", here / "samples/water"]
p = subprocess.Popen([binary], env={**os.environ, "APPSHELF_DATA": str(tmp / "data"), "APPSHELF_PICK": "|".join(map(str, picks))}, stdout=subprocess.PIPE, text=True, start_new_session=True)
url = p.stdout.readline().strip()
base = url.split("/?")[0]
o = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
o.open(url).read()


def cmd(name, **body):
    return json.loads(o.open(urllib.request.Request(f"{base}/api/{name}", json.dumps(body).encode(), {"X-AppShelf": "1"})).read())


print(cmd("pick"))
if "--https" in sys.argv:
    cmd("https", on=True)
time.sleep(0.5)
s = json.loads(o.open(base + "/api/state").read())
print({k: s.get(k) for k in ("ip", "url", "https", "httpsBlocked")}, [a["name"] for a in s["apps"]])
with open(env_file, "a") as f:
    f.write(f"TEST_RUNNER_APPSHELF_ADDR={s['url']}\nTEST_RUNNER_APPSHELF_PIN={s['pin']}\nAPPSHELF_PID={p.pid}\n")
