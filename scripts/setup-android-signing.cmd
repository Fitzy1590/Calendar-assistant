<# :
@echo off
set "SELF=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "iex (Get-Content -LiteralPath $env:SELF -Raw)"
pause
exit /b
#>
# Creates the Android signing key and walks you through adding it to GitHub (docs/RELEASING.md).
# The key and password stay in %USERPROFILE%\calendar-assistant-keys and are never printed.
$ErrorActionPreference = "Stop"
$dir = Join-Path $env:USERPROFILE "calendar-assistant-keys"
$jks = Join-Path $dir "calendar-assistant.jks"
$pwFile = Join-Path $dir "android-password.txt"
$alias = "calendar-assistant"

function Find-Keytool {
  $found = Get-Command keytool -ErrorAction SilentlyContinue
  if ($found) { return $found.Source }
  $globs = @("$env:ProgramFiles\Android\Android Studio\jbr\bin\keytool.exe",
    "$env:ProgramFiles\Microsoft\jdk-*\bin\keytool.exe",
    "$env:ProgramFiles\Eclipse Adoptium\*\bin\keytool.exe",
    "$env:ProgramFiles\Java\*\bin\keytool.exe")
  if ($env:JAVA_HOME) { $globs += "$env:JAVA_HOME\bin\keytool.exe" }
  Get-Item $globs -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
}

New-Item -ItemType Directory -Force $dir | Out-Null
if (Test-Path $jks) {
  if (-not (Test-Path $pwFile)) { throw "Found $jks but not $pwFile. Put the password in that file and run this again." }
  Write-Host "Using the key you already have: $jks"
} else {
  $keytool = Find-Keytool
  if (-not $keytool) {
    if ((Read-Host "Java is needed to make the key. Install Microsoft OpenJDK 17 now? (y/n)") -ne "y") { return }
    winget install --id Microsoft.OpenJDK.17 -e
    $keytool = Find-Keytool
    if (-not $keytool) { throw "Java still not found. Close this window and run the file again." }
  }
  $bytes = New-Object byte[] 24
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $env:CA_KEY_PW = [Convert]::ToBase64String($bytes) -replace "[+/=]", "x"
  Set-Content -LiteralPath $pwFile -Value $env:CA_KEY_PW -NoNewline
  $ErrorActionPreference = "Continue" # keytool writes progress to stderr
  & $keytool -genkeypair -keystore $jks -alias $alias -keyalg RSA -keysize 2048 -validity 10000 `
    -storetype PKCS12 "-storepass:env" CA_KEY_PW "-keypass:env" CA_KEY_PW -dname "CN=Calendar Assistant"
  $failed = $LASTEXITCODE -ne 0
  $ErrorActionPreference = "Stop"
  Remove-Item Env:CA_KEY_PW
  if ($failed) { throw "keytool could not create the key." }
}

$secrets = [ordered]@{
  ANDROID_KEYSTORE_BASE64   = [Convert]::ToBase64String([IO.File]::ReadAllBytes($jks))
  ANDROID_KEYSTORE_PASSWORD = (Get-Content -LiteralPath $pwFile -Raw).Trim()
  ANDROID_KEY_ALIAS         = $alias
}
Start-Process "https://github.com/Fitzy1590/Calendar-assistant/settings/secrets/actions/new"
Write-Host "`nYour browser is opening GitHub's 'New secret' page. Add these three, one at a time."
foreach ($name in $secrets.Keys) {
  Write-Host "`nName (type it): $name"
  Set-Clipboard -Value $secrets[$name]
  Read-Host "The value is copied. Paste it into 'Secret', click 'Add secret', then 'New repository secret', then press Enter here" | Out-Null
}
Set-Clipboard -Value " "
Write-Host "`nDone. Back up this folder somewhere safe (USB stick or password manager): $dir"
Start-Process $dir
