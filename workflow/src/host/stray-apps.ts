import { spawnSync } from "node:child_process";

/**
 * Stops every process of the current Windows session whose executable lives under the folder. A capture run starts
 * the apps it drives from its run folder; when the runner that started them dies first (Ctrl+C reaches it too),
 * killing the runner's process tree no longer finds them, so they are found by where they run from. Apps of other
 * sessions belong to other desktop lanes and are left alone.
 */
export function stopAppsUnder(folder: string): void {
  if (process.platform !== "win32") return;
  const result = spawnSync("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-Command",
    "$session = (Get-Process -Id $PID).SessionId; "
      + "Get-Process | Where-Object { $_.SessionId -eq $session -and $_.Path -and $_.Path.StartsWith($env:STRAY_APPS_ROOT, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force",
  ], { env: { ...process.env, STRAY_APPS_ROOT: folder.endsWith("\\") ? folder : `${folder}\\` }, timeout: 30_000, stdio: "ignore" });
  if (result.error !== undefined) throw result.error;
}

/** The arguments that make PowerShell do the same in the session it is started in, such as another desktop lane's. */
export function stopAppsArguments(folder: string): string[] {
  const root = (folder.endsWith("\\") ? folder : `${folder}\\`).replaceAll("'", "''");
  return [
    "-NoProfile", "-NonInteractive", "-Command",
    "$session = (Get-Process -Id $PID).SessionId; "
      + `Get-Process | Where-Object { $_.SessionId -eq $session -and $_.Path -and $_.Path.StartsWith('${root}', [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force`,
  ];
}
