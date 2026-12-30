# 사무실 PC의 Ollama를 카페24 서버에 이어 준다 (추천). 사무실에서 밖으로 나가는 연결이라 공유기를 열지 않는다.
# 카페24 서버에서는 http://127.0.0.1:11434 가 사무실 PC의 Ollama가 된다. 작업 스케줄러가 켤 때 실행한다: docs/카페24_이전_안내.md
param(
  [Parameter(Mandatory)][string]$Server,          # 카페24 서버 주소
  [string]$User = 'kkbai',                        # 연결만 할 수 있는 계정
  [int]$Port = 22,
  [string]$KeyFile = 'C:\kkakkaba-work\ai-tunnel\id_ed25519',
  [string]$KnownHosts = 'C:\kkakkaba-work\ai-tunnel\known_hosts'
)
$wait = 5
while ($true) {
  $from = Get-Date
  & ssh.exe -N -T -p $Port -i $KeyFile -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$KnownHosts" `
    -o ExitOnForwardFailure=yes -o ServerAliveInterval=20 -o ServerAliveCountMax=3 -R 127.0.0.1:11434:127.0.0.1:11434 "$User@$Server"
  # 끊기면 다시 잇는다. 계속 안 되면 간격을 5분까지 늘린다
  if (((Get-Date) - $from).TotalSeconds -gt 60) { $wait = 5 } else { $wait = [Math]::Min(300, $wait * 2) }
  Start-Sleep -Seconds $wait
}
