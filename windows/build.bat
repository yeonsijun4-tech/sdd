@echo off
rem Go 1.26 or later is required: https://go.dev/dl/
cd /d "%~dp0"
set GOOS=windows
set GOARCH=amd64
go build -trimpath -ldflags "-s -w -H windowsgui" -o AppShelf.exe .
if errorlevel 1 (echo Build failed. & pause & exit /b 1)
echo Done: AppShelf.exe
pause
