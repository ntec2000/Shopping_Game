<#
사무실의 다른 PC에서: 서버가 보낸 잠근 백업을 받아 확인하고 보관한다. office.cmd로 부른다.
  on     켜기(관리자). 받는 폴더와 전용 계정, 잠그고 푸는 열쇠를 만든다
  take   예약 작업이 10분마다 부른다. 온 파일이 맞는지 보고, 서버가 손댈 수 없는 보관 폴더로 옮긴 뒤 답을 적는다
  check  열쇠 USB를 꽂고: 가장 새것을 정말 풀어 안의 파일까지 확인하고, 푼 것은 지운다
  open   열쇠 USB를 꽂고: 되살리기에 쓸 수 있게 풀어 둔다
  show   보관한 것 보기      off  그만 받기(보관한 것은 남긴다)
푸는 열쇠는 USB에만 둔다. 잃으면 아무도 백업을 열 수 없다.
#>
param([string]$Do = 'show', [string]$Vault = 'C:\kkb-vault', [string]$Inbox = 'C:\kkb-inbox', [string]$Key = '', [string]$Server = '', [string]$File = '', [string]$To = '', [int]$Days = 14)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8; $utf8 = New-Object Text.UTF8Encoding $false
$Win = $env:OS -eq 'Windows_NT'; $task = 'KKB-Take'; $share = 'kkb-inbox$'; $acct = 'kkbcopy'; $rule = 'KKB-Copy-In'; $code = 0
function Join([string]$a, [string]$b) { [IO.Path]::Combine($a, $b) }
$keep = Join $Vault 'keep'; $log = Join $Vault 'log.txt'; $shape = '^kkb-\d{8}-\d{6}\.tar\.age$'
function Say([string]$m) { $l = "$(Get-Date -Format 'MM-dd HH:mm:ss') $m"; Write-Host $l; if (Test-Path $Vault) { [IO.File]::AppendAllText($log, $l + "`r`n", $utf8) } }
function Run([string]$exe, [string[]]$a) { $ErrorActionPreference = 'Continue'; $r = & $exe @a 2>&1; $c = $LASTEXITCODE; $ErrorActionPreference = 'Stop'; if ($c -ne 0) { throw "$([IO.Path]::GetFileName($exe)) 실패($c): $(($r | Select-Object -Last 2) -join ' ')" }; $r }
function Sum([string]$p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower() }
function Tool([string]$n) { $p = Join $PSScriptRoot "$n.exe"; if ($Win) { if (-not (Test-Path $p)) { throw "$n.exe 가 없습니다" }; $p } else { $n } }
function Lock-Dir([string]$p, [string[]]$more = @()) { [void](New-Item -ItemType Directory -Force $p); if ($Win) { [void](Run 'icacls' (@($p, '/inheritance:r', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F') + $more)) } }
function Kept { @(Get-ChildItem -LiteralPath $keep -File -ErrorAction SilentlyContinue | Where-Object Name -match $shape | Sort-Object LastWriteTime -Descending) }
function Answer([string]$n, [string]$s, [bool]$ok) { [IO.File]::WriteAllText((Join $Inbox 'receipt.json'), ([ordered]@{ name = $n; sum = $s; ok = $ok; copies = (Kept).Count; at = (Get-Date -Format s) } | ConvertTo-Json), $utf8) }

function Take {
    foreach ($m in @(Get-ChildItem -LiteralPath $Inbox -File -Filter '*.sha256' | Sort-Object Name)) {
        $n = $m.Name -replace '\.sha256$', ''; $f = Join $Inbox $n
        if ($n -notmatch $shape -or -not (Test-Path -LiteralPath $f) -or $m.Length -gt 300 -or ((Get-Item -LiteralPath $f).Attributes -band [IO.FileAttributes]::ReparsePoint) -or ($m.Attributes -band [IO.FileAttributes]::ReparsePoint)) { Remove-Item -LiteralPath $m.FullName -Force; continue }
        $want = ([IO.File]::ReadAllText($m.FullName) -split '\s+')[0]; $to = Join $keep $n
        if (Test-Path -LiteralPath $to) { if ((Sum $to) -eq $want) { Answer $n $want $true }; Remove-Item -LiteralPath $f, $m.FullName -Force; continue } # 이미 받은 것은 덮어쓰지 않는다
        # 서버가 뚫려도 엉터리 파일을 잇달아 보내 옛것을 밀어내지 못하게, 이 PC의 시계로 하루 세 벌까지만 받는다
        if (@(Kept | Where-Object { $_.LastWriteTime -gt (Get-Date).AddHours(-24) }).Count -ge 3) { Say "하루 세 벌을 넘어 받지 않음: $n"; Remove-Item -LiteralPath $f, $m.FullName -Force; continue }
        $tmp = "$to.part"; Copy-Item -LiteralPath $f $tmp -Force # 서버가 손댈 수 없는 곳에 새로 베낀 뒤 그것을 확인한다
        $head = New-Object byte[] 21; $r = [IO.File]::OpenRead($tmp); [void]$r.Read($head, 0, 21); $r.Dispose()
        $ok = (Sum $tmp) -eq $want -and [Text.Encoding]::ASCII.GetString($head) -eq 'age-encryption.org/v1'
        if ($ok) { [IO.File]::WriteAllText("$to.sha256", "$want  $n`n", $utf8); Move-Item -LiteralPath $tmp $to; (Get-Item -LiteralPath $to).LastWriteTime = Get-Date; Say "받음: $n" } else { Remove-Item -LiteralPath $tmp -Force; Say "내용이 달라 버림: $n" }
        Remove-Item -LiteralPath $f, $m.FullName -Force; Clean; Answer $n $want $ok
    }
    Get-ChildItem -LiteralPath $Inbox -File | Where-Object { $_.Name -ne 'receipt.json' -and $_.LastWriteTime -lt (Get-Date).AddDays(-1) } | Remove-Item -Force # 보내다 만 것
}
# 오래된 것 지우기. 그래도 일곱 벌은 늘 남기고, 달마다 첫 벌은 석 달 둔다
function Clean { $all = Kept; $month = @($all | Group-Object { $_.LastWriteTime.ToString('yyyyMM') } | ForEach-Object { ($_.Group | Sort-Object LastWriteTime)[0].Name })
    $all | Select-Object -Skip 7 | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$Days) -and ($month -notcontains $_.Name -or $_.LastWriteTime -lt (Get-Date).AddDays(-95)) } | ForEach-Object { Remove-Item -LiteralPath $_.FullName, "$($_.FullName).sha256" -Force -ErrorAction SilentlyContinue; Say "오래되어 지움: $($_.Name)" } }

function Find-Key { if ($Key) { return $Key }; foreach ($d in [IO.DriveInfo]::GetDrives()) { if ($d.IsReady) { $p = Join $d.Name 'kkb-key.txt'; if (Test-Path -LiteralPath $p) { return $p } } }; throw '열쇠(kkb-key.txt)가 든 USB를 꽂아 주세요' }
# 풀고, 안에 든 파일을 하나하나 목록과 맞춰 본다. 푼 폴더를 돌려준다
function Open-One([string]$to) {
    $src = if ($File) { Get-Item -LiteralPath $File } else { (Kept)[0] }; if (-not $src) { throw '보관한 백업이 없습니다' }
    $s = "$($src.FullName).sha256"; if ((Test-Path -LiteralPath $s) -and (Sum $src.FullName) -ne ([IO.File]::ReadAllText($s) -split '\s+')[0]) { throw "보관한 파일이 받을 때와 다릅니다: $($src.Name)" }
    $k = Find-Key; Lock-Dir $to; $tar = Join $to 'all.tar'
    try { [void](Run (Tool 'age') @('-d', '-i', $k, '-o', $tar, $src.FullName)); $t = if ($Win) { Join $env:SystemRoot 'System32\tar.exe' } else { 'tar' }; [void](Run $t @('-xf', $tar, '-C', $to)) } finally { Remove-Item -LiteralPath $tar -Force -ErrorAction SilentlyContinue }
    $dir = (Get-ChildItem -LiteralPath $to -Directory | Where-Object Name -like 'trial-*' | Select-Object -First 1).FullName; if (-not $dir) { throw '안에 든 것이 서버 백업이 아닙니다' }
    $n = 0; foreach ($l in [IO.File]::ReadAllLines((Join $dir 'SHA256SUMS'))) { if ($l -match '^([0-9a-f]{64})  (.+)$') { if ((Sum (Join $dir $Matches[2])) -ne $Matches[1]) { throw "안의 파일이 다릅니다: $($Matches[2])" }; $n++ } }
    foreach ($q in 'db.sql', 'synapse.tar', 'xampp.tar', 'counts.tsv', 'info.json') { if (-not (Test-Path (Join $dir $q))) { throw "빠진 파일: $q" } }
    $rows = [int64]0; $c = @([IO.File]::ReadAllLines((Join $dir 'counts.tsv')) | Where-Object { $_ }); foreach ($l in $c) { $rows += [int64]($l -split "`t")[1] }
    Say "풀어서 확인함: $($src.Name), 파일 $($n)개 모두 같음, 쇼핑 표 $($c.Count)개 $($rows)줄"; $dir
}
function Is-Admin { -not $Win -or ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) }
if (-not (Is-Admin)) { Write-Host '관리자 권한으로 다시 실행해 주세요.'; exit 1 }
try {
    switch ($Do) {
        'on' {
            if (-not $Key) { $d = (Read-Host '열쇠를 넣을 USB의 드라이브 글자 (예: E)').Trim(': \'); if ($d -notmatch '^[A-Za-z]$' -or $d -eq $env:SystemDrive[0]) { throw '이 PC의 디스크가 아니라 USB의 드라이브 글자를 적어 주세요. 바꾼 것은 없습니다' }; $Key = "${d}:\kkb-key.txt" }
            if (-not $Server) { $Server = (Read-Host '서버 PC의 사무실 안 주소 (예: 192.168.0.10)').Trim() }
            if ($Server -notmatch '^(10|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.[\d.]+$') { throw '사무실 안 주소의 모양이 아닙니다. 바꾼 것은 없습니다' }
            if (Test-Path -LiteralPath $Key) { Write-Host 'USB에 이미 있는 열쇠를 그대로 씁니다.' } else { [void](Run (Tool 'age-keygen') @('-o', $Key)) }
            $pub = ([string](Run (Tool 'age-keygen') @('-y', $Key))).Trim()
            Lock-Dir $Vault; Lock-Dir $keep; $app = Join $Vault 'app'; Lock-Dir $app; Copy-Item -LiteralPath $PSCommandPath $app -Force
            $out = Join ([Environment]::GetFolderPath('Desktop')) 'to-server.json'; $name = $Inbox; $user = ''; $pass = ''
            if ($Win) {
                foreach ($f in 'age.exe', 'age-keygen.exe') { Copy-Item -LiteralPath (Join $PSScriptRoot $f) $app -Force }
                $b = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); $pass = [Convert]::ToBase64String($b) + 'aA1!'; $sec = ConvertTo-SecureString $pass -AsPlainText -Force
                # 받는 폴더에만 쓰는 계정. 어느 그룹에도 넣지 않아 보관 폴더와 C$는 열지 못한다
                if (Get-LocalUser $acct -ErrorAction SilentlyContinue) { Set-LocalUser $acct -Password $sec } else { [void](New-LocalUser $acct -Password $sec -PasswordNeverExpires -UserMayNotChangePassword -Description 'kkb backup inbox') }
                Lock-Dir $Inbox @("${acct}:(OI)(CI)M")
                Get-SmbShare $share -ErrorAction SilentlyContinue | Remove-SmbShare -Force; [void](New-SmbShare -Name $share -Path $Inbox -ChangeAccess "$env:COMPUTERNAME\$acct" -EncryptData $true)
                Remove-NetFirewallRule -Name $rule -ErrorAction SilentlyContinue; [void](New-NetFirewallRule -Name $rule -DisplayName $rule -Direction Inbound -Protocol TCP -LocalPort 445 -RemoteAddress $Server -Action Allow)
                $ip = (Find-NetRoute -RemoteIPAddress $Server | Select-Object -First 1).IPAddress; $name = "\\$ip\$share"; $user = "$env:COMPUTERNAME\$acct"
                $a = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$(Join $app 'office.ps1')`" take"
                $t = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 10); $p = New-ScheduledTaskPrincipal -UserId 'S-1-5-18' -LogonType ServiceAccount -RunLevel Highest
                [void](Register-ScheduledTask -TaskName $task -Action $a -Trigger $t -Principal $p -Settings (New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2)) -Force)
            } else { Lock-Dir $Inbox; if ($To) { $out = $To } }
            [IO.File]::WriteAllText($out, ([ordered]@{ share = $name; user = $user; pass = $pass; pub = $pub } | ConvertTo-Json), $utf8)
            Write-Host "켰습니다.`n1. 바탕 화면의 to-server.json을 서버 PC의 도구 폴더로 옮긴 뒤 여기서는 지워 주세요.`n2. USB의 kkb-key.txt를 다른 USB에 하나 더 복사하고, 둘을 따로 보관해 주세요. 서버 PC에는 꽂지 마세요."
        }
        'take' { Take }
        'check' { $t = Join $Vault 'opened-check'; try { [void](Open-One $t) } finally { Remove-Item -LiteralPath $t -Recurse -Force -ErrorAction SilentlyContinue }; Write-Host '정상입니다. 푼 것은 지웠습니다.' }
        'open' { $t = if ($To) { $To } else { Join $Vault ('opened-' + (Get-Date -Format yyyyMMdd-HHmmss)) }; $d = Open-One $t; Write-Host "푼 곳: $d`n새 우분투 서버로 보낸 뒤 ./kkb restore 로 넣습니다. 회원 자료가 잠기지 않은 채 있으니, 다 쓰면 이 폴더를 지워 주세요." }
        'show' { $k = Kept; if ($k.Count) { $k | ForEach-Object { Write-Host ('  {0:MM-dd HH:mm}  {1}  {2:N0} MB' -f $_.LastWriteTime, $_.Name, ($_.Length / 1MB)) } } else { Write-Host '보관한 백업이 없습니다.' } }
        'off' { if ($Win) { Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue; Get-SmbShare $share -ErrorAction SilentlyContinue | Remove-SmbShare -Force; Remove-NetFirewallRule -Name $rule -ErrorAction SilentlyContinue; Remove-LocalUser $acct -ErrorAction SilentlyContinue }; Write-Host "그만 받습니다. 보관한 백업은 $keep 에 그대로 있습니다." }
        default { throw 'on, take, check, open, show, off 가운데 하나를 적어 주세요' }
    }
} catch { $code = 1; Say "[멈춤] $($_.Exception.Message)" }
exit $code
