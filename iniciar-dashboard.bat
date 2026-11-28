@echo off
chcp 65001 >nul
title INAS, IP - Monitoria de Pagamentos
echo ============================================================
echo   INAS, IP - Sistema de Monitoria de Pagamentos
echo ============================================================
echo.

set "PORT=8762"
if exist "%~dp0server\.env" (
  for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%~dp0server\.env") do (
    if /I "%%~A"=="PORT" set "PORT=%%~B"
  )
)
set "PORT=%PORT: =%"

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":%PORT% " ^| findstr "LISTENING"') do (
  echo A encerrar instancia anterior na porta %PORT% ^(PID %%a^)...
  taskkill /F /PID %%a >nul 2>&1
)

cd /d "%~dp0server"
if not exist "dist\index.js" (
  echo A compilar o servidor...
  call npm.cmd run build
)

echo A iniciar sistema em http://localhost:%PORT% ...
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:%PORT%"
node dist\index.js
pause
