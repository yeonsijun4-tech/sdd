# 시험용: 예제 앱이 올라간 상태로 창을 띄우고 화면을 찍는다
$ErrorActionPreference = 'Stop'
$data = Join-Path $env:LOCALAPPDATA 'AppShelf'
New-Item -ItemType Directory -Force $data, screens | Out-Null
$water = (Resolve-Path ci/samples/water).Path
$dice = (Resolve-Path ci/samples/dice.html).Path
$now = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ssK')
@{ id = 'a1b2c3d4e5f6'; secret = [guid]::NewGuid().ToString(); pin = '482913'; port = 8787; https = $true; apps = @(
    @{ id = 'dice0001'; name = '주사위'; kind = 'web'; path = $dice; index = 'dice.html'; single = $true; added = $now },
    @{ id = 'water001'; name = '물 마시기'; kind = 'web'; path = $water; index = 'index.html'; added = $now }
  ) } | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8NoBOM (Join-Path $data 'config.json')

$p = Start-Process windows/AppShelf.exe -PassThru
Start-Sleep 12
Get-Content (Join-Path $data 'log.txt')
$p.Refresh()
"process alive: $(-not $p.HasExited)  title: $($p.MainWindowTitle)"
$r = Invoke-WebRequest http://127.0.0.1:8787/ -SkipHttpErrorCheck -Headers @{ Accept = 'text/html' }
"shelf: $($r.StatusCode) (401 = 코드 입력 화면)"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$bmp.Save((Join-Path (Resolve-Path screens) 'window.png'))
$p.CloseMainWindow() | Out-Null
if (-not $p.WaitForExit(8000)) { throw '창을 닫아도 프로그램이 끝나지 않습니다' }
"exit: $($p.ExitCode)"
