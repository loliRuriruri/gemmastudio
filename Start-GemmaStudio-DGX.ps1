# GemmaStudio → DGX Spark Qwen 원격 추론 런처
# 사용법:  .\Start-GemmaStudio-DGX.ps1
#          .\Start-GemmaStudio-DGX.ps1 -Stop
#
# 동작 순서
#   1) DGX Spark vLLM(8000) 도달 확인 (SSH 터널 18000 경유)
#   2) SSH 터널이 없으면 자동 생성 (127.0.0.1:18000 → DGX 127.0.0.1:8000)
#   3) 46454 포트에 호환 프록시(shim) 기동 — 로컬 llama-server 대체
#   4) GemmaStudio.exe 실행 (로컬 GGUF 미로드)
#
# 종료 시 shim 을 정리하고, 터널은 남겨 재실행을 빠르게 한다.

[CmdletBinding()]
param(
    [switch]$Stop,
    [switch]$Status,
    [string]$Upstream = 'http://127.0.0.1:18000',
    [int]$LocalPort = 46454,
    [int]$TunnelPort = 18000,
    [int]$RemotePort = 8000,
    [string]$DgxHost = '192.168.0.70',
    [string]$DgxUser = 'a2katsu2',
    [string]$SshKey = "$env:USERPROFILE\.ssh\id_ed25519_dgx1",
    [string]$DeploymentRoot = 'I:\GemmaStudio_Deployment'
)

$ErrorActionPreference = 'Stop'
$WorkRoot = Join-Path $DeploymentRoot '_dgx_work'
$ShimExe  = Join-Path $WorkRoot 'shim\llama-server-shim.exe'
$ShimLog  = Join-Path $WorkRoot 'shim\_shim.log'
$TunnelLog = Join-Path $WorkRoot 'tunnel.log'
$PidFile  = Join-Path $WorkRoot 'runtime-pids.json'
$AppExe   = Join-Path $DeploymentRoot 'GemmaStudio.exe'

function Write-Step($msg) { Write-Host "[DGX] $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "[ OK] $msg" -ForegroundColor Green }
function Write-Warn2($msg){ Write-Host "[WARN] $msg" -ForegroundColor Yellow }
function Write-Err2($msg) { Write-Host "[FAIL] $msg" -ForegroundColor Red }

function Test-Upstream([int]$TimeoutSec = 4) {
    $candidates = @('http://127.0.0.1:18020', 'http://127.0.0.1:18000')
    if ($Upstream -and -not ($candidates -contains $Upstream)) {
        $candidates = @($Upstream) + $candidates
    }
    foreach ($cand in $candidates) {
        try {
            $r = Invoke-WebRequest -Uri "$cand/v1/models" -TimeoutSec $TimeoutSec -UseBasicParsing
            if ($r.StatusCode -eq 200) {
                $j = $r.Content | ConvertFrom-Json
                if ($j.data -and $j.data.Count -gt 0) {
                    $script:Upstream = $cand
                    return $j.data[0].id
                }
            }
        } catch { }
    }
    return $null
}

function Test-TunnelProcess {
    foreach ($p in (18020, 18000)) {
        $conn = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
        if ($conn) {
            $proc = Get-Process -Id $conn[0].OwningProcess -ErrorAction SilentlyContinue
            if ($proc -and $proc.ProcessName -eq 'ssh') { return $proc }
        }
    }
    return $null
}

function Start-Tunnel {
    Write-Step "SSH 터널 생성: 18020->8020 (GLM) 및 18000->8000 (Qwen/vLLM) on $DgxHost"
    if (-not (Test-Path $SshKey)) { throw "SSH 키를 찾을 수 없습니다: $SshKey" }
    $args = @(
        '-N',
        '-o', 'BatchMode=yes',
        '-o', 'ExitOnForwardFailure=yes',
        '-o', 'ServerAliveInterval=30',
        '-o', 'ServerAliveCountMax=3',
        '-o', 'StrictHostKeyChecking=accept-new',
        '-i', $SshKey,
        '-L', "127.0.0.1:18020:127.0.0.1:8020",
        '-L', "127.0.0.1:18000:127.0.0.1:8000",
        "${DgxUser}@${DgxHost}"
    )
    $p = Start-Process -FilePath 'ssh' -ArgumentList $args -PassThru -WindowStyle Hidden `
            -RedirectStandardError $TunnelLog -RedirectStandardOutput "$TunnelLog.out"
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-TunnelProcess) { Write-Ok "터널 준비됨 (pid $($p.Id))"; return $p }
        if ($p.HasExited) { throw "SSH 터널이 종료되었습니다. 로그: $TunnelLog" }
    }
    throw "SSH 터널이 10초 안에 열리지 않았습니다."
}

function Get-PortOwner([int]$Port) {
    $c = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if (-not $c) { return $null }
    return Get-Process -Id $c[0].OwningProcess -ErrorAction SilentlyContinue
}

function Stop-Shim {
    $owner = Get-PortOwner $LocalPort
    if ($owner -and $owner.ProcessName -eq 'llama-server-shim') {
        Write-Step "shim 종료 (pid $($owner.Id))"
        Stop-Process -Id $owner.Id -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 600
    }
}

function Start-Shim {
    if (-not (Test-Path $ShimExe)) { throw "shim 실행 파일이 없습니다: $ShimExe" }
    $existing = Get-PortOwner $LocalPort
    if ($existing) {
        if ($existing.ProcessName -eq 'llama-server-shim') { Write-Ok "shim 이미 실행 중 (pid $($existing.Id))"; return $existing }
        throw "포트 $LocalPort 을 다른 프로세스가 사용 중입니다: $($existing.ProcessName) (pid $($existing.Id)). GemmaStudio 를 종료한 뒤 다시 실행하세요."
    }
    Write-Step "shim 기동: 127.0.0.1:$LocalPort  (upstream $Upstream)"
    # Windows PowerShell 5.1 has no Start-Process -Environment; child processes inherit
    # this process's environment, so set it here and restore it afterwards.
    $prevUpstream = $env:GEMMASTUDIO_DGX_UPSTREAM
    $prevBodies = $env:GEMMASTUDIO_DGX_LOG_BODIES
    $env:GEMMASTUDIO_DGX_UPSTREAM = $Upstream
    if ($env:GEMMASTUDIO_DGX_LOG_BODIES -ne '1') { $env:GEMMASTUDIO_DGX_LOG_BODIES = '0' }
    try {
        $p = Start-Process -FilePath $ShimExe `
                -ArgumentList '--port', $LocalPort, '--host', '127.0.0.1', '--model', 'remote-qwen' `
                -PassThru -WindowStyle Hidden
    } finally {
        if ($null -eq $prevUpstream) { Remove-Item Env:\GEMMASTUDIO_DGX_UPSTREAM -ErrorAction SilentlyContinue }
        else { $env:GEMMASTUDIO_DGX_UPSTREAM = $prevUpstream }
        if ($null -eq $prevBodies) { Remove-Item Env:\GEMMASTUDIO_DGX_LOG_BODIES -ErrorAction SilentlyContinue }
        else { $env:GEMMASTUDIO_DGX_LOG_BODIES = $prevBodies }
    }
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 300
        try {
            $h = Invoke-WebRequest -Uri "http://127.0.0.1:$LocalPort/health" -TimeoutSec 2 -UseBasicParsing
            if ($h.StatusCode -eq 200) { Write-Ok "shim 준비됨 (pid $($p.Id))"; return $p }
        } catch { }
        if ($p.HasExited) { throw "shim 이 조기 종료되었습니다. 로그: $ShimLog" }
    }
    throw "shim 이 응답하지 않습니다."
}

function Show-Status {
    Write-Host "`n=== GemmaStudio / DGX 상태 ===" -ForegroundColor White
    $tunnel = Test-TunnelProcess
    if ($tunnel) { Write-Ok "SSH 터널: pid $($tunnel.Id) (포트 $TunnelPort)" } else { Write-Warn2 "SSH 터널 없음" }
    $model = Test-Upstream
    if ($model) { Write-Ok "DGX 모델: $model" } else { Write-Err2 "DGX 응답 없음 ($Upstream)" }
    $owner = Get-PortOwner $LocalPort
    if ($owner) { Write-Ok "포트 $LocalPort : $($owner.ProcessName) (pid $($owner.Id))" } else { Write-Warn2 "포트 $LocalPort 비어 있음" }
    $local = Get-CimInstance Win32_Process -Filter "name='llama-server.exe'" -ErrorAction SilentlyContinue |
             Where-Object { $_.ExecutablePath -like '*GemmaStudio_Data*' }
    if ($local) { Write-Err2 "로컬 llama-server 실행 중 (pid $($local.ProcessId)) — Gemma4 가 RAM 에 로드됩니다" }
    else { Write-Ok "로컬 llama-server 없음 (Gemma4 미로드)" }
    $gs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
          Where-Object { $_.Name -eq 'GemmaStudio.exe' -or $_.ExecutablePath -like '*Gemma Studio Deployment.exe' }
    if ($gs) {
        $mb = ($gs | Measure-Object WorkingSetSize -Sum).Sum / 1MB
        Write-Ok ("GemmaStudio 실행 중: {0:N0} MB" -f $mb)
    } else { Write-Warn2 "GemmaStudio 실행 중 아님" }
    $os = Get-CimInstance Win32_OperatingSystem
    Write-Host ("시스템 메모리: 사용 {0:N1} GB / 전체 {1:N1} GB" -f (($os.TotalVisibleMemorySize - $os.FreePhysicalMemory)/1MB), ($os.TotalVisibleMemorySize/1MB))
    Write-Host ""
}

# ---------------- main ----------------

if ($Status) { Show-Status; return }

if ($Stop) {
    Write-Step "GemmaStudio 종료"
    Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq 'GemmaStudio.exe' -or $_.ExecutablePath -like '*Gemma Studio Deployment.exe' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 800
    Stop-Shim
    Write-Ok "정리 완료 (터널은 유지)"
    return
}

Write-Host "`n=== GemmaStudio → DGX Spark Qwen 원격 추론 ===`n" -ForegroundColor White

# 0) Electron 이 Node 모드로 실행되지 않도록 방지.
#    ELECTRON_RUN_AS_NODE=1 이 상속되면 Electron 앱이 Node 로 동작해
#    "bad option" 만 출력하고 즉시 종료한다(창이 뜨지 않음).
if ($env:ELECTRON_RUN_AS_NODE) {
    Write-Warn2 "ELECTRON_RUN_AS_NODE=$($env:ELECTRON_RUN_AS_NODE) 를 제거합니다 (앱이 Node 모드로 실행되는 것을 방지)"
    Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
}

# 1) 터널
$tunnel = Test-TunnelProcess
if (-not $tunnel) {
    $tunnel = Start-Tunnel
} else {
    Write-Ok "기존 SSH 터널 사용 (pid $($tunnel.Id))"
}

# 2) DGX 모델 확인
$model = Test-Upstream -TimeoutSec 8
if (-not $model) {
    Write-Warn2 "DGX 응답 없음. 서버 상태를 확인합니다..."
    & ssh -o BatchMode=yes -o ConnectTimeout=8 -i $SshKey "${DgxUser}@${DgxHost}" 'systemctl is-active qwen-dgx.service 2>/dev/null || docker ps --filter name=flash-next --format "{{.Status}}"' 2>&1 |
        ForEach-Object { Write-Host "  $_" -ForegroundColor DarkGray }
    throw "DGX Qwen 서버가 응답하지 않습니다. DGX 에서 qwen-dgx.service 를 확인하세요."
}
Write-Ok "DGX 모델: $model"

# 3) shim
Stop-Shim | Out-Null
$shim = Start-Shim

# 4) 앱
Write-Step "GemmaStudio 실행"
$already = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
           Where-Object { $_.Name -eq 'GemmaStudio.exe' -or $_.ExecutablePath -like '*Gemma Studio Deployment.exe' }
if ($already) {
    Write-Warn2 "GemmaStudio 가 이미 실행 중입니다 (pid $($already[0].ProcessId)). 재시작하려면 -Stop 후 다시 실행하세요."
} else {
    $env:PORTABLE_EXECUTABLE_DIR = $DeploymentRoot
    $app = Start-Process -FilePath $AppExe -WorkingDirectory $DeploymentRoot -PassThru
    Write-Step "런처 기동 (pid $($app.Id)) — 앱 프로세스 대기 중..."
    $spawned = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 500
        $running = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
                     Where-Object { $_.Name -eq 'Gemma Studio Deployment.exe' })
        if ($running.Count -gt 0) { Write-Ok "GemmaStudio 실행됨 ($($running.Count)개 프로세스)"; $spawned = $true; break }
        if ($app.HasExited -and $i -gt 17) { break }
    }
    if (-not $spawned) {
        Write-Err2 "GemmaStudio 창이 뜨지 않았습니다."
        Write-Host "  확인: 환경변수 ELECTRON_RUN_AS_NODE 가 남아있지 않은지, 46454 포트를 shim 이 점유 중인지" -ForegroundColor DarkGray
        Write-Host "  수동 실행: I:\GemmaStudio_Deployment\GemmaStudio.exe 를 직접 더블클릭하세요." -ForegroundColor DarkGray
    }
}

# 5) PID 기록
@{ shim = $shim.Id; tunnel = (Test-TunnelProcess).Id; startedAt = (Get-Date).ToString('o') } |
    ConvertTo-Json | Set-Content $PidFile -Encoding UTF8

Start-Sleep -Seconds 3
Show-Status
Write-Host "중지: .\Start-GemmaStudio-DGX.ps1 -Stop" -ForegroundColor DarkGray
Write-Host "상태: .\Start-GemmaStudio-DGX.ps1 -Status`n" -ForegroundColor DarkGray
