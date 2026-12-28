param([Parameter(Mandatory = $true)][string]$Archive)
$ErrorActionPreference = 'Stop'
$archivePath = (Resolve-Path $Archive).Path
$base = Join-Path $env:LOCALAPPDATA 'Temp/opencode'
$temp = Join-Path $base ('gate-portable-' + [Guid]::NewGuid().ToString('N'))
$destination = Join-Path $temp (([char]0x414).ToString() + ' portable with spaces')
New-Item $destination -ItemType Directory -Force | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::ExtractToDirectory($archivePath, $destination)
$root = Join-Path $destination 'GATE'
foreach ($file in @('GATE.exe', 'runtime/node.exe', 'runtime/LICENSE.txt', 'out/backend/index.js', 'out/web/index.html', 'out/backend/resources/process.ps1', 'out/backend/resources/secret-storage.ps1')) {
    if (!(Test-Path (Join-Path $root $file))) { throw "Missing portable file: $file" }
}
if (Test-Path (Join-Path $root 'node_modules/electron')) { throw 'Electron must not be shipped.' }
if (Get-ChildItem $root -Recurse -Force -Attributes ReparsePoint) { throw 'Archive contains external links.' }
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$listener.Stop()
$config = Join-Path $temp 'backend.json'
$json = @{ dataDirectory = (Join-Path $temp 'data'); http = @{ port = $port } } | ConvertTo-Json
[System.IO.File]::WriteAllText($config, $json, (New-Object System.Text.UTF8Encoding($false)))
$oldPath = $env:PATH
try {
    $env:PATH = $env:SystemRoot
    for ($attempt = 0; $attempt -lt 2; $attempt++) {
        $start = New-Object System.Diagnostics.ProcessStartInfo
        $start.FileName = Join-Path $root 'GATE.exe'
        $start.Arguments = '--smoke-test "' + $config + '"'
        $start.UseShellExecute = $false
        $start.CreateNoWindow = $true
        $process = [System.Diagnostics.Process]::Start($start)
        try {
            if (!$process.WaitForExit(70000)) { throw 'Portable launcher timed out; no force-kill was attempted.' }
            if ($process.ExitCode -ne 0) { throw "Portable smoke failed: $($process.ExitCode)" }
        } finally { $process.Dispose() }
    }
    $log = Get-Content (Join-Path $temp 'data/logs/main.log') -Raw
    if (!$log.Contains('Node backend initialized')) { throw 'Backend did not initialize.' }
    if ($log.Contains('"token"')) { throw 'Private launcher protocol leaked into log.' }
    if (Test-Path (Join-Path $temp 'data/process.json')) { throw 'Unexpected game process metadata.' }
    $settings = Get-Content (Join-Path $temp 'data/settings.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($settings.directory -ne (Join-Path $root 'server')) { throw 'Default server path must be beside GATE.exe, not data/config/cwd.' }
    if ($settings.backupDirectory -ne (Join-Path $root 'backups')) { throw 'Default backups must be beside GATE.exe.' }
    if (!(Test-Path (Join-Path $root 'server') -PathType Container)) { throw 'Default server directory was not prepared.' }
    if (!(Test-Path (Join-Path $root 'backups') -PathType Container)) { throw 'Default backup directory was not prepared.' }
    if (Get-ChildItem (Join-Path $root 'server') -Force) { throw 'Startup must not download or claim a game installation.' }
    if (Test-Path (Join-Path $root 'steamcmd')) { throw 'SteamCMD must be prepared only on explicit install.' }
    Write-Output 'Portable ZIP smoke: passed twice without system Node PATH.'
    Write-Output "Isolated fixture: $temp"
} finally {
    $env:PATH = $oldPath
}
