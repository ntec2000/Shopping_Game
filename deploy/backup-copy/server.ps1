<#
서버 PC에서: 날마다 서버 전체를 모아 공개 열쇠로 잠그고, 사무실의 다른 PC로 보낸다. server.cmd로 부른다.
  on    켜기(관리자). 다른 PC에서 만든 to-server.json을 읽는다. 처음부터 끝까지 한 번 해 보고, 되면 예약 작업 KKB-Copy를 남긴다
  run   예약 작업이 한 시간마다 부른다. 하루 한 번 만들고, 다른 PC가 받았다고 할 때까지 다시 보낸다
  show  지금 상태      off  끄기
푸는 열쇠는 이 PC에 없다. 여기서는 잠그기만 한다. 비밀값은 화면과 기록에 쓰지 않는다.
#>
param([string]$Do = 'show', [string]$Home1 = 'C:\kkb-copy', [string]$From = '', [string[]]$Collect = @(), [switch]$Now)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8; $utf8 = New-Object Text.UTF8Encoding $false
$Win = $env:OS -eq 'Windows_NT'; $task = 'KKB-Copy'; $code = 0
function Join([string]$a, [string]$b) { [IO.Path]::Combine($a, $b) }
$stateFile = Join $Home1 'state.json'; $confFile = Join $Home1 'config.json'; $work = Join $Home1 'work'; $ready = Join $Home1 'ready'; $log = Join $Home1 'log.txt'
function Say([string]$m) { $l = "$(Get-Date -Format 'MM-dd HH:mm:ss') $m"; Write-Host $l; if (Test-Path $Home1) { [IO.File]::AppendAllText($log, $l + "`r`n", $utf8) } }
function Run([string]$exe, [string[]]$a) { $ErrorActionPreference = 'Continue'; $r = & $exe @a 2>&1; $c = $LASTEXITCODE; $ErrorActionPreference = 'Stop'; if ($c -ne 0) { throw "$([IO.Path]::GetFileName($exe)) 실패($c): $(($r | Select-Object -Last 2) -join ' ')" }; $r }
function Sum([string]$p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower() }
function Tool([string]$n) { $p = Join $PSScriptRoot "$n.exe"; if ($Win) { if (-not (Test-Path $p)) { throw "$n.exe 가 없습니다" }; $p } else { $n } }
function Epoch { [int64]([DateTime]::UtcNow - [DateTime]'1970-01-01').TotalSeconds }
function Read-Json([string]$p) { if (Test-Path -LiteralPath $p) { [IO.File]::ReadAllText($p) | ConvertFrom-Json } }
# 옆에 다 쓴 뒤 바꿔치기한다. 고장 알림이 읽는 중이면 잠깐 뒤 다시 한다
function Save-State { [IO.File]::WriteAllText("$stateFile.new", ($script:st | ConvertTo-Json), $utf8); foreach ($i in 1..10) { try { Move-Item -LiteralPath "$stateFile.new" $stateFile -Force; return } catch { if ($i -eq 10) { throw }; Start-Sleep -Milliseconds 300 } } }
# 관리자와 SYSTEM만 읽는 폴더
function Lock-Dir([string]$p) { [void](New-Item -ItemType Directory -Force $p); if ($Win) { [void](Run 'icacls' @($p, '/inheritance:r', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F')) } }
function Secret([string]$t, [bool]$in) { Add-Type -AssemblyName System.Security; $s = [Security.Cryptography.DataProtectionScope]::LocalMachine
    if ($in) { [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($utf8.GetBytes($t), $null, $s)) } else { $utf8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($t), $null, $s)) } }

# 다른 PC의 받는 폴더를 연다. 암호는 명령줄에 나타나지 않게 안에서 넘긴다
function Open-Box($c) { if ($Win) { Close-Box $c; [void](New-SmbMapping -RemotePath $c.share -UserName $c.user -Password (Secret $c.pass $false) -Persistent $false) }; if (-not (Test-Path -LiteralPath $c.share)) { throw '다른 PC의 받는 폴더가 열리지 않음' } }
function Close-Box($c) { if ($Win) { Get-SmbMapping -RemotePath $c.share -ErrorAction SilentlyContinue | Remove-SmbMapping -Force -ErrorAction SilentlyContinue } }

function Make-One {
    $st.tried = Epoch; Save-State
    Lock-Dir $work; Get-ChildItem -LiteralPath $work -Force | Remove-Item -Recurse -Force; [void](New-Item -ItemType Directory -Force $ready)
    try {
        Say '서버 자료 모으기'
        $exe = (Get-Process -Id $PID).Path
        $out = Run $exe (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join $PSScriptRoot 'collect.ps1'), '-Mode', 'trial', '-NoAsk', '-Out', $work) + $Collect)
        $dir = @(Get-ChildItem -LiteralPath $work -Directory -Filter 'trial-*'); if ($dir.Count -ne 1) { throw "모은 폴더가 없음: $($out | Select-Object -Last 1)" }
        $name = 'kkb-' + (Get-Date -Format yyyyMMdd-HHmmss) + '.tar.age'; $tar = Join $work 'all.tar'; $age = Join $ready $name
        $tarExe = if ($Win) { Join $env:SystemRoot 'System32\tar.exe' } else { 'tar' }
        [void](Run $tarExe @('-cf', $tar, '-C', $work, $dir[0].Name)); Remove-Item -LiteralPath $dir[0].FullName -Recurse -Force
        $need = (Get-Item -LiteralPath $tar).Length * 2.1; $free = (Get-Item -LiteralPath $work).PSDrive.Free
        if ($Win -and $free -lt $need) { throw '서버 PC의 디스크 자리가 모자람' }
        # 한 번 쓰고 버리는 열쇠로도 함께 잠가, 잠근 파일이 정말 풀리고 내용이 같은지 바로 풀어 본다
        $once = Join $work 'once.txt'; [void](Run (Tool 'age-keygen') @('-o', $once)); $oncePub = Join $work 'once.pub'
        [IO.File]::WriteAllText($oncePub, ([string](Run (Tool 'age-keygen') @('-y', $once))).Trim() + "`n", $utf8)
        [void](Run (Tool 'age') @('-R', (Join $Home1 'backup.pub'), '-R', $oncePub, '-o', "$age.part", $tar))
        $back = Join $work 'back.tar'; [void](Run (Tool 'age') @('-d', '-i', $once, '-o', $back, "$age.part"))
        if ((Sum $back) -ne (Sum $tar)) { throw '잠근 파일을 풀어 보니 내용이 다름' }
        Move-Item -LiteralPath "$age.part" $age
        Get-ChildItem -LiteralPath $ready -File | Where-Object Name -ne $name | Remove-Item -Force # 이 PC에는 가장 새것 하나만
        $st.name = $name; $st.sum = Sum $age; $st.made = Epoch; $st.sent = 0; Save-State
        Say "잠그고 풀어 보기까지 끝: $name ($([math]::Round((Get-Item -LiteralPath $age).Length / 1MB)) MB)"
    } finally { if (Test-Path $work) { Get-ChildItem -LiteralPath $work -Force | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue }; Remove-Item (Join $ready '*.part') -Force -ErrorAction SilentlyContinue }
}
function Send-One($c) {
    $f = Join $ready $st.name; if ((Sum $f) -ne $st.sum) { throw '보낼 파일이 만든 것과 다름' }
    $to = Join $c.share $st.name; Copy-Item -LiteralPath $f "$to.part" -Force; Move-Item -LiteralPath "$to.part" $to -Force
    [IO.File]::WriteAllText("$to.sha256", "$($st.sum)  $($st.name)`n", $utf8) # 이것이 있어야 다 보낸 것이다
    $st.sent = Epoch; Save-State; Say "보냄: $($st.name)"
}
# 다른 PC가 적은 답을 본다. 같은 이름과 같은 해시일 때만 받은 것으로 친다
function Read-Answer($c) { $r = try { Read-Json (Join $c.share 'receipt.json') } catch { $null }; if ($r -and $r.name -eq $st.name -and $r.sum -eq $st.sum) { if ($r.ok) { $st.ok = $st.made; $st.copies = [int]$r.copies; Save-State; Say "다른 PC가 받아서 확인함: $($st.name), 모두 $($r.copies)벌" } else { Say '다른 PC에서 확인하니 내용이 다르다고 함. 다시 보냄'; $st.sent = 0; Save-State } } }
function Run-Once([bool]$force, [int]$wait) {
    $c = Read-Json $confFile; if (-not $c) { throw '아직 켜지 않았습니다' }
    $n = Epoch
    if ($force -or (($n - $st.made) -gt 72000 -and ($n - $st.tried) -gt 3000 -and (Get-Date).Hour -ge 4)) { Make-One }
    if (-not $st.name -or $st.ok -ge $st.made) { return }
    try {
        Open-Box $c; if ($st.sent) { Read-Answer $c }
        if ($st.ok -lt $st.made -and ((Epoch) - $st.sent) -gt 10000) { Send-One $c } # 답이 없으면 세 시간마다 다시 보낸다
        for ($i = 0; $i -lt $wait -and $st.ok -lt $st.made; $i += 10) { Start-Sleep 10; Read-Answer $c }
    } finally { Close-Box $c }
}
function Load-State { $script:st = Read-Json $stateFile; if (-not $st) { $script:st = [pscustomobject]@{ since = (Epoch); name = ''; sum = ''; tried = 0; made = 0; sent = 0; ok = 0; copies = 0; error = '' } } }
function Is-Admin { -not $Win -or ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) }
function Day([int64]$t) { if ($t) { ([DateTime]'1970-01-01').AddSeconds($t).ToLocalTime().ToString('MM-dd HH:mm') } else { '없음' } }

if (-not (Is-Admin)) { Write-Host '관리자 권한으로 다시 실행해 주세요.'; exit 1 }
$lock = $null; $half = $false # 켜다가 실패하면 반쯤 켜진 설정을 남기지 않는다
try {
    if ($Do -eq 'off') {
        if ($Win) { Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue | ForEach-Object { $_ | Stop-ScheduledTask; $_ | Unregister-ScheduledTask -Confirm:$false } }
        if (Test-Path $Home1) { foreach ($x in $confFile, $stateFile, $work, $ready) { Remove-Item -LiteralPath $x -Recurse -Force -ErrorAction SilentlyContinue } }
        Write-Host '껐습니다. 다른 PC에 있는 복사본은 그대로입니다.'; exit 0
    }
    if ($Do -eq 'on') {
        if (-not $From) { $From = Join $PSScriptRoot 'to-server.json' }
        $j = Read-Json $From; if (-not $j -or $j.pub -notmatch '^age1[a-z0-9]{58}$' -or -not $j.share) { throw "다른 PC에서 만든 to-server.json이 없거나 모양이 다릅니다: $From" }
        $who = if ($Win) { "$env:USERDOMAIN\$env:USERNAME" } # 톡 서버가 든 WSL은 그것을 쓰는 계정으로만 열린다. 이미 있는 WSL 예약 작업의 계정을 따른다
        if ($Win) { $t = Get-ScheduledTask | Where-Object { "$($_.Actions.Execute)" -match '\\wsl\.exe"?$' -and $_.Principal.UserId -and $_.Principal.UserId -notmatch '^(SYSTEM|S-1-5-18|LOCAL SERVICE|NETWORK SERVICE)$' } | Select-Object -First 1; if ($t) { $who = $t.Principal.UserId } }
        $half = $true; Lock-Dir $Home1; $app = Join $Home1 'app'; Lock-Dir $app
        foreach ($f in 'server.ps1', 'collect.ps1') { Copy-Item -LiteralPath (Join $PSScriptRoot $f) $app -Force }; if ($Win) { foreach ($f in 'age.exe', 'age-keygen.exe') { Copy-Item -LiteralPath (Join $PSScriptRoot $f) $app -Force } }
        [IO.File]::WriteAllText((Join $Home1 'backup.pub'), $j.pub + "`n", $utf8)
        $pass = if ($Win) { Secret $j.pass $true } else { '' }
        [IO.File]::WriteAllText($confFile, ([ordered]@{ share = $j.share; user = $j.user; pass = $pass } | ConvertTo-Json), $utf8)
        Remove-Item -LiteralPath $stateFile -Force -ErrorAction SilentlyContinue; Load-State; Save-State
        try { Open-Box (Read-Json $confFile) } finally { Close-Box (Read-Json $confFile) }
        if ($Win) {
            $a = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$(Join $app 'server.ps1')`" run"
            $tr = New-ScheduledTaskTrigger -Once -At ((Get-Date).Date.AddMinutes(10)) -RepetitionInterval (New-TimeSpan -Hours 1)
            $p = New-ScheduledTaskPrincipal -UserId $who -LogonType S4U -RunLevel Highest
            $s = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 3) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
            [void](Register-ScheduledTask -TaskName $task -Action $a -Trigger $tr -Principal $p -Settings $s -Force)
            [IO.File]::WriteAllText((Join $Home1 'first'), '') # 예약 작업과 똑같은 방법으로 처음 한 번을 해 본다
            Start-ScheduledTask -TaskName $task; Write-Host '처음 한 벌을 만들어 보내는 중입니다. 몇 분에서 30분쯤 걸립니다.'
            for ($i = 0; $i -lt 360; $i++) { Start-Sleep 10; Load-State; if ($st.ok -or $st.error) { break } }
            if (-not $st.ok) { Get-ScheduledTask -TaskName $task | ForEach-Object { $_ | Stop-ScheduledTask; $_ | Unregister-ScheduledTask -Confirm:$false }; Remove-Item -LiteralPath $stateFile -Force -ErrorAction SilentlyContinue; throw "처음 한 벌이 끝까지 가지 않아 켜지 않았습니다. 까닭: $(if ($st.error) { $st.error } else { '다른 PC의 답이 없음' })" }
        } else { Run-Once $true 30 }
        $half = $false; Remove-Item -LiteralPath $From -Force # 받는 폴더의 암호가 들어 있다
        Write-Host "켰습니다. 처음 한 벌을 다른 PC가 받아 확인했습니다. 날마다 새벽 4시 뒤에 한 벌씩 보냅니다."; exit 0
    }
    Load-State
    if ($Do -eq 'show') { if (-not (Test-Path $confFile)) { Write-Host '아직 켜지 않았습니다.'; exit 0 }; Write-Host "가장 새 백업을 만든 때: $(Day $st.made)`n다른 PC가 확인한 백업을 만든 때: $(Day $st.ok) (보관 $($st.copies)벌)`n마지막 문제: $(if ($st.error) { $st.error } else { '없음' })"; exit 0 }
    if ($Do -ne 'run') { throw 'on, run, show, off 가운데 하나를 적어 주세요' }
    if (-not (Test-Path $confFile)) { throw '아직 켜지 않았습니다' }
    try { $lock = [IO.File]::Open((Join $Home1 'run.lock'), 'OpenOrCreate', 'ReadWrite', 'None') } catch { exit 0 } # 앞의 것이 아직 돌고 있다
    if ((Test-Path $log) -and (Get-Item $log).Length -gt 1MB) { Move-Item $log "$log.old" -Force }
    $first = Join $Home1 'first'; $f = $Now -or (Test-Path $first); Remove-Item -LiteralPath $first -Force -ErrorAction SilentlyContinue
    Run-Once $f $(if ($f) { 1500 } else { 900 })
    if ($st.error) { $st.error = ''; Save-State }
} catch { $code = 1; $m = $_.Exception.Message; if ($st -and (Test-Path $confFile) -and $Do -eq 'run') { $st.error = $m; try { Save-State } catch { } }; if ($half) { Remove-Item -LiteralPath $confFile, $stateFile, "$stateFile.new", $ready -Recurse -Force -ErrorAction SilentlyContinue }; Say "[멈춤] $m" }
finally { if ($lock) { $lock.Dispose() } }
exit $code
