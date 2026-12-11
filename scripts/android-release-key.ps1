# Makes Daybook's Android release key: run once, on the computer you build releases on.
#
#   powershell -ExecutionPolicy Bypass -File scripts\android-release-key.ps1
#
# The key and its password stay in %USERPROFILE%\.daybook, outside the repo. Back that folder up
# (a password manager or a private drive): every update must be signed with this same key, and
# without it your phone will refuse updates until Daybook is uninstalled, losing what is on it.

$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:USERPROFILE '.daybook'
$keystore = Join-Path $dir 'daybook-release.jks'
$properties = Join-Path $dir 'signing.properties'

if (Test-Path $keystore) {
    Write-Host "A release key already exists at $keystore. Nothing was changed." -ForegroundColor Yellow
    exit 0
}

$keytool = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin\keytool.exe' } else { 'keytool' }
New-Item -ItemType Directory -Force $dir | Out-Null

function Read-Plain([string]$prompt) {
    $secure = Read-Host -AsSecureString $prompt
    [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}

$password = Read-Plain 'Choose a password for the release key (at least 8 characters)'
if ($password.Length -lt 8) { throw 'The password needs at least 8 characters.' }
if ($password -ne (Read-Plain 'Type it again')) { throw "The passwords don't match. Nothing was created." }

& $keytool -genkeypair -keystore $keystore -alias daybook -keyalg RSA -keysize 4096 -validity 36500 `
    -storepass $password -keypass $password -dname 'CN=Daybook' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'keytool could not create the key.' }

@"
storeFile=$($keystore -replace '\\', '/')
storePassword=$password
keyAlias=daybook
keyPassword=$password
"@ | Set-Content -Encoding ascii $properties

Write-Host "Release key created in $dir" -ForegroundColor Green
Write-Host 'Back up that folder now. Updates for Daybook must always be signed with this key.'
