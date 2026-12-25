<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Http\Request;
use Kkb\Ledger;

/**
 * 관리자 API (/v1/admin/*). 관리자 화면 /reward-admin/ 이 쓴다.
 * - 로그인: 아이디 + 비밀번호(해시 비교) + OTP 6자리(TOTP, 30초). 설정이 없으면 관리자 기능 전체가 꺼진다(503).
 * - 15분 안에 5번 틀리면 그 IP는 15분 잠김. 허용 IP 목록(KG_ADMIN_IPS)을 두면 그 밖은 404.
 * - 세션: 서명 쿠키 kg_admin (HttpOnly, SameSite=Strict, 2시간). 변경 요청은 X-KG-Admin: 1 헤더 필수(CSRF 방지).
 * - 모든 변경과 로그인 시도는 kg_admin_audit 에 남긴다 (IP는 해시로).
 */
final class Admin
{
    public const OWNER = '00000000-0000-4000-8000-0000000000ad'; // 관리자가 등록한 매장의 주인 값
    public string $user = '';
    public string $passHash = '';
    public string $totpSecret = '';
    public string $secret = '';
    /** @var list<string> */
    public array $ips = [];
    public bool $secureCookie = true;
    private const TTL = 7200;

    /** 관리자가 바꿀 수 있는 정책 값과 범위 */
    private const POLICY = [
        'activity.points'=>[0,1000], 'talk.msgPoints'=>[0,100], 'events.like'=>[0,1000], 'events.chonAsk'=>[0,1000], 'events.visit'=>[0,1000], 'events.comment'=>[0,1000], 'events.share'=>[0,1000], 'events.browse'=>[0,1000], 'events.media'=>[0,1000], 'events.post'=>[0,1000], 'events.chon'=>[0,1000], 'events.friend'=>[0,1000], 'events.blog'=>[0,1000], 'events.profile'=>[0,1000], 'events.invite'=>[0,1000], 'events.gotLike'=>[0,1000], 'events.gotComment'=>[0,1000], 'events.gotShare'=>[0,1000], 'events.likes10'=>[0,1000], 'events.likes50'=>[0,1000], 'events.likes100'=>[0,1000], 'events.play'=>[0,1000], 'events.sing'=>[0,1000], 'events.walk'=>[0,1000], 'events.sleep'=>[0,1000], 'events.call'=>[0,1000], 'events.photo'=>[0,1000], 'events.greet'=>[0,1000], 'events.plan'=>[0,1000], 'events.join'=>[0,1000], 'events.test'=>[0,1000], 'events.air'=>[0,1000], 'events.hot'=>[0,10], 'ctxAd.showPoints'=>[0,1000], 'ctxAd.viewPoints'=>[0,10000], 'ctxAd.viewSeconds'=>[3,60], 'daily.caps.activity'=>[0,1000000], 'haggle.bots'=>[0,50], 'plan.price'=>[1,10000000],
        'daily.total' => [1000, 100000], 'attendanceWeekBonus' => [0, 100000], 'timer.reward' => [0, 5000],
        'video.points' => [0, 5000], 'video.adPoints' => [0, 5000], 'video.dailyLimit' => [0, 100],
        'live.joinPoints' => [0, 5000], 'live.winPoints' => [0, 10000], 'live.aiMin' => [0, 5000], 'live.aiMax' => [1, 5000], 'live.floorPermille' => [100, 900],
        'quizBank.pointsPerCorrect' => [0, 1000], 'quizBank.dailyRuns' => [0, 100], 'quizBank.autoHideReports' => [2, 100], 'fun.fortune' => [0, 5000],
        'game.winReward' => [0, 10000], 'reserveReward' => [0, 5000],
        'v10.popupPrice' => [1000, 1000000], 'v10.popupWeekMax' => [1, 100],
    ] + self::FEATURES;
    /** 기능 켜기(1)·끄기(0) */
    public const FEATURES = [
        'features.pointmini'=>[0,1], 'features.surveyplus'=>[0,1], 'features.cardduel'=>[0,1], 'features.boardplay'=>[0,1], 'features.boardrank'=>[0,1], 'features.shopstamps'=>[0,1], 'features.goodsshop'=>[0,1], 'features.giftshop'=>[0,1], 'features.emoticon'=>[0,1], 'features.referralcash'=>[0,1], 'features.adtarget'=>[0,1], 'features.shoptalk'=>[0,1], 'features.stats'=>[0,1], 'features.regulars'=>[0,1], 'features.adcpc'=>[0,1], 'features.chatads'=>[0,1], 'features.lineads'=>[0,1], 'features.referral2'=>[0,1], 'features.tableorder'=>[0,1], 'features.partnercoupon'=>[0,1], 'features.mallqueue'=>[0,1], 'features.mallstaff'=>[0,1], 'features.bulkprice'=>[0,1], 'features.adslots'=>[0,1], 'features.shoplayout'=>[0,1], 'features.placestock'=>[0,1], 'features.malljobs'=>[0,1], 'features.adagency'=>[0,1], 'features.actevents'=>[0,1], 'eventDaily.like'=>[0,100], 'eventDaily.chonAsk'=>[0,100], 'eventDaily.visit'=>[0,100], 'eventDaily.comment'=>[0,100], 'eventDaily.share'=>[0,100], 'eventDaily.browse'=>[0,100], 'eventDaily.media'=>[0,100], 'eventDaily.post'=>[0,100], 'eventDaily.chon'=>[0,100], 'eventDaily.friend'=>[0,100], 'eventDaily.blog'=>[0,100], 'eventDaily.profile'=>[0,100], 'eventDaily.invite'=>[0,100], 'eventDaily.gotLike'=>[0,100], 'eventDaily.gotComment'=>[0,100], 'eventDaily.gotShare'=>[0,100], 'eventDaily.likes10'=>[0,100], 'eventDaily.likes50'=>[0,100], 'eventDaily.likes100'=>[0,100], 'eventDaily.play'=>[0,100], 'eventDaily.sing'=>[0,100], 'eventDaily.walk'=>[0,100], 'eventDaily.sleep'=>[0,100], 'features.talkpoints'=>[0,1], 'features.adpoints'=>[0,1], 'features.todaygames'=>[0,1], 'features.shopdeals'=>[0,1], 'features.slots'=>[0,1], 'features.shopqr'=>[0,1],
        'features.shopdashboard'=>[0,1], 'features.shopreviews'=>[0,1], 'features.welcome'=>[0,1], 'features.talkinvite'=>[0,1],
        'features.mehome'=>[0,1], 'features.designadmin'=>[0,1], 'features.shopdocs'=>[0,1],
        'features.shoporders' => [0, 1], 'features.activity' => [0, 1], 'features.stampQr' => [0, 1], 'features.auction2' => [0, 1], 'features.goals' => [0, 1], 'features.mall' => [0, 1], 'features.shopmall' => [0, 1], 'features.assistant' => [0, 1], 'features.translate' => [0, 1], 'features.aiSummary' => [0, 1], 'features.envelope' => [0, 1], 'features.bid' => [0, 1], 'features.auction' => [0, 1], 'features.live' => [0, 1], 'features.mini' => [0, 1], 'features.quiz' => [0, 1], 'features.video' => [0, 1], 'features.fun' => [0, 1], 'features.attendance' => [0, 1], 'features.timer' => [0, 1], 'features.exchange' => [0, 1], 'features.arcade' => [0, 1], 'features.badges' => [0, 1], 'features.news' => [0, 1], 'features.events' => [0, 1], 'features.missions' => [0, 1], 'features.ranking' => [0, 1], 'features.invite' => [0, 1], 'features.stamps' => [0, 1], 'features.health' => [0, 1], 'features.inbox' => [0, 1],
        'features.popupAds' => [0, 1], 'features.prizes' => [0, 1], 'features.favorites' => [0, 1], 'features.reviews' => [0, 1], 'features.timesale' => [0, 1], 'features.season' => [0, 1], 'features.levels' => [0, 1], 'features.map' => [0, 1], 'features.perks' => [0, 1], 'features.codes' => [0, 1], 'features.poll' => [0, 1], 'features.cashback' => [0, 1], 'features.rankBonus' => [0, 1]];
    private const CAPS = ['activity','goals','lounge','farm','mission','invite','stamp','health', 'timer', 'video', 'mini', 'quiz', 'auction', 'gift', 'roulette', 'fortune', 'jackpot', 'perk', 'code', 'cashback', 'etc'];

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger, private readonly Stores $stores, private readonly string $quizMeta) {}

    private function enabled(): bool { return $this->user !== '' && $this->passHash !== '' && strlen($this->totpSecret) >= 16 && strlen($this->secret) >= 32; }
    private static function ip(): string { return (string) ($_SERVER['REMOTE_ADDR'] ?? ''); }
    private function ipHash(): string { return substr(hash('sha256', $this->secret . '|' . self::ip()), 0, 16); }

    private function audit(string $action, bool $ok = true, ?array $detail = null): void
    {
        $this->db->run('INSERT INTO kg_admin_audit (ip_hash, action, ok, detail) VALUES (?, ?, ?, ?)',
            [$this->ipHash(), $action, $ok ? 1 : 0, $detail === null ? null : json_encode($detail, JSON_UNESCAPED_UNICODE)]);
    }

    /** /v1/admin/* 요청 처리. @return array{0:int,1:mixed,2?:array<string,string>} */
    public function handle(Request $req): array
    {
        if (!$this->enabled()) throw new ApiError(503, 'ADMIN_DISABLED', '관리자 설정이 아직 없어요 (config.php)');
        if ($this->ips && !in_array(self::ip(), $this->ips, true)) throw ApiError::notFound('없는 경로예요');
        $p = rtrim($req->path, '/');
        $m = $req->method;
        if ($m === 'POST' && $req->header('x-kg-admin') !== '1') throw new ApiError(403, 'FORBIDDEN', '허용되지 않은 요청이에요');
        if ($m === 'POST' && $p === '/v1/admin/login') return $this->login($req);
        if (!$this->session($req)) throw new ApiError(401, 'ADMIN_LOGIN', '다시 로그인해 주세요');
        if ($m === 'POST' && $p === '/v1/admin/logout') { $this->audit('logout'); return [200, ['ok' => true], ['Set-Cookie' => $this->cookie('', 0)]]; }
        $b = fn () => $req->json();
        $q = $req->query;
        if (preg_match('#^/v1/admin/video-uploads(?:/([a-f0-9]{32})(/finish)?)?$#D',$p,$match)) {
            $id=$match[1]??'';
            $op=match(true) {
                $m==='POST' && $id==='' => 'start',
                $m==='POST' && isset($match[2]) => 'finish',
                $m==='POST' => 'append',
                $m==='GET' && $id!=='' && !isset($match[2]) => 'status',
                default => throw ApiError::notFound()
            };
            $out=(new VideoUpload($this->vd()->dir))->handle($id,$op,$b());
            if ($op==='finish') $this->audit('video.upload',true,$out);
            return [200,$out];
        }
        if (in_array($p, ['/v1/admin/today-points', '/v1/admin/today-points/fix'], true)) {
            $today = new TodayPoints($this->db, $this->cfg);
            if ($q) throw ApiError::badRequest('INVALID_REQUEST', '날짜 조회는 지원하지 않아요.');
            if ($m === 'GET' && $p === '/v1/admin/today-points') return [200, $today->admin(), ['Cache-Control'=>'no-store']];
            if ($m === 'POST') {
                if (!$req->header('idempotency-key')) throw ApiError::badRequest('IDEMPOTENCY_KEY_REQUIRED', '요청 번호가 필요해요.');
                return [200, $this->moderationWrite($req, $p === '/v1/admin/today-points' ? 'todaypoints.save' : 'todaypoints.fix',
                    fn () => $p === '/v1/admin/today-points' ? $today->save($b()) : $today->fix($b())), ['Cache-Control'=>'no-store']];
            }
            throw ApiError::notFound();
        }
        if ($p === '/v1/admin/karaoke') { // 회원이 신청한 노래방 곡
            $sing = new Karaoke($this->db);
            if ($m === 'GET') return [200, $sing->admin()];
            if ($m === 'POST') return [200, $this->moderationWrite($req, 'karaoke.song', fn () => $sing->decide($b()))];
        }
        if ($p === '/v1/admin/activity-policy') {
            if ($m === 'GET') {
                $policy = Config::load($this->db);
                return [200, ['points'=>$policy->get('activity.points'), 'dayCap'=>$policy->get('daily.caps.activity'), 'msgPoints'=>$policy->get('talk.msgPoints'),
                    'adShow'=>$policy->get('ctxAd.showPoints'), 'adView'=>$policy->get('ctxAd.viewPoints'), 'adSeconds'=>$policy->get('ctxAd.viewSeconds'), 'events'=>$policy->get('events')]];
            }
            if ($m === 'POST') {
                $body = $b();
                ContextCards::only($body, ['points','dayCap','msgPoints','adShow','adView','adSeconds','events']);
                $ev = is_array($body['events'] ?? null) ? $body['events'] : [];
                foreach (array_keys($ev) as $k) if (!is_string($k) || !array_key_exists($k, Config::DEFAULTS['events'])) throw ApiError::badRequest('INVALID_REQUEST', '없는 활동이에요');
                // 기존 정책 저장에서 범위 검사, 설정 잠금, 감사 기록을 함께 처리한다.
                $this->savePolicy(['values'=>['activity.points'=>$body['points'] ?? null,
                    'daily.caps.activity'=>$body['dayCap'] ?? null] + array_filter(['talk.msgPoints'=>$body['msgPoints'] ?? null, 'ctxAd.showPoints'=>$body['adShow'] ?? null,
                    'ctxAd.viewPoints'=>$body['adView'] ?? null, 'ctxAd.viewSeconds'=>$body['adSeconds'] ?? null] + array_combine(array_map(fn ($k) => "events.$k", array_keys($ev)), array_values($ev)), fn ($v) => $v !== null)]);
                return [200, $body];
            }
        }
        if(in_array($p,['/v1/admin/reward-policy','/v1/admin/home','/v1/admin/coupon-issues'],true)){
            if(!$this->cfg->get('features.designadmin')) throw ApiError::notFound();
            $reports=new DesignAdmin($this->db);
            if($m==='GET') return [200,match($p){
                '/v1/admin/home'=>$reports->home(),
                '/v1/admin/coupon-issues'=>$reports->issues(),
                default=>$reports->policy()
            }];
            if($m==='POST' && $p==='/v1/admin/reward-policy')
                return [200,$this->moderationWrite($req,'reward.policy',fn()=>$reports->policy($b()))];
            throw ApiError::notFound();
        }
        if ($m === 'GET' && $p === '/v1/admin/reward-blocks') {
            return [200, $this->vd()->blocks()];
        }
        if ($m === 'POST' && $p === '/v1/admin/shop-orders/gift-visibility') {
            if ((int)$this->cfg->get('features.shoporders') !== 1) throw ApiError::notFound();
            if (!$req->header('idempotency-key')) throw ApiError::badRequest('IDEMPOTENCY_KEY_REQUIRED','요청 번호가 필요해요.');
            return [200, $this->moderationWrite($req, 'gift.visibility', fn()=>(new ShopOrders($this->db))->visibility($b()))];
        }
        if ($m === 'GET' && $p === '/v1/admin/all-orders') {
            $result = AdminOrderList::page($this->db, $q);
            $this->audit('orders.list');
            return [200, $result];
        }
        if ($m === 'GET' && preg_match('#^/v1/admin/shop-orders(?:/(summary|[1-9][0-9]{0,18}))?$#D', $p, $parts)) {
            if ((int)$this->cfg->get('features.shoporders') !== 1) throw ApiError::notFound('없는 경로예요');
            $orders = new ShopOrders($this->db);
            $target = $parts[1] ?? '';
            if ($target === '') return [200, $orders->listing(null, $q)];
            if ($target === 'summary') return [200, $orders->summary(null, $q)];
            $detail = $orders->detail(null, $target);
            $this->audit('shop-order.view', true, ['order'=>$target]);
            return [200, $detail];
        }
        $r = match (true) {
            $m === 'GET' && $p === '/v1/admin/orders' => (new Orders($this->db, $this->cfg))->listing('admin', '', $q['status'] ?? ''),
            $m === 'POST' && preg_match('#^/v1/admin/orders/([a-f0-9]{32})/(accept|ready|picked|cancel|noshow)$#D', $p, $mm) === 1 =>
                $this->orderWrite($req, $mm[1], $mm[2]),
            $m === 'GET' && $p === '/v1/admin/talk' => $this->talkRelay()->call('status'),
            $m === 'POST' && preg_match('#^/v1/admin/talk/(redact|block-room|sanction)$#D', $p, $mm) === 1 =>
                $this->logged('talk.' . $mm[1], $this->talkRelay()->call($mm[1], $b()) + $b()),
            $m === 'GET' && $p === '/v1/admin/me' => ['user' => $this->user],
            $m === 'GET' && $p === '/v1/admin/dashboard' => $this->dashboard(),
            $m === 'GET' && $p === '/v1/admin/users' => $this->users((string) ($q['q'] ?? '')),
            $m === 'GET' && $p === '/v1/admin/reports' => (new ReportSanctions($this->db))->reports($q['status'] ?? 'open'),
            $m === 'GET' && $p === '/v1/admin/sanctions' => (new ReportSanctions($this->db))->sanctions($q['active'] ?? '1'),
            $m === 'POST' && preg_match('#^/v1/admin/reports/([1-9][0-9]{0,17})/(hide|action|dismiss)$#D', $p, $mm) === 1 =>
                $this->moderationWrite($req, 'report.' . $mm[2], fn () => (new ReportSanctions($this->db))->decide((int) $mm[1], $mm[2], $b())),
            $m === 'POST' && preg_match('#^/v1/admin/users/([^/]{1,765})/sanction$#D', $p, $mm) === 1 =>
                $this->moderationWrite($req, 'sanction.create', fn () => (new ReportSanctions($this->db))->sanction(rawurldecode($mm[1]), $b())),
            $m === 'POST' && preg_match('#^/v1/admin/sanctions/([1-9][0-9]{0,17})/lift$#D', $p, $mm) === 1 =>
                $this->moderationWrite($req, 'sanction.lift', fn () => (new ReportSanctions($this->db))->lift((int) $mm[1], $b())),
            $m === 'POST' && $p === '/v1/admin/points' => $this->points($b()),
            // 까까바로 보낸 포인트: 목록, 기한에서 하루 지난 것 돌려주기(이유·감사 기록·멱등을 한 거래로)
            $m === 'GET' && $p === '/v1/admin/app-sends' => (new AppSend($this->db, $this->cfg, $this->ledger))->admin($q),
            $m === 'POST' && preg_match('#^/v1/admin/app-sends/([a-f0-9]{32})/return$#D', $p, $mm) === 1 =>
                $this->moderationWrite($req, 'appsend.return', fn () => (new AppSend($this->db, $this->cfg, $this->ledger))->adminReturn($mm[1], $b())),
            $m === 'GET' && $p === '/v1/admin/policy' => $this->policy(),
            $m === 'POST' && $p === '/v1/admin/policy' => $this->savePolicy($b()),
            $m === 'GET' && $p === '/v1/admin/auctions' => $this->am()->adminList(),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/auctions/([\w-]{1,36})/meta$#', $p, $mm) => $this->logged('auction.meta', $this->am()->save($mm[1], $b())),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/auctions/([\w-]{1,36})/photos$#', $p, $mm) => $this->logged('auction.photo', ['id' => $mm[1]] + array_intersect_key($this->am()->addPhoto($mm[1], $b()['image'] ?? null), ['photos' => 1])),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/auctions/([\w-]{1,36})/photos/delete$#', $p, $mm) => $this->logged('auction.photo.delete', $this->am()->deletePhoto($mm[1], $b()['index'] ?? null)),
            $m === 'GET' && $p === '/v1/admin/plans' => (new Plans($this->db,$this->cfg))->pending(),
            $m === 'POST' && preg_match('#^/v1/admin/plans/(\d+)/(approve|reject)$#',$p,$mm) === 1 =>
                $this->logged('plan.'.$mm[2],(new Plans($this->db,$this->cfg))->decide((int)$mm[1],$mm[2]==='approve')),
            $m === 'POST' && preg_match('#^/v1/admin/stores/([\w-]{1,40})/items/([\w-]{1,60})/(photos|meta)$#',$p,$mm) === 1 =>
                $this->logged('store.'.$mm[3],$this->stores->updateItem(self::OWNER,$mm[1],$mm[2],$mm[3],$b())),
            $m === 'GET' && $p === '/v1/admin/stores' => $this->storeList(),
            $m === 'POST' && $p === '/v1/admin/stores' => $this->logged('store.create', $this->stores->create(self::OWNER, $b()['name'] ?? null, $b()['type'] ?? null, $b()['intro'] ?? null, true)),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/stores/([\w-]{1,40})/items$#', $p, $mm) => $this->logged('store.item', $this->stores->addItem(self::OWNER, $mm[1], $b()['name'] ?? null, $b()['price'] ?? null, $b()['image'] ?? null, $b()['detail'] ?? '')),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/stores/([\w-]{1,40})/items/([\w-]{1,60})/delete$#', $p, $mm) => $this->logged('store.item.delete', $this->stores->removeItem(self::OWNER, $mm[1], $mm[2])),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/stores/([\w-]{1,40})/status$#', $p, $mm) => $this->storeStatus($mm[1], $b()['status'] ?? null),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/stores/([\w-]{1,40})/info$#', $p, $mm) => $this->storeInfo($mm[1], $b()),
            $m === 'GET' && $p === '/v1/admin/survey-spots' => (new Surveys($this->db))->spots(),
            $m === 'POST' && $p === '/v1/admin/survey-spots' => $this->logged('survey.spot', (new Surveys($this->db))->setSpot($b())),
            $m === 'POST' && $p === '/v1/admin/survey-spots/remove' => $this->logged('survey.spot.remove', (new Surveys($this->db))->removeSpot($b())),
            $m === 'GET' && $p === '/v1/admin/ads' => $this->adList(),
            $m === 'POST' && $p === '/v1/admin/ads' => $this->saveAd($b()),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/ads/([\w-]{1,40})/delete$#', $p, $mm) => $this->deleteAd($mm[1]),
            $m === 'GET' && $p === '/v1/admin/videos' => $this->vd()->adminList(),
            $m === 'POST' && $p === '/v1/admin/videos' => $this->logged('video.save', $this->vd()->adminSave($b(), self::adDateUtc($b()['endsAt'] ?? null))),
            $m === 'POST' && preg_match('#^/v1/admin/videos/([\w-]{1,36})/toggle$#D', $p, $mm) === 1 => $this->logged('video.toggle', $this->vd()->adminToggle($mm[1], $b()['on'] ?? null)),
            $m === 'GET' && $p === '/v1/admin/quiz' => $this->quizList((string) ($q['category'] ?? ''), (string) ($q['q'] ?? '')),
            $m === 'POST' && $p === '/v1/admin/quiz' => $this->saveQuiz($b()),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/quiz/(\d{1,9})/toggle$#', $p, $mm) => $this->toggleQuiz((int) $mm[1]),
            $m === 'GET' && $p === '/v1/admin/quiz/reports' => $this->quizReports(),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/quiz/(\d{1,9})/reports/clear$#', $p, $mm) => $this->clearReports((int) $mm[1]),
            $m === 'POST' && $p === '/v1/admin/quiz/import' => $this->importQuiz($b()['csv'] ?? null),
            $m === 'GET' && $p === '/v1/admin/live' => ['rounds' => $this->db->all('SELECT r.id, r.item_id, r.winner_kind, r.win_price, r.won_at, (SELECT COUNT(*) FROM kg_live_entries e WHERE e.round_id = r.id) AS entries FROM kg_live_rounds r ORDER BY r.id DESC LIMIT 48')],
            $m === 'GET' && $p === '/v1/admin/coupons' => $this->coupons(),
            $m === 'GET' && $p === '/v1/admin/adpoints' => $this->ap()->adminList(),
            $m === 'POST' && $p === '/v1/admin/adpoints/orders' => $this->logged('adpoints.order', $this->ap()->order($b())),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/adpoints/orders/(\d{1,12})/confirm$#', $p, $mm) => $this->logged('adpoints.confirm', $this->ap()->confirm((int) $mm[1])),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/adpoints/orders/(\d{1,12})/cancel$#', $p, $mm) => $this->logged('adpoints.cancel', ['id' => (int) $mm[1]] + $this->ap()->cancel((int) $mm[1])),
            $m === 'POST' && $p === '/v1/admin/adpoints/spend' => $this->logged('adpoints.spend', $this->ap()->spend($b())),
            $m === 'GET' && $p === '/v1/admin/news' => $this->nw()->settings(),
            $m === 'POST' && $p === '/v1/admin/news' => $this->logged('news', $this->nw()->save($b())),
            $m === 'GET' && $p === '/v1/admin/v10' => $this->v10()->queues(),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/v10/(popup|prize|timesale|review)/(\d{1,12})/(\w{1,12})$#', $p, $mm) => $this->logged("v10.$mm[1].$mm[3]", ['id' => (int) $mm[2]] + $this->v10()->act($mm[1], (int) $mm[2], $mm[3], $b())),
            $m === 'POST' && $p === '/v1/admin/season' => $this->logged('season', $this->v10()->saveSeason($b())),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/stores/([\w-]{1,16})/owner-key$#', $p, $mm) => $this->ownerKey($mm[1]),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/stores/([\w-]{1,16})/biz$#', $p, $mm) => $this->logged('store.biz', ['id' => $mm[1]] + $this->v10()->storeBiz($mm[1], $b())),
            $m === 'GET' && $p === '/v1/admin/lotto' => $this->lt()->adminView(),
            $m === 'POST' && $p === '/v1/admin/lotto/sync' => $this->logged('lotto.sync', $this->lt()->sync(300)),
            $m === 'POST' && $p === '/v1/admin/lotto/paste' => $this->logged('lotto.paste', $this->lt()->paste($b()['text'] ?? null)),
            $m === 'GET' && $p === '/v1/admin/events' => $this->ev()->adminView(),
            $m === 'POST' && $p === '/v1/admin/events' => $this->logged('events', $this->ev()->save($b())),
            $m === 'POST' && $p === '/v1/admin/events/refresh' => $this->logged('events.refresh', $this->ev()->refresh()),
            $m === 'GET' && $p === '/v1/admin/v11' => $this->pk()->adminView() + ['aiOn' => (bool) $this->ai?->on(), 'rankBonusOn' => (int) ($this->cfg->get('features.rankBonus') ?? 0) === 1],
            $m === 'POST' && $p === '/v1/admin/v11/codes' => $this->logged('code.create', $this->pk()->createCode($b())),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/v11/codes/([A-Z0-9]{4,16})/stop$#', $p, $mm) => $this->logged('code.stop', ['code' => $mm[1]] + $this->pk()->stopCode($mm[1])),
            $m === 'POST' && $p === '/v1/admin/v11/polls' => $this->logged('poll.create', $this->pk()->createPoll($b())),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/v11/polls/(\d{1,12})/close$#', $p, $mm) => $this->logged('poll.close', ['id' => (int) $mm[1]] + $this->pk()->closePoll((int) $mm[1])),
            $m === 'POST' && (bool) preg_match('#^/v1/admin/v11/inquiries/(\d{1,12})/answer$#', $p, $mm) => $this->logged('inquiry.answer', ['id' => (int) $mm[1]] + $this->pk()->answer((int) $mm[1], $b()['answer'] ?? null)),
            $m === 'POST' && $p === '/v1/admin/v11/rank-bonus' => (int) ($this->cfg->get('features.rankBonus') ?? 0) === 1 && $this->extras
                ? $this->logged('rank.bonus', $this->pk()->payRankBonus($this->extras)) : throw ApiError::conflict('FEATURE_OFF', '랭킹 보너스 기능이 꺼져 있어요 (기능 관리에서 켜기 전 법률 확인)'),
            $m === 'POST' && $p === '/v1/admin/ai/draft' => $this->ai ? $this->ai->draft($b()['kind'] ?? null, $b()['topic'] ?? null) : throw ApiError::notFound('없는 경로예요'),
            $m === 'GET' && $p === '/v1/admin/audit' => ['rows' => $this->db->all('SELECT id, at, ip_hash, action, ok, detail FROM kg_admin_audit ORDER BY id DESC LIMIT 200')],
            default => throw ApiError::notFound('없는 경로예요'),
        };
        return [200, $r];
    }

    public ?AdPoints $adPoints = null;
    public ?Videos $videos = null;
    public ?News $news = null;
    public ?AuctionMeta $auctionMeta = null;
    private function am(): AuctionMeta { return $this->auctionMeta ?? throw ApiError::notFound('경매 상세가 없어요'); }
    public ?Events $events = null;
    public ?LottoDraws $lotto = null;
    public ?AdminV10 $v10 = null;
    public ?Owner $owner = null;
    public ?Perks $perks = null;
    public ?Extras $extras = null;
    public ?AiDraft $ai = null;
    public ?TalkRelay $talk = null;
    private function pk(): Perks { return $this->perks ?? throw ApiError::notFound('v11 기능이 없어요'); }
    private function v10(): AdminV10 { return $this->v10 ?? throw ApiError::notFound('v10 기능이 없어요'); }
    private function lt(): LottoDraws { return $this->lotto ?? throw ApiError::notFound('로또 자료 기능이 없어요'); }
    private function ev(): Events { return $this->events ?? throw ApiError::notFound('공연·행사 기능이 없어요'); }
    private function nw(): News { return $this->news ?? throw ApiError::notFound('뉴스 티커가 없어요'); }
    private function vd(): Videos { return $this->videos ?? throw ApiError::notFound('영상 기능이 없어요'); }
    private function ap(): AdPoints { return $this->adPoints ?? throw ApiError::notFound('광고 포인트가 꺼져 있어요'); }
    private function talkRelay(): TalkRelay { return $this->talk ?? new TalkRelay('', ''); }
    private function logged(string $action, array $result): array { $this->audit($action, true, $result); return $result; }

    /** 신규 관리 경로는 변경·멱등 응답·감사 기록을 한 번에 저장한다. */
    private function moderationWrite(Request $req, string $action, callable $fn): array
    {
        $key = $req->header('idempotency-key') ?? '';
        // 기존 관리자 화면은 키를 보내지 않는다. 그 경우에도 변경과 감사는 함께 확정한다.
        if ($key === '') return $this->db->tx(fn () => $this->logged($action, $fn()));
        if (!preg_match('/^[A-Za-z0-9-]{8,64}$/D', $key)) throw ApiError::badRequest('IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요해요');
        $uid = 'admin:' . substr(hash('sha256', $this->user), 0, 30);
        $hash = hash('sha256', $req->method . ' ' . $req->path . "\n" . $req->rawBody);
        return $this->db->tx(function () use ($uid, $key, $hash, $action, $fn) {
            $this->db->run("INSERT INTO kg_idempotency (user_id, idem_key, route, request_hash, status_code, response_json) VALUES (?, ?, ?, ?, 200, 'null')
                ON DUPLICATE KEY UPDATE idem_key = idem_key", [$uid, $key, $action, $hash]);
            $saved = $this->db->one('SELECT request_hash, response_json FROM kg_idempotency WHERE user_id = ? AND idem_key = ? FOR UPDATE', [$uid, $key]);
            if (!hash_equals($saved['request_hash'], $hash)) throw ApiError::conflict('IDEMPOTENCY_CONFLICT', '같은 요청 키로 다른 요청을 보냈어요');
            if ($saved['response_json'] !== 'null') return json_decode($saved['response_json'], true, 512, JSON_THROW_ON_ERROR);
            $result = $this->logged($action, $fn());
            $this->db->run('UPDATE kg_idempotency SET response_json = ? WHERE user_id = ? AND idem_key = ?', [json_encode($result, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), $uid, $key]);
            return $result;
        });
    }

    private function orderWrite(Request $req, string $id, string $action): object
    {
        $this->moderationWrite($req, 'order.' . $action, function () use ($req, $id, $action) {
            $order = (new Orders($this->db, $this->cfg))->transition('admin', '', $id, $action, $req->json());
            return ['id' => $id, 'status' => $order['status']];
        });
        return (object) [];
    }

    // ───────── 로그인·세션 ─────────
    private function login(Request $req): array
    {
        $fails = (int) ($this->db->one("SELECT COUNT(*) n FROM kg_admin_audit WHERE ip_hash = ? AND action = 'login' AND ok = 0 AND at > UTC_TIMESTAMP(3) - INTERVAL 15 MINUTE", [$this->ipHash()])['n'] ?? 0);
        if ($fails >= 5) throw ApiError::conflict('ADMIN_LOCKED', '로그인을 5번 틀려 15분 동안 잠겼어요', 900_000);
        $b = $req->json();
        $ok = is_string($b['user'] ?? null) && is_string($b['password'] ?? null) && is_string($b['otp'] ?? null)
            && hash_equals($this->user, $b['user']) && password_verify($b['password'], $this->passHash) && self::totpOk($this->totpSecret, $b['otp']);
        $this->audit('login', $ok);
        if (!$ok) throw new ApiError(401, 'ADMIN_BAD_LOGIN', '아이디·비밀번호·OTP를 확인해 주세요');
        return [200, ['ok' => true, 'user' => $this->user], ['Set-Cookie' => $this->cookie($this->token(), self::TTL)]];
    }

    private function token(): string
    {
        $data = rtrim(strtr(base64_encode(json_encode(['u' => $this->user, 'exp' => time() + self::TTL, 'h' => substr(hash('sha256', $this->passHash), 0, 12)])), '+/', '-_'), '=');
        return $data . '.' . $this->sign($data);
    }
    private function sign(string $d): string { return rtrim(strtr(base64_encode(hash_hmac('sha256', "admin|$d", $this->secret, true)), '+/', '-_'), '='); }
    private function session(Request $req): bool
    {
        if (!preg_match('/(?:^|;\s*)kg_admin=([A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+)/', (string) $req->header('cookie'), $m)) return false;
        [$data, $sig] = explode('.', $m[1], 2);
        if (!hash_equals($this->sign($data), $sig)) return false;
        $t = json_decode((string) base64_decode(strtr($data, '-_', '+/')), true);
        // 비밀번호를 바꾸면(해시가 바뀌면) 기존 세션은 모두 끝난다
        return is_array($t) && ($t['u'] ?? '') === $this->user && (int) ($t['exp'] ?? 0) > time() && ($t['h'] ?? '') === substr(hash('sha256', $this->passHash), 0, 12);
    }
    private function cookie(string $v, int $ttl): string
    {
        return "kg_admin=$v; Path=/; Max-Age=$ttl; HttpOnly; SameSite=Strict" . ($this->secureCookie ? '; Secure' : '');
    }

    /** RFC 6238 TOTP (SHA-1, 30초, 6자리, 앞뒤 1칸 허용) */
    public static function totp(string $base32, int $step): string
    {
        $alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; $bits = ''; $key = '';
        foreach (str_split(strtoupper(rtrim($base32, '='))) as $ch) { $v = strpos($alpha, $ch); if ($v === false) continue; $bits .= str_pad(decbin($v), 5, '0', STR_PAD_LEFT); }
        foreach (str_split($bits, 8) as $byte) if (strlen($byte) === 8) $key .= chr(bindec($byte));
        $h = hash_hmac('sha1', pack('N2', 0, $step), $key, true);
        $o = ord($h[19]) & 0xf;
        $n = ((ord($h[$o]) & 0x7f) << 24 | ord($h[$o + 1]) << 16 | ord($h[$o + 2]) << 8 | ord($h[$o + 3])) % 1_000_000;
        return str_pad((string) $n, 6, '0', STR_PAD_LEFT);
    }
    private static function totpOk(string $secret, string $otp): bool
    {
        if (!preg_match('/^\d{6}$/', $otp)) return false;
        $t = intdiv(time(), 30);
        foreach ([-1, 0, 1] as $d) if (hash_equals(self::totp($secret, $t + $d), $otp)) return true;
        return false;
    }

    // ───────── 대시보드·포인트 ─────────
    private function dashboard(): array
    {
        $day = Db::kstDay($this->db->nowMs());
        $cats = [];
        foreach ($this->db->all("SELECT counter, SUM(value) s, COUNT(*) n FROM kg_daily_reward_counters WHERE kst_date = ? AND counter LIKE 'earn\\_%' GROUP BY counter", [$day]) as $r) $cats[substr($r['counter'], 5)] = ['points' => (int) $r['s'], 'users' => (int) $r['n']];
        $total = $cats['total'] ?? ['points' => 0, 'users' => 0]; unset($cats['total']);
        return [
            'day' => $day, 'earned' => $total['points'], 'activeUsers' => $total['users'], 'byCategory' => $cats,
            'wallets' => (int) ($this->db->one('SELECT COUNT(*) n FROM kg_reward_wallets')['n'] ?? 0),
            'balanceSum' => (int) ($this->db->one('SELECT COALESCE(SUM(balance),0) s FROM kg_reward_wallets')['s'] ?? 0),
            'exchangesToday' => (int) ($this->db->one("SELECT COUNT(*) n FROM kg_coupon_exchange_orders WHERE created_at >= ? - INTERVAL 9 HOUR", [$day . ' 00:00:00'])['n'] ?? 0),
            'linked' => (int) ($this->db->one('SELECT COUNT(*) n FROM kg_accounts WHERE linked_member_id IS NOT NULL')['n'] ?? 0),
            'liveToday' => $this->db->all("SELECT winner_kind, COUNT(*) n FROM kg_live_rounds WHERE id LIKE ? GROUP BY winner_kind", [str_replace('-', '', $day) . '%']),
        ];
    }

    private function users(string $q): array
    {
        $q = strtolower(trim($q));
        if (!preg_match('/^[0-9a-f-]{4,36}$/', $q)) return ['users' => []];
        $rows = $this->db->all('SELECT w.user_id, w.balance, a.linked_member_id, a.kind FROM kg_reward_wallets w LEFT JOIN kg_accounts a ON a.user_id = w.user_id
            WHERE w.user_id LIKE ? OR a.linked_member_id LIKE ? ORDER BY w.user_id LIMIT 20', ["$q%", "$q%"]);
        foreach ($rows as &$r) { $r['balance'] = (int) $r['balance']; $r['today'] = $this->ledger->today($r['user_id'])['earned']; }
        return ['users' => $rows];
    }

    /** 수동 지급(+)·회수(−). 사유 필수, 하루 상한 제외(admin:), 기록 남김 */
    private function points(array $b): array
    {
        $uid = strtolower((string) ($b['userId'] ?? ''));
        $amt = $b['amount'] ?? null; $reason = trim((string) ($b['reason'] ?? ''));
        if (!preg_match('/^[0-9a-f-]{36}$/', $uid)) throw ApiError::badRequest('BAD_USER', '사용자 ID를 확인해 주세요');
        if (!is_int($amt) || $amt === 0 || abs($amt) > 1_000_000) throw ApiError::badRequest('BAD_AMOUNT', '포인트는 0이 아닌 정수(±1,000,000 이내)로 적어 주세요');
        if (mb_strlen($reason) < 2 || mb_strlen($reason) > 60) throw ApiError::badRequest('BAD_REASON', '사유를 2~60자로 적어 주세요');
        if (!$this->db->one('SELECT 1 FROM kg_reward_wallets WHERE user_id = ?', [$uid])) throw ApiError::notFound('없는 사용자예요');
        $key = 'admin:' . Game::uuid();
        $got = $this->db->tx(fn () => $this->ledger->credit($uid, $amt, "관리자: $reason", $key));
        $this->audit('points', true, ['userId' => $uid, 'amount' => $got, 'reason' => $reason]);
        return ['ok' => true, 'credited' => $got, 'balance' => (int) $this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance']];
    }

    // ───────── 정책 ─────────
    private function policy(): array
    {
        $out = [];
        foreach (array_keys(self::POLICY) as $k) $out[$k] = $this->cfg->get($k);
        foreach (self::CAPS as $c) $out["daily.caps.$c"] = $this->cfg->get("daily.caps.$c");
        return ['values' => $out, 'ranges' => self::POLICY + array_fill_keys(array_map(fn ($c) => "daily.caps.$c", self::CAPS), [0, 100000])];
    }

    private function savePolicy(array $b): array
    {
        $vals = $b['values'] ?? null;
        if (!is_array($vals) || !$vals) throw ApiError::badRequest('BAD_POLICY', '바꿀 값을 보내 주세요');
        $ranges = $this->policy()['ranges'];
        // 읽고-바꾸고-쓰기를 한 트랜잭션 + 행 잠금으로: 두 관리자 저장이 겹쳐도 서로의 변경을 덮지 않는다
        PointsPolicy::raiseTotal($this->cfg, $vals);
        return $this->db->tx(function () use ($vals, $ranges) {
        $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'policy' FOR UPDATE");
        $cur = $row ? (json_decode((string) $row['config_value'], true) ?: []) : [];
        foreach ($vals as $k => $v) {
            if (!isset($ranges[$k])) throw ApiError::badRequest('BAD_POLICY', "바꿀 수 없는 값이에요: $k");
            if (!is_int($v) || $v < $ranges[$k][0] || $v > $ranges[$k][1]) throw ApiError::badRequest('BAD_POLICY', "$k 는 {$ranges[$k][0]}~{$ranges[$k][1]} 사이 정수예요");
            PointsPolicy::step($k, $v);
            $parts = explode('.', $k); $last = array_pop($parts); $ref = &$cur;
            foreach ($parts as $part) { if (!isset($ref[$part]) || !is_array($ref[$part])) $ref[$part] = []; $ref = &$ref[$part]; }
            $ref[$last] = $v; unset($ref);
        }
        if (($cur['live']['aiMin'] ?? $this->cfg->get('live.aiMin')) > ($cur['live']['aiMax'] ?? $this->cfg->get('live.aiMax'))) throw ApiError::badRequest('BAD_POLICY', 'AI 참가자 최소가 최대보다 커요');
        // 환영 포인트를 켜는 순간을 적어 둔다: 그 뒤에 가입한 회원만 받는다(끄면 지워서 다시 켤 때 새로 센다)
        if (array_key_exists('features.welcome', $vals)) { if ($vals['features.welcome'] === 1 && (int) $this->cfg->get('features.welcome') !== 1) $cur['welcome']['since'] = gmdate('Y-m-d H:i:s'); elseif ($vals['features.welcome'] === 0) $cur['welcome']['since'] = ''; }
        $ver = 'admin-' . gmdate('Ymd-His');
        $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', ?, ?)", [json_encode($cur), $ver]);
        $this->audit('policy', true, $vals);
        return ['ok' => true, 'version' => $ver];
        });
    }

    // ───────── 매장 ─────────
    private function storeList(): array
    {
        $rows = $this->db->all('SELECT id, owner_id, name, type, intro, slogan, address, hours, contact, tags, promo, ceo_name, biz_no, closed_days, parking, map_url, area, status, created_at FROM kg_stores ORDER BY created_at DESC LIMIT 200');
        foreach ($rows as &$s) {
            $s['byAdmin'] = $s['owner_id'] === self::OWNER; unset($s['owner_id']);
            $s['items'] = $this->stores->items($s['id']);
        }
        return ['stores' => $rows, 'maxItems' => (int) $this->cfg->get('stores.maxItems')];
    }
    /** 매장 홍보 정보 (소개·주소·영업시간·연락·태그·이벤트) */
    private function storeInfo(string $id, array $b): array
    {
        if (!$this->db->one('SELECT 1 FROM kg_stores WHERE id = ?', [$id])) throw ApiError::notFound('없는 매장이에요');
        $lim = ['intro' => 200, 'slogan' => 60, 'address' => 120, 'hours' => 60, 'contact' => 60, 'tags' => 120, 'promo' => 120];
        $v = [];
        foreach ($lim as $k => $max) {
            $t = trim(preg_replace('/[\x00-\x1f\x7f]/u', '', (string) ($b[$k] ?? '')));
            if (mb_strlen($t) > $max) throw ApiError::badRequest('BAD_STORE', "$k 는 {$max}자까지예요");
            $v[$k] = $t === '' ? null : $t;
        }
        $this->db->run('UPDATE kg_stores SET intro = ?, slogan = ?, address = ?, hours = ?, contact = ?, tags = ?, promo = ? WHERE id = ?', [...array_values($v), $id]);
        $this->audit('store.info', true, ['id' => $id]);
        return ['ok' => true];
    }
    /** 매장 코드는 응답에만 한 번 보이고 감사 기록에는 남기지 않는다 */
    private function ownerKey(string $id): array
    {
        $r = ($this->owner ?? throw ApiError::notFound('사장님 기능이 없어요'))->issueKey($id);
        $this->audit('store.ownerKey', true, ['id' => $id]);
        return $r;
    }
    private function storeStatus(string $id, mixed $status): array
    {
        if (!in_array($status, ['APPROVED', 'HIDDEN', 'PENDING'], true)) throw ApiError::badRequest('BAD_STATUS', '상태를 확인해 주세요');
        $n = $this->db->run('UPDATE kg_stores SET status = ? WHERE id = ?', [$status, $id])->rowCount();
        if (!$n && !$this->db->one('SELECT 1 FROM kg_stores WHERE id = ?', [$id])) throw ApiError::notFound('없는 매장이에요');
        $this->audit('store.status', true, ['id' => $id, 'status' => $status]);
        return ['ok' => true];
    }

    // ───────── 광고 ─────────
    private static function adDateUtc(mixed $v): ?string
    {
        if ($v === null || $v === '') return null;
        if (!is_string($v) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?$/D', $v, $m)
            || !checkdate((int) $m[2], (int) $m[3], (int) $m[1]) || (int) ($m[4] ?? 0) > 23 || (int) ($m[5] ?? 0) > 59) {
            throw ApiError::badRequest('BAD_AD', '날짜는 2026-12-31 또는 2026-12-31 09:00 형식이에요');
        }
        $time = strtotime($v . (strlen($v) === 10 ? ' 00:00:00' : ':00') . ' +09:00');
        if ($time === false) throw ApiError::badRequest('BAD_AD', '날짜를 확인해 주세요');
        return gmdate('Y-m-d H:i:s', $time);
    }

    private static function adPeriod(mixed $start, mixed $end): array
    {
        $start = self::adDateUtc($start);
        $end = self::adDateUtc($end);
        if ($start !== null && $end !== null && $end < $start) throw ApiError::badRequest('BAD_AD', '종료 시간은 시작 시간보다 빨라서는 안 돼요');
        return [$start, $end];
    }

    private function adCaps(): bool { return (bool) $this->db->all("SHOW COLUMNS FROM kg_ads LIKE 'per_day'"); } // SQL 0087을 넣기 전에도 예전처럼 동작한다
    private function adList(): array
    {
        $ads = $this->db->all('SELECT * FROM kg_ads ORDER BY slot, sort_order, id');
        if (!$this->adCaps()) return ['ads' => $ads];
        return ['caps' => true, 'ads' => array_map(function ($a) { $n = Stats::adCount($this->db, (string) $a['id']); return $a + ['show_n' => $n['show'], 'click_n' => $n['click']]; }, $ads)];
    }
    private static function adCap(array $b, string $k, int $max, mixed $old): ?int
    {
        if (!array_key_exists($k, $b)) return $old === null ? null : (int) $old; // 칸을 모르는 옛 화면이 저장해도 값이 남는다
        $v = $b[$k]; if ($v === null) return null;
        if (!is_int($v) || $v < 1 || $v > $max) throw ApiError::badRequest('BAD_AD', '보일 횟수를 확인해 주세요');
        return $v;
    }
    private function saveAd(array $b): array
    {
        $id = (string) ($b['id'] ?? '') ?: 'ad-' . bin2hex(random_bytes(4));
        if (!preg_match('/^[\w-]{1,40}$/', $id)) throw ApiError::badRequest('BAD_AD', 'ID는 영문·숫자·-·_ 40자까지예요');
        $slot = $b['slot'] ?? ''; $title = trim((string) ($b['title'] ?? ''));
        if (!in_array($slot, ['top', 'bottom', 'popup'], true)) throw ApiError::badRequest('BAD_AD', '자리를 골라 주세요');
        if ($title === '' || mb_strlen($title) > 60) throw ApiError::badRequest('BAD_AD', '제목은 1~60자예요');
        $href = trim((string) ($b['href'] ?? ''));
        if ($href !== '' && !preg_match('~^(#/[\w\-/?=&]*|https://[^\s"<>]{4,290})$~', $href)) throw ApiError::badRequest('BAD_AD', '링크는 #/... 또는 https:// 주소만 돼요');
        $s = fn ($k, $max) => ($v = trim((string) ($b[$k] ?? ''))) === '' ? null : mb_substr($v, 0, $max);
        $tone = in_array($b['tone'] ?? null, ['purple', 'mint', 'ink'], true) ? $b['tone'] : null;
        // 시작·끝은 KST로 받아 UTC로 저장 (DB 세션 시간대 UTC)
        [$startsAt, $endsAt] = self::adPeriod($b['startsAt'] ?? null, $b['endsAt'] ?? null);
        $cap = [];
        if ($this->adCaps()) {
            $old = $this->db->one('SELECT per_day, max_show FROM kg_ads WHERE id = ?', [$id]);
            $cap = [self::adCap($b, 'perDay', 100, $old['per_day'] ?? null), self::adCap($b, 'maxShow', 100_000_000, $old['max_show'] ?? null)];
        }
        $this->db->run('REPLACE INTO kg_ads (id, slot, label, title, body, href, cta, tone, active, starts_at, ends_at, sort_order' . ($cap ? ', per_day, max_show' : '') . ') VALUES (?,?,?,?,?,?,?,?,?,?,?,?' . ($cap ? ',?,?' : '') . ')',
            [$id, $slot, $s('label', 12), $title, $s('body', 160), $href ?: null, $s('cta', 16), $tone, empty($b['active']) ? 0 : 1, $startsAt, $endsAt, (int) ($b['sort'] ?? 0), ...$cap]);
        $this->audit('ad.save', true, ['id' => $id, 'slot' => $slot, 'title' => $title]);
        return ['ok' => true, 'id' => $id];
    }
    private function deleteAd(string $id): array
    {
        $this->db->run('DELETE FROM kg_ads WHERE id = ?', [$id]);
        $this->audit('ad.delete', true, ['id' => $id]);
        return ['ok' => true];
    }

    // ───────── 퀴즈 ─────────
    private function quizCats(): array
    {
        $j = is_file($this->quizMeta) ? json_decode((string) file_get_contents($this->quizMeta), true) : null;
        return array_column((array) ($j['categories'] ?? []), 'name', 'id');
    }
    /** 신고가 많은 문제부터 (최근 90일 안에 신고된 것) */
    private function quizReports(): array
    {
        return ['rows' => $this->db->all("SELECT q.id, q.category, q.question, q.answer, q.wrong1, q.wrong2, q.wrong3, q.media, q.active, r.reports, r.reasons, r.last_at
            FROM (SELECT question_id, COUNT(*) AS reports, GROUP_CONCAT(DISTINCT reason ORDER BY reason) AS reasons, MAX(created_at) AS last_at
                  FROM kg_quiz_reports WHERE created_at > UTC_TIMESTAMP(3) - INTERVAL 90 DAY GROUP BY question_id) r
            JOIN kg_quiz_questions q ON q.id = r.question_id
            ORDER BY r.reports DESC, r.last_at DESC LIMIT 200"), 'autoHide' => (int) $this->cfg->get('quizBank.autoHideReports')];
    }
    private function clearReports(int $id): array
    {
        $n = $this->db->run('DELETE FROM kg_quiz_reports WHERE question_id = ?', [$id])->rowCount();
        $this->audit('quiz.reports.clear', true, ['id' => $id, 'count' => $n]);
        return ['ok' => true, 'cleared' => $n];
    }
    private function quizList(string $cat, string $q): array
    {
        $where = '1=1'; $args = [];
        if ($cat !== '') { $where .= ' AND category = ?'; $args[] = $cat; }
        if ($q !== '') { $where .= ' AND question LIKE ?'; $args[] = '%' . addcslashes($q, '%_\\') . '%'; }
        return ['categories' => $this->quizCats(), 'rows' => $this->db->all("SELECT * FROM kg_quiz_questions WHERE $where ORDER BY id DESC LIMIT 100", $args)];
    }
    private function checkQuiz(array $r): array
    {
        $cats = $this->quizCats();
        $f = array_map(fn ($v) => trim((string) $v), [$r['category'] ?? '', $r['question'] ?? '', $r['answer'] ?? '', $r['wrong1'] ?? '', $r['wrong2'] ?? '', $r['wrong3'] ?? '']);
        if (!isset($cats[$f[0]])) throw ApiError::badRequest('BAD_QUIZ', "없는 분야예요: {$f[0]}");
        if (mb_strlen($f[1]) < 4 || mb_strlen($f[1]) > 200) throw ApiError::badRequest('BAD_QUIZ', '문제는 4~200자예요');
        foreach (array_slice($f, 2) as $o) if ($o === '' || mb_strlen($o) > 80) throw ApiError::badRequest('BAD_QUIZ', '보기는 1~80자예요');
        if (count(array_unique(array_slice($f, 2))) !== 4) throw ApiError::badRequest('BAD_QUIZ', '보기 4개가 모두 달라야 해요');
        return $f;
    }
    private function saveQuiz(array $b): array
    {
        $f = $this->checkQuiz($b);
        $id = isset($b['id']) && is_int($b['id']) ? $b['id'] : (int) ($this->db->one('SELECT GREATEST(COALESCE(MAX(id),0)+1, 1000000) n FROM kg_quiz_questions')['n']);
        $this->db->run('REPLACE INTO kg_quiz_questions (id, category, question, answer, wrong1, wrong2, wrong3, active) VALUES (?,?,?,?,?,?,?,1)', [$id, ...$f]);
        $this->audit('quiz.save', true, ['id' => $id]);
        return ['ok' => true, 'id' => $id];
    }
    private function toggleQuiz(int $id): array
    {
        $this->db->run('UPDATE kg_quiz_questions SET active = 1 - active WHERE id = ?', [$id]);
        $this->audit('quiz.toggle', true, ['id' => $id]);
        return ['ok' => true];
    }
    /** CSV: 분야ID,문제,정답,오답1,오답2,오답3 (한 줄에 한 문제, 최대 500줄) */
    private function importQuiz(mixed $csv): array
    {
        if (!is_string($csv) || trim($csv) === '') throw ApiError::badRequest('BAD_QUIZ', 'CSV 내용을 붙여 넣어 주세요');
        $lines = array_values(array_filter(preg_split('/\r?\n/', trim($csv)), fn ($l) => trim($l) !== ''));
        if (count($lines) > 500) throw ApiError::badRequest('BAD_QUIZ', '한 번에 500줄까지예요');
        $rows = [];
        foreach ($lines as $i => $l) {
            $c = str_getcsv($l, ',', '"', '');
            if (count($c) !== 6) throw ApiError::badRequest('BAD_QUIZ', ($i + 1) . '번째 줄: 칸이 6개가 아니에요');
            try { $rows[] = $this->checkQuiz(array_combine(['category', 'question', 'answer', 'wrong1', 'wrong2', 'wrong3'], $c)); }
            catch (ApiError $e) { throw ApiError::badRequest('BAD_QUIZ', ($i + 1) . '번째 줄: ' . $e->getMessage()); }
        }
        $this->db->tx(function () use ($rows) {
            $next = (int) ($this->db->one('SELECT GREATEST(COALESCE(MAX(id),0)+1, 1000000) n FROM kg_quiz_questions FOR UPDATE')['n']);
            foreach ($rows as $k => $f) $this->db->run('INSERT INTO kg_quiz_questions (id, category, question, answer, wrong1, wrong2, wrong3) VALUES (?,?,?,?,?,?,?)', [$next + $k, ...$f]);
        });
        $this->audit('quiz.import', true, ['count' => count($rows)]);
        return ['ok' => true, 'added' => count($rows)];
    }

    private function coupons(): array
    {
        return [
            'orders' => $this->db->all('SELECT id, user_id, item_id, status, coupon_code, face_value_won, member_id, created_at FROM kg_coupon_exchange_orders ORDER BY created_at DESC LIMIT 100'),
            'links' => $this->db->all('SELECT user_id, used_at, member_id, created_at FROM kg_link_codes WHERE used_at IS NOT NULL ORDER BY used_at DESC LIMIT 50'),
        ];
    }
}
