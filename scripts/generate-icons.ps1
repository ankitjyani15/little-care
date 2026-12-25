$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$destination = Join-Path $PSScriptRoot '../public/icons'
New-Item -ItemType Directory -Force -Path $destination | Out-Null

function New-LittleCareIcon([string]$name, [int]$size, [bool]$maskable, [bool]$badge = $false) {
  $bitmap = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.Color]::Transparent)
  $graphics.ScaleTransform($size / 512.0, $size / 512.0)
  $rose = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#925B68'))
  $cream = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#FFF8F3'))
  $background = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $heart = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $outline = [System.Drawing.Pen]::new($cream, 23)
  $check = [System.Drawing.Pen]::new($cream, 19)
  try {
    if (-not $badge) {
      if ($maskable) { $graphics.FillRectangle($rose, 0, 0, 512, 512) }
      else {
        $background.AddArc(0, 0, 148, 148, 180, 90)
        $background.AddArc(364, 0, 148, 148, 270, 90)
        $background.AddArc(364, 364, 148, 148, 0, 90)
        $background.AddArc(0, 364, 148, 148, 90, 90)
        $background.CloseFigure()
        $graphics.FillPath($rose, $background)
      }
    }
    # Original heart mark: all essential strokes fit inside the maskable safe circle.
    $heart.StartFigure()
    $heart.AddBezier(256, 369, 219, 340, 135, 281, 135, 211)
    $heart.AddBezier(135, 211, 135, 143, 215, 121, 256, 181)
    $heart.AddBezier(256, 181, 297, 121, 377, 143, 377, 211)
    $heart.AddBezier(377, 211, 377, 281, 293, 340, 256, 369)
    $heart.CloseFigure()
    if ($badge) {
      $graphics.FillPath($cream, $heart)
    } else {
      $outline.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
      $graphics.DrawPath($outline, $heart)
      $check.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
      $check.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
      $check.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
      $graphics.DrawLines($check, [System.Drawing.PointF[]]@([System.Drawing.PointF]::new(213, 250), [System.Drawing.PointF]::new(245, 282), [System.Drawing.PointF]::new(303, 218)))
    }
    $bitmap.Save((Join-Path $destination $name), [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $check.Dispose(); $outline.Dispose(); $heart.Dispose(); $background.Dispose()
    $cream.Dispose(); $rose.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
  }
}

New-LittleCareIcon 'icon-192.png' 192 $false
New-LittleCareIcon 'icon-512.png' 512 $false
New-LittleCareIcon 'maskable-512.png' 512 $true
New-LittleCareIcon 'apple-touch-icon.png' 180 $true
New-LittleCareIcon 'badge-96.png' 96 $false $true
