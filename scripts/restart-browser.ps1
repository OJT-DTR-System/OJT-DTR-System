param(
    [string]$Url = "http://localhost:5173/scanner/1e68aef1e3883eb7aaf8b7d6",
    [string]$ProfileDir = "C:\dswd-scanner-profile"
)

# Check if the scanner page is running before restarting the scanner window
try {
    Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5 | Out-Null
} catch {
    exit 0
}

# Locate Brave Browser executable (64-bit, 32-bit, or user-level install path)
$bravePath = @(
    "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe",
    "${env:ProgramFiles(x86)}\BraveSoftware\Brave-Browser\Application\brave.exe",
    "$env:LocalAppData\BraveSoftware\Brave-Browser\Application\brave.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $bravePath) {
    Write-Error "Brave Browser not found."
    exit 1
}

# Close ONLY the dedicated scanner Brave profile (leaves all other Brave windows/tabs untouched)
Get-CimInstance Win32_Process -Filter "Name = 'brave.exe'" |
    Where-Object { $_.CommandLine -like "*$ProfileDir*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

Start-Sleep -Seconds 3

# Reopen the dedicated scanner Brave window in full screen
Start-Process $bravePath "--user-data-dir=`"$ProfileDir`" --kiosk --autoplay-policy=no-user-gesture-required $Url"
