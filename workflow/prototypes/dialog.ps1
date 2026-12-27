Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Copy-Item -Recurse bin out/dialog
$file = (Resolve-Path "parity/fixtures/characters/technotest.chum").Path
$app = Start-Process out/dialog/ChummerGenSR4.exe -ArgumentList "`"$file`"" -PassThru
Start-Sleep 15
$root = [System.Windows.Automation.AutomationElement]::RootElement
$own = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $app.Id)
foreach ($window in $root.FindAll("Children", $own)) {
  "WINDOW " + $window.Current.Name
  foreach ($item in $window.FindAll("Descendants", [System.Windows.Automation.Condition]::TrueCondition)) {
    if ($item.Current.Name -match "Details") { try { $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() } catch { "$_" } }
  }
  Start-Sleep 2
  foreach ($item in $window.FindAll("Descendants", [System.Windows.Automation.Condition]::TrueCondition)) {
    $text = $item.Current.Name
    try { $text += " | " + $item.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch { }
    $text.Substring(0, [Math]::Min(3000, $text.Length))
  }
  break
}
Stop-Process -Id $app.Id -Force
