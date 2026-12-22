param(
  [Parameter(Mandatory=$true)][ValidateSet('inspect','terminate')][string]$Action,
  [Parameter(Mandatory=$true)][string]$Executable,
  [int]$TargetId = 0,
  [string]$Created = ''
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$expected = [IO.Path]::GetFullPath($Executable)
if ($Action -eq 'inspect') {
  $items = @(Get-CimInstance Win32_Process -Filter "Name = 'AbioticFactorServer-Win64-Shipping.exe'" | Where-Object {
    $_.ExecutablePath -and [string]::Equals([IO.Path]::GetFullPath($_.ExecutablePath), $expected, [StringComparison]::OrdinalIgnoreCase)
  } | ForEach-Object {
    $process = Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue
    if ($process) {
      @{ pid = [int]$_.ProcessId; executable = $_.ExecutablePath; created = $_.CreationDate.ToUniversalTime().ToString('o'); cpuSeconds = [double]$process.TotalProcessorTime.TotalSeconds; memory = [double]$process.WorkingSet64 }
    }
  })
  ConvertTo-Json -InputObject $items -Compress
} elseif ($Action -eq 'terminate') {
  $entry = Get-CimInstance Win32_Process -Filter "ProcessId = $TargetId"
  if (!$entry -or !$entry.ExecutablePath -or ![string]::Equals([IO.Path]::GetFullPath($entry.ExecutablePath), $expected, [StringComparison]::OrdinalIgnoreCase) -or $entry.CreationDate.ToUniversalTime().ToString('o') -ne $Created) {
    throw 'Process identity mismatch. No process was terminated.'
  }
  $process = Get-Process -Id $TargetId
  # Hold a process handle and recheck its start time to protect against PID reuse.
  $null = $process.Handle
  if ([Math]::Abs(($process.StartTime.ToUniversalTime() - $entry.CreationDate.ToUniversalTime()).TotalSeconds) -gt 1) { throw 'Start time mismatch.' }
  $process.Kill()
  $process.WaitForExit(10000) | Out-Null
}
