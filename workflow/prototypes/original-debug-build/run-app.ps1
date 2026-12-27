param([string]$Exe, [string]$End)
# Starts the app, lets it show its main window and ends it by closing it or by killing it.
$app = Start-Process -FilePath $Exe -WorkingDirectory (Split-Path $Exe) -PassThru
Start-Sleep -Seconds 25
$app.Refresh()
Write-Host "window: '$($app.MainWindowTitle)' exited: $($app.HasExited)"
if (-not $app.HasExited) {
  if ($End -eq 'close') {
    $null = $app.CloseMainWindow()
    if (-not $app.WaitForExit(20000)) { Write-Host 'did not close, killed'; $app.Kill() } else { Write-Host "closed, exit code $($app.ExitCode)" }
  } else { $app.Kill(); $app.WaitForExit(); Write-Host 'killed' }
}
