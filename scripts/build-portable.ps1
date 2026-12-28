param(
    [string]$NodePath = (Get-Command node.exe -ErrorAction Stop).Source
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$metadata = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$id = [Guid]::NewGuid().ToString('N')
$work = Join-Path $root "dist/portable-build-$id"
$package = Join-Path $work 'GATE'
$archive = Join-Path $root "dist/GATE-$($metadata.version)-windows-x64-$id.zip"
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (!(Test-Path $compiler)) { throw '.NET Framework 4.x compiler is required on the build machine.' }
if (!(Test-Path (Join-Path $root 'out/backend/index.js'))) { throw 'Run pnpm build first.' }
if (!(Test-Path (Join-Path $root 'out/web/index.html'))) { throw 'Run pnpm build first.' }
$nodeInfo = & $NodePath -p 'JSON.stringify({version:process.version,arch:process.arch,platform:process.platform})' | ConvertFrom-Json
if ($nodeInfo.arch -ne 'x64' -or $nodeInfo.platform -ne 'win32' -or [int]$nodeInfo.version.Split('.')[0].TrimStart('v') -lt 24) {
    throw 'The supplied Node executable must be Windows x64, version 24 or later.'
}
New-Item $package -ItemType Directory -Force | Out-Null
Push-Location $root
try {
    # pnpm creates a self-contained production dependency tree, without Electron/devDependencies.
    $deploy = Join-Path $work 'deploy'
    & pnpm --filter gate-server-manager deploy --legacy --prod --offline --ignore-scripts --node-linker hoisted $deploy
    if ($LASTEXITCODE -ne 0) { throw 'Production dependency deployment failed.' }
    Move-Item (Join-Path $deploy 'node_modules') (Join-Path $package 'node_modules')
    New-Item (Join-Path $package 'out') -ItemType Directory | Out-Null
    Copy-Item (Join-Path $root 'out/backend') (Join-Path $package 'out/backend') -Recurse
    Copy-Item (Join-Path $root 'out/web') (Join-Path $package 'out/web') -Recurse
    New-Item (Join-Path $package 'runtime') -ItemType Directory | Out-Null
    Copy-Item $NodePath (Join-Path $package 'runtime/node.exe')
    # Redistribute the full upstream license matching this exact Node version.
    $licenseUrl = "https://raw.githubusercontent.com/nodejs/node/$($nodeInfo.version)/LICENSE"
    Invoke-WebRequest -UseBasicParsing -TimeoutSec 30 -Uri $licenseUrl -OutFile (Join-Path $package 'runtime/LICENSE.txt')
    '{"private":true,"type":"module"}' | Set-Content (Join-Path $package 'package.json') -Encoding ASCII
    '# GATE portable for Windows', '', 'Start here: [Windows guide](docs/PORTABLE_WINDOWS.md).' |
        Set-Content (Join-Path $package 'README.md') -Encoding UTF8
    New-Item (Join-Path $package 'docs') -ItemType Directory | Out-Null
    foreach ($guide in @('PORTABLE_UPGRADE.md', 'BACKEND.md', 'WEB_UI.md', 'HTTP_API.md', 'WINDOWS_SECRETS.md', 'PORTABLE_WINDOWS.md', 'TESTING.md')) {
        Copy-Item (Join-Path $root "docs/$guide") (Join-Path $package "docs/$guide")
    }
    $sources = Get-ChildItem (Join-Path $root 'windows/*.cs') | ForEach-Object { $_.FullName }
    & $compiler /nologo /target:winexe /platform:x64 /optimize+ "/out:$package/GATE.exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll $sources
    if ($LASTEXITCODE -ne 0) { throw 'Native launcher compilation failed.' }
    $manifest = [ordered]@{
        version = $metadata.version
        node = $nodeInfo.version
        nodeSha256 = (Get-FileHash (Join-Path $package 'runtime/node.exe') -Algorithm SHA256).Hash
        nodeLicenseSource = $licenseUrl
        builtAt = [DateTime]::UtcNow.ToString('o')
    }
    $manifest | ConvertTo-Json | Set-Content (Join-Path $package 'build.json') -Encoding UTF8
    if (Get-ChildItem $package -Recurse -Force -Attributes ReparsePoint) {
        throw 'Hoisted deployment unexpectedly contains junctions or symlinks.'
    }
    # Use a separate archive root; never include the deploy source or user data.
    $materialized = Join-Path $work 'archive/GATE'
    New-Item (Split-Path $materialized -Parent) -ItemType Directory | Out-Null
    Move-Item $package $materialized
    # Compress-Archive skips hidden files. ZipFile preserves the complete hoisted tree.
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::CreateFromDirectory(
        (Split-Path $materialized -Parent), $archive, [System.IO.Compression.CompressionLevel]::Fastest, $false)
    Write-Output "Portable ZIP: $archive"
    Write-Output "Unpacked fixture: $materialized"
} finally {
    Pop-Location
    # Keep the isolated build directory for diagnostics; never remove user data.
}
