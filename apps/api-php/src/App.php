<?php
declare(strict_types=1);

namespace Kkb;

use Kkb\Auth\Auth;
use Kkb\Coupons\CouponClient;
use Kkb\Http\ApiError;
use Kkb\Http\Request;
use Kkb\Services\Admin;
use Kkb\Services\AdPoints;
use Kkb\Services\Ads;
use Kkb\Services\Badges;
use Kkb\Services\Game;
use Kkb\Services\Fun;
use Kkb\Services\Farm;
use Kkb\Services\AuctionMeta;
use Kkb\Services\Raffle;
use Kkb\Services\Extras;
use Kkb\Services\Social;
use Kkb\Services\LottoDraws;
use Kkb\Services\Market;
use Kkb\Services\Owner;
use Kkb\Services\AdminV10;
use Kkb\Services\Link;
use Kkb\Services\Live;
use Kkb\Services\MiniGames;
use Kkb\Services\Events;
use Kkb\Services\News;
use Kkb\Services\QuizBank;
use Kkb\Services\Stores;
use Kkb\Services\Rewards;
use Kkb\Services\Videos;
use Kkb\Services\Perks;
use Kkb\Services\AiDraft;

/**
 * 라우터 + 공통 처리: 인증 → 속도 제한 → (POST) 멱등키 → 핸들러 → JSON.
 * 응답은 [status, body] 배열. 출력·헤더는 public/index.php가 한다.
 */
final class App
{
    private Rewards $rewards;
    private Game $game;
    public Videos $videos;
    private MiniGames $mini;
    public Stores $stores;
    public Link $link;
    /** 채팅(Matrix) 계정 로그인. 게스트 쿠키 인증일 때만 있다 */
    public ?Services\MatrixLogin $matrix = null;
    public Ads $ads;
    public Live $live;
    public Fun $fun;
    public QuizBank $quizBank;
    public Badges $badges;
    public Admin $admin;
    public AdPoints $adPoints;
    public News $news;
    public Farm $farm;
    public AuctionMeta $auctionMeta;
    public Raffle $raffle;
    public Extras $extras;
    /** 톡 계정이 탈퇴 기록으로 다시 가입했는지(null = 지금 알 수 없음) */
    private \Closure $isBack;
    public Social $social;
    public Services\ContextCards $contextCards;
    public Services\Envelopes $envelopes;
    public Services\ReportSanctions $moderation;
    public Services\Goals $goals;
    public Services\Orders $orders;
    public Services\Auction2 $auction2;
    public LottoDraws $lotto;
    public Market $market;
    public Perks $perks;
    public AiDraft $ai;
    public Owner $owner;
    public Events $events;
    /** 화면과 서버 동시 전환 전까지 기본 꺼짐. */
    public bool $requireTalkLogin = false;

    public function __construct(
        private readonly Db $db,
        private readonly Auth $auth,
        CouponClient $coupons,
        bool $mockCoupons,
        private readonly Config $cfg,
        ?callable $rate = null,
    ) {
        $ledger = new Ledger($db, $cfg);
        $this->activity = new Services\Activity($db, $cfg, $ledger);
        $this->miniPlay = new Services\MiniPlay($db, $cfg, $ledger);
        $this->rewards = new Rewards($db, $cfg, $ledger, $coupons, $mockCoupons);
        $this->game = new Game($db, $cfg, $ledger, $coupons, $rate);
        $this->videos = new Videos($db, $cfg, $ledger);
        $root = dirname(__DIR__);
        $data = is_dir("$root/data") ? "$root/data" : dirname($root, 2) . '/data'; // 서버: /kg-api/data, 저장소: /data
        $this->mini = new MiniGames($db, $cfg, $ledger, (string) (getenv('KG_CATALOG') ?: "$data/catalog.json"));
        $this->auctionMeta = new AuctionMeta($db, $cfg);
        $this->auctionMeta->filePath = "$data/auctions.json";
        $this->game->meta = $this->auctionMeta;
        $this->stores = new Stores($db, $cfg);
        $this->link = new Link($db, $ledger);
        if ($auth instanceof \Kkb\Auth\GuestCookieAuth) $this->matrix = new Services\MatrixLogin($db, $auth, $this->link);
        $this->ads = new Ads($db, "$data/ads.json");
        $this->live = new Live($db, $cfg, $ledger);
        $this->live->metaPath = "$data/auctions.json";
        $this->fun = new Fun($db, $cfg, $ledger);
        $this->fun->storeIds = fn () => array_column($this->mini->stores()['stores'], 'id');
        $this->quizBank = new QuizBank($db, $cfg, $ledger);
        $this->badges = new Badges($db, $cfg);
        $this->quizBank->metaPath = "$data/quiz-sample.json";
        $this->admin = new Admin($db, $cfg, $ledger, $this->stores, "$data/quiz-sample.json");
        $this->adPoints = new AdPoints($db, $cfg);
        $this->admin->adPoints = $this->adPoints;
        $this->admin->videos = $this->videos;
        $this->news = new News($db, $cfg);
        $this->admin->news = $this->news;
        $this->farm = new Farm($db, $ledger, $cfg);
        $this->raffle = new Raffle($db, $ledger, $cfg);
        $this->isBack = function (string $mx) use ($cfg): ?bool { // 같은 PC talk-api에 묻는다. 못 물으면 null
            $secret = (string) $cfg->get('talk.returnSecret'); if (strlen($secret) < 32 || !function_exists('curl_init')) return null;
            $url = (string) $cfg->get('talk.returnUrl'); $host = (string) parse_url($url, PHP_URL_HOST); $ip = (string) $cfg->get('talk.returnIp');
            $ch = curl_init($url);
            curl_setopt_array($ch, [CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2, ...($ip !== '' && $host !== '' ? [CURLOPT_RESOLVE => ["$host:443:$ip"]] : []), CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode(['user' => $mx]), CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 3, CURLOPT_FOLLOWLOCATION => false,
                CURLOPT_HTTPHEADER => ['Content-Type: application/json', "Authorization: Bearer $secret"]]);
            $out = curl_exec($ch); $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE); curl_close($ch);
            $back = $code === 200 && is_string($out) ? (json_decode($out, true)['back'] ?? null) : null;
            return is_bool($back) ? $back : null;
        };
        $this->extras = new Extras($db, $ledger, $cfg, $this->isBack);
        $this->social = new Social($db, $ledger, $cfg);
        $this->contextCards = new Services\ContextCards($db, $cfg);
        $this->envelopes = new Services\Envelopes($db, $cfg, $ledger, $this->social);
        $this->moderation = new Services\ReportSanctions($db);
        $this->orders = new Services\Orders($db, $cfg);
        $this->mall = new Services\Mall($db, $cfg, $this->stores);
        $this->queue = new Services\MallQueue($db, $cfg);
        $this->goals = new Services\Goals($db, $cfg, new Ledger($db, $cfg));
        $this->auction2 = new Services\Auction2($db, $cfg, $ledger);
        $this->lotto = new LottoDraws($db);
        $this->admin->lotto = $this->lotto; $this->lotto->seed = "$data/lotto.json";
        $this->plans = new Services\Plans($db,$cfg,$this->mini);
        $this->haggle = new Services\Haggle($db,$cfg,$ledger);
        $this->market = new Market($db, $cfg);
        $this->owner = new Owner($db, $cfg, $this->market);
        $this->admin->v10 = new AdminV10($db, $cfg, $this->owner);
        $this->perks = new Perks($db, $ledger, $cfg);
        $this->ai = new AiDraft();
        $this->admin->perks = $this->perks;
        $this->admin->extras = $this->extras;
        $this->admin->ai = $this->ai;
        $this->owner->ledger = $ledger;
        $this->admin->owner = $this->owner;
        $this->extras->stampQr = fn (string $store, mixed $code): bool => (int) $cfg->get('features.stampQr') !== 1 || $this->owner->stampValid($store, $code);
        $this->extras->storeIds = fn () => array_column($this->mini->stores()['stores'], 'id');
        $this->admin->auctionMeta = $this->auctionMeta;
        $this->events = new Events($db, $cfg);
        $this->events->samplePath = "$data/events-sample.json";
        $this->admin->events = $this->events;
        $this->bidding = new Services\Bidding($db,$cfg,$ledger,$this->auctionMeta);
        $this->liveFeed = new Services\LiveFeed($db,$this->events);
        $this->karaoke = new Services\Karaoke($db); $this->openPolls = new Services\OpenPolls($db, $cfg); $this->surveys = new Services\Surveys($db, $cfg);
    }

    private Services\Plans $plans;
    private Services\Haggle $haggle;
    public Services\Bidding $bidding;
    public Services\LiveFeed $liveFeed;
    public Services\Karaoke $karaoke;
    public Services\OpenPolls $openPolls;
    public Services\Surveys $surveys;
    private Services\Activity $activity;
    private Services\MiniPlay $miniPlay;
    public Services\Mall $mall;
    public Services\MallQueue $queue;
    public Pay\Gateway $gateway;
    private ?Pay\Payments $pay = null;
    /** 한 요청에 하나: 거래를 다시 할 때 결제사 답을 다시 받지 않게 */
    public function appSend(): Services\AppSend { return new Services\AppSend($this->db, $this->cfg, new Ledger($this->db, $this->cfg), $this->isBack); }
    public function payments(): Pay\Payments
    {
        return $this->pay ??= new Pay\Payments($this->db,$this->cfg,$this->gateway ?? new Pay\OffGateway(),$this->mall);
    }

    public function game(): Game { return $this->game; }

    /** @return array{0:int,1:mixed,2?:array<string,string>} */
    public function handle(Request $req): array
    {
        $this->pay = null; // 결제사 답은 이 요청 안에서만 다시 쓴다
        $response = $this->handleRequest($req);
        if ($this->requireTalkLogin && !$response[1] instanceof \Closure) $response[2]['Cache-Control'] = 'private, no-store';
        return $response;
    }

    private function handleRequest(Request $req): array
    {
        try {
            if ($req->method==='POST' && preg_match('#^/v1/pay/webhook/([a-z0-9-]+)$#D',$req->path,$matches)) {
                return [200,$this->payments()->webhook($matches[1],$req->headers,$req->rawBody)];
            }
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/today-points') {
                if ($req->query) throw ApiError::badRequest('INVALID_REQUEST', '오늘 값만 조회할 수 있어요.');
                return [200, (new Services\TodayPoints($this->db, $this->cfg))->today(), ['Cache-Control'=>'no-store']];
            }
            if ($req->method === 'GET' && preg_match('#^/v1/videos/file/([A-Za-z0-9_-]{1,80}\.(?:mp4|webm))$#D', $req->path, $m)) return $this->videos->file($m[1], $req->header('Range'));
            if ($this->requireTalkLogin) $this->requireTalkSession($req);
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/ctx/catalog') return $this->contextCards->catalog($req);
            if ($req->method === 'POST' && rtrim($req->path, '/') === '/v1/auth/guest') return $this->guest($req);
            if ($req->method === 'POST' && rtrim($req->path, '/') === '/v1/auth/matrix') return $this->matrixLogin($req);
            if ($req->method === 'POST' && rtrim($req->path, '/') === '/v1/auth/logout' && $this->auth instanceof \Kkb\Auth\GuestCookieAuth) {
                // {all:true}: 톡에서 다른 기기를 모두 로그아웃하거나 비밀번호를 바꿨을 때, 다른 기기의 쇼핑 쿠키도 끊는다(이 기기는 톡 로그인으로 다시 받는다)
                if (($req->json()['all'] ?? false) === true) {
                    // 톡 계정에 이어진 쇼핑 계정을 알아야 끊을 수 있다. 손님 쿠키뿐이거나 못 찾으면 성공으로 답하지 않는다
                    try { $u = $this->auth->linkedTalkUserId($req); } catch (\Kkb\Http\ApiError) { return [409, ['code' => 'NOT_LINKED', 'message' => '쇼핑 로그인을 확인하지 못했어요']]; }
                    $this->db->run('UPDATE kg_accounts SET token_version = token_version + 1 WHERE user_id = ? AND token_version > 0', [$u]);
                    return [200, ['ok' => true, 'cut' => true], ['Set-Cookie' => $this->auth->clearCookie($req)]];
                }
                return [200, ['ok' => true], ['Set-Cookie' => $this->auth->clearCookie($req)]];
            }
            if ($req->method === 'POST' && rtrim($req->path, '/') === '/v1/link/claim') return [200, $this->link->claim($req, $this->appSend())]; // 까까바 서버 → 서명 확인
            if ($req->method === 'POST' && rtrim($req->path, '/') === '/v1/link/points/pull') return [200, $this->appSend()->pull($req, [$this->link->secret, $this->link->secretOld])]; // 까까바 서버가 받을 포인트를 가져감
            if ($req->method === 'POST' && rtrim($req->path, '/') === '/v1/link/points/code') return [200, $this->appSend()->redeem($req, [$this->link->secret, $this->link->secretOld])]; // 까까바 서버가 회원이 넣은 교환 코드를 확인
            if ($req->method === 'POST' && rtrim($req->path, '/') === '/v1/link/points/ack') return [200, $this->appSend()->ack($req, [$this->link->secret, $this->link->secretOld])]; // 까까바 서버가 할인권을 만들었는지 알림
            if (str_starts_with($req->path, '/v1/admin/')) return $this->admin->handle($req); // 관리자 (자체 로그인)
            if ($req->path === '/v1/owner' || str_starts_with($req->path, '/v1/owner/')) return $this->owner->handle($req); // 사장님 (매장 코드)
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/company') return [200, $this->market->company(), ['Cache-Control' => 'public, max-age=3600']]; // 공개: 운영사 정보
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/ads') return [200, $this->ads->list(Services\AdSlots::today($this->db, $this->cfg), (int) $this->cfg->get('features.stats') === 1), ['Cache-Control' => 'public, max-age=60']]; // 공개 광고·공지
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/ads/points-info') return [200, $this->adPoints->info()]; // 매장 광고 안내 (공개)
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/stores') return [200, $this->mini->stores(), ['Cache-Control' => 'public, max-age=300']]; // 공개 동네 매장 카탈로그 (배포 확인용으로도 씀)
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/features') return [200, $this->features() + ['shown' => $this->cfg->shown()]]; // 공개: 켜진 기능 목록과 앱 글에 적히는 값
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/news') return [200, $this->news->feed(), ['Cache-Control' => 'public, max-age=60']]; // 공개: 한 줄 뉴스 티커
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/events') return [200, $this->events->feed($req->query), ['Cache-Control' => 'public, max-age=300']]; // 공개: 전국 공연·행사 (서버 캐시)
            if ($req->method === 'GET' && rtrim($req->path,'/') === '/v1/feed/live') return [200,$this->liveFeed->feed()];
            if ($req->method === 'GET' && rtrim($req->path,'/') === '/v1/feed/rates') return [200,$this->liveFeed->rates()];
            $this->guardFeature($req->path);
            $uid = $this->auth->userId($req);
            $this->moderation->assertAllowed($uid);
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/surveys/now') return [200, $this->surveys->now($uid, $req->query['at'] ?? null)];
            if (preg_match('#^/v1/surveys(?:/([0-9a-f]{12})(?:/(answer|close|remove))?)?/?$#D', $req->path, $m)) { // 앱 전체 설문
                $pid = $m[1] ?? ''; $act = $m[2] ?? '';
                if ($req->method === 'GET' && $act === '') return [200, $pid === '' ? ['items' => $this->surveys->mine($uid)] : $this->surveys->view($uid, $pid)];
                if ($req->method === 'POST' && ($pid === '' || $act !== '')) return [200, match ($act) { '' => $this->surveys->create($uid, $req->json()), 'answer' => $this->surveys->answer($uid, $pid, $req->json()), 'close' => $this->surveys->close($uid, $pid), 'remove' => $this->surveys->remove($uid, $pid) }];
            }
            if (preg_match('#^/v1/open-polls(?:/([0-9a-f]{12})(?:/(vote|close|remove))?)?/?$#D', $req->path, $m)) { // 오픈 투표
                $pid = $m[1] ?? ''; $act = $m[2] ?? '';
                if ($req->method === 'GET' && $act === '') return [200, $pid === '' ? ['items' => $this->openPolls->mine($uid)] : $this->openPolls->view($uid, $pid)];
                if ($req->method === 'POST' && ($pid === '' || $act !== '')) return [200, match ($act) { '' => $this->openPolls->create($uid, $req->json()), 'vote' => $this->openPolls->vote($uid, $pid, $req->json()['pick'] ?? null), 'close' => $this->openPolls->close($uid, $pid), 'remove' => $this->openPolls->remove($uid, $pid) }];
            }
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/karaoke/search') return [200, $this->karaoke->search($uid, (string) ($req->query['q'] ?? ''))]; // 노래방 반주 찾기
            if (rtrim($req->path, '/') === '/v1/karaoke/book') { if ($req->method === 'GET') return [200, $this->karaoke->book($uid)]; if ($req->method === 'POST') return [200, $this->karaoke->grow(($b = $req->json())['list'] ?? null, $b['ids'] ?? null, ($b['last'] ?? false) === true)]; } // 노래방 곡 목록
            if ($req->method === 'POST' && rtrim($req->path, '/') === '/v1/karaoke/refresh') return [200, $this->karaoke->refresh(microtime(true) + 12)]; // 하루에 한 번만 실제로 돈다
            if ($req->method === 'POST' && rtrim($req->path, '/') === '/v1/karaoke/song') return [200, $this->karaoke->suggest($uid, $req->json())]; // 유튜브 주소로 곡 더하기 신청
            if ($req->method === 'GET' && rtrim($req->path, '/') === '/v1/karaoke/video') return [200, $this->karaoke->video((string) ($req->query['id'] ?? ''))];
            if ($req->method === 'POST' && rtrim($req->path, '/') === '/v1/me/withdraw' && $this->auth instanceof \Kkb\Auth\GuestCookieAuth) { // 멱등 기록도 남기지 않게 따로 처리
                $this->rateLimit($uid);
                $body = $req->json(); $done = (new Services\Withdraw($this->db, $this->stores->uploadDir))->run($uid, $body);
                return [200, $done, ($body['check'] ?? null) === true ? [] : ['Set-Cookie' => $this->auth->clearCookie($req)]];
            }
            if ($req->method === 'GET' && in_array(rtrim($req->path, '/'), ['/v1/rewards/summary', '/v1/summary'], true)) $this->envelopes->refundExpired($uid);
            $envelopeId = null;
            if (preg_match('~^/v1/envelopes/([a-f0-9]{32})(?:/open)?/?$~D', $req->path, $match)
                && in_array($req->method, ['GET', 'POST'], true)) {
                $envelopeId = $match[1];
                $this->envelopes->refund($envelopeId);
            }
            $route = $this->route($req);
            if ($route === null) throw ApiError::notFound('없는 경로예요');
            [$name, $fn] = $route;
            try { Services\Stats::sweep($this->db); } catch (\Throwable $e) { error_log('[kg-api] stat sweep ' . get_class($e)); } // 스위치와 상관없이 하루 한 번
            if ($req->method === 'GET') { try { (new Services\ShopDocs($this->db, $this->cfg))->sweep(); } catch (\Throwable $e) { error_log('[kg-api] shop-doc sweep ' . get_class($e)); } } // 한 시간에 한 번만 실제로 지운다
            $shopRoute = preg_match('#^/v1/(shop-orders|talk-shops|shop-deals|shop-slots)(/|$)#D', $req->path);
            if ($shopRoute && !$this->cfg->get('features.shoporders')) throw new ApiError(403,'FEATURE_OFF','준비 중입니다.');
            if ($shopRoute) (new Services\ShopOrders($this->db))->identity($uid);
            if (rtrim($req->path, '/') === '/v1/envelopes' || $envelopeId !== null) $this->envelopes->enabled();
            if ($req->method === 'POST') {
                $this->rateLimit($uid);
                if(preg_match('#^/v1/shop-orders/(check|[0-9]+/used)/?$#D',$req->path))
                    $this->rateLimit('qr:'.substr(hash('sha256',$uid),0,33),10);
                if (str_starts_with($req->path, '/v1/board/')) $this->rateLimit('bg:' . substr(hash('sha256', $uid), 0, 33), 12);
                if (str_starts_with(rtrim($req->path, '/'), '/v1/activity')) {
                    $this->rateLimit('act:' . substr(hash('sha256', $uid), 0, 32), 20);
                }
                if (rtrim($req->path, '/') === '/v1/goals/team/join') {
                    // 실패한 코드도 롤백 밖에서 센다. 계정·IP 모두 분당 5회.
                    $this->rateLimit('gj:' . substr(hash('sha256', $uid), 0, 33), 5);
                    $this->rateLimit('gi:' . substr(hash('sha256', \Kkb\Http\ClientIp::get($req)), 0, 33), 5);
                }
                if (rtrim($req->path, '/') === '/v1/stats/seen') { // 무엇을 봤는지 회원과 묶인 멱등 기록에 남기지 않는다. 하루 한 번만 세므로 다시 보내도 같다
                    $this->rateLimit('st:' . substr(hash('sha256', $uid), 0, 33), 20);
                    return [200, $fn($uid, '')];
                }
                if (preg_match('#^/v1/mall/shops/s[a-f0-9]{15}/talk/check$#D', rtrim($req->path, '/'))) return [200, $fn($uid, '')]; // 누가 어느 가게와 톡했는지 멱등 기록에 남기지 않는다. 읽기만 한다
                if (rtrim($req->path, '/') === '/v1/me/about') return [200, $fn($uid, '')]; // 개인정보를 멱등 기록에 남기지 않는다. 다시 보내도 같다
                if (rtrim($req->path, '/') === '/v1/ctx/impressions') {
                    if (!preg_match('/^[A-Za-z0-9-]{8,64}$/D', $req->header('idempotency-key') ?? '')) throw ApiError::badRequest('IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요해요');
                    return [200, $fn($uid, '')]; // 날짜로 중복 방지. 카드 본문·해시·응답을 회원과 묶어 저장하지 않는다.
                }
                if (preg_match('#^/v1/pay/orders/([a-f0-9]{32})/confirm$#D', $req->path, $pm) && preg_match('/^[A-Za-z0-9-]{8,64}$/D', $req->header('idempotency-key') ?? ''))
                    $this->payments()->claim($uid, $pm[1], (array) (json_decode($req->rawBody, true) ?: [])); // 로그인·멱등 키를 확인한 뒤, 거래 밖에서 한 번만 승인
                if ((preg_match('#^/v1/pay/orders/([a-f0-9]{32})/(cancel)$#D', $req->path, $pm) || preg_match('#^/v1/mall/review/payments/([a-f0-9]{32})/(refund)$#D', $req->path, $pm)) && preg_match('/^[A-Za-z0-9-]{8,64}$/D', $req->header('idempotency-key') ?? '')
                    && !$this->db->one('SELECT 1 x FROM kg_idempotency WHERE user_id = ? AND idem_key = ?', [$uid, $req->header('idempotency-key')]))
                    $this->payments()->refundFirst($uid, $pm[1], $pm[2], (array) (json_decode($req->rawBody, true) ?: []), (string) $req->header('idempotency-key')); // 같은 키로 다시 온 요청은 저장된 답만 돌려준다
                if (preg_match('#^/v1/mall/review/payments/([a-f0-9]{32})/refund-resolve$#D', $req->path, $pm) && preg_match('/^[A-Za-z0-9-]{8,64}$/D', $req->header('idempotency-key') ?? '')
                    && !$this->db->one('SELECT 1 x FROM kg_idempotency WHERE user_id = ? AND idem_key = ?', [$uid, $req->header('idempotency-key')]))
                    $this->payments()->resolveRefund($uid, $pm[1], (array) (json_decode($req->rawBody, true) ?: [])); // 거래 밖에서 잠금·조회·저장을 끝내고, 주소는 그 결과만 돌려준다
                if (rtrim($req->path, '/') === '/v1/points/app' || preg_match("#^/v1/(pay/|live-auctions(?:/|$)|ads/|mall/(ads/|jobs|review/(payments/|campaigns|ad-slots/|ad-agency/)))#", $req->path) || $shopRoute || in_array(rtrim($req->path, '/'), ['/v1/mall/orders', '/v1/mall/gifts', '/v1/mall/gifts/receiving', '/v1/mall/review/gift-visibility', '/v1/mall/review/returns', '/v1/mall/bulk/items', '/v1/mall/bulk/shipments', '/v1/activity', '/v1/board/start', '/v1/board/finish', '/v1/activity/mini-start', '/v1/activity/mini-finish', '/v1/activity/duel-start', '/v1/activity/duel-finish', '/v1/activity/event', '/v1/activity/talk', '/v1/activity/ad-shown', '/v1/activity/ad-start', '/v1/activity/ad-done', '/v1/reports', '/v1/envelopes', '/v1/gifts', '/v1/orders'], true) || $envelopeId !== null || str_starts_with($req->path, '/v1/goals/')
                    || preg_match('#^/v1/(mall/)?(orders|gifts)/[a-f0-9]{32}/\w+/?$#D', $req->path)
                    || preg_match('#^/v1/mall/items/\w+/(?:review|pages)/?$#D', $req->path)
                    || preg_match('#^/v1/posts(?:/[a-f0-9]{32}/remove)?/?$#D',$req->path)
                    || preg_match('#^/v1/auction2/[a-f0-9]{32}/bid/?$#D', $req->path)) {
                    try { return $this->atomicIdempotent($uid, $req, $name, fn () => $fn($uid, '')); }
                    catch (ApiError $e) {
                        if ($envelopeId !== null && $e->codeName === 'ENVELOPE_EXPIRED') $this->envelopes->refund($envelopeId);
                        throw $e;
                    }
                }
                // 등록증 관리: 보기 응답(사진)을 멱등 기록에 남기지 않는다. 서명표는 한 번만 받는다
                if (preg_match('#^/v1/mall/review/shop-docs/#', $req->path)) return [200, $fn($uid, '')];
                // 사진, 가게, 상품 저장은 다시 보내도 결과가 같고 본문이 커서 멱등 기록을 남기지 않는다
                if (preg_match('#^/v1/mall/(photos|shop|items|review/\w+)/?$#D', $req->path)) return [200, $fn($uid, '')];
                return $this->idempotent($uid, $req, $name, fn (string $key) => $fn($uid, $key));
            }
            return [200, $fn($uid, '')];
        } catch (ApiError $e) {
            if ($req->method === 'POST' && str_starts_with($req->path, '/v1/videos/sessions')) {
                try { $this->videos->blocked($e->codeName); }
                catch (\Throwable) { error_log('[kg-api] video block log unavailable'); }
            }
            $headers = $e->retryAfterMs ? ['Retry-After' => (string) max(1, (int) ceil($e->retryAfterMs / 1000))] : [];
            return [$e->status, ['code' => $e->codeName, 'message' => $e->getMessage()] + ($e->retryAfterMs ? ['retryAfterMs' => $e->retryAfterMs] : []), $headers];
        } catch (\Throwable $e) {
            if (rtrim($req->path, '/') === '/v1/ctx/impressions') {
                error_log('[kg-api] ctx impressions failed');
                return [500, ['code' => 'INTERNAL', 'message' => '잠시 후 다시 시도하세요']];
            }
            if (\Kkb\Db::busy($e)) { // 다시 해도 몰리면 500 대신 잠시 뒤 다시 하라고 알린다(아무것도 저장되지 않았다)
                error_log('[kg-api] busy ' . $req->method . ' ' . substr($req->path, 0, 80));
                return [503, ['code' => 'BUSY', 'message' => '잠시 후 다시 시도하세요', 'retryAfterMs' => 1000], ['Retry-After' => '1']];
            }
            error_log('[kg-api] ' . get_class($e) . ': ' . $e->getMessage()); // 토큰·개인정보는 기록하지 않음
            Perks::logError($this->db, get_class($e), $req->path, $e->getMessage());
            return [500, ['code' => 'INTERNAL', 'message' => '잠시 후 다시 시도하세요']];
        }
    }

    private function requireTalkSession(Request $req): void
    {
        $path = rtrim($req->path, '/') ?: '/';
        if ($req->method === 'POST' && $path === '/v1/auth/guest') {
            throw new ApiError(401, 'TALK_LOGIN_REQUIRED', '톡 로그인이 필요해요');
        }
        // 로그인 부트스트랩과 각자 인증하는 관리자·매장·서버 간 요청은 해당 인증을 유지한다.
        if (($req->method === 'POST' && in_array($path, ['/v1/auth/matrix', '/v1/auth/logout', '/v1/link/claim', '/v1/link/points/pull', '/v1/link/points/code', '/v1/link/points/ack'], true))
            || str_starts_with($path, '/v1/admin/') || $path === '/v1/owner' || str_starts_with($path, '/v1/owner/')) return;
        if (!$this->auth instanceof \Kkb\Auth\GuestCookieAuth) {
            throw new ApiError(503, 'TALK_AUTH_UNAVAILABLE', '톡 로그인 연결을 확인해 주세요');
        }
        $this->auth->linkedTalkUserId($req);
    }

    /** 경로 앞부분 → 기능 이름 */
    private const FEATURE_PATHS = ['/v1/activity/mini-'=>'pointmini','/v1/surveys/now'=>'surveyplus','/v1/board/'=>'boardplay','/v1/mall/gifts'=>'giftshop','/v1/emoticons'=>'emoticon','/v1/referral/cash'=>'referralcash','/v1/mall/review/referrals/cash'=>'referralcash','/v1/mall/ads/reach'=>'adtarget','/v1/mall/shops/'=>'shoptalk','/v1/stats'=>'stats','/v1/referral'=>'referral2','/v1/mall/review/referrals'=>'referral2','/v1/lineads'=>'lineads','/v1/mall/review/lineads'=>'lineads','/v1/shop-docs'=>'shopdocs','/v1/mall/review/shop-docs'=>'shopdocs','/v1/me/home'=>'mehome','/v1/shop-slots'=>'slots','/v1/shop-deals'=>'shopdeals','/v1/shop-orders' => 'shoporders', '/v1/talk-shops' => 'shoporders', '/v1/mall' => 'shopmall', '/v1/activity' => 'activity', '/v1/goals' => 'goals', '/v1/prize/' => 'prizes', '/v1/bid' => 'bid', '/v1/live' => 'live', '/v1/profile' => 'profile', '/v1/gifts' => 'gift', '/v1/rounds' => 'auction', '/v1/auctions' => 'auction', '/v1/minigames' => 'mini',
        '/v1/quiz/bank' => 'quiz', '/v1/videos' => 'video', '/v1/fun' => 'fun', '/v1/farm' => 'fun', '/v1/raffle' => 'fun', '/v1/rewards/attendance' => 'attendance',
        '/v1/rewards/timer' => 'timer', '/v1/rewards/exchanges' => 'exchange', '/v1/badges' => 'badges',
        '/v1/missions' => 'missions', '/v1/ranking/board' => 'boardrank', '/v1/ranking' => 'ranking', '/v1/invite' => 'invite', '/v1/welcome' => 'welcome', '/v1/stamps' => 'stamps', '/v1/health' => 'health', '/v1/lotto' => 'fun',
        '/v1/popup' => 'popupAds', '/v1/prizes' => 'prizes', '/v1/me/prizes' => 'prizes',
        '/v1/favorites' => 'favorites', '/v1/timesales' => 'timesale', '/v1/season' => 'season', '/v1/level' => 'levels', '/v1/reviews' => 'reviews',
        '/v1/perks/code' => 'codes', '/v1/perks/poll' => 'poll', '/v1/perks' => 'perks'];

    private function shopStamps(): Services\ShopStamps { return new Services\ShopStamps($this->db, $this->cfg, new Ledger($this->db, $this->cfg)); }

    /** @return array<string,bool> */
    private function features(): array
    {
        $f = $this->cfg->get('features');
        $f['todaypoints'] = (new Services\TodayPoints($this->db, $this->cfg))->enabled() ? 1 : 0;
        return array_map(fn ($v) => (int) $v === 1, is_array($f) ? $f : []);
    }


    /** 전략 보드는 서버가 기보를 확인할 때(boardplay)만 적립한다. 바로 달라고 하는 요청은 받지 않는다 */
    private function notBoard(array $body): array
    {
        if ($this->cfg->get('features.boardplay') && in_array($body['game'] ?? null, BoardRules::GAMES, true)) throw ApiError::badRequest('BOARD_ONLY', '이 게임은 한 판을 끝내면 저절로 적립돼요');
        return $body;
    }

    private function guardFeature(string $path): void
    {
        if ($path === '/v1/auction2' || str_starts_with($path, '/v1/auction2/')) $this->auction2->enabled();
        foreach (self::FEATURE_PATHS as $pre => $name) {
            if ($pre === '/v1/mall' && (str_starts_with($path, '/v1/mall/review/shop-docs') || str_starts_with($path, '/v1/mall/review/lineads') || str_starts_with($path, '/v1/mall/review/referrals') || $path === '/v1/mall/review/settings' || $path === '/v1/mall/review/points-policy')) continue; // 등록증·광고줄·설정 관리는 쇼핑몰 스위치와 따로
            if (str_starts_with($path, $pre) && (int) ($this->cfg->get("features.$name") ?? 1) !== 1) throw new ApiError(403, 'FEATURE_OFF', '지금은 쉬고 있는 기능이에요');
        }
    }

    /** @return array{0:string,1:callable}|null */
    private function route(Request $req): ?array
    {
        $m = $req->method;
        $p = rtrim($req->path, '/') ?: '/';
        $id = '([A-Za-z0-9-]{1,64})';
        $body = fn () => $req->json();
        $orders = fn () => new Services\ShopOrders($this->db,$this->cfg);
        $deals = fn () => new Services\ShopDeals($this->db);
        $docs = fn () => new Services\ShopDocs($this->db, $this->cfg);
        $lineAds = fn () => new Services\LineAds($this->db, $this->cfg);
        $refs = fn () => new Services\Referrals($this->db, new Ledger($this->db, $this->cfg), $this->cfg, $this->extras->returningCheck());
        $campaign=fn()=>new Services\Campaigns($this->db,$this->cfg,$this->mall,$this->ads);
        $members = fn () => new Services\Members($this->db, $this->mall, new Ledger($this->db, $this->cfg));
        $stats = fn () => new Services\Stats($this->db, $this->cfg, $this->mall, $this->admin->talk ?? null);
        $care = fn () => new Pay\MemberCare($this->db, $this->cfg, $this->mall);
        // 일이 끝난 뒤 통계에 한 번 센다(실패해도 본래 일은 그대로)
        $did = function (string $u, string $kind, ?string $scope, string $what, array $done) use ($stats): array { if ($scope !== null) $stats()->did($u, $kind, $scope, $what); return $done; };
        $shopOf = fn (string $sql, string $v): ?string => $this->db->one($sql, [$v])['v'] ?? null;
        $routes = [
            ['POST','#^/v1/stats/seen$#D',fn($u)=>$stats()->seen($u,$body())],
            ['GET','#^/v1/stats$#D',fn($u)=>$stats()->report($u,$req->query)],
            ['GET','#^/v1/stats/board-reads$#D',fn($u)=>$stats()->boardReads($req->query)],
            ['GET','#^/v1/stats/weekly$#D',fn($u)=>$stats()->weekly($u)],
            ['POST','#^/v1/stats/weekly$#D',fn($u)=>$stats()->weekly($u,$body())],
            ['GET','#^/v1/stats/pairs$#D',fn($u)=>$stats()->pairs($u)],
            ['POST','#^/v1/stats/pairs$#D',fn($u)=>$stats()->startPair($u,$body())],
            ['POST','#^/v1/stats/pairs/([a-f0-9]{32})/end$#D',fn($u,$k,$a)=>$stats()->endPair($u,$a)],
            ['GET','#^/v1/me/about$#D',fn($u)=>$stats()->about($u)],
            ['POST','#^/v1/me/about$#D',fn($u)=>$stats()->about($u,$body())],
            ['GET','#^/v1/membership/perks$#D',fn($u)=>$care()->perks($u)],
            ['POST','#^/v1/membership/(quit|resume)$#D',fn($u,$k,$a)=>$care()->quit($u,$a==='quit')],
            ['GET','#^/v1/mall/review/membership$#D',fn($u)=>$care()->admin($u)],
            ['POST','#^/v1/mall/review/membership$#D',fn($u)=>$care()->save($u,$body())],
            ['POST','#^/v1/mall/offers$#D',fn($u)=>$this->mall->offers($u)],
            ['POST','#^/v1/mall/review/campaigns$#D',fn($u)=>$campaign()->manage($u,$body())],
            ['POST','#^/v1/mall/review/campaigns/([a-f0-9]{32})/(enable|disable)$#D',fn($u,$k,$id,$action)=>$campaign()->manage($u,null,$id,$action)],
            ['GET','#^/v1/me/home$#D',fn($u)=>$orders()->home($u)],
            ['POST','#^/v1/shop-orders/([1-9][0-9]{0,18})/review$#D',fn($u,$k,$id)=>$orders()->review($u,$id,$body())],
            ['POST','#^/v1/shop-orders/([1-9][0-9]{0,18})/review/remove$#D',fn($u,$k,$id)=>$orders()->removeReview($u,$id)],
            ['GET','#^/v1/talk-shops$#D',fn()=>$orders()->ratings($req->query['ids']??null)],
            ['POST','#^/v1/shop-slots$#D',fn($u)=>(new Services\ShopSlots($this->db))->put($u,$body())],
            ['GET','#^/v1/shop-slots$#D',fn()=>(new Services\ShopSlots($this->db))->listing($req->query)],
            ['POST','#^/v1/shop-orders/([1-9][0-9]{0,18})/code$#D',fn($u,$k,$id)=>$orders()->issue($u,$id)],
            ['POST','#^/v1/shop-orders/check$#D',fn($u)=>$orders()->scan($u,$body())],
            ['POST','#^/v1/shop-orders/([1-9][0-9]{0,18})/used$#D',fn($u,$k,$id)=>$orders()->scan($u,$body(),$id)],
            ['GET','#^/v1/shop-docs$#D',fn($u)=>$docs()->mine($u,$req->query['shopId']??null)],
            ['POST','#^/v1/shop-docs$#D',fn($u)=>$docs()->upload($u,$body())],
            ['POST','#^/v1/shop-docs/([a-f0-9]{32})/remove$#D',fn($u,$k,$id)=>$docs()->remove($u,$id)],
            ['GET','#^/v1/mall/review/shop-docs$#D',fn($u)=>$docs()->adminList($u,$this->mall)],
            ['GET','#^/v1/lineads$#D',fn($u)=>$lineAds()->live($u)],
            ['GET','#^/v1/referral$#D',fn($u)=>$refs()->mine($u)],
            ['GET','#^/v1/referral/cash$#D',fn($u)=>(new Services\ReferralCash($this->db,$this->cfg,$this->mall))->mine($u)],
            ['GET','#^/v1/mall/review/referrals/cash$#D',fn($u)=>(new Services\ReferralCash($this->db,$this->cfg,$this->mall))->admin($u)],
            ['POST','#^/v1/mall/review/referrals/cash/rebuild$#D',fn($u)=>(new Services\ReferralCash($this->db,$this->cfg,$this->mall))->rebuild($u,$body())],
            ['POST','#^/v1/referral/link$#D',fn($u)=>$refs()->link($u,$body()['code']??null,($body()['confirm']??false)===true)],
            ['GET','#^/v1/mall/review/referrals$#D',fn($u)=>$refs()->adminList($u,$this->mall,$req->query['user']??null)],
            ['POST','#^/v1/mall/review/referrals/release$#D',fn($u)=>$refs()->adminRelease($u,$this->mall,$body())],
            ['GET','#^/v1/mall/review/lineads$#D',fn($u)=>$lineAds()->adminGet($u,$this->mall)],
            ['POST','#^/v1/mall/review/lineads$#D',fn($u)=>$lineAds()->adminSave($u,$this->mall,$body())],
            ['POST','#^/v1/mall/review/shop-docs/([a-f0-9]{32})/view$#D',fn($u,$k,$id)=>$docs()->adminView($u,$this->mall,$id,$body()['ticket']??null)],
            ['POST','#^/v1/mall/review/shop-docs/([a-f0-9]{32})/check$#D',fn($u,$k,$id)=>$docs()->adminCheck($u,$this->mall,$id,$body()['ticket']??null)],
            ['POST','#^/v1/mall/review/shop-docs/([a-f0-9]{32})/remove$#D',fn($u,$k,$id)=>$docs()->adminRemove($u,$this->mall,$id,$body()['ticket']??null)],
            ['POST','#^/v1/shop-deals$#D',fn($u)=>$deals()->create($u,$body())],
            ['GET','#^/v1/shop-deals$#D',fn($u)=>$deals()->listing($u,$req->query)],
            ['GET','#^/v1/shop-deals/([a-f0-9]{32})$#D',fn($u,$k,$id)=>$deals()->detail($u,$id)],
            ['POST','#^/v1/shop-deals/([a-f0-9]{32})/(join|leave|close)$#D',fn($u,$k,$id,$action)=>$deals()->change($u,$id,$action,$body())],
            ['POST','#^/v1/ads/(view|confirm)$#D',fn($u,$k,$a)=>$campaign()->reward($u,$body(),$a==='confirm')],
            ['GET','#^/v1/ads/search$#D',fn($u)=>$campaign()->search($req->query['q']??null)],
            ['POST','#^/v1/ads/click$#D',fn($u)=>$campaign()->click($u,$body())],
            ['GET','#^/v1/mall/ads/campaigns$#D',fn($u)=>$campaign()->mine($u)],
            ['GET','#^/v1/mall/ads/agency$#D',fn($u)=>(new Services\AdAgency($this->db,$this->cfg,$this->mall))->mine($u)],
            ['POST','#^/v1/mall/ads/agency$#D',fn($u)=>(new Services\AdAgency($this->db,$this->cfg,$this->mall))->apply($u,$body())],
            ['POST','#^/v1/mall/ads/agency/([a-f0-9]{32})/cancel$#D',fn($u,$k,$a)=>(new Services\AdAgency($this->db,$this->cfg,$this->mall))->cancel($u,$a)],
            ['GET','#^/v1/mall/review/ad-agency$#D',fn($u)=>(new Services\AdAgency($this->db,$this->cfg,$this->mall))->open($u)],
            ['POST','#^/v1/mall/review/ad-agency/([a-f0-9]{32})$#D',fn($u,$k,$a)=>(new Services\AdAgency($this->db,$this->cfg,$this->mall))->move($u,$a,$body())],
            ['GET','#^/v1/mall/ads/reach$#D',fn($u)=>(new Services\AdSlots($this->db,$this->cfg,$this->mall))->reach($u,$req->query)],
            ['GET','#^/v1/ads/mine$#D',fn($u)=>(new Services\AdSlots($this->db,$this->cfg,$this->mall))->mine($u)],
            ['GET','#^/v1/mall/ads/slots$#D',fn($u)=>(new Services\AdSlots($this->db,$this->cfg,$this->mall))->board($u,$req->query['month']??null)],
            ['POST','#^/v1/mall/ads/slots$#D',fn($u)=>(new Services\AdSlots($this->db,$this->cfg,$this->mall))->book($u,$body())],
            ['POST','#^/v1/mall/ads/slots/([a-f0-9]{32})/cancel$#D',fn($u,$k,$a)=>(new Services\AdSlots($this->db,$this->cfg,$this->mall))->cancel($u,$a)],
            ['GET','#^/v1/mall/review/ad-slots$#D',fn($u)=>(new Services\AdSlots($this->db,$this->cfg,$this->mall))->pending($u)],
            ['POST','#^/v1/mall/review/ad-slots/([a-f0-9]{32})/(approve|reject)$#D',fn($u,$k,$a,$d)=>(new Services\AdSlots($this->db,$this->cfg,$this->mall))->decide($u,$a,$d==='approve')],
            ['GET','#^/v1/mall/ads/report$#D',fn($u)=>$campaign()->report($u,$req->query['days']??null)],
            ['GET','#^/v1/mall/review/ads-sheet$#D',fn($u)=>$campaign()->sheet($u,$req->query['month']??null)],
            ['POST','#^/v1/mall/ads/campaigns$#D',fn($u)=>$campaign()->mine($u,$body())],
            ['POST','#^/v1/mall/ads/campaigns/([a-f0-9]{32})/pause$#D',fn($u,$k,$a)=>$campaign()->pause($u,$a)],
            ['GET','#^/v1/mall/review/campaigns$#D',fn($u)=>($req->query['all']??'')==='1'?$campaign()->manage($u):$campaign()->review($u)],
            ['POST','#^/v1/mall/review/campaigns/([a-f0-9]{32})/approve$#D',fn($u,$k,$a)=>$campaign()->review($u,$a)],
            ['POST','#^/v1/mall/review/campaigns/([a-f0-9]{32})/reject$#D',fn($u,$k,$a)=>$campaign()->review($u,$a,false)],
            ['GET','#^/v1/membership$#D',fn($u)=>$this->payments()->membership($u)],
            ['POST','#^/v1/live-auctions$#D',fn($u)=>(new Services\StreamSale($this->db,$this->cfg))->create($u,$body())],
            ['GET','#^/v1/live-auctions/([a-f0-9]{32})$#D',fn($u,$k,$a)=>(new Services\StreamSale($this->db,$this->cfg))->handle($u,$a,'read',$req->query)],
            ['POST','#^/v1/live-auctions/([a-f0-9]{32})/(bids|close|cancel)$#D',fn($u,$k,$a,$act)=>(new Services\StreamSale($this->db,$this->cfg))->handle($u,$a,$act,$body())],
            ['GET','#^/v1/pay/info$#D',fn($u)=>$this->payments()->info($u)],
            ['GET','#^/v1/pay/orders$#D',fn($u)=>$this->payments()->listing($u,$req->query)],
            ['POST','#^/v1/pay/orders$#D',fn($u)=>$this->payments()->create($u,$body())],
            ['GET','#^/v1/pay/orders/([a-f0-9]{32})$#D',fn($u,$k,$a)=>$this->payments()->detail($u,$a)],
            ['POST','#^/v1/pay/orders/([a-f0-9]{32})/(confirm|cancel)$#D',fn($u,$k,$a,$act)=>$this->payments()->change($u,$a,$act,$body())],
            ['GET','#^/v1/mall/review/payments$#D',fn($u)=>$this->payments()->listing($u,$req->query,true)],
            ['GET','#^/v1/mall/review/payments/problems$#D',fn($u)=>$this->payments()->problems($u)],
            ['POST','#^/v1/mall/review/payments/([a-f0-9]{32})/refund$#D',fn($u,$k,$a)=>$this->payments()->change($u,$a,'refund',$body())],
            ['POST','#^/v1/mall/review/payments/([a-f0-9]{32})/refund-resolve$#D',fn($u,$k,$a)=>$this->payments()->resolved($a)],
            ['POST', '#^/v1/talk-shops$#D', fn ($u) => $orders()->register($u, $body(), $this->admin->talk ?? new Services\TalkRelay('', ''))],
            ['POST', '#^/v1/shop-orders$#D', fn ($u) => (function (array $o) use ($u, $did) { return $did($u, 'tshop', $o['shop'], in_array($o['channel'], ['visit', 'trip'], true) ? 'book' : 'order', $o); })($orders()->create($u, $body(), (bool)$this->cfg->get('features.pay')))],
            ['GET', '#^/v1/shop-orders$#D', fn ($u) => $orders()->listing($u, $req->query)],
            ['GET', '#^/v1/shop-orders/hidden-gifts$#D', fn ($u) => $orders()->hiddenGifts($req->query['shop'] ?? null)],
            ['GET', '#^/v1/shop-orders/summary$#D', fn ($u) => $orders()->summary($u, $req->query)],
            ['GET', '#^/v1/shop-orders/([1-9][0-9]{0,18})$#D', fn ($u,$k,$a) => $orders()->detail($u, $a)],
            ['POST', '#^/v1/shop-orders/([1-9][0-9]{0,18})/([a-z]+)$#D', fn ($u,$k,$a,$action) => $orders()->move($u, $a, $action, $body())],
            ['GET', '#^/v1/mall$#D', fn ($u) => $this->mall->front($u, $req->query)],
            ['GET', '#^/v1/mall/categories$#D', fn ($u) => ['tree'=>$this->cfg->get('features.goodsshop') ? Services\MallRules::TREE : array_diff_key(Services\MallRules::TREE, [Services\MallRules::GOODS => 1])]],
            ['GET', '#^/v1/mall/mine$#D', fn ($u) => $this->mall->mine($u)],
            ['GET', '#^/v1/mall/suggest$#D', fn ($u) => $this->mall->suggest($u,$req->query)],
            ['GET', '#^/v1/mall/showcase$#D', fn ($u) => $this->mall->showcase($u,false)],
            ['GET', '#^/v1/mall/review/showcase$#D', fn ($u) => $this->mall->showcase($u,true)],
            ['POST', '#^/v1/mall/review/showcase$#D', fn ($u) => $this->mall->showcase($u,true,$body())],
            ['GET', '#^/v1/mall/benefits$#D', fn ($u) => $this->mall->benefits($u,$req->query['shopId'] ?? null)],
            ['GET', '#^/v1/mall/sales$#D', fn ($u) => $this->mall->sales($u, $req->query)],
            ['GET', '#^/v1/mall/alerts$#D', fn ($u) => $this->mall->alerts($u, $req->query)],
            ['GET', '#^/v1/mall/jobs$#D', fn ($u) => (new Services\MallJobs($this->db, $this->cfg, $this->mall))->list($u)],
            ['POST', '#^/v1/mall/jobs$#D', fn ($u) => (new Services\MallJobs($this->db, $this->cfg, $this->mall))->create($u, $body())],
            ['POST', '#^/v1/mall/jobs/([a-f0-9]{32})/step$#D', fn ($u, $k, $a) => (new Services\MallJobs($this->db, $this->cfg, $this->mall))->step($u, $a)],
            ['POST', '#^/v1/mall/bulk/(items|shipments)$#D', fn ($u,$k,$a) => $this->mall->bulk($u,$a,$body())],
            ['POST', '#^/v1/mall/orders/([a-f0-9]{32})/partial$#D', fn ($u,$k,$a) => $this->mall->partial($u,$a,$body())],
            ['GET', '#^/v1/mall/review/(coupons|returns|settlement|reward-blocks)$#D', fn ($u,$k,$a) => $this->mall->reviewTools($u,$a,$req->query,$this->videos)],
            ['POST', '#^/v1/mall/review/(returns|gift-visibility)$#D', fn ($u,$k,$a) => $this->mall->reviewTools($u,$a==='returns'?'process':$a,$body(),$this->videos)],
            ['GET', '#^/v1/mall/orders/([a-f0-9]{32})/partial$#D', fn ($u,$k,$a) => $this->mall->preview($u,$a,$req->query)],
            ['GET', '#^/v1/mall/review/orders$#D', fn ($u) => $this->mall->reviewOrders($u, $req->query)],
            ['GET', '#^/v1/mall/review$#D', fn ($u) => $this->mall->waiting($u)],
            ['POST', '#^/v1/mall/review/(s[a-f0-9]{15})$#D', fn ($u, $k, $a) => $this->mall->decide($u, $a, $body())],
            ['GET', '#^/v1/mall/items/([\w-]{1,40})$#D', fn ($u, $k, $a) => $this->mall->item($u, $a)],
            ['POST', '#^/v1/mall/shop$#D', fn ($u) => $this->mall->saveShop($u, $body())],
            ['GET', '#^/v1/mall/shops/(s[a-f0-9]{15})/talk$#D', fn ($u, $k, $a) => $this->mall->talkTo($u, $a)],
            ['POST', '#^/v1/mall/shops/(s[a-f0-9]{15})/talk/check$#D', fn ($u, $k, $a) => $this->mall->talkCheck($u, $a, $body())],
            ['GET','#^/v1/mall/items/(\w{1,20})/pages$#D',fn($u,$k,$id)=>$this->mall->pages($u,$id,null)],
            ['POST','#^/v1/mall/items/(\w{1,20})/pages$#D',fn($u,$k,$id)=>$this->mall->pages($u,$id,$body())],
            ['POST', '#^/v1/mall/items$#D', fn ($u) => $this->mall->saveItem($u, $body())],
            ['POST', '#^/v1/mall/photos$#D', fn ($u) => $this->mall->photo($u, $body())],
            ['POST', '#^/v1/mall/items/(\w{1,20})/remove$#D', fn ($u, $k, $a) => $this->mall->removeItem($u, $a)],
            ['POST', '#^/v1/mall/items/(\w{1,20})/ask$#D', fn ($u, $k, $a) => $did($u, 'shop', $shopOf('SELECT shop_id v FROM kg_mall_items WHERE id = ?', $a), 'ask', $this->mall->ask($u, $a, $body()))],
            ['POST', '#^/v1/mall/items/(\w{1,20})/review$#D', fn ($u, $k, $a) => $this->mall->review($u, $a, $body())],
            ['POST', '#^/v1/mall/items/(\w{1,20})/reviews/([a-f0-9]{8})/remove$#D', fn ($u, $k, $a, $b) => $this->mall->removeReview($u, $a, $b)],
            ['POST', '#^/v1/mall/review/reviews/(\w{1,20})/([a-f0-9]{8})/hide$#D', fn ($u, $k, $a, $b) => $this->mall->hideReview($u, $a, $b, true, $body())],
            ['POST', '#^/v1/mall/review/reviews/(\w{1,20})/([a-f0-9]{8})/show$#D', fn ($u, $k, $a, $b) => $this->mall->hideReview($u, $a, $b, false, $body())],
            ['GET', '#^/v1/mall/review/reviews$#D', fn ($u) => $this->mall->hiddenReviews($u)],
            ['GET', '#^/v1/mall/review/videos$#D', fn ($u) => $this->videos->manage($u, $this->mall)],
            ['POST', '#^/v1/mall/review/videos$#D', fn ($u) => $this->videos->manage($u, $this->mall, $body())],
            ['GET', '#^/v1/mall/review/settings$#D', fn ($u) => (new Services\Settings($this->db, $this->cfg, $this->mall))->get($u)],
            ['POST', '#^/v1/mall/review/settings$#D', fn ($u) => (new Services\Settings($this->db, $this->cfg, $this->mall))->save($u, $body())],
            ['GET', '#^/v1/mall/review/points-policy$#D', fn ($u) => (new Services\PointsPolicy($this->db, $this->cfg, $this->mall))->get($u)],
            ['POST', '#^/v1/mall/review/points-policy$#D', fn ($u) => (new Services\PointsPolicy($this->db, $this->cfg, $this->mall))->save($u, $body())],
            ['GET', '#^/v1/mall/review/members$#D', fn ($u) => $members()->list($u, $req->query)],
            ['GET', '#^/v1/mall/review/members/stats$#D', fn ($u) => $members()->stats($u)],
            ['GET', '#^/v1/mall/review/members/by-talk$#D', fn ($u) => $members()->detail($u, (string) ($req->query['id'] ?? ''))],
            ['GET', '#^/v1/mall/review/members/csv$#D', fn ($u) => ['csv' => $members()->csv($u, $req->query)]],
            ['GET', '#^/v1/mall/review/members/([0-9a-f-]{36})$#D', fn ($u, $k, $a) => $members()->detail($u, $a)],
            ['POST', '#^/v1/mall/review/members/([0-9a-f-]{36})/memo$#D', fn ($u, $k, $a) => $members()->memo($u, $a, $body())],
            ['POST', '#^/v1/mall/review/members/points$#D', fn ($u) => (function (array $b) use ($u, $members) { Services\ContextCards::only($b, ['ids', 'amount', 'reason']); return $members()->points($u, Services\Members::ids($b['ids'] ?? null), $b['amount'] ?? null, $b['reason'] ?? null); })($body())],
            ['POST', '#^/v1/mall/review/members/suspend$#D', fn ($u) => (function (array $b) use ($u, $members) { Services\ContextCards::only($b, ['ids', 'on', 'reason', 'days']); return $members()->suspend($u, Services\Members::ids($b['ids'] ?? null), ($b['on'] ?? null) === true, $b['reason'] ?? null, $b['days'] ?? 0); })($body())],
            ['POST', '#^/v1/mall/asks/(\w{1,20})/answer$#D', fn ($u, $k, $a) => $this->mall->answer($u, $a, $body())],
            ['POST', '#^/v1/mall/coupons/([a-z0-9]{1,20})/claim$#D', fn ($u, $k, $a) => $did($u, 'shop', $shopOf('SELECT shop_id v FROM kg_coupon_names WHERE coupon_id = ?', $a), 'coupon', $this->mall->claim($u, $a))],
            ['GET', '#^/v1/mall/queue$#D', fn ($u) => $this->queue->list($u)],
            ['GET', '#^/v1/mall/staff/orders$#D', fn ($u) => (new Services\MallStaff($this->db, $this->cfg))->orders($u)],
            ['GET', '#^/v1/mall/staff/log$#D', fn ($u) => (new Services\MallStaff($this->db, $this->cfg))->history($u)],
            ['POST', '#^/v1/mall/queue/item/([0-9]{1,18})$#D', fn ($u, $k, $a) => $this->queue->act($u, (int) $a, $body())],
            ['POST', '#^/v1/mall/queue/(s[a-f0-9]{15})$#D', fn ($u, $k, $a) => $this->queue->join($u, $a, $body())],
            ['GET', '#^/v1/mall/queue/(s[a-f0-9]{15})$#D', fn ($u, $k, $a) => $this->queue->mine($u, $a)],
            ['POST', '#^/v1/mall/queue/(s[a-f0-9]{15})/leave$#D', fn ($u, $k, $a) => $this->queue->leave($u, $a)],
            ['GET', '#^/v1/mall/gifts$#D', fn ($u) => (new Services\MallGifts($this->db, $this->cfg))->box($u)],
            ['POST', '#^/v1/mall/gifts$#D', fn ($u) => (new Services\MallGifts($this->db, $this->cfg))->send($u, $body())],
            ['POST', '#^/v1/mall/gifts/receiving$#D', fn ($u) => (new Services\MallGifts($this->db, $this->cfg))->receiving($u, $body())],
            ['POST', '#^/v1/mall/gifts/([a-f0-9]{32})/(accept|decline|cancel)$#D', fn ($u, $k, $a, $b2) => (new Services\MallGifts($this->db, $this->cfg))->act($u, $a, (string) $b2, in_array(trim($req->rawBody), ['', '[]'], true) ? [] : $body())],
            ['POST', '#^/v1/mall/orders$#D', fn ($u) => (fn (array $o) => $did($u, 'shop', $o['shopId'], 'order', $o))($this->mall->order($u, $body()))],
            ['POST', '#^/v1/mall/orders/([a-f0-9]{32})/(accept|ready|picked|noshow|cancel|ship|receive|wait|exchange|return|approve|deny|reship)$#D', fn ($u, $k, $a, $b2) => $this->mall->move($u, $a, (string) $b2, in_array(trim($req->rawBody), ['', '[]'], true) ? [] : $body())],
            ['POST','#^/v1/posts$#D',fn($u)=>(new Services\RichContent($this->db,null,fn(string $id)=>$this->events->title($id),$this->cfg))->create($u,$body())],
            ['GET','#^/v1/posts/([a-f0-9]{32})$#D',fn($u,$k,$id)=>(new Services\RichContent($this->db))->read($id)],
            ['POST','#^/v1/posts/([a-f0-9]{32})/remove$#D',fn($u,$k,$id)=>(new Services\RichContent($this->db))->remove($u,$id)],
            ['GET', '#^/v1/activity$#D', fn ($u) => $this->activity->listing($u)],
            ['POST', '#^/v1/activity$#D', fn ($u) => $this->activity->claim($u, $this->notBoard($body()))],
            ['POST', '#^/v1/board/(start|finish)$#D', fn ($u, $k, $a) => (new Services\BoardPlays($this->db, $this->cfg, $this->activity))->$a($u, $body())],
            ['POST', '#^/v1/activity/talk$#D', fn ($u) => $this->activity->talk($u, $body())],
            ['GET', '#^/v1/activity/events$#D', fn ($u) => $this->activity->events($u)],
            ['POST', '#^/v1/activity/event$#D', fn ($u) => $this->activity->event($u, $body())],
            ['POST', '#^/v1/activity/duel-start$#D', fn ($u) => $this->activity->duelStart($u, $body())],
            ['POST', '#^/v1/activity/duel-finish$#D', fn ($u) => $this->activity->duelFinish($u, $body())],
            ['POST', '#^/v1/activity/mini-start$#D', fn ($u) => $this->miniPlay->start($u, $body())],
            ['POST', '#^/v1/activity/mini-finish$#D', fn ($u) => $this->miniPlay->finish($u, $body())],
            ['POST', '#^/v1/activity/ad-(shown|start|done)$#D', fn ($u, $k, $a) => match ($a) { 'shown' => $this->activity->adShown($u, $body()), 'start' => $this->activity->adStart($u, $body()), default => $this->activity->adDone($u, $body()) }],
            ['GET', '#^/v1/goals/daily$#', fn ($u) => $this->goals->daily($u)],
            ['POST', '#^/v1/goals/daily/claim$#', fn ($u) => $this->goals->claimDaily($u, $body())],
            ['GET', '#^/v1/goals/team$#', fn ($u) => $this->goals->team($u)],
            ['POST', '#^/v1/goals/team/create$#', fn ($u) => $this->goals->create($u, $body())],
            ['POST', '#^/v1/goals/team/join$#', fn ($u) => $this->goals->join($u, $body())],
            ['POST', '#^/v1/goals/team/leave$#', fn ($u) => $this->goals->leave($u, $body())],
            ['POST', '#^/v1/goals/team/claim$#', fn ($u) => $this->goals->claimTeam($u, $body())],
            ['GET', '#^/v1/goals/clips$#', fn ($u) => $this->goals->clips($u)],
            ['POST', '#^/v1/goals/clips$#', fn ($u) => $this->goals->clip($u, $body())],
            ['POST', '#^/v1/goals/clips/remove$#', fn ($u) => $this->goals->clip($u, $body(), true)],
            ['GET', '#^/v1/auction2/rooms$#D', fn ($u) => $this->auction2->rooms($u)],
            ['POST', '#^/v1/auction2/([a-f0-9]{32})/bid$#D', fn ($u, $k, $a) => $this->auction2->bid($u, $a, $body())],
            ['POST', '#^/v1/orders$#', fn ($u) => $this->orders->create($u, $body())],
            ['GET', '#^/v1/orders$#', fn ($u) => ['rows' => [...$this->mall->myOrders($u), ...$this->orders->listing('user', $u)['rows']]]],
            ['POST', '#^/v1/orders/([a-f0-9]{32})/cancel$#D', fn ($u, $k, $a) => $this->mall->has($a) ? $this->mall->move($u, $a, 'cancel') : $this->orders->transition('user', $u, $a, 'cancel', $body())],
            ['POST', '#^/v1/ctx/impressions$#', fn ($u) => $this->contextCards->impressions($u, $body())],
            ['POST', '#^/v1/envelopes$#', fn ($u) => $this->envelopes->create($u, $body())],
            ['GET', '#^/v1/envelopes/([a-f0-9]{32})$#', fn ($u, $k, $a) => $this->envelopes->view($u, $a)],
            ['POST', '#^/v1/envelopes/([a-f0-9]{32})/open$#', fn ($u, $k, $a) => $this->envelopes->open($u, $a, $body())],
            ['GET', '#^/v1/hwatu$#D', fn ($u) => (new Services\Hwatu($this->db))->stats($u)], // 화투 전적과 판 확인: 재미로만, 포인트 없음
            ['POST', '#^/v1/hwatu/(matgo|gostop|koikoi)$#D', fn ($u, $k, $g) => (new Services\Hwatu($this->db))->start($u, $g, $body())],
            ['POST', '#^/v1/hwatu/((?:matgo|gostop|koikoi)/[a-f0-9]{32})/finish$#D', fn ($u, $k, $a) => (new Services\Hwatu($this->db))->finish($u, ...[...explode('/', $a), $body()])],
            ['POST','#^/v1/lounge/clear$#',fn($u,$k)=>$this->rewards->lounge($u,$body(),$k)],
            ['GET','#^/v1/prize/wheel$#',fn($u)=>$this->plans->wheel($u,is_string($req->query['store']??null)?$req->query['store']:'')],
            ['POST','#^/v1/prize/draw$#',fn($u)=>$this->plans->draw($u,$body())],
            ['GET','#^/v1/wallet$#',fn($u)=>$this->plans->wallet($u)],
            ['GET','#^/v1/haggle/state$#',fn($u)=>$this->haggle->state($u)],
            ['POST','#^/v1/haggle/(aim|wide)$#',fn($u,$k,$a)=>$this->haggle->state($u,$a,$body())],
            ['GET', '#^/v1/(?:rewards/)?summary$#', fn ($u) => $this->rewards->summary($u) + $this->bidding->nickname($u)],
            ['POST', '#^/v1/me/nickname$#', fn ($u) => $this->bidding->rename($u,$body()['nickname']??null)],
            ['GET', '#^/v1/bid/rooms$#', fn ($u) => $this->bidding->rooms($u)],
            ['POST', "#^/v1/bid/$id$#", fn ($u,$k,$a) => $this->bidding->bid($u,$a,$body())],
            ['GET', '#^/v1/rewards/ledger$#', fn ($u) => $this->rewards->ledgerList($u)],
            ['GET', '#^/v1/profile/me$#', fn ($u) => $this->social->me($u)],
            ['GET', '#^/v1/profile/user$#', fn ($u) => $this->social->byNick($req->query['nick'] ?? null)],
            ['POST', '#^/v1/profile$#', fn ($u) => $this->social->update($u, $body())],
            ['POST', '#^/v1/profile/decor/([a-z]{1,20})$#', fn ($u, $k, $a) => $this->social->buyDecor($u, $a)],
            ['GET', '#^/v1/emoticons$#D', fn ($u) => (new Services\Emoticons($this->db, new Ledger($this->db, $this->cfg), $this->social))->mine($u)],
            ['POST', '#^/v1/emoticons/([a-z]{1,16}-[a-z]{1,16})/buy$#D', fn ($u, $k, $a) => (new Services\Emoticons($this->db, new Ledger($this->db, $this->cfg), $this->social, $this->cfg))->buy($u, $a, $body())],
            ['GET', '#^/v1/gifts$#', fn ($u) => $this->social->gifts($u)],
            ['POST', '#^/v1/gifts$#', fn ($u) => $this->social->gift($u, $body())],
            ['GET', '#^/v1/rewards/earned$#D', fn ($u) => $this->rewards->earned($u)],
            ['GET', '#^/v1/rewards/stats$#', fn ($u) => $this->rewards->stats($u, (int) ($req->query['days'] ?? 7))],
            ['GET', '#^/v1/rewards/coupon-catalog$#', fn () => $this->rewards->catalog()],
            ['POST', '#^/v1/rewards/attendance/claim$#', fn ($u) => $this->rewards->claimAttendance($u)],
            ['POST', '#^/v1/rewards/timer/start$#', fn ($u) => $this->rewards->startTimer($u)],
            ['POST', '#^/v1/rewards/timer/claim$#', fn ($u) => $this->rewards->claimTimer($u)],
            ['POST', '#^/v1/rewards/reserve$#', fn ($u) => $this->rewards->reserveTomorrow($u)],
            ['POST', '#^/v1/rewards/reserve/claim$#', fn ($u) => $this->rewards->claimReserve($u)],
            ['GET', '#^/v1/rewards/coupons$#', fn ($u) => $this->rewards->coupons($u)],
            ['POST', '#^/v1/link/code$#', fn ($u) => $this->link->code($u)],
            ['POST', '#^/v1/link/unlink$#', fn ($u) => $this->appSend()->unlink($u)],
            ['GET', '#^/v1/points/app$#', fn ($u) => $this->appSend()->mine($u)],
            ['POST', '#^/v1/points/app$#', fn ($u) => $this->appSend()->send($u, $body())],
            ['POST', '#^/v1/points/app/confirm$#', fn ($u) => $this->appSend()->confirm($u, $body())],
            ['POST', '#^/v1/points/app/([a-f0-9]{32})/cancel$#', fn ($u, $k, $a) => $this->appSend()->cancel($u, $a)],
            ['POST', '#^/v1/rewards/exchanges$#', fn ($u, $k) => $this->rewards->exchange($u, $body()['itemId'] ?? null, $k)],
            ['GET', '#^/v1/fun$#', fn ($u) => $this->fun->status($u)],
            ['POST', '#^/v1/fun/(roulette|gift|fortune)$#', fn ($u, $k, $a) => $this->fun->play($u, $a)],
            ['POST', '#^/v1/fun/jackpot$#', fn ($u) => $this->fun->jackpot($u)],
            ['GET', '#^/v1/farm$#', fn ($u) => $this->farm->status($u)],
            ['POST', '#^/v1/farm/plant$#', fn ($u) => $this->farm->plant($u, $body()['crop'] ?? null)],
            ['POST', '#^/v1/farm/daily$#', fn ($u) => $this->farm->daily($u)],
            ['POST', '#^/v1/farm/activity$#', fn ($u) => $this->farm->claimActivity($u)],
            ['POST', '#^/v1/farm/water$#', fn ($u) => $this->farm->water($u, $body()['count'] ?? 1)],
            ['POST', '#^/v1/farm/harvest$#', fn ($u) => $this->farm->harvest($u)],
            ['GET', '#^/v1/raffle$#', fn ($u) => $this->raffle->status($u)],
            ['POST', '#^/v1/raffle/claim$#', fn ($u) => $this->raffle->claim($u)],
            ['GET', '#^/v1/popup$#', fn ($u) => $this->market->popup($u)],
            ['POST', '#^/v1/popup/(\d{1,12})/(view|click)$#', fn ($u, $k, $a, $b2) => $this->market->popupHit($u, (int) $a, (string) $b2)],
            ['GET', "#^/v1/stores/$id/extras$#", fn ($u, $k, $a) => $this->market->storeExtras($u, (string) $a)],
            ['GET', '#^/v1/timesales$#', fn () => $this->market->timesales()],
            ['POST', '#^/v1/prizes/(\d{1,12})/claim$#', fn ($u, $k, $a) => $this->market->claimPrize($u, (int) $a)],
            ['GET', '#^/v1/me/prizes$#', fn ($u) => $this->market->myPrizes($u)],
            ['GET', '#^/v1/favorites$#', fn ($u) => $this->market->favorites($u)],
            ['POST', '#^/v1/favorites$#', fn ($u) => $this->market->favorite($u, $body()['kind'] ?? null, $body()['ref'] ?? null, ($body()['on'] ?? true) === true)],
            ['POST', "#^/v1/reviews/$id$#", fn ($u, $k, $a) => $this->market->writeReview($u, (string) $a, $body())],
            ['POST', '#^/v1/reports$#', fn ($u) => array_key_exists('ref', $body()) ? $this->market->report($u, $body()['kind'] ?? null, $body()['ref'], $body()['reason'] ?? null) : $this->moderation->report($u, $body())],
            ['GET', '#^/v1/season$#', fn () => $this->market->season()],
            ['GET', '#^/v1/level$#', fn ($u) => $this->market->level($u)],
            ['GET', '#^/v1/lotto/draws$#', fn () => $this->lotto->feed()],
            ['GET', '#^/v1/missions$#', fn ($u) => $this->extras->missions($u)],
            ['POST', '#^/v1/missions/claim$#', fn ($u) => $this->extras->claimMissions($u)],
            ['GET', '#^/v1/ranking$#', fn ($u) => $this->extras->ranking($u, (string) ($req->query['period'] ?? 'week'))],
            ['GET', '#^/v1/ranking/board$#D', fn ($u) => (new Services\BoardRank($this->db, $this->cfg))->ranking($u, (string) ($req->query['period'] ?? 'week'))],
            ['GET', '#^/v1/perks/steps$#', fn ($u) => $this->perks->steps($u)],
            ['POST', '#^/v1/perks/steps/([a-z]{2,12})/(\d{1,2})$#', fn ($u, $k, $a, $b2) => $this->perks->claimStep($u, (string) $a, (int) $b2)],
            ['GET', '#^/v1/perks/poll$#', fn ($u) => $this->perks->poll($u)],
            ['POST', '#^/v1/perks/poll/(\d{1,12})$#', fn ($u, $k, $a) => $this->perks->vote($u, (int) $a, $body()['choice'] ?? null)],
            ['GET', '#^/v1/perks/puzzle$#', fn ($u) => $this->perks->puzzle($u)],
            ['POST', '#^/v1/perks/puzzle$#', fn ($u) => $this->perks->takePiece($u)],
            ['POST', '#^/v1/perks/code$#', fn ($u) => $this->perks->redeemCode($u, $body()['code'] ?? null)],
            ['GET', '#^/v1/perks/overview$#', fn ($u) => ($o = $this->perks->overview($u)) + $this->appSend()->card($u, $o['balance'])],
            ['POST', '#^/v1/perks/inquiries$#', fn ($u) => $this->perks->inquire($u, $body())],
            ['GET', '#^/v1/invite$#', fn ($u) => $this->extras->invite($u)],
            ['GET', '#^/v1/welcome$#D', fn ($u) => $this->extras->welcome($u, false)],
            ['POST', '#^/v1/welcome$#D', fn ($u) => $this->extras->welcome($u, true)],
            ['POST', '#^/v1/invite/redeem$#', fn ($u) => $this->extras->redeem($u, $body()['code'] ?? null)],
            ['GET', '#^/v1/stamps$#', fn ($u) => $this->extras->stamps($u) + ['qr' => (int) $this->cfg->get('features.stampQr') === 1] + (($x = $this->shopStamps())->on() ? ['shops' => $x->cards($u)] : [])],
            ['POST', '#^/v1/stamps/shop/(s[a-z0-9]{15})$#D', fn ($u, $k, $a) => $this->shopStamps()->claim($u, (string) $a)],
            ['POST', "#^/v1/stamps/$id$#", fn ($u, $k, $a) => $this->extras->stamp($u, $a, $body()['code'] ?? null)],
            ['POST', '#^/v1/health/claim$#', fn ($u) => $this->extras->claimHealth($u, $body()['done'] ?? null)],
            ['GET', '#^/v1/badges$#', fn ($u) => $this->badges->stats($u)],
            ['GET', '#^/v1/ranks$#D', fn ($u) => (new Services\Ranks($this->db, $this->cfg))->view($u)],
            ['POST', '#^/v1/ranks/claim$#D', fn ($u) => (new Services\Ranks($this->db, $this->cfg, new Ledger($this->db, $this->cfg)))->claim($u)],
            ['POST', '#^/v1/badges/marks$#D', fn ($u) => (new Badges($this->db, $this->cfg, $this->mall->adminsFile))->marks($u, $body())],
            ['POST', '#^/v1/badges/show$#D', fn ($u) => $this->badges->show($u, $body())],
            ['GET', '#^/v1/quiz/bank$#', fn ($u) => $this->quizBank->categories($u)],
            ['POST', '#^/v1/quiz/bank/start$#', fn ($u) => $this->quizBank->start($u, $body()['category'] ?? null)],
            ['POST', "#^/v1/quiz/bank/$id/answer$#", fn ($u, $k, $a) => $this->quizBank->answer($u, $a, $body())],
            ['POST', "#^/v1/quiz/bank/$id/report$#", fn ($u, $k, $a) => $this->quizBank->report($u, $a, $body())],
            ['GET', '#^/v1/live$#', fn ($u) => $this->live->overview($u)],
            ['GET', '#^/v1/live/results$#', fn ($u) => $this->live->results($u)],
            ['POST', '#^/v1/live/(\d{12})/register$#', fn ($u, $k, $a) => $this->live->register($u, $a)],
            ['POST', '#^/v1/live/(\d{12})/buy$#', fn ($u, $k, $a) => $this->live->buy($u, $a)],
            ['GET', '#^/v1/auctions$#', fn () => $this->game->auctions()],
            ['GET', "#^/v1/auctions/$id$#", fn ($u, $k, $a) => $this->game->auction($a)],
            ['GET', '#^/v1/game/config$#', fn () => $this->game->config()],
            ['GET', '#^/v1/rounds/active$#', fn ($u) => $this->game->active($u)],
            ['POST', '#^/v1/rounds$#', fn ($u) => $this->game->create($u, $body()['auctionId'] ?? null, $body()['bidPrice'] ?? null)],
            ['GET', "#^/v1/rounds/$id$#", fn ($u, $k, $a) => $this->game->get($u, $a)],
            ['POST', "#^/v1/rounds/$id/discount$#", fn ($u, $k, $a) => $this->game->discount($u, $a, $k)],
            ['POST', "#^/v1/rounds/$id/boost$#", fn ($u, $k, $a) => $this->game->boost($u, $a, $body()['item'] ?? null, $k, $body()['expectedPoints'] ?? null)],
            ['GET', '#^/v1/videos/feed$#', fn ($u) => $this->videos->feed($u)],
            ['GET', '#^/v1/videos/sns$#D', fn ($u) => $this->videos->linkAds($u)],
            ['POST', '#^/v1/videos/sns/(start|done)$#D', fn ($u, $k, $a) => $this->videos->linkAd($u, $body()['id'] ?? null, $a === 'done')],
            ['POST', '#^/v1/videos/sessions$#', fn ($u) => $this->videos->start($u, $body()['videoId'] ?? null)],
            ['POST', "#^/v1/videos/sessions/$id/heartbeat$#", fn ($u, $k, $a) => $this->videos->heartbeat($u, $a, $body())],
            ['GET', '#^/v1/stores$#', fn () => $this->mini->stores()],
            ['GET', '#^/v1/minigames/status$#', fn ($u) => $this->mini->status($u)],
            ['POST', '#^/v1/minigames/memory$#', fn ($u) => $this->mini->memoryStart($u, $body()['storeId'] ?? null, $body()['pairs'] ?? null)],
            ['POST', "#^/v1/minigames/memory/$id/flip$#", fn ($u, $k, $a) => $this->mini->memoryFlip($u, $a, $body()['index'] ?? null)],
            ['POST', '#^/v1/minigames/quiz$#', fn ($u) => $this->mini->quizStart($u, is_string($body()['kind'] ?? null) ? $body()['kind'] : 'quiz')],
            ['POST', "#^/v1/minigames/quiz/$id/answer$#", fn ($u, $k, $a) => $this->mini->quizAnswer($u, $a, $body()['q'] ?? null, $body()['choice'] ?? null)],
            ['POST', '#^/v1/minigames/shoot$#', fn ($u) => $this->mini->shootStart($u, $body()['storeId'] ?? null, $body()['mode'] ?? 'rain')],
            ['POST', "#^/v1/minigames/shoot/$id/finish$#", fn ($u, $k, $a) => $this->mini->shootFinish($u, $a, $body()['hits'] ?? null)],
            ['POST', "#^/v1/videos/sessions/$id/end$#", fn ($u, $k, $a) => $this->videos->end($u, $a, $body()['positionMs'] ?? 0)],
        ];
        foreach ($routes as [$method, $re, $fn]) {
            if ($method === $m && preg_match($re, $p, $mm) === 1) {
                $arg = $mm[1] ?? null; $arg2 = $mm[2] ?? null;
                return [$method . ' ' . $re, fn (string $u, string $k) => $fn($u, $k, $arg, $arg2)];
            }
        }
        return null;
    }

    /** 신규 포인트 이동과 멱등 응답을 함께 확정한다. 실패는 모두 롤백한다. */
    private function atomicIdempotent(string $uid, Request $req, string $route, callable $fn): array
    {
        $key = $req->header('idempotency-key') ?? '';
        if (!preg_match('/^[A-Za-z0-9-]{8,64}$/D', $key)) throw ApiError::badRequest('IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요해요');
        $hash = hash('sha256', $req->method . ' ' . $req->path . "\n" . $req->rawBody);
        $created = false;
        $posting = $req->method === 'POST' && rtrim($req->path, '/') === '/v1/posts';
        if ($posting) Services\RichContent::lock($this->db); // 글 한도는 거래가 확정된 뒤에 잠금을 푼다
        try {
        $response = $this->db->tx(function () use ($uid, $key, $hash, $route, $fn, $req, &$created) {
            (new Ledger($this->db, $this->cfg))->lockWallet($uid);
            // 잠금을 기다리는 동안 합쳐진 옛 계정의 요청은 새 목표 기록을 남기지 못한다.
            if (str_starts_with($req->path, '/v1/goals/') || rtrim($req->path, '/') === '/v1/activity') $this->auth->userId($req);
            $row = $this->db->one('SELECT request_hash, status_code, response_json FROM kg_idempotency WHERE user_id = ? AND idem_key = ?', [$uid, $key]);
            $isPost = $req->method === 'POST' && rtrim($req->path, '/') === '/v1/posts'; // 글은 번호만 남기고, 같은 요청이 다시 오면 지금 글을 읽어 돌려준다(지운 글은 404)
            if ($row) {
                if (!hash_equals($row['request_hash'], $hash)) throw ApiError::conflict('IDEMPOTENCY_CONFLICT', '같은 요청 키로 다른 요청을 보냈어요');
                if ($isPost) return [200, (new Services\RichContent($this->db))->read((string) (json_decode($row['response_json'], true)['id'] ?? ''))];
                return [(int) $row['status_code'], json_decode($row['response_json'], true)];
            }
            $result = $fn();
            // A duplicate issue must not recover a bearer code from storage.
            $ticket=preg_match('#^/v1/shop-orders/[0-9]+/code/?$#D',$req->path);
            if (preg_match('#^/v1/pay/orders/[a-f0-9]{32}/confirm$#D', $req->path) && ($result['state'] ?? '') === 'checking') return [200, $result]; // 확인 중 답은 남기지 않는다(같은 키로 다시 오면 다시 본다)
            $stored=$ticket?['code'=>'REISSUE_REQUIRED','message'=>'새 요청으로 다시 발급하세요.']:($isPost?['id'=>$result['id']]:$result);
            if ($isPost) $this->db->run("DELETE FROM kg_idempotency WHERE user_id = ? AND route LIKE 'POST #^/v1/posts$%' AND created_at < NOW(3) - INTERVAL 3 DAY", [$uid]); // 며칠 지난 글 기록은 지운다
            $created = true;
            $this->db->run('INSERT INTO kg_idempotency (user_id, idem_key, route, request_hash, status_code, response_json) VALUES (?, ?, ?, ?, ?, ?)',
                [$uid, $key, substr($route, 0, 100), $hash, $ticket?409:200, json_encode($stored, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
            return [200, $result];
        });
        } finally { if ($posting) Services\RichContent::unlock($this->db); }
        if ($created && !$this->db->pdo->inTransaction() && $this->admin->talk?->on()) {
            $path = rtrim($req->path, '/');
            if ($path === '/v1/mall/orders') {
                $this->notifyMallOwner($response[1]['id'], 'new');
            } elseif (preg_match('#^/v1/mall/gifts/[a-f0-9]{32}/accept$#D', $path)) {
                $this->notifyMallOwner((string) ($response[1]['orderId'] ?? ''), 'new');
            } elseif (preg_match('#^/v1/(?:mall/)?orders/([a-f0-9]{32})/(cancel|return)$#D',$path,$match)) {
                $this->notifyMallOwner($match[1],$match[2]);
            }
        }
        return $response;
    }

    private function notifyMallOwner(string $id, string $kind): void
    {
        try {
            $owner = $this->db->one('SELECT a.matrix_user_id AS mx FROM kg_mall_orders o
                JOIN kg_mall_shops s ON s.id=o.shop_id JOIN kg_matrix_accounts a ON a.user_id=s.owner_id
                WHERE o.id=?', [$id]);
            if ($owner) $this->admin->talk->orderAlert($owner['mx'], $kind);
        } catch (\Throwable) {
            error_log('order-alert unavailable');
        }
    }

    /** 같은 키·같은 요청 → 저장된 응답. 같은 키·다른 요청 → 409. 동시 같은 키는 PK 충돌로 한쪽만 기록. */
    private function idempotent(string $uid, Request $req, string $route, callable $fn): array
    {
        $key = $req->header('idempotency-key') ?? '';
        if (preg_match('/^[A-Za-z0-9-]{8,64}$/', $key) !== 1) throw ApiError::badRequest('IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요해요');
        $hash = hash('sha256', $req->method . ' ' . $req->path . "\n" . $req->rawBody);
        $saved = fn () => $this->db->one('SELECT request_hash, status_code, response_json FROM kg_idempotency WHERE user_id = ? AND idem_key = ?', [$uid, $key]);
        $replay = function (array $row) use ($hash): array {
            if (!hash_equals($row['request_hash'], $hash)) throw ApiError::conflict('IDEMPOTENCY_CONFLICT', '같은 요청 키로 다른 요청을 보냈어요');
            return [(int) $row['status_code'], json_decode($row['response_json'], true)];
        };
        if ($row = $saved()) return $replay($row);

        try {
            $status = 200;
            $result = $fn($key);
        } catch (ApiError $e) {
            if ($e->status === 429 || $e->status >= 500) throw $e; // 재시도 가능한 오류는 저장하지 않음
            $status = $e->status;
            $result = ['code' => $e->codeName, 'message' => $e->getMessage()];
        }
        try {
            $this->db->run('INSERT INTO kg_idempotency (user_id, idem_key, route, request_hash, status_code, response_json) VALUES (?, ?, ?, ?, ?, ?)',
                [$uid, $key, substr($route, 0, 100), $hash, $status, json_encode($result, JSON_UNESCAPED_UNICODE)]);
        } catch (\PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1062 && ($row = $saved())) return $replay($row); // 동시 같은 키: 먼저 저장된 응답
            throw $e;
        }
        return [$status, $result];
    }

    /** 게스트 계정 발급. IP당 분당 5개로 제한 (IP는 해시로만 저장). */
    private function guest(Request $req): array
    {
        if (!$this->auth instanceof \Kkb\Auth\GuestCookieAuth) throw ApiError::notFound('없는 경로예요');
        $ipKey = 'ip:' . substr(hash('sha256', \Kkb\Http\ClientIp::get($req)), 0, 33);
        $this->rateLimit($ipKey, 5);
        [$uid, $cookie] = $this->auth->issue($req);
        return [200, ['userId' => $uid], ['Set-Cookie' => $cookie]];
    }

    /** 채팅 계정으로 로그인. IP당 분당 10회 */
    private function matrixLogin(Request $req): array
    {
        if ($this->matrix === null) throw ApiError::notFound('없는 경로예요');
        $this->rateLimit('mx:' . substr(hash('sha256', \Kkb\Http\ClientIp::get($req)), 0, 33), 10);
        return $this->matrix->login($req);
    }

    private function rateLimit(string $uid, ?int $limit = null): void
    {
        $window = gmdate('Y-m-d H:i:00');
        // 분당 한도는 거래 안의 같은 연결로 센다: 이 줄 잠금이 같은 요청을 줄 세운다(멱등 키 시험)
        $this->db->run('INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE hits = hits + 1', [$uid, $window]);
        $hits = (int) $this->db->one('SELECT hits FROM kg_rate_limits WHERE user_id = ? AND window_start = ?', [$uid, $window])['hits'];
        if ($hits > ($limit ?? (int) $this->cfg->get('rateLimitPerMinute'))) throw new ApiError(429, 'RATE_LIMITED', '요청이 너무 많아요. 잠시 후 다시 시도하세요', 60_000);
    }
}
