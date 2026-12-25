<?php
declare(strict_types=1);

namespace Kkb;

/**
 * 정책 값. 기본값은 개발용(docs/approvals.md: 운영 미승인)이며 kg_app_config의 'policy' 행이 있으면 덮어쓴다.
 * 운영 지급 스위치(payoutEnabled)는 기본 false.
 */
final class Config
{
    public const DEFAULTS = [
        'version' => 'dev-2026-12-11',
        // 하루 적립 상한 (KST 0시 초기화). 모은 포인트는 그대로 남고 상한만 매일 새로 시작한다.
        'daily' => ['total' => 50000, 'caps' => ['activity'=>50000, 'ctxad'=>1000, 'goals'=>800, 'timer'=>2000, 'video'=>8000, 'mini'=>4800, 'quiz'=>3000, 'auction'=>4000, 'gift'=>2000, 'roulette'=>4000, 'fortune'=>200, 'jackpot'=>2000, 'farm'=>6000, 'mission'=>600, 'invite'=>3000, 'stamp'=>2000, 'health'=>200, 'perk'=>3000, 'code'=>2000, 'cashback'=>1000, 'etc'=>1000, 'lounge'=>3000]],
        'activity' => ['points' => 30],
        // 가입 환영(한 사람 한 번)과 친구 초대(링크·코드로 가입하면 두 사람에게). 관리자 '포인트 설정'에서 바꾼다
        'welcome' => ['points' => 1000, 'since' => ''], // since: 스위치를 켠 시각(UTC). 그 뒤에 가입한 회원만
        'invite' => ['points' => 500, 'max' => 30],
        // 게임 포인트: 날마다 게임마다 min~max 사이에서 새로 정하고, 오늘의 게임 count개는 max
        'todayGames' => ['min' => 3, 'max' => 30, 'count' => 3],
        // returnUrl·returnSecret: 같은 PC talk-api에 '다시 가입한 계정인지' 묻는다(features.returncheck). 비밀값은 서버 설정 파일에만
        'talk' => ['msgPoints' => 1, 'returnUrl' => 'https://kkakkabatalk.com/talk-api/returning.php', 'returnSecret' => '', 'returnIp' => '127.0.0.1'], // 주소는 https 그대로(인증서 확인), 연결만 같은 PC로
        // 활동 하나마다(좋아요·댓글·1촌 등). hot: 날마다 두 배가 되는 활동 수
        'events' => ['like'=>1,'chonAsk'=>1,'visit'=>1,'comment'=>3,'share'=>3,'browse'=>2,'media'=>10,'post'=>10,'chon'=>10,'friend'=>10,'blog'=>30,'profile'=>50,'invite'=>100,'gotLike'=>2,'gotComment'=>2,'gotShare'=>5,'likes10'=>20,'likes50'=>50,'likes100'=>100,'play'=>3,'sing'=>3,'walk'=>5,'sleep'=>5,'call'=>5,'photo'=>5,'greet'=>5,'plan'=>3,'join'=>5,'test'=>3,'air'=>10,'hot'=>0],                  // 톡 글 하나에 (오늘의 포인트 배수 없음)
        // 활동마다 하루 받을 수 있는 횟수(관리자가 바꿈): 작은 활동 20번·10P 5번·큰 것 1번, 놀이 5·노래 3·걷기 4·잠 1
        'eventDaily' => ['like'=>20,'chonAsk'=>20,'visit'=>20,'comment'=>20,'share'=>20,'browse'=>20,'media'=>5,'post'=>5,'chon'=>5,'friend'=>5,'blog'=>1,'profile'=>1,'invite'=>1,'gotLike'=>20,'gotComment'=>20,'gotShare'=>5,'likes10'=>1,'likes50'=>1,'likes100'=>1,'play'=>5,'sing'=>3,'walk'=>4,'sleep'=>1,'call'=>3,'photo'=>3,'greet'=>3,'plan'=>3,'join'=>3,'test'=>1,'air'=>1],
        'ctxAd' => ['showPoints' => 10, 'viewPoints' => 50, 'viewSeconds' => 10], // 대화 속 광고: 보임, 광고 화면을 끝까지 봄
        'attendanceWeekBonus' => 70000,
        'payoutEnabled' => false,
        'attendanceRewards' => [3000,3000,4000,4000,5000,5000,6000],
        'lounge' => ['dailyLimit'=>3,'breakout'=>1000],
        'haggle' => ['bots'=>0,'minPlayers'=>20],
        'plan' => ['price'=>50000],
        'timer' => ['intervalSec' => 1200, 'reward' => 100, 'dailyLimit' => 10],
        // 영상: 끝까지(90%) 본 영상마다 한 번만 적립 (평생 1회), 하루 10편
        'video' => ['completePermille' => 900, 'points' => 400, 'adPoints' => 50, 'dailyLimit' => 10, 'toleranceMs' => 1500, 'sessionIdleMs' => 30000],
        'reserveReward' => 100,
        'game' => [
            'cooldownSec' => 15, 'timeCutCooldownSec' => 5, 'extendPermille' => 2,
            'itemCost' => ['timeCut' => 1, 'extend' => 1, 'auto' => 1, 'cap' => 1, 'shield' => 1],
            'capPermille' => 50, 'minBidPermille' => 300, 'dailyAuctions' => 6,
            'winReward' => 1500, 'dailyWinRewardLimit' => 3,
            'welcomeCoupons' => 3,
        ],
        // 실시간 경매: 15분마다(00·15·30·45분) 시작, 5분 전부터 사전 신청, 10분 동안 5초마다 가격이 내려간다. AI 참가자는 실제와 나눠 표시
        'live' => ['periodMin' => 15, 'preMin' => 5, 'durationSec' => 600, 'tickSec' => 5, 'floorPermille' => 300,
            'joinPoints' => 100, 'winPoints' => 1500, 'aiMin' => 10, 'aiMax' => 1000, 'aiWinFromPermille' => 330, 'aiWinToPermille' => 920],
        // 하루 한 번 즐길거리: 무엇이 나오든 포인트는 정해져 있다(확률로 달라지는 보상 금지)
        'fun' => ['rouletteSlots' => 6, 'roulettePoints' => 200, 'giftPoints' => 100, 'fortune' => 100, 'dailySpins' => 5, 'spinPoints' => 20],
        // 매장 광고 포인트 (회원 포인트와 따로, 현금으로 못 바꿈): 1P = 1원, 홍보 하루 값
        // v10: 팝업 광고 1주 금액(부가세 포함 표기)·주당 최대 수, 구인 최저 시급(2027 최저임금), 보증금 비율(‰), 구독 회비(0이면 '준비 중')
        'v10' => ['popupPrice' => 10000, 'popupWeekMax' => 10, 'reportHide' => 3],
        'adPoints' => ['pointWon' => 1, 'dailyPrice' => 10000, 'minOrder' => 10000, 'maxOrder' => 5000000, 'maxDays' => 90],
        // 상식 퀴즈: 한 판 10문제, 맞힌 문제마다 20P, 하루 10판
        'quizBank' => ['questions' => 10, 'pointsPerCorrect' => 20, 'dailyRuns' => 10, 'autoHideReports' => 5, 'dailyReports' => 30],
        'exchange' => [
            ['id' => 'item-coupon', 'title' => '게임 아이템 할인권 1장', 'costPoints' => 2000, 'faceValueWon' => 0, 'validDays' => 30],
        ],
        'mini' => [
            'dailyRewardLimit' => 3, // 게임 종류별 하루 보상 횟수
            'memory' => ['pairs' => [6 => 200, 8 => 300, 10 => 400], 'minMsPerPair' => 1500, 'timeLimitMs' => 180000],
            'quiz' => ['questions' => 5, 'passScore' => 4, 'reward' => 300, 'dailyRewardLimit' => 3, 'timeLimitMs' => 120000],
            // 쉬운 게임 5종 (문제형, 서버 판정): 5문제 중 4개 이상이면 보상, 종류별 하루 1회
            'easy' => ['kinds' => ['hilo', 'cheapest', 'whichstore', 'budget', 'flash'], 'questions' => 5, 'passScore' => 4, 'reward' => 200, 'dailyRewardLimit' => 3, 'timeLimitMs' => 120000],
            'shoot' => ['durationMs' => 30000, 'targets' => 40, 'lifeMs' => 4200, 'minHitGapMs' => 90, 'tiers' => [[30, 400], [20, 300], [10, 200]], 'comboGapMs' => 700, 'comboPoints' => [2 => 10, 3 => 20, 4 => 40, 5 => 60], 'comboMax' => 300],
        ],
        'stores' => ['autoApprove' => true, 'maxPerUser' => 3, 'maxItems' => 12, 'minItemsForGames' => 4, 'maxImageBytes' => 3_000_000],
        'rateLimitPerMinute' => 120,
        // 기능 켜기·끄기 (관리자 > 기능 관리): 0이면 그 기능 API가 403 FEATURE_OFF, 화면에서도 숨김
        'bid' => ['winPoints'=>300],
        // 예전에 코드 곳곳에 고정했던 포인트와 한도. 관리자 '모든 설정'(Services/Settings.php)에서 바꾼다
        'rules' => [
            'missionPoints' => 300, 'healthPoints' => 100, 'healthMin' => 3, 'stampGoal' => 10, 'stampPoints' => 1000, 'stampMinTotal' => 1000,
            'dailyPoints' => 100, 'pollPoints' => 10, 'puzzlePoints' => 500, 'codeMaxPoints' => 1000, 'inquiryOpen' => 3, 'cashback' => 50,
            'farmDrops' => 10, 'farmStreak' => 5, 'timeCutPoints' => 200, 'extendPoints' => 1000, 'autoPoints' => 1000, 'restartPoints' => 1000,
            'giftMin' => 100, 'giftMax' => 1000, 'giftDay' => 3000, 'giftMonth' => 10000, 'giftReceiveDay' => 5000, 'giftAgeDays' => 7,
            'mallGiftsDay' => 5, 'adSlotsDay' => 3, 'mallItems' => 200, 'mallPhotosDay' => 200, 'postsDay' => 30, 'postsUser' => 1000,
            'goalDaily' => 300, 'goalTeam' => 500, 'step1' => 10, 'step5' => 30, 'step20' => 100, 'rank1' => 1000, 'rank2' => 500, 'rank3' => 300, 'emoBasic' => 200, 'emoSpecial' => 300,
            'surveysDay' => 5, 'surveyPeople' => 5000, 'pollsDay' => 10,
        ],
        'farm' => ['tomato' => 1000, 'berry' => 1500, 'potato' => 2000, 'apple' => 3000], // 텃밭 작물을 수확하면 주는 포인트
        'decor' => ['flower' => 300, 'star' => 300, 'cake' => 500, 'music' => 500, 'cat' => 800, 'balloon' => 800, 'crown' => 2000, 'rainbow' => 2000, 'castle' => 5000, 'rocket' => 5000], // 프로필 꾸미기 값
        'grade' => [1 => 3000, 2 => 20000, 3 => 100000, 4 => 300000, 5 => 1000000], // 프로필 등급이 시작되는 누적 포인트
        'shopDocs' => ['checkedDays' => 30, 'uncheckedDays' => 90], // 등록증 사진 보관: 확인 뒤 30일, 확인 안 하면 90일
        'kkbcoupon' => ['rate' => 1000, 'dayPoints' => 50000, 'monthPoints' => 1500000, 'allDayPoints' => 5000000], // 까까바 할인권 교환: 1,000원권 한 장에 드는 포인트, 회원 하루·한 달 한도, 전체 하루 한도(포인트)
        'referralcash' => ['pct1' => 10, 'pct2' => 10, 'holdDays' => 14], // 소비 % 보상 비율(합 20%, 최대 30%)과 보류 날수. 기록만 한다
        // 활동 계급(사용자 12-25): 부사관까지는 빨리, 장교부터는 더 모아야 오른다. at: 그 계급이 시작되는 누적 포인트, bonus: 진급 축하 포인트
        'rank' => ['at' => [1 => 50, 2 => 150, 3 => 300, 4 => 500, 5 => 800, 6 => 1200, 7 => 1700, 8 => 2500, 9 => 4000, 10 => 6000, 11 => 8500, 12 => 12000, 13 => 16000, 14 => 21000, 15 => 27000, 16 => 35000, 17 => 45000, 18 => 60000],
            'bonus' => [1 => 10, 2 => 20, 3 => 30, 4 => 50, 5 => 50, 6 => 70, 7 => 100, 8 => 100, 9 => 200, 10 => 200, 11 => 300, 12 => 300, 13 => 400, 14 => 500, 15 => 700, 16 => 800, 17 => 1000, 18 => 1500]],
        'referral' => ['points' => 500, 'slots' => 2, 'secondDays' => 0, 'minDays' => 0, 'perDay' => 0],
        'member' => ['price' => 9900, 'winPermille' => 10], // 월정액 회원이 낙찰받았을 때 내는 비율(천분율, 100이면 회원이 아닌 사람과 같다)
        'features' => ['pointmini'=>0,'surveyplus'=>0,'cardduel'=>0,'boardplay'=>0,'boardrank'=>0,'shopstamps'=>0,'goodsshop'=>0,'giftshop'=>0,'emoticon'=>0,'couponguard'=>0,'apppoints'=>0,'referralcash'=>0,'adtarget'=>0,'shoptalk'=>0,'stats'=>0,'regulars'=>0,'referral2'=>0,'lineads'=>0,'shopdocs'=>0,'welcome'=>0,'talkinvite'=>0,'returncheck'=>0,'todaypoints'=>0,'pay'=>0,'designadmin'=>0,'mehome'=>0,'shopreviews'=>0,'shopdashboard'=>0,'slots'=>0,'shopqr'=>0,'shopdeals'=>0,'membership'=>0,'liveauction'=>0,'adcpc'=>0,'chatads'=>0,'tableorder'=>0,'partnercoupon'=>0,'mallqueue'=>0,'mallstaff'=>0,'bulkprice'=>0,'adslots'=>0,'shoplayout'=>0,'placestock'=>0,'malljobs'=>0,'adagency'=>0,'actevents'=>0,'talkpoints'=>0,'adpoints'=>0,'todaygames'=>0,'activity'=>0, 'goals'=>0, 'bid'=>1, 'auction' => 1, 'live' => 1, 'mini' => 1, 'quiz' => 1, 'video' => 1, 'fun' => 1, 'attendance' => 1, 'timer' => 1, 'exchange' => 1, 'arcade' => 1, 'badges' => 1, 'news' => 0, 'events' => 0, 'missions' => 1, 'ranking' => 1, 'invite' => 1, 'stamps' => 1, 'health' => 1, 'inbox' => 1,
            'popupAds' => 1, 'prizes' => 1, 'favorites' => 1, 'reviews' => 1, 'timesale' => 1, 'season' => 1, 'levels' => 1, 'map' => 0,
            'perks' => 1, 'codes' => 1, 'poll' => 1, 'cashback' => 1, 'rankBonus' => 0, 'profile' => 1, 'gift' => 1, 'envelope' => false, 'mall' => 0, 'shoporders' => 0, 'shopmall' => 0, 'assistant' => 0, 'translate' => 0, 'aiSummary' => 0, 'auction2' => 0, 'stampQr' => 0],
    ];

    /** @param array<string,mixed> $values */
    private function __construct(public readonly array $values) {}

    public static function load(Db $db): self
    {
        $row = $db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'policy'");
        $override = $row ? json_decode((string) $row['config_value'], true) : [];
        return new self(array_replace_recursive(self::DEFAULTS, is_array($override) ? $override : []));
    }

    public static function defaults(): self { return new self(self::DEFAULTS); }

    /** 앱 글에 적히는 값. 설정을 바꾸면 앱의 글도 따라 바뀌게 공개 기능 목록에 함께 보낸다. 비밀값은 넣지 않는다 */
    private const SHOWN = ['daily.total', 'attendanceWeekBonus', 'fun.fortune', 'quizBank.pointsPerCorrect', 'mini.memory.pairs.10', 'mini.shoot.tiers.0.1', 'mini.quiz.reward', 'game.winReward',
        'rules.missionPoints', 'rules.dailyPoints', 'rules.stampGoal', 'rules.stampPoints', 'rules.giftMin', 'rules.giftMax', 'rules.giftDay', 'rules.giftMonth', 'rules.rank1', 'rules.rank2', 'rules.rank3',
        'rules.emoBasic', 'rules.emoSpecial', 'farm.tomato', 'farm.berry', 'farm.potato', 'farm.apple'];

    /** @return array<string,int> */
    public function shown(): array { $out = []; foreach (self::SHOWN as $k) $out[$k] = (int) $this->get($k); return $out; }

    public function rule(string $k): int { return (int) $this->values['rules'][$k]; }

    public function get(string $path): mixed
    {
        $v = $this->values;
        foreach (explode('.', $path) as $k) $v = $v[$k];
        return $v;
    }
}
