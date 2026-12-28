Add-Type -AssemblyName System.Drawing, System.Windows.Forms, System.Windows.Forms.DataVisualization
$ns = 'System.Windows.Forms.DataVisualization.Charting'
function Draw {
  $c = New-Object "$ns.Chart"; $c.Width = 766; $c.Height = 210
  $a = New-Object "$ns.ChartArea" 'a'; $c.ChartAreas.Add($a); $a.AxisX.LabelStyle.Enabled = $false; $a.AxisY.Title = 'Karma Remaining'
  $s = $c.Series.Add('s'); $s.ChartType = 'Area'; [void]$s.Points.AddXY(1, 16); [void]$s.Points.AddXY(2, 11); [void]$s.Points.AddXY(3, 5)
  $b = New-Object System.Drawing.Bitmap 766, 210, ([System.Drawing.Imaging.PixelFormat]::Format32bppPArgb)
  $c.DrawToBitmap($b, (New-Object System.Drawing.Rectangle 0, 0, 766, 210))
  $px = foreach ($y in 130..148) { foreach ($x in 25..45) { $b.GetPixel($x, $y).ToArgb().ToString('X8') } }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $h = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($px -join ' ')))
  "TRIAL ps chart K " + $h.Substring(0, 17) + " " + $b.GetPixel(39,142).ToArgb().ToString('X8')
}
Draw; Draw
