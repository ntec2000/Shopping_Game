@echo off
chcp 65001 >nul
rem collect.cmd          점검만 (아무것도 바꾸지 않음)
rem collect.cmd trial    연습용으로 모으기 (서비스는 계속 돌아감)
rem collect.cmd seal     PC 밖에 둘 백업: 모아서 파일 하나로 잠그기 (서비스는 계속 돌아감, 옆에 backup.pub이 있어야 함)
rem collect.cmd final    옮기는 날: 톡과 앱을 멈추고 모으기
rem collect.cmd resume   되돌리기: 옛 서버를 다시 켜기
if /i "%1"=="seal" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0collect.ps1" -Mode trial -Seal "%~dp0backup.pub"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0collect.ps1" -Mode %1
)
pause
