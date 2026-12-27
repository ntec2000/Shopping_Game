<?php
declare(strict_types=1);
require __DIR__ . '/../src/Services/LiveFeed.php';

use Kkb\Services\LiveFeed;

$feed = (new ReflectionClass(LiveFeed::class))->newInstanceWithoutConstructor();
$feed->keys = ['KG_CURRENTS_KEY'=>'test-only'];
$calls = [];
$feed->fetcher = function (string $url) use (&$calls): array {
    $calls[] = $url;
    return ['news'=>[
        ['title'=>'한국 뉴스','url'=>'https://news.example/article','published'=>'2026-12-19 12:00:00 +0000','description'=>'본문은 제외'],
        ['title'=>'다른 링크','url'=>'http://insecure.example/a','published'=>'2026-12-19 12:00:00 +0000'],
        ['title'=>'잘못된 URL','url'=>'https://user:secret@example.com/','published'=>'2026-12-19 12:00:00 +0000'],
        ['title'=>'시간 없음','url'=>'https://news.example/b'],
    ]];
};
$articles = (new ReflectionMethod(LiveFeed::class, 'currents'))->invoke($feed);
if (count($calls) !== 2 || !str_contains($calls[0], 'language=ko') || !str_contains($calls[1], 'arts_culture_entertainment')) throw new RuntimeException('뉴스 호출 조건 오류');
if (str_contains(implode(' ', $calls), 'test-only')) throw new RuntimeException('API 키가 URL에 노출됨');
if (count($articles) !== 1 || $articles[0]['title'] !== '한국 뉴스' || $articles[0]['source'] !== 'news.example' || count($articles[0]) !== 4) throw new RuntimeException('뉴스 결과 정제 오류');
echo "Currents news: 3 checks passed\n";
