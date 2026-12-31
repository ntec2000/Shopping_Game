@echo off
setlocal
chcp 65001 >nul
rem collect.cmd [check|trial|seal|final|resume] [noask]   see README.md
set "M=%~1"
if "%M%"=="" set "M=check"
set "Q="
if /i "%~2"=="noask" set "Q=-NoAsk"
if /i "%M%"=="seal" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0collect.ps1" -Mode trial -Seal "%~dp0backup.pub" %Q%
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0collect.ps1" -Mode %M% %Q%
)
set "E=%ERRORLEVEL%"
if not defined Q pause
exit /b %E%
