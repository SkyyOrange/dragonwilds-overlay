# Installs, updates and uninstalls the built app on this computer. Only meant for GitHub's own computers.
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'This would change the overlay installed on this computer' }
$version = (Get-Content package.json | ConvertFrom-Json).version
$installer = (Resolve-Path "dist/DragonwildsOverlay-$version.exe").Path
$name = 'Dragonwilds Overlay'
$app = "$env:LOCALAPPDATA\Programs\dragonwilds-overlay\$name.exe"
$shortcuts = "$([Environment]::GetFolderPath('Desktop'))\$name.lnk", "$([Environment]::GetFolderPath('Programs'))\$name.lnk"

function Wait-For($what, $test, $seconds = 90) {
  for ($i = 0; $i -lt $seconds; $i++) {
    if (& $test) { "ok after $i s: $what"; return }
    Start-Sleep 1
  }
  Get-Process $name -ErrorAction SilentlyContinue | Format-Table Id, Path | Out-String
  Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Depth 1 -ErrorAction SilentlyContinue | Format-Table FullName | Out-String
  throw "Not after $seconds s: $what"
}
function Get-Running($path) { @(Get-Process $name -ErrorAction SilentlyContinue | Where-Object { -not $path -or $_.Path -eq $path }) }

# The last version without an installer, running, as its players have it.
$folder = (New-Item -ItemType Directory "$env:RUNNER_TEMP\with space").FullName
$old = "$folder\DragonwildsOverlay-0.14.1.exe"
Invoke-WebRequest 'https://github.com/SkyyOrange/dragonwilds-overlay/releases/download/v0.14.1/DragonwildsOverlay-0.14.1.exe' -OutFile $old
$new = "$folder\DragonwildsOverlay-$version.exe"
Copy-Item $installer $new
Start-Process $old
Wait-For 'the old version runs' { (Get-Running).Count -gt 0 }
Start-Sleep 5

# What it does when the player chooses Update: start the download, then quit.
Start-Process $new -ArgumentList "`"--replaces=$old`""
Get-Running | Stop-Process -Force
Wait-For 'the new version is installed and runs' { (Get-Running $app).Count -gt 0 }
Wait-For 'the old .exe is deleted' { -not (Test-Path $old) } 150
Wait-For 'the downloaded installer is deleted' { -not (Test-Path $new) }
foreach ($s in $shortcuts) { if (-not (Test-Path $s)) { throw "No shortcut: $s" } }
$found = (Get-Item $app).VersionInfo.ProductVersion
if (-not $found.StartsWith($version)) { throw "Installed $found" }

# The next update, from the installed app: its installer comes from the temporary folder.
$downloads = "$env:TEMP\DragonwildsOverlay-update"
New-Item -ItemType Directory $downloads -Force | Out-Null
$next = "$downloads\DragonwildsOverlay-$version.exe"
Copy-Item $installer $next
"Update from $next"
$before = (Get-Running $app).Id
Start-Process $next -ArgumentList '--updated'
Wait-For 'the update replaces the running app' { $now = (Get-Running $app).Id; $now -and -not ($now | Where-Object { $_ -in $before }) }
Wait-For 'its installer is deleted' { -not (Test-Path $next) }
foreach ($s in $shortcuts) { if (-not (Test-Path $s)) { throw "The update lost a shortcut: $s" } }

Get-Running | Stop-Process -Force
Start-Process (Get-ChildItem (Split-Path $app) -Filter 'Uninstall*.exe').FullName -ArgumentList '/S'
Wait-For 'uninstalling removes the app and its shortcuts' { -not (Test-Path $app) -and -not ($shortcuts | Where-Object { Test-Path $_ }) }
exit 0
