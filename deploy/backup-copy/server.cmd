@echo off
chcp 65001 >nul
fltmc >nul 2>&1 && goto run
if "%~1"=="" (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath '%~f0'") else (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath '%~f0' -ArgumentList '%~1'")
exit /b
:run
set "M=%~1"
if "%M%"=="" set "M=show"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" %M%
echo.
pause
