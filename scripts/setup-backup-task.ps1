<#
.SYNOPSIS
    Registers a Windows Task Scheduler job for daily weekday DSWD OJT DTR database backups.

.DESCRIPTION
    Runs `php artisan dtr:backup --trigger=scheduled` Monday through Friday at 5:15 PM (Asia/Manila).
    Enables StartWhenAvailable so a missed backup runs automatically when the office PC turns back on.
#>

param(
    [string]$TaskName = "DSWD-OJT-DTR-Daily-Backup",
    [string]$ScheduleTime = "17:15",
    [string]$BackendPath = (Resolve-Path (Join-Path $PSScriptRoot "..\backend")).Path,
    [string]$PhpPath = (Get-Command php.exe -ErrorAction Stop).Source
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path (Join-Path $BackendPath "artisan"))) {
    throw "Could not find Laravel artisan at '$BackendPath'."
}

$action = New-ScheduledTaskAction `
    -Execute $PhpPath `
    -Argument "artisan dtr:backup --trigger=scheduled" `
    -WorkingDirectory $BackendPath

$trigger = New-ScheduledTaskTrigger `
    -Weekly `
    -DaysOfWeek Monday, Tuesday, Wednesday, Thursday, Friday `
    -At $ScheduleTime

$settings = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -MultipleInstances IgnoreNew

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description "Daily weekday database backup for DSWD OJT DTR System (keeps newest 5 ZIP archives in storage/db-backups)." `
    -Force | Out-Null

Write-Host "Registered Windows Scheduled Task '$TaskName' (Mon-Fri at $ScheduleTime) using $PhpPath."
