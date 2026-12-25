<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;

/** 쇼핑몰 자료 검사와 값 계산. 화면의 src/mall/product.ts, blocks.ts와 같은 규칙을 서버에서 다시 본다 */
final class MallRules
{
    public const PHOTO = '~^uploads/m[a-f0-9]{24}\.(webp|jpg)$~D';
    public const TREE = [
        '재능과 생활 서비스'=>['생활 도움'=>['심부름','줄 서기','못 박기'],'청소'=>['에어컨 청소','세탁기 청소','침대 청소']],
        '식품'=>['가공식품'=>['잼','과자','음료'],'신선식품'=>['과일','채소','정육']],
        '패션'=>['의류'=>['상의','하의'],'잡화'=>['가방','신발']],
        '뷰티'=>['화장품'=>['기초','색조']],
        '생활'=>['생활용품'=>['청소','세탁','수납']],
        '주방'=>['주방용품'=>['식기','조리도구']],
        '가전·디지털'=>['가전'=>['주방가전','생활가전'],'디지털'=>['컴퓨터','모바일']],
        '가구·인테리어'=>['가구'=>['침대','의자','책상']],
        '유아·아동'=>['육아용품'=>['완구','유모차']],
        '스포츠·레저'=>['야외활동'=>['캠핑','등산']],
        '반려동물'=>['반려용품'=>['사료','간식']],
        '문구·취미'=>['문구'=>['필기구','노트']],
        '꽃·선물'=>['꽃'=>['꽃다발','화분']],
        '서비스·이용권'=>['이용권'=>['체험','공연']],
        self::GOODS=>['앨범'=>[],'포토카드'=>[],'응원봉'=>[],'의류·잡화'=>[],'인형'=>[],'문구'=>[],'기타'=>[]],
    ];
    /** 연예인 굿즈. features.goodsshop이 켜졌을 때만 팔고 보인다 */
    public const GOODS = '굿즈';
    /** 굿즈에서 팔 수 없는 것: 표와 응모권(암표·부정 양도), 확률형 상자 */
    private const GOODS_BAN = '/콘서트\s*(표|티켓)|공연\s*(표|티켓)|입장권|티켓\s*(양도|판매|팝|팔)|응모권|(팬\s*사인회|팬\s*미팅|영상\s*통화|팬싸)\s*(당첨|응모|참가|참여|입장)|당첨권|랜덤\s*(박스|상자|뽑기)|럭키\s*(박스|백)|미개봉\s*럭키|이미테이션|짭(?!짤)/u';

    public static function path(mixed $v): array
    {
        if (!is_array($v) || !array_is_list($v) || count($v) < 1 || count($v) > 3
            || count(array_filter($v, 'is_string')) !== count($v)
            || !isset(self::TREE[$v[0]])
            || (count($v) >= 2 && !isset(self::TREE[$v[0]][$v[1]]))
            || (count($v) === 3 && !in_array($v[2], self::TREE[$v[0]][$v[1]], true))) {
            throw ApiError::badRequest('BAD_CATEGORY', '상품 분류 경로를 확인해 주세요');
        }
        return $v;
    }
    private const WON = 100_000_000;
    private const DAY = 86_400_000;
    private const HYPE = '/최저가|무료\s*배송|공짜|1위|최고|대박|파격|특가|세일|할인|사은품|이벤트|당일\s*발송|100\s*%|★|☆|♥|❤|!{2,}/u';
    private const ILLEGAL = '/담배|전자\s*담배|니코틴|주류|소주|맥주|와인|위스키|의약품|처방약|도검|총기|모의\s*총포|상품권|기프티콘\s*매입|성인용품|짝퉁|레플리카/u';
    /** 바로 가기: 번호가 필요한 곳과 번호 모양 */
    private const GO = ['live' => '', 'deals' => '', 'event' => '', 'game' => '', 'coupon' => '', 'gift' => '', 'item' => '/^[\w-]{1,64}$/D', 'shop' => '/^[\w-]{1,64}$/D', 'club' => '/^![\w~.-]{1,255}(:[\w.-]{1,200}(:\d{1,5})?)?$/D'];

    /** 한 줄 글: 제어 문자를 빼고 길이를 자른다 */
    public static function line(mixed $v, int $n): string
    {
        return is_string($v) ? mb_substr(trim((string) preg_replace(['/[\x00-\x1f\x7f]+/u', '/ {2,}/u'], ' ', $v)), 0, $n) : '';
    }
    /** 여러 줄 글 */
    public static function text(mixed $v, int $n): string
    {
        return is_string($v) ? mb_substr((string) preg_replace('/[\x00-\x09\x0b-\x1f\x7f]/u', '', $v), 0, $n) : '';
    }
    private static function int(mixed $v, int $a, int $b, int $or): int { return is_int($v) && $v >= $a && $v <= $b ? $v : $or; }
    private static function rows(mixed $v, int $n): array { return is_array($v) ? array_slice(array_values($v), 0, $n) : []; }
    private static function pick(mixed $v, array $all): string { return in_array($v, $all, true) ? $v : $all[0]; }
    public static function photo(mixed $v): string { return is_string($v) && preg_match(self::PHOTO, $v) === 1 ? $v : ''; }
    /** @return list<string> */
    private static function lines(mixed $v, int $n, int $len): array
    {
        return array_values(array_unique(array_filter(array_map(fn ($x) => self::line($x, $len), self::rows($v, $n)), fn ($x) => $x !== '')));
    }

    public static function shop(array $b): array
    {
        $s = ['name' => self::line($b['name'] ?? '', 40), 'intro' => self::line($b['intro'] ?? '', 100), 'logo' => self::photo($b['logo'] ?? ''), 'cover' => self::photo($b['cover'] ?? ''),
            'address' => self::line($b['address'] ?? '', 100), 'phone' => self::line($b['phone'] ?? '', 20), 'owner' => self::line($b['owner'] ?? '', 30), 'bizNo' => self::line($b['bizNo'] ?? '', 12), 'mailOrderNo' => self::line($b['mailOrderNo'] ?? '', 30),
            'open' => self::int($b['open'] ?? null, 0, 1439, 600), 'close' => self::int($b['close'] ?? null, 1, 1440, 1260),
            'offDays' => array_values(array_unique(array_filter(self::rows($b['offDays'] ?? [], 7), fn ($d) => is_int($d) && $d >= 0 && $d <= 6))), 'notice' => self::text($b['notice'] ?? '', 200)];
        if (mb_strlen($s['name']) < 2) throw ApiError::badRequest('BAD_SHOP', '가게 이름을 두 글자 이상 적어 주세요.');
        if ($s['owner'] === '' || $s['address'] === '' || $s['phone'] === '') throw ApiError::badRequest('BAD_SHOP', '대표자, 주소, 전화를 모두 적어 주세요.');
        // Older clients only supported business sellers.
        $s['sellerType'] = array_key_exists('sellerType', $b) ? $b['sellerType'] : 'business';
        if (!in_array($s['sellerType'], ['personal', 'business'], true)) {
            throw ApiError::badRequest('BAD_SHOP', '판매자 유형을 확인해 주세요.');
        }
        if ($s['sellerType'] === 'personal') {
            $s['bizNo'] = $s['mailOrderNo'] = '';
        } elseif (!is_string($b['bizNo'] ?? null) || !preg_match('/^(?:[0-9]{10}|[0-9]{3}-[0-9]{2}-[0-9]{5})$/D', trim($b['bizNo'])) || !self::bizNoOk($s['bizNo'])) throw ApiError::badRequest('BAD_SHOP', '사업자등록번호를 다시 확인해 주세요.');
        if ($s['close'] <= $s['open']) throw ApiError::badRequest('BAD_SHOP', '닫는 시각을 여는 시각보다 뒤로 정해 주세요.');
        return $s;
    }

    public static function bizNoOk(string $v): bool
    {
        $d = preg_replace('/\D/', '', $v);
        if (strlen($d) !== 10) return false;
        $n = intdiv(5 * (int) $d[8], 10);
        foreach ([1, 3, 7, 1, 3, 7, 1, 3, 5] as $i => $w) $n += $w * (int) $d[$i];
        return (10 - $n % 10) % 10 === (int) $d[9];
    }

    /** 이미 만든 할인권은 조건을 바꾸지 못한다 (받아 둔 사람이 있다). 새 할인권 번호는 서버가 정한다 */
    public static function coupons(mixed $v, array $old, int $now, callable $newId): array
    {
        $had = array_column($old, null, 'id'); $out = [];
        foreach (self::rows($v, 10) as $c) {
            if (!is_array($c)) continue;
            $id = is_string($c['id'] ?? null) ? $c['id'] : '';
            if (isset($had[$id])) { $out[$id] = $had[$id]; continue; }
            $x = ['id' => $newId(), 'title' => self::line($c['title'] ?? '', 30), 'off' => self::int($c['off'] ?? null, 100, self::WON, 0), 'pct' => self::int($c['pct'] ?? null, 1, 90, 0),
                'max' => self::int($c['max'] ?? null, 0, self::WON, 0), 'min' => self::int($c['min'] ?? null, 0, self::WON, 0), 'until' => self::int($c['until'] ?? null, $now, $now + 366 * self::DAY, 0)];
            $kind = $c['kind'] ?? 'regular';
            if (!in_array($kind,['regular','first','tier','shipping','partner','again','birthday','member'],true)) throw ApiError::badRequest('BAD_COUPON','할인 종류를 확인해 주세요');
            $x['kind'] = $kind;
            if ($kind === 'partner') {
                $x['partner'] = is_string($c['partner'] ?? null) && preg_match('/^s[a-f0-9]{15}$/D', $c['partner']) ? $c['partner'] : '';
                if ($x['partner'] === '') throw ApiError::badRequest('BAD_COUPON','제휴 가게를 골라 주세요');
            }
            if ($kind === 'again') { // 단골: 최근 90일에 물건을 받은 횟수
                $x['visits'] = self::int($c['visits'] ?? null,2,50,0);
                if (!$x['visits']) throw ApiError::badRequest('BAD_COUPON','몇 번 온 손님에게 줄지 2~50으로 적어 주세요');
            }
            if ($kind === 'tier') {
                $x['spendFrom'] = self::int($c['spendFrom'] ?? null,1,PHP_INT_MAX,0);
                if (!$x['spendFrom']) throw ApiError::badRequest('BAD_COUPON','등급 기준을 확인해 주세요');
            }
            $badDiscount = $kind === 'shipping' ? (($c['off'] ?? 0)!==0 || ($c['pct'] ?? 0)!==0) : (($x['off'] > 0) === ($x['pct'] > 0));
            if ($x['title'] === '' || $badDiscount || !$x['until']) throw ApiError::badRequest('BAD_COUPON', '할인권 이름과 할인 값을 확인해 주세요.');
            $out[$x['id']] = $x;
        }
        return array_values($out);
    }

    /** @return list<string> 고른 값의 조합 */
    public static function variantKeys(array $options): array
    {
        $keys = [''];
        foreach ($options as $o) { $next = []; foreach ($keys as $k) foreach ($o['values'] as $v) $next[] = $k === '' ? $v : "$k / $v"; $keys = $next; }
        return $options ? $keys : [];
    }

    /** 상품 자료. 상세 페이지(page)는 따로 저장한다 */
    public static function product(array $b): array
    {
        $path = self::path($b['categoryPath'] ?? [$b['category'] ?? '생활']);
        if (isset($b['category']) && $b['category'] !== $path[0]) throw ApiError::badRequest('BAD_CATEGORY', '대분류가 달라요');
        $options = [];
        foreach (self::rows($b['options'] ?? [], 2) as $o) {
            if (!is_array($o)) continue;
            $name = self::line($o['name'] ?? '', 20); $values = array_map(fn ($x) => str_replace(' / ', '/', $x), self::lines($o['values'] ?? [], 20, 30));
            if ($name !== '' && $values) $options[] = ['name' => $name, 'values' => array_values(array_unique($values))];
        }
        $given = [];
        foreach (self::rows($b['variants'] ?? [], 400) as $x) if (is_array($x) && is_string($x['key'] ?? null)) $given[$x['key']] = $x;
        $u = is_array($b['unit'] ?? null) ? $b['unit'] : []; $amount = $u['amount'] ?? null; $deal = is_array($b['deal'] ?? null) ? $b['deal'] : [];
        $from = self::int($deal['from'] ?? null, 1, 10 ** 14, 0); $until = self::int($deal['until'] ?? null, 1, 10 ** 14, 0); $dealPrice = self::int($deal['price'] ?? null, 100, self::WON, 0);
        // 장소별 재고(옵션 없는 상품만): 앞 장소부터 판다. 장소가 있으면 재고는 장소 수의 합. 묶어 둔 수(hold)는 팔지 않는다
        $places = []; $named = [];
        foreach (self::rows($b['places'] ?? [], 5) as $x) {
            $nm = is_array($x) ? self::line($x['name'] ?? '', 20) : ''; $q = is_array($x) ? self::int($x['qty'] ?? null, 0, 99_999, -1) : -1;
            if ($nm === '' || $q < 0 || isset($named[$nm])) throw ApiError::badRequest('BAD_PLACES', '장소 이름과 수량을 다시 확인해 주세요');
            $named[$nm] = true; $places[] = ['name' => $nm, 'qty' => $q];
        }
        if ($places && $options) throw ApiError::badRequest('BAD_PLACES', '옵션이 있는 상품은 장소별 재고를 쓸 수 없어요');
        $bulk = [];
        foreach (self::rows($b['bulk'] ?? [], 3) as $x) {
            $f = is_array($x) ? self::int($x['from'] ?? null, 2, 99, 0) : 0; $o = is_array($x) ? self::int($x['off'] ?? null, 10, self::WON, 0) : 0;
            if (!$f || !$o || ($bulk && ($f <= end($bulk)['from'] || $o <= end($bulk)['off']))) throw ApiError::badRequest('BAD_BULK', '많이 살 때 할인은 수량과 할인이 점점 커지게 3단계까지 적어 주세요');
            $bulk[] = ['from' => $f, 'off' => $o];
        }
        $facts = [];
        foreach (self::rows($b['facts'] ?? [], 15) as $x) if (is_array($x) && self::line($x[0] ?? '', 30) !== '') $facts[] = [self::line($x[0], 30), self::line($x[1] ?? '', 200)];
        return ['name' => self::line($b['name'] ?? '', 200), 'category' => $path[0], 'categoryPath' => $path,
            'price' => self::int($b['price'] ?? null, 0, self::WON, 0), 'sale' => self::int($b['sale'] ?? null, 0, self::WON, 0),
            'photos' => array_values(array_filter(array_map(self::photo(...), self::rows($b['photos'] ?? [], 10)))), 'options' => $options,
            'variants' => array_map(fn ($k) => ['key' => $k, 'add' => self::int($given[$k]['add'] ?? null, -self::WON, self::WON, 0), 'stock' => self::int($given[$k]['stock'] ?? null, 0, 99_999, 0)], self::variantKeys($options)),
            'stock' => $places ? min(99_999, array_sum(array_column($places, 'qty'))) : self::int($b['stock'] ?? null, 0, 99_999, 0), 'places' => $places, 'hold' => self::int($b['hold'] ?? null, 0, 99_999, 0), 'keywords' => self::lines($b['keywords'] ?? [], 20, 20),
            'unit' => (is_int($amount) || is_float($amount)) && $amount > 0 && $amount <= 1e6 && in_array($u['unit'] ?? null, ['g', 'ml', '개', '매', 'm'], true) ? ['amount' => $amount, 'unit' => $u['unit']] : null,
            'facts' => $facts, 'prep' => self::int($b['prep'] ?? null, 10, 10_080, 60), 'deal' => $dealPrice && $from && $until > $from ? ['price' => $dealPrice, 'from' => $from, 'until' => $until] : null, 'bulk' => $bulk]
            + (($b['gift'] ?? null) === true ? ['gift' => true] : [])
            + ($path[0] === self::GOODS ? ['goods' => ['ok' => ($b['goods']['ok'] ?? null) === true, 'used' => ($b['goods']['used'] ?? null) === true, 'proof' => self::line($b['goods']['proof'] ?? '', 200)]] : []);
    }

    /** 판매를 시작하기 전 검사. 처음 걸린 것 하나를 알려 준다 */
    public static function checkOpen(array $p, array $page): void
    {
        $words = implode(' ', [$p['name'], ...$p['keywords'], ...array_merge([], ...$p['facts'])]);
        array_walk_recursive($page, function ($v) use (&$words) { if (is_string($v)) $words .= " $v"; });
        $len = mb_strlen($p['name']); $now = $p['sale'] ?: $p['price'];
        $bad = match (true) {
            $len < 2 || $len > 120 => '상품 이름은 2자부터 120자까지예요.',
            preg_match(self::HYPE, $p['name']) === 1 => '상품 이름에는 홍보 문구(최저가, 할인, 무료배송 등)를 넣을 수 없어요.',
            preg_match(self::ILLEGAL, $words) === 1 => '팔 수 없는 물건(술, 담배, 의약품, 상품권 등)이 들어 있어요.',
            $p['category'] === self::GOODS && preg_match(self::GOODS_BAN, $words . ' ' . ($p['goods']['proof'] ?? '')) === 1 => '굿즈 샵에서는 공연 표, 응모권, 당첨권, 랜덤 박스, 가짜를 팔 수 없어요.',
            $p['category'] === self::GOODS && count($p['categoryPath'] ?? []) < 2 => '굿즈 종류(앨범, 포토카드 등)를 골라 주세요.',
            $p['category'] === self::GOODS && ($p['goods']['ok'] ?? false) !== true => '굿즈는 확인 항목에 동의해야 팔 수 있어요.',
            !empty($p['gift']) && in_array($p['category'], MallGifts::NOT_GIFT, true) => '이용권과 서비스는 선물할 수 있는 상품으로 올릴 수 없어요.',
            !$p['photos'] => '대표 사진을 한 장 이상 올려 주세요.',
            $p['price'] < 100 || $p['price'] % 10 !== 0 => '가격은 100원부터, 10원 단위로 적어 주세요.',
            $p['sale'] && ($p['sale'] >= $p['price'] || $p['sale'] < 100) => '할인가는 정상가보다 낮아야 해요.',
            $p['deal'] && $p['deal']['price'] >= $now => '타임딜 가격은 지금 파는 값보다 낮아야 해요.',
            $p['deal'] && $p['deal']['until'] - $p['deal']['from'] > 7 * self::DAY => '타임딜은 7일까지예요.',
            count($p['variants']) > 100 => '옵션 조합은 100개까지예요.',
            $p['variants'] && min(array_column($p['variants'], 'add')) + min($now, $p['deal']['price'] ?? $now) < 100 => '옵션을 더한 값이 100원보다 적은 조합이 있어요.',
            !empty($p['bulk']) && min([0, ...array_column($p['variants'], 'add')]) + min($now, $p['deal']['price'] ?? $now) - max(array_column($p['bulk'], 'off')) < 100 => '많이 살 때 할인을 빼도 100원은 남아야 해요.',
            ($p['variants'] ? array_sum(array_column($p['variants'], 'stock')) : $p['stock']) < 1 => '재고를 1개 이상 적어 주세요.',
            !$page => '상세 설명을 만들어 주세요. 틀을 고르면 바로 채워져요.',
            default => null,
        };
        if ($bad !== null) throw ApiError::badRequest('BAD_ITEM', $bad);
    }

    /** 상세 페이지: 정해진 블록만, HTML 없이, 60개와 200KB까지 */
    public static function page(mixed $v): array
    {
        if (!is_array($v)) return [];
        if (count($v) > 60) throw ApiError::badRequest('PAGE_TOO_LONG', '상세 설명은 블록 60개까지예요.');
        $page = array_values(array_filter(array_map(self::block(...), array_values($v))));
        if (strlen(json_encode($page, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)) > 200_000) throw ApiError::badRequest('PAGE_TOO_LONG', '상세 설명이 너무 길어요.');
        return $page;
    }
    private static function block(mixed $o): ?array
    {
        if (!is_array($o)) return null;
        $t = $o['t'] ?? null; $s = fn (string $k, int $n) => self::text($o[$k] ?? '', $n); $align = self::pick($o['align'] ?? null, ['left', 'center']);
        $pairs = function (string $k, int $n, int $a, int $b) use ($o): array { $r = []; foreach (self::rows($o[$k] ?? [], $n) as $x) if (is_array($x)) $r[] = [self::text($x[0] ?? '', $a), self::text($x[1] ?? '', $b)]; return $r; };
        return match ($t) {
            'rich' => ['t' => $t, 'paragraphs' => self::rich($o['paragraphs'] ?? [])],
            'discount' => ['t' => $t, 'text' => $s('text', 200)],
            'head' => ['t' => $t, 'text' => $s('text', 80), 'align' => $align],
            'text' => ['t' => $t, 'text' => $s('text', 2000), 'align' => $align, 'size' => self::pick($o['size'] ?? null, ['m', 's', 'l']), 'bold' => ($o['bold'] ?? null) === true],
            'photo' => ['t' => $t, 'src' => self::photo($o['src'] ?? ''), 'alt' => $s('alt', 100), 'cap' => $s('cap', 100)],
            'gallery' => ['t' => $t, 'src' => array_values(array_filter(array_map(self::photo(...), self::rows($o['src'] ?? [], 6))))],
            'side' => ['t' => $t, 'src' => self::photo($o['src'] ?? ''), 'title' => $s('title', 60), 'text' => $s('text', 400), 'flip' => ($o['flip'] ?? null) === true],
            'list', 'steps' => ['t' => $t, 'items' => array_map(fn ($x) => self::text($x, 200), self::rows($o['items'] ?? [], 20))],
            'table' => ['t' => $t, 'rows' => $pairs('rows', 30, 40, 200)],
            'box' => ['t' => $t, 'text' => $s('text', 500), 'tone' => self::pick($o['tone'] ?? null, ['plain', 'lime', 'warn'])],
            'faq' => ['t' => $t, 'items' => $pairs('items', 20, 100, 600)],
            'quote' => ['t' => $t, 'text' => $s('text', 300), 'by' => $s('by', 40)],
            'video' => ['t' => $t, 'url' => self::video($o['url'] ?? ''), 'title' => $s('title', 60)],
            'button' => ['t' => $t, 'label' => $s('label', 20), 'act' => self::pick($o['act'] ?? null, ['cart', 'ask', 'shop', 'coupon'])],
            'go' => self::go($o, $s),
            'line' => ['t' => $t],
            'gap' => ['t' => $t, 'h' => self::pick($o['h'] ?? null, ['m', 's', 'l'])],
            default => null,
        };
    }
    private static function video(mixed $v): string
    {
        if (!is_string($v) || strlen($v) > 500 || filter_var($v, FILTER_VALIDATE_URL) === false) return '';
        $u = parse_url($v);
        return ($u['scheme'] ?? '') === 'https' && !isset($u['user']) && !isset($u['pass']) ? $v : '';
    }
    /** 화면의 readRich와 같은 허용 목록. HTML과 임의 스타일은 저장하지 않는다. */
    private static function rich(mixed $value): array
    {
        $out = []; $left = 20000;
        foreach (self::rows($value, 100) as $p) {
            if (!is_array($p)) continue;
            $runs = [];
            foreach (self::rows($p['runs'] ?? [], 200) as $r) {
                if (!is_array($r)) continue;
                $text = self::text($r['text'] ?? '', $left);
                $left -= mb_strlen($text);
                if ($text === '') continue;
                $run = ['text' => $text];
                foreach (['bold', 'italic', 'underline', 'strike'] as $key) if (($r[$key] ?? null) === true) $run[$key] = true;
                if (in_array($r['script'] ?? null, ['sup', 'sub'], true)) $run['script'] = $r['script'];
                if (is_int($r['size'] ?? null) && $r['size'] >= 10 && $r['size'] <= 48) $run['size'] = $r['size'];
                if (in_array($r['font'] ?? null, ['gowun', 'myeongjo', 'jua', 'pen'], true)) $run['font'] = $r['font'];
                if (in_array($r['fx'] ?? null, RichContent::FX, true)) $run['fx'] = $r['fx'];
                foreach (['color', 'highlight'] as $key) if (is_string($r[$key] ?? null) && preg_match('/^#[0-9a-fA-F]{6}$/D', $r[$key])) $run[$key] = $r[$key];
                if (($link = self::video($r['link'] ?? null)) !== '') $run['link'] = $link;
                $runs[] = $run;
            }
            if (!$runs) continue;
            $para = ['align' => self::pick($p['align'] ?? null, ['left', 'right', 'center', 'justify']),
                'kind' => self::pick($p['kind'] ?? null, ['p', 'quote', 'ul', 'ol', 'h', 'code', 'hr', 'table', 'math', 'card', 'video']), 'runs' => $runs];
            if ($para['kind'] === 'video') { if (!is_string($p['yt'] ?? null) || !preg_match(RichContent::YT, $p['yt'])) continue; $para['yt'] = $p['yt']; }
            if ($para['kind'] === 'card') { $c = is_array($p['card'] ?? null) ? $p['card'] : []; $l = 60; $name = self::text($c['name'] ?? '', $l);
                if (!in_array($c['t'] ?? null, ['shop', 'item'], true) || !is_string($c['id'] ?? null) || !preg_match(RichContent::ID[$c['t']], $c['id']) || ($name = RichContent::plain($name)) === '' || preg_match('/[<>]/', $name)) continue; // 틀린 카드는 문단째 버린다
                $para['card'] = ['t' => $c['t'], 'id' => $c['id'], 'name' => $name]; }
            foreach (['lh', 'deco'] as $k) if (in_array($p[$k] ?? null, [1, 2, 3], true)) $para[$k] = $p[$k];
            if (($p['drop'] ?? null) === true) $para['drop'] = true;
            if ($para['kind'] === 'table' && is_array($p['rows'] ?? null)) { // 표 칸: 10줄×6칸, 칸마다 200자, 글자로만
                $rows = []; foreach (self::rows($p['rows'], 10) as $row) { $cells = []; $n = 0; foreach (self::rows(is_array($row) ? $row : [], 6) as $c) { $l = 200; $cells[] = self::text(is_string($c) ? $c : '', $l); $n++; } if ($n) $rows[] = $cells; }
                if ($rows) $para['rows'] = $rows;
            }
            $out[] = $para;
        }
        return $out;
    }
    private static function go(array $o, callable $s): ?array
    {
        $to = $o['to'] ?? null;
        if (!is_string($to) || !isset(self::GO[$to])) return null;
        $id = $o['id'] ?? '';
        return ['t' => 'go', 'to' => $to, 'id' => self::GO[$to] !== '' && is_string($id) && preg_match(self::GO[$to], $id) === 1 ? $id : '', 'title' => $s('title', 40), 'text' => $s('text', 80)];
    }

    /** 지금 파는 값 (타임딜, 할인가, 옵션 추가 금액) */
    public static function price(array $p, int $add, int $now, int $qty = 1): int
    {
        $d = $p['deal']; $off = 0; // 많이 사면 한 개에 덜 받기(도매가): 수량이 넘은 가장 높은 단계
        foreach ($p['bulk'] ?? [] as $b) if ($qty >= $b['from']) $off = $b['off'];
        return max(0, ($d && $d['from'] <= $now && $now < $d['until'] ? $d['price'] : ($p['sale'] ?: $p['price'])) - $off + $add); // 할인이 겹쳐도 0원 아래로 가지 않는다
    }
    public static function couponOff(array $c, int $total, int $now): int
    {
        if ($now >= $c['until'] || $total < $c['min']) return 0;
        return min($total, $c['pct'] ? min(intdiv($total * $c['pct'], 1000) * 10, $c['max'] ?: PHP_INT_MAX) : $c['off']);
    }
    /** 문 여는 시간 안인지 (한국 시각). 닫는 시각에 딱 맞춘 것은 된다 */
    public static function openAt(array $s, int $at): bool
    {
        $k = intdiv($at, 1000) + 9 * 3600; $min = intdiv($k % 86400, 60);
        return !in_array((int) gmdate('w', $k), $s['offDays'], true) && $min >= $s['open'] && $min <= $s['close'];
    }
    /** 가장 빨리 찾아갈 수 있는 시각. 닫은 시간과 쉬는 날은 준비 시간에서 뺀다 (한국 시각) */
    public static function pickupFrom(array $s, int $prep, int $now): ?int
    {
        $h9 = 9 * 3_600_000; $left = max(30, $prep) * 60_000;
        for ($i = 0; $i < 15; $i++) {
            $day = intdiv($now + $h9, self::DAY) * self::DAY - $h9 + $i * self::DAY;
            if (in_array((int) gmdate('w', intdiv($day + $h9, 1000)), $s['offDays'], true)) continue;
            $start = max($now, $day + $s['open'] * 60_000); $end = $day + $s['close'] * 60_000;
            if ($start >= $end) continue;
            if ($start + $left <= $end) return (int) ceil(($start + $left) / 600_000) * 600_000;
            $left -= $end - $start;
        }
        return null;
    }
}
