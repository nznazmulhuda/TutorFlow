# TutorFlow local Android setup for Windows (user scope, no admin needed).
# Checks RAM, disk and virtualization, installs Node 24.22.1, pnpm 12.15.0,
# Temurin JDK 17 and the Android SDK + emulator, creates an AVD, then runs
# the TutorFlow mobile app on the emulator with `expo run:android`.
# Re-running is safe: finished steps are skipped.

# Cmdlets stop on error; native tools are checked by exit code (PowerShell 5.1
# would otherwise treat any stderr line from java/sdkmanager as fatal).
$ErrorActionPreference = 'Continue'
$PSDefaultParameterValues = @{ '*:ErrorAction' = 'Stop' }
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo       = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$Mobile     = Join-Path $Repo 'apps\mobile'
$LogDir     = Join-Path $Repo 'test-results'
$Tools      = Join-Path $env:LOCALAPPDATA 'TutorFlowTools'
$NodeVer    = '24.22.1'
$PnpmVer    = '12.15.0'
$NodeDir    = Join-Path $Tools "node-v$NodeVer-win-x64"
$JdkDir     = Join-Path $Tools 'jdk-17'
$Sdk        = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$CmdlineUrl = 'https://dl.google.com/android/repository/commandlinetools-win-13114758_latest.zip'
$Api        = '35'
$BuildTools = '36.0.0'
$Image      = "system-images;android-$Api;google_apis;x86_64"
$Avd        = "TutorFlow_API$Api"
$Dl         = Join-Path $Tools 'downloads'

New-Item -ItemType Directory -Force -Path $LogDir, $Tools, $Dl | Out-Null
Start-Transcript -Path (Join-Path $LogDir 'android-setup.log') -Force | Out-Null

function Step($t) { Write-Output ''; Write-Output "=== $t ===" }
function Fail($t) { Write-Output "STOPPED: $t"; Stop-Transcript | Out-Null; exit 1 }
function Run {
    param([string]$Exe, [string[]]$ArgList, [string]$Stdin)
    if ($Stdin) { $Stdin | & $Exe @ArgList 2>&1 | ForEach-Object { "$_" } }
    else { & $Exe @ArgList 2>&1 | ForEach-Object { "$_" } }
    if ($LASTEXITCODE -ne 0) { Fail "$Exe $($ArgList -join ' ') exited with $LASTEXITCODE" }
}
function Get-File($Url, $Out) {
    if (-not (Test-Path $Out)) {
        Write-Output "Downloading $Url"
        Invoke-WebRequest -Uri $Url -OutFile "$Out.part" -UseBasicParsing
        Move-Item "$Out.part" $Out -Force
    }
}
function Unzip($Zip, $Dest) {
    New-Item -ItemType Directory -Force -Path $Dest | Out-Null
    tar.exe -xf $Zip -C $Dest
    if ($LASTEXITCODE -ne 0) { Expand-Archive -Path $Zip -DestinationPath $Dest -Force }
}
function Add-UserPath($Dir) {
    $p = [Environment]::GetEnvironmentVariable('Path', 'User'); if (-not $p) { $p = '' }
    if (($p -split ';') -notcontains $Dir) {
        [Environment]::SetEnvironmentVariable('Path', ($Dir + ';' + $p).TrimEnd(';'), 'User')
    }
    if (($env:Path -split ';') -notcontains $Dir) { $env:Path = "$Dir;$env:Path" }
}

# ---------------------------------------------------------------- checks
Step 'Machine check'
$cs   = Get-CimInstance Win32_ComputerSystem
$cpu  = Get-CimInstance Win32_Processor | Select-Object -First 1
$os   = Get-CimInstance Win32_OperatingSystem
$ram  = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
$free = [math]::Round($os.FreePhysicalMemory / 1MB, 1)
Write-Output "OS: $($os.Caption) $($os.Version) | arch: $env:PROCESSOR_ARCHITECTURE"
Write-Output "CPU: $($cpu.Name) | cores: $($cpu.NumberOfCores) | logical: $($cpu.NumberOfLogicalProcessors)"
Write-Output "RAM: $ram GB total, $free GB free now"
foreach ($d in (Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Used -ne $null })) {
    Write-Output ("Disk {0}: {1} GB free of {2} GB" -f $d.Name, [math]::Round($d.Free/1GB,1), [math]::Round(($d.Used+$d.Free)/1GB,1))
}
Write-Output "Virtualization enabled in firmware: $($cpu.VirtualizationFirmwareEnabled)"
Write-Output "Hypervisor running (Hyper-V/WHPX active): $($cs.HypervisorPresent)"

if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { Fail 'This script expects x64 Windows. ARM64 needs an arm64 system image.' }
$sysDrive = (Get-PSDrive ($env:LOCALAPPDATA.Substring(0,1)))
if ($sysDrive.Free / 1GB -lt 15) { Fail "Less than 15 GB free on $($sysDrive.Name): (needed for SDK, emulator and Gradle caches)." }
if ($ram -lt 8) { Write-Output 'WARNING: under 8 GB RAM. The emulator plus a Gradle build will be very slow.' }
if (-not $cpu.VirtualizationFirmwareEnabled -and -not $cs.HypervisorPresent) {
    Write-Output 'WARNING: virtualization looks OFF in BIOS/UEFI. Tools will install, but the emulator needs VT-x/AMD-V turned on.'
}

# ---------------------------------------------------------------- node + pnpm
Step "Node $NodeVer"
if (-not (Test-Path (Join-Path $NodeDir 'node.exe'))) {
    $zip = Join-Path $Dl "node-v$NodeVer-win-x64.zip"
    Get-File "https://nodejs.org/dist/v$NodeVer/node-v$NodeVer-win-x64.zip" $zip
    $sums = (Invoke-WebRequest "https://nodejs.org/dist/v$NodeVer/SHASUMS256.txt" -UseBasicParsing).Content
    $want = ($sums -split "`n" | Where-Object { $_ -match "node-v$NodeVer-win-x64.zip" }) -replace '\s.*$', ''
    $got  = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
    if ($want.Trim() -ne $got) { Remove-Item $zip; Fail 'Node zip checksum mismatch.' }
    Unzip $zip $Tools
}
Add-UserPath $NodeDir
Run (Join-Path $NodeDir 'node.exe') @('--version')

Step "pnpm $PnpmVer"
$pnpmCmd = Join-Path $NodeDir 'pnpm.cmd'
$have = if (Test-Path $pnpmCmd) { (& $pnpmCmd --version) 2>$null } else { '' }
if ($have -ne $PnpmVer) { Run (Join-Path $NodeDir 'npm.cmd') @('install', '-g', "pnpm@$PnpmVer") }
Run $pnpmCmd @('--version')

# ---------------------------------------------------------------- JDK 17
Step 'JDK 17 (Eclipse Temurin)'
if (-not (Test-Path (Join-Path $JdkDir 'bin\java.exe'))) {
    $zip = Join-Path $Dl 'temurin17.zip'
    Get-File 'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse?project=jdk' $zip
    $tmp = Join-Path $Tools 'jdk-extract'
    if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
    Unzip $zip $tmp
    Move-Item (Get-ChildItem $tmp -Directory | Select-Object -First 1).FullName $JdkDir
    Remove-Item $tmp -Recurse -Force
}
[Environment]::SetEnvironmentVariable('JAVA_HOME', $JdkDir, 'User'); $env:JAVA_HOME = $JdkDir
Add-UserPath (Join-Path $JdkDir 'bin')
Run (Join-Path $JdkDir 'bin\java.exe') @('-version')

# ---------------------------------------------------------------- Android SDK
Step 'Android SDK command line tools'
$latest = Join-Path $Sdk 'cmdline-tools\latest'
if (-not (Test-Path (Join-Path $latest 'bin\sdkmanager.bat'))) {
    $zip = Join-Path $Dl 'cmdline-tools.zip'
    Get-File $CmdlineUrl $zip
    $tmp = Join-Path $Tools 'cmdline-extract'
    if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
    Unzip $zip $tmp
    New-Item -ItemType Directory -Force -Path (Join-Path $Sdk 'cmdline-tools') | Out-Null
    Move-Item (Join-Path $tmp 'cmdline-tools') $latest
    Remove-Item $tmp -Recurse -Force
}
[Environment]::SetEnvironmentVariable('ANDROID_HOME', $Sdk, 'User'); $env:ANDROID_HOME = $Sdk
Add-UserPath (Join-Path $latest 'bin')
Add-UserPath (Join-Path $Sdk 'platform-tools')
Add-UserPath (Join-Path $Sdk 'emulator')
$sdkm = Join-Path $latest 'bin\sdkmanager.bat'
$avdm = Join-Path $latest 'bin\avdmanager.bat'

Step 'Accept Android SDK licenses (approved by Nur)'
Run $sdkm @("--sdk_root=$Sdk", '--licenses') ("y`n" * 30)

Step 'Install platform tools, emulator, platform, build tools, system image'
Run $sdkm @("--sdk_root=$Sdk", 'platform-tools', 'emulator', "platforms;android-$Api", "build-tools;$BuildTools", $Image)

Step 'Emulator hardware acceleration check'
$emu = Join-Path $Sdk 'emulator\emulator.exe'
$accel = & $emu -accel-check 2>&1 | ForEach-Object { "$_" }
$accel
if ($LASTEXITCODE -ne 0) {
    Fail ('Emulator acceleration is not available. Fix: turn on Intel VT-x / AMD SVM in BIOS/UEFI, ' +
          'and/or as admin run: Enable-WindowsOptionalFeature -Online -FeatureName HypervisorPlatform, then reboot and rerun this script.')
}

Step "Create AVD $Avd"
$avds = & $emu -list-avds 2>$null
if ($avds -notcontains $Avd) {
    Run $avdm @('create', 'avd', '-n', $Avd, '-k', $Image, '-d', 'pixel_7', '--force') "no`n"
}

# ---------------------------------------------------------------- project
Step 'pnpm install (lockfile only)'
Push-Location $Repo
Run $pnpmCmd @('install', '--frozen-lockfile')
Pop-Location

Step 'Boot emulator'
$adb = Join-Path $Sdk 'platform-tools\adb.exe'
$running = (& $adb devices) -match 'emulator-\d+\s+device'
if (-not $running) {
    Start-Process -FilePath $emu -ArgumentList @('-avd', $Avd, '-netdelay', 'none', '-netspeed', 'full')
    & $adb wait-for-device
    $t = 0
    while (((& $adb shell getprop sys.boot_completed) 2>$null) -notmatch '1') {
        Start-Sleep 5; $t += 5
        if ($t -gt 300) { Fail 'Emulator did not finish booting in 5 minutes.' }
    }
}
Write-Output 'Emulator booted.'
& $adb devices

Step 'Build and run TutorFlow (expo run:android). Metro keeps running in this window.'
Push-Location $Mobile
& $pnpmCmd exec expo run:android 2>&1 | ForEach-Object { "$_" }
Pop-Location
Stop-Transcript | Out-Null
