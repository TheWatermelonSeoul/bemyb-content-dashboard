# 자동 갱신 작업 등록 (daily.bat이 실행될 때마다 다시 등록해 설정을 최신으로 유지)
# - 매일 09:30, 그리고 Windows 로그인 10분 뒤 (그날 이미 성공했으면 daily.bat이 건너뜀)
# - 검은 창 없이 백그라운드로 실행 (실수로 창을 닫아 중단되는 것을 막음)
# - PC가 꺼져 있어 놓친 실행은 켜진 뒤 바로 실행
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$bat = Join-Path $PSScriptRoot "daily.bat"
$vbs = Join-Path $PSScriptRoot "run-hidden.vbs"
Set-Content -Path $vbs -Encoding Unicode -Value @"
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "$root"
sh.Run "cmd /c ""$bat""", 0, True
"@
$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$vbs`"" -WorkingDirectory $root
$daily = New-ScheduledTaskTrigger -Daily -At "09:30"
$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$logon.Delay = "PT10M"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "BemyB-Dashboard-AutoSync" -Description "비마이비 대시보드 매일 자동 갱신" -Action $action -Trigger @($daily, $logon) -Settings $settings -Force | Out-Null
Write-Host "작업 스케줄러 등록 완료: 매일 09:30 + 로그인 10분 뒤 (백그라운드)"
