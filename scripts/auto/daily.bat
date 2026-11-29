@echo off
chcp 65001 >nul
rem 매일 자동 갱신: 최신 코드 받기 -> 수집 -> GitHub 업로드
rem   작업 스케줄러가 백그라운드로 실행 (09:30, 로그인 10분 뒤). 그날 이미 성공했으면 건너뜀.
rem   지금갱신.bat 은 force 로 실행해 항상 수집.
cd /d "%~dp0..\.."
set "GIT=git"
where git >nul 2>nul || set "GIT=C:\Program Files\Git\cmd\git.exe"
if not exist logs mkdir logs
set "LOG=logs\auto-sync.log"
for /f %%d in ('powershell -NoProfile -Command "(Get-Date).ToString('yyyy-MM-dd')"') do set "TODAY=%%d"
if /i not "%~1"=="force" if exist logs\last-success.txt (
  set /p LAST=<logs\last-success.txt
  call :checkdone
  if defined DONE exit /b 0
)
echo ==== %date% %time% ==== >> "%LOG%"
"%GIT%" pull -q --rebase --autostash >> "%LOG%" 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\auto\register-task.ps1" >> "%LOG%" 2>&1
call npm run posts:sync >> "%LOG%" 2>&1
call npm run ace:collect >> "%LOG%" 2>&1
call npm run imweb:collect >> "%LOG%" 2>&1
if exist .env.local call npm run meta:collect >> "%LOG%" 2>&1
if exist .env.local call npm run meta:ads >> "%LOG%" 2>&1
if exist .secrets\kakao-state.json call npm run kakao:collect >> "%LOG%" 2>&1
"%GIT%" add data >> "%LOG%" 2>&1
"%GIT%" diff --cached --quiet
if %errorlevel%==0 (
  echo no changes >> "%LOG%"
  goto done
)
"%GIT%" commit -q -m "자동 데이터 갱신 %TODAY%" >> "%LOG%" 2>&1
"%GIT%" pull -q --rebase --autostash >> "%LOG%" 2>&1
"%GIT%" push -q >> "%LOG%" 2>&1
if errorlevel 1 (
  echo PUSH FAILED >> "%LOG%"
  exit /b 1
)
echo uploaded >> "%LOG%"
:done
> logs\last-success.txt echo %TODAY%
exit /b 0

:checkdone
set "DONE="
if "%LAST%"=="%TODAY%" set "DONE=1"
exit /b 0
