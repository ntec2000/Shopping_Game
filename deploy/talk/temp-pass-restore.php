<?php
declare(strict_types=1);
/**
 * 서버 PC에서만: 임시 번호의 '바뀐 시각' 파일(temp-pass-changed.json)이 깨졌을 때 바로 앞 판(.bak)으로 되살린다.
 * 파일을 지우기만 하면 쇼핑이 옛 쿠키를 다시 받아 주므로 지우지 말고 이것으로 되살린다.
 * 쓰는 법: php temp-pass-restore.php <talk-handles 폴더>
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit(1); }
$dir = rtrim((string) ($argv[1] ?? ''), '/\\');
$f = "$dir/temp-pass-changed.json";
if ($dir === '' || !is_dir($dir)) { fwrite(STDERR, "talk-handles 폴더를 적어 주세요.\n"); exit(2); }
$ok = static fn (string $p): bool => is_file($p) && is_array(json_decode((string) file_get_contents($p), true));
if ($ok($f)) { echo "본 파일이 멀쩡해요. 바꾸지 않았어요.\n"; exit(0); }
if (!$ok("$f.bak")) { fwrite(STDERR, "앞 판(.bak)도 읽을 수 없어요. 쇼핑은 계속 막혀 있어요. temp-pass.log의 \"used\" 줄로 회원별 시각을 다시 적어 주세요.\n"); exit(3); }
if (is_file($f) && !rename($f, $f . '.broken-' . date('Ymd-His'))) { fwrite(STDERR, "깨진 파일을 옮기지 못했어요.\n"); exit(4); }
if (!copy("$f.bak", $f)) { fwrite(STDERR, "되살리지 못했어요.\n"); exit(5); }
echo "앞 판으로 되살렸어요. 깨진 파일은 .broken-날짜 이름으로 남겨 두었어요.\n";
