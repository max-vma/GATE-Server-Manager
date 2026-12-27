$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

try {
    $inputText = [Console]::In.ReadToEnd()
    if ($inputText.Length -gt 65536) { throw 'Invalid request' }
    $request = $inputText | ConvertFrom-Json
    if ($request.operation -notin @('protect', 'unprotect')) { throw 'Invalid operation' }
    $data = [Convert]::FromBase64String($request.value)
    if ($data.Length -gt 16384) { throw 'Input too large' }
    Add-Type -AssemblyName System.Security
    $entropy = [Text.Encoding]::UTF8.GetBytes('GATE Server Manager / Windows DPAPI / v1')
    $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
    if ($request.operation -eq 'protect') {
        $result = [Security.Cryptography.ProtectedData]::Protect($data, $entropy, $scope)
    } else {
        $result = [Security.Cryptography.ProtectedData]::Unprotect($data, $entropy, $scope)
    }
    [Console]::Out.Write(([Convert]::ToBase64String($result)))
    exit 0
} catch {
    # Never echo input, decrypted bytes, exception details, or a PowerShell error record.
    [Console]::Error.Write('Secret storage operation failed.')
    exit 1
}
