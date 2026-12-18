[CmdletBinding()]
param([ValidateSet('Start','Stop','EnableStartup','DisableStartup','Status','Retry','RegisterMCP')] [string]$Action='Start')
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$python=Join-Path $root '.venv\Scripts\python.exe'
$hiddenPython=Join-Path $root '.venv\Scripts\pythonw.exe'
$shortcut=Join-Path ([Environment]::GetFolderPath('Startup')) 'Exile - Wraeclast Companion.lnk'
$homeDir=if ($env:EXILE_HOME) {$env:EXILE_HOME} else {Join-Path $env:LOCALAPPDATA 'Exile'}
$pidFile=Join-Path $homeDir 'watcher.pid'
$launcher=Join-Path $root 'run_exile.py'
function Get-ExileProcess {
    if (Test-Path -LiteralPath $pidFile) {
        $processId=[int](Get-Content -LiteralPath $pidFile -Raw)
        $process=Get-CimInstance Win32_Process -Filter "ProcessId=$processId"
        if ($process -and $process.CommandLine.Contains($launcher) -and $process.CommandLine.EndsWith(' serve')) {return $process}
    }
}
switch ($Action) {
    'Start' {
        if (Get-ExileProcess) {Write-Output 'Exile is already running.'; break}
        if (!(Test-Path -LiteralPath (Join-Path $root 'dist\index.html'))) {throw 'Run npm run build first.'}
        if (Get-NetTCPConnection -State Listen -LocalPort 7321 -ErrorAction SilentlyContinue) {throw 'Port 7321 is busy.'}
        Start-Process -FilePath $hiddenPython -ArgumentList @("`"$launcher`"",'serve') -WorkingDirectory $root -WindowStyle Hidden
        for ($n=0;$n -lt 50;$n++){
            Start-Sleep -Milliseconds 200
            if ((Test-Path -LiteralPath $pidFile) -and (Get-ExileProcess)) {
                try {
                    $null=Invoke-WebRequest -Uri 'http://127.0.0.1:7321/' -UseBasicParsing -TimeoutSec 2
                    Write-Output 'Exile is running at http://127.0.0.1:7321/'
                    return
                } catch {continue}
            }
        }
        throw 'Could not start Exile. Check the local setup with uv run python -m exile serve.'
    }
    'Stop' {
        $process=Get-ExileProcess
        if ($process) {Stop-Process -Id $process.ProcessId -ErrorAction Stop; Remove-Item -LiteralPath $pidFile}
    }
    'EnableStartup' {
        $link=(New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
        $link.TargetPath=$hiddenPython
        $link.Arguments="`"$launcher`" serve"
        $link.WorkingDirectory=$root
        $link.Save()
    }
    'DisableStartup' {
        if (Test-Path -LiteralPath $shortcut) {Remove-Item -LiteralPath $shortcut}
    }
    'RegisterMCP' {
        & codex mcp add exile-account -- $python $launcher mcp
    }
    default {& $python $launcher $Action.ToLowerInvariant()}
}
