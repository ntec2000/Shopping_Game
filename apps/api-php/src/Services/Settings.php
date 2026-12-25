<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 앱 총괄 관리자의 '모든 설정'. 코드의 처음 값(Config::DEFAULTS)을 모두 다룬다.
 * 보기는 관리자, 바꾸기는 총관리자이면서 2단계 인증 서명표(톡 서버가 60초짜리로 준다)가 있을 때만.
 * 포인트 설정 화면(PointsPolicy)에 이미 있는 값은 거기에만 두고, 화면에서 바꾸면 안 되는 값은 LOCKED에 까닭과 함께 적는다.
 * DEFAULTS에 새 값을 더하고 셋 중 어디에도 적지 않으면 SettingsTest가 실패한다.
 */
final class Settings
{
    private const ON = '켜기 전에 확인: ';
    /** 묶음 => 키 => [이름, 최소, 최대, 단위, 조심할 점] */
    public const GROUPS = [
        '기능: 톡과 커뮤니티' => [
            'features.activity' => ['활동 포인트', 0, 1], 'features.actevents' => ['좋아요·댓글 포인트', 0, 1], 'features.talkpoints' => ['톡 글 포인트', 0, 1], 'features.chatads' => ['키워드 광고(시험)', 0, 1],
            'features.adpoints' => ['광고 보기 포인트', 0, 1], 'features.welcome' => ['가입 환영 포인트', 0, 1], 'features.talkinvite' => ['톡 초대 포인트', 0, 1], 'features.referral2' => ['추천인 두 명', 0, 1], 'features.lineads' => ['광고줄', 0, 1],
            'features.boardrank' => ['커뮤니티 순위와 배지', 0, 1], 'features.surveyplus' => ['설문 조건 질문과 설문 카드', 0, 1], 'features.stats' => ['통계(합계만)', 0, 1], 'features.emoticon' => ['이모티콘 샵', 0, 1],
            'features.profile' => ['프로필과 등급', 0, 1], 'features.mehome' => ['마이 요약', 0, 1], 'features.goals' => ['목표 모으기', 0, 1], 'features.assistant' => ['AI 쇼핑 도우미', 0, 1], 'features.translate' => ['번역 말풍선', 0, 1], 'features.aiSummary' => ['톡 AI 요약', 0, 1],
            'features.gift' => ['포인트 선물', 0, 1, '', self::ON . '포인트를 주고받는 기능은 법률 확인이 남아 있어요.'], 'features.envelope' => ['나눠 받는 봉투', 0, 1, '', self::ON . '포인트를 주고받는 기능은 법률 확인이 남아 있어요.'],
            'features.returncheck' => ['다시 가입한 계정 확인', 0, 1, '', self::ON . '서버 설정 파일의 비밀값이 있어야 동작해요.'],
        ],
        '기능: 게임과 포인트' => [
            'features.auction' => ['경매 게임', 0, 1], 'features.live' => ['실시간 경매', 0, 1], 'features.auction2' => ['이색 경매', 0, 1], 'features.bid' => ['정시 입찰', 0, 1], 'features.mini' => ['미니게임', 0, 1], 'features.pointmini' => ['포인트 미니게임', 0, 1],
            'features.boardplay' => ['전략 보드게임 포인트', 0, 1], 'features.cardduel' => ['카드 대전 포인트', 0, 1], 'features.arcade' => ['무료 게임', 0, 1], 'features.todaygames' => ['오늘의 게임', 0, 1], 'features.todaypoints' => ['오늘의 포인트', 0, 1],
            'features.quiz' => ['상식 퀴즈', 0, 1], 'features.video' => ['영상 보상', 0, 1], 'features.fun' => ['운세·룰렛·상품 맞추기', 0, 1], 'features.attendance' => ['출석', 0, 1], 'features.timer' => ['타임 혜택', 0, 1], 'features.missions' => ['오늘의 미션', 0, 1],
            'features.ranking' => ['주간 랭킹', 0, 1], 'features.badges' => ['수집 배지', 0, 1], 'features.levels' => ['레벨', 0, 1], 'features.invite' => ['친구 초대', 0, 1], 'features.health' => ['건강 체크', 0, 1], 'features.perks' => ['포인트 더 받기', 0, 1],
            'features.codes' => ['보너스 코드', 0, 1], 'features.poll' => ['오늘의 질문', 0, 1], 'features.inbox' => ['알림함', 0, 1], 'features.news' => ['한 줄 공지', 0, 1], 'features.events' => ['전국 공연·행사', 0, 1],
            'features.rankBonus' => ['랭킹 보너스', 0, 1, '', self::ON . '게임 순위에 주는 포인트는 게임산업법 확인이 먼저예요.'], 'features.exchange' => ['할인권 교환', 0, 1, '', self::ON . '사용자 결정으로 꺼 둔 기능이에요.'],
            'features.apppoints' => ['까까바 앱 할인권으로 바꾸기', 0, 1, '', self::ON . '까까바 앱 연결, 비용, 법률 확인이 먼저예요.'],
        ],
        '기능: 가게와 쇼핑몰' => [
            'features.shopmall' => ['입점 쇼핑몰', 0, 1], 'features.mall' => ['쇼핑몰(예전 화면)', 0, 1], 'features.shoporders' => ['톡 가게 주문 남기기', 0, 1], 'features.shopdeals' => ['특가·공동구매 수량', 0, 1], 'features.slots' => ['예약 자리', 0, 1], 'features.shopqr' => ['2분짜리 예약 QR', 0, 1],
            'features.shopreviews' => ['주문 별점', 0, 1], 'features.shopdashboard' => ['판매자 실적 셈', 0, 1], 'features.shopdocs' => ['가게 등록증', 0, 1], 'features.shoptalk' => ['가게 상담', 0, 1], 'features.shopstamps' => ['쇼핑몰 주문 도장', 0, 1], 'features.stamps' => ['단골 스탬프', 0, 1], 'features.stampQr' => ['도장 QR 확인', 0, 1],
            'features.regulars' => ['단골·생일 할인권', 0, 1], 'features.partnercoupon' => ['제휴 할인권', 0, 1], 'features.couponguard' => ['할인권 부정 사용 막기', 0, 1], 'features.bulkprice' => ['많이 살 때 할인', 0, 1], 'features.placestock' => ['장소별 재고', 0, 1], 'features.malljobs' => ['큰 표 나눠 처리', 0, 1],
            'features.mallstaff' => ['가게 직원', 0, 1], 'features.mallqueue' => ['가게 줄서기', 0, 1], 'features.tableorder' => ['테이블 QR 주문', 0, 1], 'features.shoplayout' => ['가게 첫 화면 모양', 0, 1], 'features.giftshop' => ['선물 가게', 0, 1], 'features.goodsshop' => ['굿즈 샵', 0, 1, '', self::ON . '연예인 굿즈는 상표와 초상권 확인이 먼저예요.'],
            'features.adslots' => ['광고 자리 예약판', 0, 1], 'features.adtarget' => ['맞춤 광고 자리', 0, 1], 'features.adagency' => ['광고 대행 신청', 0, 1], 'features.popupAds' => ['매장 팝업 광고', 0, 1], 'features.prizes' => ['매장 경품', 0, 1], 'features.favorites' => ['찜', 0, 1], 'features.reviews' => ['칭찬 후기', 0, 1],
            'features.timesale' => ['타임세일', 0, 1], 'features.season' => ['시즌 행사 배너', 0, 1], 'features.map' => ['지도 링크', 0, 1], 'features.cashback' => ['매장 사용 적립', 0, 1], 'features.designadmin' => ['관리자 7일 현황', 0, 1],
            'features.liveauction' => ['라이브 방송 경매', 0, 1, '', self::ON . '방송 서버가 설치되어야 해요.'],
        ],
        '기능: 결제' => [
            'features.pay' => ['결제', 0, 1, '', self::ON . '결제 회사 계약 전에는 켜도 결제되지 않아요.'], 'features.membership' => ['월정액', 0, 1, '', self::ON . '결제 회사 계약이 먼저예요.'], 'features.adcpc' => ['검색 광고 과금', 0, 1, '', self::ON . '켜면 광고비 차감과 수수료율이 바뀌어요.'],
            'features.referralcash' => ['소비 % 보상', 0, 1, '', self::ON . '추천한 친구가 한 명이면 그 친구가 산 금액을 짐작할 수 있어요.'],
            'member.price' => ['월정액 값(한 달, 같은 만큼 충전 포인트)', 1000, 100000, '원', '이미 만든 결제는 만들 때의 값을 그대로 써요.'], 'member.winPermille' => ['월정액 회원이 낙찰받을 때 내는 비율', 1, 100, '‰'],
        ],
        '하루에 모을 수 있는 포인트' => [
            'daily.caps.goals' => ['목표', 0, 100000, 'P'], 'daily.caps.timer' => ['타임 혜택', 0, 100000, 'P'], 'daily.caps.mini' => ['미니게임', 0, 100000, 'P'], 'daily.caps.quiz' => ['퀴즈', 0, 100000, 'P'], 'daily.caps.auction' => ['경매', 0, 100000, 'P'], 'daily.caps.gift' => ['상품 맞추기', 0, 100000, 'P'],
            'daily.caps.roulette' => ['룰렛', 0, 100000, 'P'], 'daily.caps.fortune' => ['운세', 0, 100000, 'P'], 'daily.caps.jackpot' => ['그림 맞추기', 0, 100000, 'P'], 'daily.caps.farm' => ['텃밭', 0, 100000, 'P'], 'daily.caps.mission' => ['미션', 0, 100000, 'P'], 'daily.caps.invite' => ['친구 초대', 0, 100000, 'P'],
            'daily.caps.stamp' => ['스탬프', 0, 100000, 'P'], 'daily.caps.health' => ['건강 체크', 0, 100000, 'P'], 'daily.caps.perk' => ['포인트 더 받기', 0, 100000, 'P'], 'daily.caps.code' => ['보너스 코드', 0, 100000, 'P'], 'daily.caps.cashback' => ['매장 사용 적립', 0, 100000, 'P'], 'daily.caps.etc' => ['그 밖', 0, 100000, 'P'], 'daily.caps.lounge' => ['라운지', 0, 100000, 'P'],
        ],
        '활동마다 주는 포인트' => [
            'activity.points' => ['활동 한 번', 0, 1000, 'P'], 'events.like' => ['좋아요', 0, 1000, 'P'], 'events.chonAsk' => ['1촌 신청', 0, 1000, 'P'], 'events.visit' => ['방문', 0, 1000, 'P'], 'events.comment' => ['댓글', 0, 1000, 'P'], 'events.share' => ['공유', 0, 1000, 'P'], 'events.browse' => ['둘러보기', 0, 1000, 'P'],
            'events.media' => ['사진·영상 올리기', 0, 1000, 'P'], 'events.post' => ['글쓰기', 0, 1000, 'P'], 'events.chon' => ['1촌 맺기', 0, 1000, 'P'], 'events.friend' => ['친구 추가', 0, 1000, 'P'], 'events.blog' => ['블로그 글', 0, 1000, 'P'], 'events.profile' => ['프로필 완성', 0, 1000, 'P'], 'events.invite' => ['초대', 0, 1000, 'P'],
            'events.gotLike' => ['좋아요 받음', 0, 1000, 'P'], 'events.gotComment' => ['댓글 받음', 0, 1000, 'P'], 'events.gotShare' => ['공유 받음', 0, 1000, 'P'], 'events.likes10' => ['좋아요 10개 받음', 0, 1000, 'P'], 'events.likes50' => ['좋아요 50개 받음', 0, 1000, 'P'], 'events.likes100' => ['좋아요 100개 받음', 0, 1000, 'P'],
            'events.play' => ['놀이', 0, 1000, 'P'], 'events.sing' => ['노래', 0, 1000, 'P'], 'events.walk' => ['걷기', 0, 1000, 'P'], 'events.sleep' => ['잠 기록', 0, 1000, 'P'], 'events.call' => ['통화', 0, 1000, 'P'], 'events.photo' => ['사진 꾸미기', 0, 1000, 'P'], 'events.greet' => ['인사', 0, 1000, 'P'],
            'events.plan' => ['계획', 0, 1000, 'P'], 'events.join' => ['모임 가입', 0, 1000, 'P'], 'events.test' => ['심리 테스트', 0, 1000, 'P'], 'events.air' => ['방송', 0, 1000, 'P'], 'events.hot' => ['날마다 두 배가 되는 활동 수', 0, 10, '개'],
            'ctxAd.showPoints' => ['대화 속 광고가 보임', 0, 1000, 'P'], 'ctxAd.viewSeconds' => ['광고를 봐야 하는 시간', 3, 60, '초'],
        ],
        '활동마다 하루에 받는 횟수' => [
            'eventDaily.like' => ['좋아요', 0, 100, '번'], 'eventDaily.chonAsk' => ['1촌 신청', 0, 100, '번'], 'eventDaily.visit' => ['방문', 0, 100, '번'], 'eventDaily.comment' => ['댓글', 0, 100, '번'], 'eventDaily.share' => ['공유', 0, 100, '번'], 'eventDaily.browse' => ['둘러보기', 0, 100, '번'],
            'eventDaily.media' => ['사진·영상 올리기', 0, 100, '번'], 'eventDaily.post' => ['글쓰기', 0, 100, '번'], 'eventDaily.chon' => ['1촌 맺기', 0, 100, '번'], 'eventDaily.friend' => ['친구 추가', 0, 100, '번'], 'eventDaily.blog' => ['블로그 글', 0, 100, '번'], 'eventDaily.profile' => ['프로필 완성', 0, 100, '번'],
            'eventDaily.invite' => ['초대', 0, 100, '번'], 'eventDaily.gotLike' => ['좋아요 받음', 0, 100, '번'], 'eventDaily.gotComment' => ['댓글 받음', 0, 100, '번'], 'eventDaily.gotShare' => ['공유 받음', 0, 100, '번'], 'eventDaily.likes10' => ['좋아요 10개 받음', 0, 100, '번'], 'eventDaily.likes50' => ['좋아요 50개 받음', 0, 100, '번'],
            'eventDaily.likes100' => ['좋아요 100개 받음', 0, 100, '번'], 'eventDaily.play' => ['놀이', 0, 100, '번'], 'eventDaily.sing' => ['노래', 0, 100, '번'], 'eventDaily.walk' => ['걷기', 0, 100, '번'], 'eventDaily.sleep' => ['잠 기록', 0, 100, '번'], 'eventDaily.call' => ['통화', 0, 100, '번'],
            'eventDaily.photo' => ['사진 꾸미기', 0, 100, '번'], 'eventDaily.greet' => ['인사', 0, 100, '번'], 'eventDaily.plan' => ['계획', 0, 100, '번'], 'eventDaily.join' => ['모임 가입', 0, 100, '번'], 'eventDaily.test' => ['심리 테스트', 0, 100, '번'], 'eventDaily.air' => ['방송', 0, 100, '번'],
        ],
        '출석과 타임 혜택' => [
            'attendanceRewards.0' => ['출석 1일째', 0, 100000, 'P'], 'attendanceRewards.1' => ['출석 2일째', 0, 100000, 'P'], 'attendanceRewards.2' => ['출석 3일째', 0, 100000, 'P'], 'attendanceRewards.3' => ['출석 4일째', 0, 100000, 'P'], 'attendanceRewards.4' => ['출석 5일째', 0, 100000, 'P'], 'attendanceRewards.5' => ['출석 6일째', 0, 100000, 'P'], 'attendanceRewards.6' => ['출석 7일째', 0, 100000, 'P'],
            'attendanceWeekBonus' => ['7일 모두 출석 보너스', 0, 100000, 'P'], 'timer.reward' => ['타임 혜택 한 번', 0, 5000, 'P'], 'timer.intervalSec' => ['타임 혜택 기다리는 시간', 60, 86400, '초'], 'timer.dailyLimit' => ['타임 혜택 하루 횟수', 0, 100, '번'],
        ],
        '미션·스탬프·재미' => [
            'rules.missionPoints' => ['오늘의 미션 3개를 다 하면', 0, 10000, 'P'], 'rules.healthPoints' => ['건강 체크', 0, 10000, 'P'], 'rules.healthMin' => ['건강 체크를 몇 개 해야 받는지', 1, 5, '개'],
            'rules.stampGoal' => ['도장 한 판의 수', 2, 50, '개', '줄이면 지금 모은 도장으로 바로 한 판이 차는 회원이 생겨요. 쇼핑몰 도장도 같이 바뀌어요.'], 'rules.stampPoints' => ['도장 한 판을 채우면', 0, 100000, 'P'], 'rules.stampMinTotal' => ['쇼핑몰 도장을 주는 최소 주문 금액', 0, 1000000, '원'],
            'rules.dailyPoints' => ['매일 포인트', 0, 10000, 'P'], 'rules.pollPoints' => ['오늘의 질문 참여', 0, 1000, 'P'], 'rules.puzzlePoints' => ['조각 9개를 모으면', 0, 10000, 'P'], 'rules.codeMaxPoints' => ['보너스 코드 하나의 최대 포인트', 1, 100000, 'P'], 'rules.cashback' => ['매장에서 쿠폰을 쓰면', 0, 10000, 'P'],
            'rules.farmDrops' => ['텃밭 하루 물방울', 0, 1000, '개'], 'rules.farmStreak' => ['텃밭 3일 연속 더 주는 물방울', 0, 1000, '개'], 'fun.fortune' => ['운세', 0, 5000, 'P'], 'fun.roulettePoints' => ['룰렛', 0, 5000, 'P'], 'fun.rouletteSlots' => ['룰렛 칸 수', 2, 12, '칸'], 'fun.giftPoints' => ['상품 맞추기', 0, 5000, 'P'],
            'fun.dailySpins' => ['그림 맞추기 하루 횟수', 0, 100, '번'], 'fun.spinPoints' => ['그림 맞추기 한 번', 0, 5000, 'P'], 'lounge.dailyLimit' => ['라운지 하루 횟수', 0, 100, '번'], 'lounge.breakout' => ['라운지 벽돌 깨기', 0, 10000, 'P'], 'reserveReward' => ['예약', 0, 5000, 'P'],
        ],
        '목표·단계·순위 보너스' => [
            'rules.goalDaily' => ['오늘의 목표 4개를 다 하면', 0, 10000, 'P'], 'rules.goalTeam' => ['함께 모으기 목표를 채우면', 0, 10000, 'P'], 'rules.step1' => ['게임 첫 판', 0, 10000, 'P'], 'rules.step5' => ['게임 5판', 0, 10000, 'P'], 'rules.step20' => ['게임 20판', 0, 10000, 'P'],
            'rules.rank1' => ['주간 랭킹 1위', 0, 10000, 'P', '랭킹 보너스 스위치를 켰을 때만 주어요.'], 'rules.rank2' => ['주간 랭킹 2위', 0, 10000, 'P'], 'rules.rank3' => ['주간 랭킹 3위', 0, 10000, 'P'],
            'farm.tomato' => ['텃밭 방울토마토', 0, 10000, 'P'], 'farm.berry' => ['텃밭 딸기', 0, 10000, 'P'], 'farm.potato' => ['텃밭 고구마', 0, 10000, 'P'], 'farm.apple' => ['텃밭 사과', 0, 10000, 'P'],
        ],
        '이모티콘·꾸미기·등급' => [
            'rules.emoBasic' => ['이모티콘 기본 세트', 1, 100000, 'P'], 'rules.emoSpecial' => ['이모티콘 특별 세트', 1, 100000, 'P'],
            'decor.flower' => ['꾸미기 꽃 화분', 1, 100000, 'P'], 'decor.star' => ['꾸미기 반짝 별', 1, 100000, 'P'], 'decor.cake' => ['꾸미기 조각 케이크', 1, 100000, 'P'], 'decor.music' => ['꾸미기 음표', 1, 100000, 'P'], 'decor.cat' => ['꾸미기 고양이 인형', 1, 100000, 'P'],
            'decor.balloon' => ['꾸미기 풍선', 1, 100000, 'P'], 'decor.crown' => ['꾸미기 왕관', 1, 100000, 'P'], 'decor.rainbow' => ['꾸미기 무지개', 1, 100000, 'P'], 'decor.castle' => ['꾸미기 성', 1, 100000, 'P'], 'decor.rocket' => ['꾸미기 로켓', 1, 100000, 'P'],
            'grade.1' => ['떡잎 등급이 되는 누적', 1, 100000000, 'P', '올리면 등급이 내려가 보이는 회원이 생겨요.'], 'grade.2' => ['꽃봉오리 등급이 되는 누적', 1, 100000000, 'P'], 'grade.3' => ['꽃 등급이 되는 누적', 1, 100000000, 'P'], 'grade.4' => ['열매 등급이 되는 누적', 1, 100000000, 'P'], 'grade.5' => ['큰나무 등급이 되는 누적', 1, 100000000, 'P'],
        ],
        '경매 게임' => [
            'game.dailyAuctions' => ['하루에 여는 상품 수', 1, 100, '개'], 'game.winReward' => ['낙찰', 0, 10000, 'P'], 'game.dailyWinRewardLimit' => ['낙찰 포인트 하루 횟수', 0, 100, '번'], 'game.cooldownSec' => ['다음 요청까지 기다리는 시간', 1, 3600, '초'], 'game.timeCutCooldownSec' => ['시간 단축을 쓰면 기다리는 시간', 1, 3600, '초'],
            'game.extendPermille' => ['범위 확장 폭', 1, 100, '‰'], 'game.capPermille' => ['할인 상한 아이템', 1, 1000, '‰'], 'game.minBidPermille' => ['가장 낮은 입찰가(시작가의)', 1, 1000, '‰'], 'game.welcomeCoupons' => ['처음 주는 아이템 할인권', 0, 100, '장'],
            'game.itemCost.timeCut' => ['시간 단축에 드는 할인권', 0, 100, '장'], 'game.itemCost.extend' => ['범위 확장에 드는 할인권', 0, 100, '장'], 'game.itemCost.auto' => ['자동 요청에 드는 할인권', 0, 100, '장'], 'game.itemCost.cap' => ['할인 상한에 드는 할인권', 0, 100, '장'], 'game.itemCost.shield' => ['가격 보호에 드는 할인권', 0, 100, '장'],
            'rules.timeCutPoints' => ['시간 단축에 드는 포인트', 1, 100000, 'P'], 'rules.extendPoints' => ['범위 확장에 드는 포인트', 1, 100000, 'P'], 'rules.autoPoints' => ['자동 요청에 드는 포인트', 1, 100000, 'P'], 'rules.restartPoints' => ['다시 시작에 드는 포인트', 1, 100000, 'P'],
            'haggle.minPlayers' => ['흥정 경매를 여는 최소 인원', 1, 1000, '명'], 'haggle.bots' => ['흥정 경매 시험용 참가자', 0, 50, '명', '실제 사람이 아니에요. 시험할 때만 쓰고 운영에서는 0으로 두세요.'], 'bid.winPoints' => ['정시 입찰 낙찰', 0, 10000, 'P'],
            'exchange.0.costPoints' => ['게임 아이템 할인권 한 장 값', 1, 1000000, 'P'], 'exchange.0.validDays' => ['게임 아이템 할인권 쓸 수 있는 날', 1, 3650, '일'],
        ],
        '실시간 경매' => [
            'live.periodMin' => ['몇 분마다 여는지', 5, 180, '분', '바꾸면 진행 중인 회차의 시간표도 바로 바뀌어요.'], 'live.preMin' => ['몇 분 전부터 신청받는지', 1, 60, '분'], 'live.durationSec' => ['진행 시간', 60, 3600, '초', '바꾸면 진행 중인 회차도 바로 바뀌어요.'], 'live.tickSec' => ['값이 내려가는 간격', 1, 60, '초'],
            'live.floorPermille' => ['가장 낮은 값(시작가의)', 100, 900, '‰'], 'live.joinPoints' => ['사전 신청', 0, 5000, 'P'], 'live.winPoints' => ['낙찰', 0, 10000, 'P'], 'live.aiMin' => ['AI 참가자 최소', 0, 5000, '명'], 'live.aiMax' => ['AI 참가자 최대', 1, 5000, '명'],
            'live.aiWinFromPermille' => ['AI가 낙찰하는 때 가장 이르게(진행 시간의)', 1, 990, '‰'], 'live.aiWinToPermille' => ['AI가 낙찰하는 때 가장 늦게(진행 시간의)', 1, 990, '‰'],
        ],
        '미니게임과 퀴즈' => [
            'mini.dailyRewardLimit' => ['카드·격파 하루 보상 횟수', 0, 100, '번'], 'mini.memory.pairs.6' => ['카드 6쌍', 0, 10000, 'P'], 'mini.memory.pairs.8' => ['카드 8쌍', 0, 10000, 'P'], 'mini.memory.pairs.10' => ['카드 10쌍', 0, 10000, 'P'], 'mini.memory.timeLimitMs' => ['카드 제한 시간', 10000, 3600000, 'ms'], 'mini.memory.minMsPerPair' => ['카드 한 쌍에 걸리는 최소 시간(부정 막기)', 100, 10000, 'ms'],
            'mini.quiz.reward' => ['가격 퀴즈', 0, 10000, 'P'], 'mini.quiz.questions' => ['가격 퀴즈 문제 수', 1, 20, '개'], 'mini.quiz.passScore' => ['가격 퀴즈 통과 점수', 1, 20, '개'], 'mini.quiz.dailyRewardLimit' => ['가격 퀴즈 하루 횟수', 0, 100, '번'], 'mini.quiz.timeLimitMs' => ['가격 퀴즈 제한 시간', 10000, 3600000, 'ms'],
            'mini.easy.reward' => ['쉬운 게임', 0, 10000, 'P'], 'mini.easy.questions' => ['쉬운 게임 문제 수', 1, 20, '개'], 'mini.easy.passScore' => ['쉬운 게임 통과 점수', 1, 20, '개'], 'mini.easy.dailyRewardLimit' => ['쉬운 게임 하루 횟수', 0, 100, '번'], 'mini.easy.timeLimitMs' => ['쉬운 게임 제한 시간', 10000, 3600000, 'ms'],
            'mini.shoot.durationMs' => ['격파 진행 시간', 5000, 300000, 'ms'], 'mini.shoot.targets' => ['격파 표적 수', 5, 200, '개'], 'mini.shoot.lifeMs' => ['표적이 보이는 시간', 2000, 20000, 'ms'], 'mini.shoot.minHitGapMs' => ['격파 사이 최소 시간(부정 막기)', 0, 1000, 'ms'],
            'mini.shoot.tiers.0.0' => ['격파 1등급 개수', 1, 200, '개'], 'mini.shoot.tiers.0.1' => ['격파 1등급', 0, 10000, 'P'], 'mini.shoot.tiers.1.0' => ['격파 2등급 개수', 1, 200, '개'], 'mini.shoot.tiers.1.1' => ['격파 2등급', 0, 10000, 'P'], 'mini.shoot.tiers.2.0' => ['격파 3등급 개수', 1, 200, '개'], 'mini.shoot.tiers.2.1' => ['격파 3등급', 0, 10000, 'P'],
            'mini.shoot.comboGapMs' => ['연속으로 치는 시간', 100, 5000, 'ms'], 'mini.shoot.comboPoints.2' => ['2연속', 0, 1000, 'P'], 'mini.shoot.comboPoints.3' => ['3연속', 0, 1000, 'P'], 'mini.shoot.comboPoints.4' => ['4연속', 0, 1000, 'P'], 'mini.shoot.comboPoints.5' => ['5연속', 0, 1000, 'P'], 'mini.shoot.comboMax' => ['연속 점수 최대', 0, 10000, 'P'],
            'quizBank.questions' => ['상식 퀴즈 한 판 문제 수', 1, 50, '개'], 'quizBank.pointsPerCorrect' => ['상식 퀴즈 한 문제', 0, 1000, 'P'], 'quizBank.dailyRuns' => ['상식 퀴즈 하루 판 수', 0, 100, '판'], 'quizBank.autoHideReports' => ['몇 명이 신고하면 문제를 숨길지', 2, 100, '명'], 'quizBank.dailyReports' => ['한 사람 하루 신고 수', 1, 1000, '번'],
        ],
        '선물·글·설문 한도' => [
            'rules.giftMin' => ['포인트 선물 최소', 100, 100000, 'P'], 'rules.giftMax' => ['포인트 선물 최대', 100, 100000, 'P'], 'rules.giftDay' => ['하루에 보낼 수 있는 선물', 0, 1000000, 'P'], 'rules.giftMonth' => ['한 달에 보낼 수 있는 선물', 0, 10000000, 'P'], 'rules.giftReceiveDay' => ['하루에 받을 수 있는 선물', 0, 1000000, 'P'], 'rules.giftAgeDays' => ['가입하고 며칠 뒤부터 보내는지', 0, 365, '일'],
            'rules.mallGiftsDay' => ['상품 선물 하루 횟수', 0, 100, '번'], 'rules.postsDay' => ['꾸민 글 하루 개수', 1, 1000, '개'], 'rules.postsUser' => ['꾸민 글 한 사람이 가질 수 있는 수', 1, 10000, '개'], 'rules.surveysDay' => ['설문 하루 개수', 0, 100, '개'], 'rules.surveyPeople' => ['설문 하나에 답하는 사람', 1, 100000, '명'], 'rules.pollsDay' => ['투표 하루 개수', 0, 100, '개'], 'rules.inquiryOpen' => ['답을 기다리는 포인트 문의', 1, 100, '개'],
        ],
        '가게와 광고' => [
            'stores.autoApprove' => ['매장을 심사 없이 바로 열기', 0, 1], 'stores.maxPerUser' => ['한 사람이 여는 매장', 1, 100, '곳'], 'stores.maxItems' => ['매장 하나의 상품', 1, 500, '개'], 'stores.minItemsForGames' => ['게임에 나오려면 필요한 상품', 1, 100, '개'], 'stores.maxImageBytes' => ['상품 사진 크기', 100000, 10000000, '바이트', '서버 PHP의 올리기 한도보다 크게는 받지 못해요.'],
            'rules.mallItems' => ['입점 가게 하나의 상품', 1, 5000, '개'], 'rules.mallPhotosDay' => ['입점 가게 하루 사진', 1, 2000, '장'], 'rules.adSlotsDay' => ['하루 광고 자리', 1, 20, '자리'], 'shopDocs.checkedDays' => ['확인한 등록증 사진을 지우는 날', 1, 365, '일'], 'shopDocs.uncheckedDays' => ['확인하지 않은 등록증 사진을 지우는 날', 1, 365, '일'],
            'plan.price' => ['가게 월정액', 1, 10000000, '원'], 'v10.popupPrice' => ['팝업 광고 한 주 값', 1000, 1000000, '원'], 'v10.popupWeekMax' => ['팝업 광고 한 주 최대 수', 1, 100, '개'], 'v10.reportHide' => ['몇 명이 신고하면 후기를 숨길지', 1, 100, '명'],
            'adPoints.dailyPrice' => ['매장 홍보 하루 값', 1, 10000000, 'P'], 'adPoints.minOrder' => ['광고 포인트 충전 최소', 1000, 100000000, '원'], 'adPoints.maxOrder' => ['광고 포인트 충전 최대', 1000, 100000000, '원'], 'adPoints.maxDays' => ['매장 홍보 최대 날수', 1, 365, '일'],
        ],
        '영상과 서버' => [
            'video.completePermille' => ['영상을 얼마나 봐야 끝까지 본 것인지', 500, 1000, '‰'], 'video.toleranceMs' => ['영상 시간 오차', 0, 10000, 'ms'], 'video.sessionIdleMs' => ['영상이 끊겨도 봐주는 시간', 5000, 600000, 'ms'],
            'rateLimitPerMinute' => ['한 사람이 1분에 보낼 수 있는 요청', 60, 2000, '번', '너무 줄이면 정상 회원도 막혀요.'],
        ],
    ];
    /** 화면에서 바꾸지 않는 값과 까닭. *는 그 아래 모두 */
    public const LOCKED = [
        'version' => ['설정 버전', '저장할 때 서버가 저절로 적어요.'], 'welcome.since' => ['가입 환영을 켠 시각', '스위치를 켤 때 서버가 저절로 적어요.'],
        'talk.returnUrl' => ['다시 가입 확인 주소', '서버 설정 파일에만 둬요. 바꾸면 비밀값이 다른 곳으로 나갈 수 있어요.'], 'talk.returnIp' => ['다시 가입 확인 서버', '서버 설정 파일에만 둬요.'], 'talk.returnSecret' => ['다시 가입 확인 비밀값', '비밀값은 화면에 보이지 않아요.'],
        'payoutEnabled' => ['포인트를 돈으로 내주기', '포인트 현금화는 만들지 않기로 했어요.'], 'exchange.0.id' => ['교환 상품 번호', '코드가 쓰는 이름이에요.'], 'exchange.0.title' => ['교환 상품 이름', '코드가 쓰는 이름이에요.'], 'exchange.0.faceValueWon' => ['교환 할인권의 돈 값', '게임 포인트를 돈 값이 있는 것으로 바꾸지 않아요.'],
        'adPoints.pointWon' => ['광고 포인트 1P의 값', '1P는 1원이에요. 바꾸면 이미 충전한 돈과 맞지 않아요.'], 'mini.easy.kinds.*' => ['쉬운 게임 종류', '코드가 쓰는 이름이에요.'],
    ];

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Mall $mall) {}

    /** @return array<string,array> 키 => [이름, 최소, 최대, 단위?, 조심할 점?] */
    public static function keys(): array { return array_merge(...array_values(self::GROUPS)); }

    public function get(string $uid): array
    {
        $this->mall->admin($uid); $def = Config::defaults(); $groups = [];
        foreach (self::GROUPS as $name => $items) {
            $list = [];
            foreach ($items as $k => $x) $list[] = ['key' => $k, 'name' => $x[0], 'min' => $x[1], 'max' => $x[2], 'unit' => $x[3] ?? '', 'value' => (int) $this->cfg->get($k), 'first' => (int) $def->get($k)] + (isset($x[4]) ? ['care' => $x[4]] : []);
            $groups[] = ['name' => $name, 'items' => $list];
        }
        return ['groups' => $groups, 'locked' => array_map(fn ($x) => ['name' => $x[0], 'why' => $x[1]], array_values(self::LOCKED)), 'log' => $this->log()];
    }

    /** 최근 바꾼 기록 20개 */
    private function log(): array
    {
        $keys = self::keys(); $out = [];
        foreach ($this->db->all("SELECT detail, at FROM kg_admin_audit WHERE ip_hash = 'settings' AND action = 'settings.save' ORDER BY id DESC LIMIT 20") as $r) {
            $d = json_decode((string) $r['detail'], true); if (!is_array($d)) continue;
            $diff = [];
            foreach ((array) ($d['to'] ?? []) as $k => $v) if (isset($keys[$k])) $diff[] = ['name' => $keys[$k][0], 'from' => $d['from'][$k] ?? null, 'to' => $v];
            if ($diff) $out[] = ['by' => (string) ($d['by'] ?? ''), 'at' => Db::dtToMs($r['at']), 'diff' => $diff];
        }
        return $out;
    }

    public function save(string $uid, array $b): array
    {
        $me = $this->mall->admin($uid, true);
        ContextCards::only($b, ['values', 'ticket']);
        $vals = $b['values'] ?? null; $keys = self::keys();
        if (!is_array($vals) || !$vals || array_is_list($vals)) throw ApiError::badRequest('BAD_POLICY', '바꿀 값을 보내 주세요');
        foreach ($vals as $k => $v) {
            if (!isset($keys[$k])) throw ApiError::badRequest('BAD_POLICY', '바꿀 수 없는 값이에요');
            [$name, $min, $max] = $keys[$k];
            if (!is_int($v) || $v < $min || $v > $max) throw ApiError::badRequest('BAD_POLICY', "'$name' 값은 " . number_format($min) . '~' . number_format($max) . ' 사이 정수예요');
        }
        if (!ShopDocs::ticket($this->db, $b['ticket'] ?? null, $me, 'settings', 'save')) throw new ApiError(403, 'TICKET_REQUIRED', '2단계 인증을 다시 확인해 주세요');
        return $this->db->tx(function () use ($vals, $me) {
            // 줄을 잠그고 지금 값을 다시 읽는다: 두 관리자가 함께 저장해도 서로 덮지 않고, 아래 견주기도 새 값으로 한다
            $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'policy' FOR UPDATE");
            $cur = $row ? (json_decode((string) $row['config_value'], true) ?: []) : [];
            $now = Config::load($this->db); $old = [];
            foreach ($vals as $k => $v) {
                $old[$k] = (int) $now->get($k);
                $parts = explode('.', $k); $last = array_pop($parts); $ref = &$cur;
                foreach ($parts as $p) { if (!isset($ref[$p]) || !is_array($ref[$p])) $ref[$p] = []; $ref = &$ref[$p]; }
                $ref[$last] = $v; unset($ref);
            }
            self::together(fn (string $k): int => $vals[$k] ?? (int) $now->get($k));
            // 환영 포인트는 켠 뒤에 가입한 회원만 받는다(Admin::savePolicy와 같은 규칙)
            if (isset($vals['features.welcome']) && $vals['features.welcome'] !== $old['features.welcome']) $cur['welcome']['since'] = $vals['features.welcome'] ? gmdate('Y-m-d H:i:s') : '';
            $ver = 'settings-' . gmdate('Ymd-His');
            $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', ?, ?)", [json_encode($cur), $ver]);
            $this->db->run("INSERT INTO kg_admin_audit (ip_hash, action, ok, detail) VALUES ('settings', 'settings.save', 1, ?)", [json_encode(['by' => $me, 'from' => $old, 'to' => $vals], JSON_UNESCAPED_UNICODE)]);
            return ['ok' => true, 'version' => $ver];
        });
    }

    /** 서로 맞아야 하는 값. $g는 저장한 뒤의 값을 준다 */
    public static function together(callable $g): void
    {
        $bad = match (true) {
            $g('live.aiMin') > $g('live.aiMax') => 'AI 참가자 최소가 최대보다 커요',
            $g('live.preMin') * 60 + $g('live.durationSec') > $g('live.periodMin') * 60 => '실시간 경매의 신청 시간과 진행 시간을 더하면 여는 간격보다 길어요',
            $g('live.durationSec') % $g('live.tickSec') !== 0 => '실시간 경매의 진행 시간은 값이 내려가는 간격으로 나누어떨어져야 해요',
            $g('live.aiWinFromPermille') > $g('live.aiWinToPermille') => 'AI가 낙찰하는 때는 이른 쪽이 늦은 쪽보다 클 수 없어요',
            $g('mini.quiz.passScore') > $g('mini.quiz.questions') || $g('mini.easy.passScore') > $g('mini.easy.questions') => '통과 점수가 문제 수보다 커요',
            $g('mini.shoot.tiers.0.0') <= $g('mini.shoot.tiers.1.0') || $g('mini.shoot.tiers.1.0') <= $g('mini.shoot.tiers.2.0') || $g('mini.shoot.tiers.0.0') > $g('mini.shoot.targets') => '격파 등급은 1등급이 가장 많고, 표적 수를 넘을 수 없어요',
            $g('adPoints.minOrder') > $g('adPoints.maxOrder') => '광고 포인트 충전 최소가 최대보다 커요',
            $g('rules.giftMin') > $g('rules.giftMax') || $g('rules.giftMax') > $g('rules.giftDay') && $g('rules.giftDay') > 0 || $g('rules.giftDay') > $g('rules.giftMonth') => '포인트 선물은 최소, 최대, 하루, 한 달 순서로 커야 해요',
            $g('grade.1') >= $g('grade.2') || $g('grade.2') >= $g('grade.3') || $g('grade.3') >= $g('grade.4') || $g('grade.4') >= $g('grade.5') => '등급은 뒤로 갈수록 더 많이 모아야 해요',
            default => null,
        };
        if ($bad !== null) throw ApiError::badRequest('BAD_POLICY', $bad);
    }
}
