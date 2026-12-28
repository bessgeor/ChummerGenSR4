Add-Type -AssemblyName System.Drawing
$b = New-Object System.Drawing.Bitmap 766, 210
$g = [System.Drawing.Graphics]::FromImage($b); $g.Clear([System.Drawing.Color]::White)
$g.TextRenderingHint = 'ClearTypeGridFit'; $g.SmoothingMode = 'AntiAlias'
$f = New-Object System.Drawing.Font 'Microsoft Sans Serif', 8
$g.TranslateTransform(35, 104); $g.RotateTransform(-90)
$g.DrawString('Karma Remaining', $f, [System.Drawing.Brushes]::Black, -42, -7)
"text drawn"
