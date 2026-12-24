# The password is read privately and piped to
# the narrow test-account creator; it never appears in command arguments.
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
  $secret = Read-Host 'Enter a new 12-128 character TEMPORARY test password (hidden)' -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    try {
      $plain | & node tests/step11-create-browser-user.cjs
      if ($LASTEXITCODE -ne 0) { throw 'Temporary account creation failed; report only the error code, never the password.' }
    } finally {
      $plain = $null
    }
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secret.Dispose()
  }
} finally {
  Pop-Location
}
