@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "NODE=%LOCALAPPDATA%\Temp\opencode\node-portable\node-v22.14.0-win-x64\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" scripts\build.js
echo.
echo Готово. Установщик лежит в папке dist:
dir dist\*.exe
pause
