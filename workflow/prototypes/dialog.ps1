Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Copy-Item -Recurse bin out/dialog
foreach ($name in "technotest", "rigger_career") {
$file = (Resolve-Path "parity/fixtures/characters/$name.chum").Path
$app = Start-Process out/dialog/ChummerGenSR4.exe -ArgumentList "`"$file`"" -PassThru
Start-Sleep 15
$root = [System.Windows.Automation.AutomationElement]::RootElement
$own = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $app.Id)
foreach ($window in $root.FindAll("Children", $own)) {
  "WINDOW " + $window.Current.Name
  Add-Type -AssemblyName System.Windows.Forms
  $window.SetFocus()
  [System.Windows.Forms.SendKeys]::SendWait("%d")
  Start-Sleep 2
  foreach ($item in $window.FindAll("Descendants", [System.Windows.Automation.Condition]::TrueCondition)) {
    $text = $item.Current.Name
    try { $text += " | " + $item.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch { }
    $text.Substring(0, [Math]::Min(2500, $text.Length))
  }
  break
}
Stop-Process -Id $app.Id -Force
}
