param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$ExeName = 'blackout-protocol.exe',
  [string]$OutputDir = 'ci-output',
  [string]$SummaryPath = '',
  [switch]$ExpectSigned
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Win32WindowIcon {
  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll", EntryPoint = "GetClassLongPtrW")]
  public static extern IntPtr GetClassLongPtr(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
"@

$script:Results = New-Object System.Collections.ArrayList
$script:Failed = 0
$appProcess = $null
$outputPath = (New-Item -ItemType Directory -Force -Path $OutputDir).FullName

function Add-Check {
  param([bool]$Condition, [string]$Message)
  if ($Condition) {
    Write-Host "PASS: $Message"
    [void]$script:Results.Add([pscustomobject]@{ Result = 'PASS'; Message = $Message })
  } else {
    Write-Host "FAIL: $Message"
    [void]$script:Results.Add([pscustomobject]@{ Result = 'FAIL'; Message = $Message })
    $script:Failed++
  }
}

function Write-Summary {
  if ([string]::IsNullOrWhiteSpace($SummaryPath)) { return }
  $lines = @('', '## Windows installer verification', '', '| Result | Check |', '| --- | --- |')
  foreach ($item in $script:Results) {
    $safeMessage = $item.Message -replace '\|', '/'
    $lines += "| $($item.Result) | $safeMessage |"
  }
  $lines += ''
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::AppendAllText($SummaryPath, (($lines -join "`n") + "`n"), $utf8)
}

function Emit-Notice {
  param([string]$Title, [string]$Message)
  $clean = $Message -replace '%', '%25'
  $clean = $clean -replace "`r", '%0D'
  $clean = $clean -replace "`n", '%0A'
  Write-Host "::notice title=$Title::$clean"
}

function Get-IconPreviewBase64 {
  param([System.Drawing.Bitmap]$Bitmap, [string]$PngPath)
  $size = 32
  $preview = New-Object System.Drawing.Bitmap $size, $size
  $graphics = [System.Drawing.Graphics]::FromImage($preview)
  try {
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.DrawImage($Bitmap, 0, 0, $size, $size)
    $preview.Save($PngPath, [System.Drawing.Imaging.ImageFormat]::Png)
    return [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($PngPath))
  } finally {
    $graphics.Dispose()
    $preview.Dispose()
  }
}

function Get-BitmapStats {
  param([System.Drawing.Bitmap]$Bitmap)
  $dark = 0
  $orange = 0
  $nonTransparent = 0
  for ($y = 0; $y -lt $Bitmap.Height; $y++) {
    for ($x = 0; $x -lt $Bitmap.Width; $x++) {
      $c = $Bitmap.GetPixel($x, $y)
      if ($c.A -le 128) { continue }
      $nonTransparent++
      if ($c.R -lt 70 -and $c.G -lt 80 -and $c.B -lt 90) { $dark++ }
      if ($c.R -gt 150 -and $c.G -gt 30 -and $c.G -lt 190 -and $c.B -lt 120 -and ($c.R - $c.B) -gt 80) { $orange++ }
    }
  }
  return [pscustomobject]@{
    Width = $Bitmap.Width
    Height = $Bitmap.Height
    NonTransparent = $nonTransparent
    Dark = $dark
    Orange = $orange
  }
}

function Get-SignatureInfo {
  param([string]$TargetPath)
  $signature = Get-AuthenticodeSignature -LiteralPath $TargetPath
  $subject = ''
  $thumbprint = ''
  if ($null -ne $signature.SignerCertificate) {
    $subject = $signature.SignerCertificate.Subject
    $thumbprint = $signature.SignerCertificate.Thumbprint
  }
  return [pscustomobject]@{
    Status = [string]$signature.Status
    StatusMessage = [string]$signature.StatusMessage
    Subject = $subject
    Thumbprint = $thumbprint
    SignatureType = [string]$signature.SignatureType
  }
}

function Get-AssociatedIconStats {
  param([string]$TargetPath, [string]$PngPath)
  $icon = [System.Drawing.Icon]::ExtractAssociatedIcon($TargetPath)
  if ($null -eq $icon) { return $null }
  $bitmap = $icon.ToBitmap()
  try {
    $bitmap.Save($PngPath, [System.Drawing.Imaging.ImageFormat]::Png)
    return (Get-BitmapStats -Bitmap $bitmap)
  } finally {
    $bitmap.Dispose()
    $icon.Dispose()
  }
}

function Get-UninstallEntry {
  $paths = @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
  )
  return Get-ItemProperty -Path $paths -ErrorAction SilentlyContinue | Where-Object {
    ($_.DisplayName -and ($_.DisplayName -like '*BLACKOUT*' -or $_.DisplayName -like '*Blackout Protocol*')) -or
    ($_.InstallLocation -and $_.InstallLocation -like '*blackout-protocol*') -or
    ($_.UninstallString -and $_.UninstallString -like '*blackout-protocol*')
  }
}

function Get-ExecutablePathFromCommand {
  param([string]$Command)
  if ([string]::IsNullOrWhiteSpace($Command)) { return $null }
  $text = $Command.Trim()
  if ($text -match '^"([^"]+)"') { return $Matches[1] }
  if ($text -match '^(.*?\.exe)') { return $Matches[1] }
  return $text
}

function Resolve-InstalledExe {
  param($Entry, [string]$FileName)
  $candidates = New-Object System.Collections.ArrayList

  if ($Entry.InstallLocation) {
    [void]$candidates.Add((Join-Path $Entry.InstallLocation $FileName))
  }
  if ($Entry.UninstallString) {
    $uninstallerPath = Get-ExecutablePathFromCommand -Command $Entry.UninstallString
    if ($uninstallerPath) {
      [void]$candidates.Add((Join-Path (Split-Path -Path $uninstallerPath -Parent) $FileName))
    }
  }
  if ($Entry.DisplayIcon) {
    $displayIconPath = Get-ExecutablePathFromCommand -Command ($Entry.DisplayIcon -replace ',\s*-?\d+\s*$', '')
    if ($displayIconPath) {
      [void]$candidates.Add((Join-Path (Split-Path -Path $displayIconPath -Parent) $FileName))
    }
  }

  if ($env:LOCALAPPDATA) {
    [void]$candidates.Add((Join-Path $env:LOCALAPPDATA "Programs\blackout-protocol\$FileName"))
    [void]$candidates.Add((Join-Path $env:LOCALAPPDATA "Programs\BLACKOUT PROTOCOL\$FileName"))
    [void]$candidates.Add((Join-Path $env:LOCALAPPDATA "Programs\Blackout Protocol\$FileName"))
  }
  if ($env:ProgramFiles) {
    [void]$candidates.Add((Join-Path $env:ProgramFiles "blackout-protocol\$FileName"))
    [void]$candidates.Add((Join-Path $env:ProgramFiles "BLACKOUT PROTOCOL\$FileName"))
    [void]$candidates.Add((Join-Path $env:ProgramFiles "Blackout Protocol\$FileName"))
  }

  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
      return (Get-Item -LiteralPath $candidate).FullName
    }
  }
  return $null
}

function Find-ShortcutToExe {
  param([string]$InstalledExe)
  $programDirs = @(
    (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
    (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs')
  )
  $shell = New-Object -ComObject WScript.Shell
  foreach ($dir in $programDirs) {
    if (-not (Test-Path -LiteralPath $dir)) { continue }
    $links = Get-ChildItem -LiteralPath $dir -Filter '*.lnk' -Recurse -ErrorAction SilentlyContinue
    foreach ($link in $links) {
      try {
        $shortcut = $shell.CreateShortcut($link.FullName)
        if ($shortcut.TargetPath -and ($shortcut.TargetPath -ieq $InstalledExe)) {
          return [pscustomobject]@{
            Path = $link.FullName
            Name = $link.Name
            TargetPath = $shortcut.TargetPath
            IconLocation = $shortcut.IconLocation
            WorkingDirectory = $shortcut.WorkingDirectory
          }
        }
      } catch {
        Write-Host "WARN: Could not read shortcut $($link.FullName): $($_.Exception.Message)"
      }
    }
  }
  return $null
}

try {
  $installerItem = Get-Item -LiteralPath $Installer

  # Installer file and PE header.
  Add-Check ($installerItem.Length -gt 40MB) "Installer exists and is larger than 40 MB ($($installerItem.Length) bytes)"
  $isPe = $false
  $stream = [System.IO.File]::OpenRead($installerItem.FullName)
  try {
    $header = New-Object byte[] 64
    [void]$stream.Read($header, 0, 64)
    $mzValid = ($header[0] -eq 0x4D -and $header[1] -eq 0x5A)
    $peOffset = [BitConverter]::ToInt32($header, 0x3C)
    if ($mzValid -and $peOffset -gt 0 -and $peOffset -lt $stream.Length) {
      $stream.Position = $peOffset
      $signature = New-Object byte[] 4
      [void]$stream.Read($signature, 0, 4)
      $isPe = ($signature[0] -eq 0x50 -and $signature[1] -eq 0x45 -and $signature[2] -eq 0 -and $signature[3] -eq 0)
    }
  } finally {
    $stream.Dispose()
  }
  Add-Check $isPe "Installer is a valid Windows PE executable"
  $installerVersion = $installerItem.VersionInfo
  $installerSignature = Get-SignatureInfo -TargetPath $installerItem.FullName
  if ($ExpectSigned) {
    Add-Check ($installerSignature.Status -eq 'Valid') "Installer has a valid Authenticode signature (status=$($installerSignature.Status), signer='$($installerSignature.Subject)')"
    Add-Check (-not [string]::IsNullOrWhiteSpace($installerSignature.Subject)) "Installer signature includes a signer certificate"
  } else {
    Add-Check ($installerSignature.Status -eq 'NotSigned') "Installer is unsigned as expected (status=$($installerSignature.Status))"
  }
  Write-Host "Installer filename: $($installerItem.Name)"
  Write-Host "Installer version info: ProductName='$($installerVersion.ProductName)' FileVersion='$($installerVersion.FileVersion)' ProductVersion='$($installerVersion.ProductVersion)'"

  $installerIconStats = Get-AssociatedIconStats -TargetPath $installerItem.FullName -PngPath (Join-Path $outputPath 'installer-icon.png')
  if ($null -ne $installerIconStats) {
    Write-Host "Installer icon: $($installerIconStats.Width)x$($installerIconStats.Height), orange=$($installerIconStats.Orange), dark=$($installerIconStats.Dark)"
    Add-Check ($installerIconStats.Orange -ge 3 -and $installerIconStats.Dark -ge 10) "Installer icon has the custom orange and dark design"
  } else {
    Add-Check $false "Installer icon can be extracted"
  }

  # Silent install.
  Write-Host 'Running NSIS installer silently...'
  $installProcess = Start-Process -FilePath $installerItem.FullName -ArgumentList '/S' -Wait -PassThru
  Add-Check ($installProcess.ExitCode -eq 0) "Silent installer exited with code 0 (actual $($installProcess.ExitCode))"

  # Locate the uninstall registry entry and installed executable.
  $uninstallEntry = $null
  $installedExe = $null
  $deadline = (Get-Date).AddSeconds(45)
  do {
    Start-Sleep -Milliseconds 500
    $uninstallEntry = Get-UninstallEntry | Select-Object -First 1
    if ($uninstallEntry) {
      $installedExe = Resolve-InstalledExe -Entry $uninstallEntry -FileName $ExeName
    }
  } while ((-not $uninstallEntry -or -not $installedExe) -and (Get-Date) -lt $deadline)

  if (-not $installedExe) {
    $searchRoots = @((Join-Path $env:LOCALAPPDATA 'Programs'), $env:ProgramFiles)
    foreach ($root in $searchRoots) {
      if (-not $root -or -not (Test-Path -LiteralPath $root)) { continue }
      $found = Get-ChildItem -LiteralPath $root -Filter $ExeName -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($found) {
        $installedExe = $found.FullName
        break
      }
    }
  }

  if ($uninstallEntry) {
    Add-Check ($uninstallEntry.DisplayName -like '*BLACKOUT PROTOCOL*') "Uninstall registry entry is registered under BLACKOUT PROTOCOL (DisplayName='$($uninstallEntry.DisplayName)', DisplayVersion='$($uninstallEntry.DisplayVersion)')"
  } else {
    Add-Check $false "Uninstall registry entry exists"
  }
  if (-not $installedExe -or -not (Test-Path -LiteralPath $installedExe)) {
    Add-Check $false "Installed executable $ExeName exists after silent install"
    throw "Installed executable was not found after silent install."
  }
  Add-Check $true "Installed executable exists at $installedExe"

  $installedDir = Split-Path -Path $installedExe -Parent
  $asarPath = Join-Path $installedDir 'resources\app.asar'
  Add-Check (Test-Path -LiteralPath $asarPath -PathType Leaf) "Installed app contains resources\app.asar"
  Emit-Notice 'Installer' ("file={0}; bytes={1}; PE={2}; silentExit={3}; installDir={4}; asar={5}; registry={6} {7}" -f $installerItem.Name, $installerItem.Length, $isPe, $installProcess.ExitCode, $installedDir, (Test-Path -LiteralPath $asarPath -PathType Leaf), $uninstallEntry.DisplayName, $uninstallEntry.DisplayVersion)
  $exeVersion = (Get-Item -LiteralPath $installedExe).VersionInfo
  Write-Host "Installed exe version info: ProductName='$($exeVersion.ProductName)' FileVersion='$($exeVersion.FileVersion)' ProductVersion='$($exeVersion.ProductVersion)'"
  Add-Check (-not [string]::IsNullOrWhiteSpace($exeVersion.ProductName)) "Installed executable has product version metadata"
  $exeSignature = Get-SignatureInfo -TargetPath $installedExe
  if ($ExpectSigned) {
    Add-Check ($exeSignature.Status -eq 'Valid') "Installed executable has a valid Authenticode signature (status=$($exeSignature.Status), signer='$($exeSignature.Subject)')"
  } else {
    Add-Check ($exeSignature.Status -eq 'NotSigned') "Installed executable is unsigned as expected (status=$($exeSignature.Status))"
  }
  Emit-Notice 'Code signing' ("expectSigned={0}; installerStatus={1}; installerSigner={2}; exeStatus={3}; exeSigner={4}" -f [bool]$ExpectSigned, $installerSignature.Status, $installerSignature.Subject, $exeSignature.Status, $exeSignature.Subject)

  # Start menu entry.
  $shortcut = Find-ShortcutToExe -InstalledExe $installedExe
  if ($shortcut) {
    Add-Check $true "Start menu entry exists and targets the installed exe: $($shortcut.Path)"
    Add-Check ($shortcut.Name -ieq 'Blackout Protocol.lnk') "Start menu entry name is 'Blackout Protocol' (actual '$($shortcut.Name)')"
    $iconUsesExe = [string]::IsNullOrWhiteSpace($shortcut.IconLocation) -or ($shortcut.IconLocation -eq ',0') -or $shortcut.IconLocation.StartsWith($installedExe, [System.StringComparison]::OrdinalIgnoreCase)
    Add-Check $iconUsesExe "Start menu shortcut icon uses the installed executable (IconLocation='$($shortcut.IconLocation)')"
    Write-Host "Start menu shortcut working directory: $($shortcut.WorkingDirectory)"
    Emit-Notice 'Start menu entry' ("path={0}; name={1}; target={2}; icon={3}; workingDir={4}" -f $shortcut.Path, $shortcut.Name, $shortcut.TargetPath, $shortcut.IconLocation, $shortcut.WorkingDirectory)
  } else {
    Add-Check $false "Start menu entry exists and targets the installed exe"
    Add-Check $false "Start menu entry name is 'Blackout Protocol'"
    Add-Check $false "Start menu shortcut icon uses the installed executable"
  }

  # Icon embedded in the installed executable (also the taskbar fallback).
  $exeIconStats = Get-AssociatedIconStats -TargetPath $installedExe -PngPath (Join-Path $outputPath 'taskbar-icon-from-exe.png')
  if ($null -ne $exeIconStats) {
    Write-Host "Installed exe icon: $($exeIconStats.Width)x$($exeIconStats.Height), orange=$($exeIconStats.Orange), dark=$($exeIconStats.Dark)"
    Add-Check ($exeIconStats.Orange -ge 3 -and $exeIconStats.Dark -ge 10) "Installed executable icon has the custom orange and dark design"
    Emit-Notice 'Installed exe icon' ("size={0}x{1}; orangePixels={2}; darkPixels={3}; nonTransparent={4}" -f $exeIconStats.Width, $exeIconStats.Height, $exeIconStats.Orange, $exeIconStats.Dark, $exeIconStats.NonTransparent)
  } else {
    Add-Check $false "Installed executable icon can be extracted"
  }

  # Launch the installed app.
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $cdpPort = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
  $listener.Stop()
  $userDataDir = Join-Path $outputPath 'userdata'
  New-Item -ItemType Directory -Force -Path $userDataDir | Out-Null

  $appArgs = @(
    "--remote-debugging-port=$cdpPort",
    "--user-data-dir=`"$userDataDir`"",
    '--remote-allow-origins=*'
  )
  $appProcess = Start-Process -FilePath $installedExe -ArgumentList $appArgs -PassThru

  $mainProc = $null
  $deadline = (Get-Date).AddSeconds(45)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 500
    if ($appProcess.HasExited) { break }
    $candidate = Get-Process -Id $appProcess.Id -ErrorAction SilentlyContinue
    if ($null -ne $candidate) {
      $candidate.Refresh()
      if ($candidate.MainWindowHandle -ne [IntPtr]::Zero) {
        $mainProc = $candidate
        break
      }
    }
  }

  if ($null -eq $mainProc) {
    if ($appProcess.HasExited) {
      Add-Check $false "Installed app stayed running long enough to open a window (exit code $($appProcess.ExitCode))"
    } else {
      Add-Check $false "Installed app opened a visible window within 45 seconds"
    }
    throw 'Installed app window did not appear.'
  }
  Add-Check $true "Installed app opened a visible window"
  Add-Check ($mainProc.MainWindowTitle -like '*BLACKOUT PROTOCOL*') "Window title shows BLACKOUT PROTOCOL (actual '$($mainProc.MainWindowTitle)')"

  # App UI, local health, config, and Socket.IO through the Chromium debugging port.
  $nodeCheck = Join-Path (Get-Location) 'scripts\windows-app-check.mjs'
  $appCheckOutput = & node $nodeCheck $cdpPort (Join-Path $outputPath 'app-window.png') 2>&1
  $appCheckExit = $LASTEXITCODE
  $appCheckOutput | ForEach-Object { Write-Host $_ }
  Add-Check ($appCheckExit -eq 0) "Installed app UI, local health, config, and Socket.IO check passed"
  Emit-Notice 'Installed app check' ("exit={0}; {1}" -f $appCheckExit, (($appCheckOutput | Out-String).Trim() -replace '\s+', ' '))

  # Taskbar/window icon source while the app is open.
  $hwnd = $mainProc.MainWindowHandle
  $bigIcon = [Win32WindowIcon]::SendMessage($hwnd, 0x007F, [IntPtr]1, [IntPtr]::Zero)
  $smallIcon = [Win32WindowIcon]::SendMessage($hwnd, 0x007F, [IntPtr]0, [IntPtr]::Zero)
  $small2Icon = [Win32WindowIcon]::SendMessage($hwnd, 0x007F, [IntPtr]2, [IntPtr]::Zero)
  $classIcon = [Win32WindowIcon]::GetClassLongPtr($hwnd, -14)
  Write-Host "Window icon handles: big=$bigIcon small=$smallIcon small2=$small2Icon class=$classIcon"

  $taskbarIcon = $bigIcon
  $taskbarSource = 'window big icon'
  if ($taskbarIcon -eq [IntPtr]::Zero) {
    $taskbarIcon = $small2Icon
    $taskbarSource = 'window small2 icon'
  }
  if ($taskbarIcon -eq [IntPtr]::Zero) {
    $taskbarIcon = $smallIcon
    $taskbarSource = 'window small icon'
  }
  if ($taskbarIcon -eq [IntPtr]::Zero) {
    $taskbarIcon = $classIcon
    $taskbarSource = 'window class icon'
  }

  if ($taskbarIcon -ne [IntPtr]::Zero) {
    try {
      $windowIcon = [System.Drawing.Icon]::FromHandle($taskbarIcon)
      $windowBitmap = $windowIcon.ToBitmap()
      try {
        $windowBitmap.Save((Join-Path $outputPath 'taskbar-icon-from-window.png'), [System.Drawing.Imaging.ImageFormat]::Png)
        $windowStats = Get-BitmapStats -Bitmap $windowBitmap
        Write-Host "Taskbar icon source: $taskbarSource; size=$($windowStats.Width)x$($windowStats.Height), orange=$($windowStats.Orange), dark=$($windowStats.Dark)"
        Add-Check ($windowStats.Orange -ge 3 -and $windowStats.Dark -ge 10) "Taskbar/window icon from $taskbarSource has the custom orange and dark design"
        Emit-Notice 'Taskbar icon' ("source={0}; handles big={1} small={2} small2={3} class={4}; size={5}x{6}; orangePixels={7}; darkPixels={8}" -f $taskbarSource, $bigIcon, $smallIcon, $small2Icon, $classIcon, $windowStats.Width, $windowStats.Height, $windowStats.Orange, $windowStats.Dark)
        $previewBase64 = Get-IconPreviewBase64 -Bitmap $windowBitmap -PngPath (Join-Path $outputPath 'taskbar-icon-preview.png')
        Emit-Notice 'Taskbar icon preview base64' $previewBase64
      } finally {
        $windowBitmap.Dispose()
      }
    } catch {
      Add-Check $false "Taskbar/window icon can be read from its window handle: $($_.Exception.Message)"
    }
  } elseif ($null -ne $exeIconStats) {
    Write-Host "No separate window icon handle. Taskbar falls back to the installed executable icon."
    Add-Check ($exeIconStats.Orange -ge 3 -and $exeIconStats.Dark -ge 10) "Taskbar icon (installed executable fallback) has the custom orange and dark design"
    Emit-Notice 'Taskbar icon' ("source=installed exe fallback; handles big={0} small={1} small2={2} class={3}; size={4}x{5}; orangePixels={6}; darkPixels={7}" -f $bigIcon, $smallIcon, $small2Icon, $classIcon, $exeIconStats.Width, $exeIconStats.Height, $exeIconStats.Orange, $exeIconStats.Dark)
    $fallbackBitmap = New-Object System.Drawing.Bitmap -ArgumentList (Join-Path $outputPath 'taskbar-icon-from-exe.png')
    try {
      $previewBase64 = Get-IconPreviewBase64 -Bitmap $fallbackBitmap -PngPath (Join-Path $outputPath 'taskbar-icon-preview.png')
      Emit-Notice 'Taskbar icon preview base64' $previewBase64
    } finally {
      $fallbackBitmap.Dispose()
    }
  } else {
    Add-Check $false "Taskbar/window icon is available"
  }

  # Best-effort full desktop screenshot, including the taskbar when the runner desktop is visible.
  try {
    [void][Win32WindowIcon]::ShowWindow($hwnd, 9)
    [void][Win32WindowIcon]::SetForegroundWindow($hwnd)
    Start-Sleep -Seconds 2
    $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $screenBitmap = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
    $graphics = [System.Drawing.Graphics]::FromImage($screenBitmap)
    try {
      $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
      $screenBitmap.Save((Join-Path $outputPath 'windows-desktop.png'), [System.Drawing.Imaging.ImageFormat]::Png)
      Write-Host "Saved desktop screenshot showing the window and taskbar ($($bounds.Width)x$($bounds.Height))."
    } finally {
      $graphics.Dispose()
      $screenBitmap.Dispose()
    }
  } catch {
    Write-Host "WARN: Desktop screenshot failed: $($_.Exception.Message)"
  }

  # Close the app through its window.
  $closedCleanly = $false
  if (-not $mainProc.HasExited) {
    [void]$mainProc.CloseMainWindow()
    $closedCleanly = $mainProc.WaitForExit(15000)
  }
  Add-Check $closedCleanly "Installed app exits cleanly when its window closes"
  if (-not $closedCleanly -and -not $mainProc.HasExited) {
    Stop-Process -Id $mainProc.Id -Force -ErrorAction SilentlyContinue
  }
  $appProcess = $null
} catch {
  Add-Check $false ("Verification script error: " + $_.Exception.Message)
} finally {
  if ($appProcess -and -not $appProcess.HasExited) {
    Stop-Process -Id $appProcess.Id -Force -ErrorAction SilentlyContinue
  }
  Write-Summary
}

if ($script:Failed -gt 0) {
  throw "$($script:Failed) Windows installer check(s) failed."
}
Write-Host 'All Windows installer checks passed.'
