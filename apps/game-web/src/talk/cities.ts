/** 세계 시계 도시표. 한 줄은 "나라 시간대 한국어=영어,한국어=영어". 나라 이름과 지금 시각은 기기의 Intl이 만든다. 도시를 더하려면 그 나라 줄에 이어 적는다 */
const TABLE = `KR Asia/Seoul 서울=Seoul,부산=Busan,인천=Incheon,대구=Daegu,대전=Daejeon,광주=Gwangju,울산=Ulsan,세종=Sejong,수원=Suwon,춘천=Chuncheon,강릉=Gangneung,청주=Cheongju,전주=Jeonju,창원=Changwon,포항=Pohang,여수=Yeosu,제주=Jeju
KP Asia/Pyongyang 평양=Pyongyang
JP Asia/Tokyo 도쿄=Tokyo,오사카=Osaka,교토=Kyoto,후쿠오카=Fukuoka,삿포로=Sapporo,나고야=Nagoya,요코하마=Yokohama,고베=Kobe,히로시마=Hiroshima,센다이=Sendai,나가사키=Nagasaki,오키나와=Okinawa
CN Asia/Shanghai 베이징=Beijing,상하이=Shanghai,광저우=Guangzhou,선전=Shenzhen,톈진=Tianjin,충칭=Chongqing,청두=Chengdu,항저우=Hangzhou,난징=Nanjing,우한=Wuhan,시안=Xi'an,칭다오=Qingdao,다롄=Dalian,선양=Shenyang,창춘=Changchun,하얼빈=Harbin,옌지=Yanji,샤먼=Xiamen,쿤밍=Kunming
CN Asia/Urumqi 우루무치=Urumqi
HK Asia/Hong_Kong 홍콩=Hong Kong
MO Asia/Macau 마카오=Macau
TW Asia/Taipei 타이베이=Taipei,가오슝=Kaohsiung,타이중=Taichung,타이난=Tainan
MN Asia/Ulaanbaatar 울란바토르=Ulaanbaatar
MN Asia/Hovd 호브드=Hovd
PH Asia/Manila 마닐라=Manila,세부=Cebu,다바오=Davao,앙헬레스=Angeles,바기오=Baguio,보라카이=Boracay
VN Asia/Ho_Chi_Minh 호찌민=Ho Chi Minh City,하노이=Hanoi,다낭=Da Nang,하이퐁=Hai Phong,나트랑=Nha Trang,후에=Hue,달랏=Da Lat,껀터=Can Tho
TH Asia/Bangkok 방콕=Bangkok,치앙마이=Chiang Mai,푸껫=Phuket,파타야=Pattaya
LA Asia/Vientiane 비엔티안=Vientiane,루앙프라방=Luang Prabang
KH Asia/Phnom_Penh 프놈펜=Phnom Penh,시엠레아프=Siem Reap
MM Asia/Yangon 양곤=Yangon,만달레이=Mandalay,네피도=Naypyidaw
MY Asia/Kuala_Lumpur 쿠알라룸푸르=Kuala Lumpur,페낭=Penang,조호르바루=Johor Bahru
MY Asia/Kuching 코타키나발루=Kota Kinabalu,쿠칭=Kuching
SG Asia/Singapore 싱가포르=Singapore
BN Asia/Brunei 반다르스리브가완=Bandar Seri Begawan
ID Asia/Jakarta 자카르타=Jakarta,수라바야=Surabaya,반둥=Bandung,메단=Medan,족자카르타=Yogyakarta
ID Asia/Pontianak 폰티아낙=Pontianak
ID Asia/Makassar 발리 덴파사르=Denpasar (Bali),마카사르=Makassar
ID Asia/Jayapura 자야푸라=Jayapura
TL Asia/Dili 딜리=Dili
IN Asia/Kolkata 뉴델리=New Delhi,뭄바이=Mumbai,벵갈루루=Bengaluru,첸나이=Chennai,콜카타=Kolkata,하이데라바드=Hyderabad,푸네=Pune,아마다바드=Ahmedabad,자이푸르=Jaipur
PK Asia/Karachi 카라치=Karachi,이슬라마바드=Islamabad,라호르=Lahore
BD Asia/Dhaka 다카=Dhaka,치타공=Chittagong
LK Asia/Colombo 콜롬보=Colombo
NP Asia/Kathmandu 카트만두=Kathmandu,포카라=Pokhara
BT Asia/Thimphu 팀푸=Thimphu
MV Indian/Maldives 말레=Male
AF Asia/Kabul 카불=Kabul
KZ Asia/Almaty 알마티=Almaty,아스타나=Astana
KZ Asia/Qyzylorda 크질로르다=Kyzylorda
KZ Asia/Qostanay 코스타나이=Kostanay
KZ Asia/Aqtobe 악토베=Aktobe
KZ Asia/Aqtau 악타우=Aktau
KZ Asia/Atyrau 아티라우=Atyrau
KZ Asia/Oral 오랄=Oral
UZ Asia/Tashkent 타슈켄트=Tashkent
UZ Asia/Samarkand 사마르칸트=Samarkand,부하라=Bukhara
KG Asia/Bishkek 비슈케크=Bishkek
TJ Asia/Dushanbe 두샨베=Dushanbe
TM Asia/Ashgabat 아시가바트=Ashgabat
IR Asia/Tehran 테헤란=Tehran,이스파한=Isfahan
IQ Asia/Baghdad 바그다드=Baghdad,바스라=Basra,아르빌=Erbil
SY Asia/Damascus 다마스쿠스=Damascus,알레포=Aleppo
LB Asia/Beirut 베이루트=Beirut
JO Asia/Amman 암만=Amman
IL Asia/Jerusalem 예루살렘=Jerusalem,텔아비브=Tel Aviv,하이파=Haifa
PS Asia/Gaza 가자=Gaza
PS Asia/Hebron 라말라=Ramallah,헤브론=Hebron
SA Asia/Riyadh 리야드=Riyadh,제다=Jeddah,메카=Mecca,메디나=Medina
AE Asia/Dubai 두바이=Dubai,아부다비=Abu Dhabi,샤르자=Sharjah
QA Asia/Qatar 도하=Doha
KW Asia/Kuwait 쿠웨이트시티=Kuwait City
BH Asia/Bahrain 마나마=Manama
OM Asia/Muscat 무스카트=Muscat
YE Asia/Aden 사나=Sanaa,아덴=Aden
TR Europe/Istanbul 이스탄불=Istanbul,앙카라=Ankara,이즈미르=Izmir,안탈리아=Antalya
CY Asia/Nicosia 니코시아=Nicosia
CY Asia/Famagusta 파마구스타=Famagusta
GE Asia/Tbilisi 트빌리시=Tbilisi
AM Asia/Yerevan 예레반=Yerevan
AZ Asia/Baku 바쿠=Baku
RU Europe/Moscow 모스크바=Moscow,상트페테르부르크=Saint Petersburg,카잔=Kazan,소치=Sochi
RU Europe/Kaliningrad 칼리닌그라드=Kaliningrad
RU Europe/Samara 사마라=Samara
RU Europe/Volgograd 볼고그라드=Volgograd
RU Europe/Saratov 사라토프=Saratov
RU Europe/Astrakhan 아스트라한=Astrakhan
RU Europe/Ulyanovsk 울리야놉스크=Ulyanovsk
RU Europe/Kirov 키로프=Kirov
RU Asia/Yekaterinburg 예카테린부르크=Yekaterinburg
RU Asia/Omsk 옴스크=Omsk
RU Asia/Novosibirsk 노보시비르스크=Novosibirsk
RU Asia/Barnaul 바르나울=Barnaul
RU Asia/Tomsk 톰스크=Tomsk
RU Asia/Novokuznetsk 노보쿠즈네츠크=Novokuznetsk
RU Asia/Krasnoyarsk 크라스노야르스크=Krasnoyarsk
RU Asia/Irkutsk 이르쿠츠크=Irkutsk
RU Asia/Chita 치타=Chita
RU Asia/Yakutsk 야쿠츠크=Yakutsk
RU Asia/Khandyga 한디가=Khandyga
RU Asia/Vladivostok 블라디보스토크=Vladivostok,하바롭스크=Khabarovsk
RU Asia/Ust-Nera 우스티네라=Ust-Nera
RU Asia/Sakhalin 유즈노사할린스크=Yuzhno-Sakhalinsk
RU Asia/Magadan 마가단=Magadan
RU Asia/Srednekolymsk 스레드네콜림스크=Srednekolymsk
RU Asia/Kamchatka 캄차카=Petropavlovsk-Kamchatsky
RU Asia/Anadyr 아나디리=Anadyr
GB Europe/London 런던=London,맨체스터=Manchester,리버풀=Liverpool,버밍엄=Birmingham,에든버러=Edinburgh,글래스고=Glasgow,카디프=Cardiff,벨파스트=Belfast,옥스퍼드=Oxford,케임브리지=Cambridge
IE Europe/Dublin 더블린=Dublin,코크=Cork
FR Europe/Paris 파리=Paris,마르세유=Marseille,리옹=Lyon,니스=Nice,툴루즈=Toulouse,보르도=Bordeaux,스트라스부르=Strasbourg,칸=Cannes
DE Europe/Berlin 베를린=Berlin,프랑크푸르트=Frankfurt,뮌헨=Munich,함부르크=Hamburg,쾰른=Cologne,뒤셀도르프=Dusseldorf,슈투트가르트=Stuttgart,라이프치히=Leipzig
DE Europe/Busingen 뷔징겐=Busingen
IT Europe/Rome 로마=Rome,밀라노=Milan,베네치아=Venice,피렌체=Florence,나폴리=Naples,토리노=Turin,팔레르모=Palermo
ES Europe/Madrid 마드리드=Madrid,바르셀로나=Barcelona,세비야=Seville,발렌시아=Valencia,그라나다=Granada,빌바오=Bilbao
ES Africa/Ceuta 세우타=Ceuta
ES Atlantic/Canary 카나리아 라스팔마스=Las Palmas
PT Europe/Lisbon 리스본=Lisbon,포르투=Porto
PT Atlantic/Madeira 마데이라 푼샬=Funchal
PT Atlantic/Azores 아조레스 폰타델가다=Ponta Delgada
NL Europe/Amsterdam 암스테르담=Amsterdam,로테르담=Rotterdam,헤이그=The Hague
BE Europe/Brussels 브뤼셀=Brussels,안트베르펜=Antwerp
LU Europe/Luxembourg 룩셈부르크=Luxembourg
CH Europe/Zurich 취리히=Zurich,제네바=Geneva,베른=Bern,바젤=Basel,인터라켄=Interlaken
LI Europe/Vaduz 파두츠=Vaduz
AT Europe/Vienna 빈=Vienna,잘츠부르크=Salzburg,인스브루크=Innsbruck
CZ Europe/Prague 프라하=Prague,브르노=Brno
SK Europe/Bratislava 브라티슬라바=Bratislava
PL Europe/Warsaw 바르샤바=Warsaw,크라쿠프=Krakow,브로츠와프=Wroclaw,그단스크=Gdansk
HU Europe/Budapest 부다페스트=Budapest
RO Europe/Bucharest 부쿠레슈티=Bucharest
BG Europe/Sofia 소피아=Sofia
GR Europe/Athens 아테네=Athens,테살로니키=Thessaloniki,산토리니=Santorini
AL Europe/Tirane 티라나=Tirana
MK Europe/Skopje 스코페=Skopje
RS Europe/Belgrade 베오그라드=Belgrade
XK Europe/Belgrade 프리슈티나=Pristina
ME Europe/Podgorica 포드고리차=Podgorica
BA Europe/Sarajevo 사라예보=Sarajevo
HR Europe/Zagreb 자그레브=Zagreb,두브로브니크=Dubrovnik,스플리트=Split
SI Europe/Ljubljana 류블랴나=Ljubljana
MT Europe/Malta 발레타=Valletta
SM Europe/San_Marino 산마리노=San Marino
VA Europe/Vatican 바티칸=Vatican City
MC Europe/Monaco 모나코=Monaco
AD Europe/Andorra 안도라라베야=Andorra la Vella
GI Europe/Gibraltar 지브롤터=Gibraltar
DK Europe/Copenhagen 코펜하겐=Copenhagen
SE Europe/Stockholm 스톡홀름=Stockholm,예테보리=Gothenburg,말뫼=Malmo
NO Europe/Oslo 오슬로=Oslo,베르겐=Bergen,트롬쇠=Tromso
FI Europe/Helsinki 헬싱키=Helsinki,로바니에미=Rovaniemi
AX Europe/Mariehamn 마리에함=Mariehamn
IS Atlantic/Reykjavik 레이캬비크=Reykjavik
FO Atlantic/Faroe 토르스하운=Torshavn
SJ Arctic/Longyearbyen 롱위에아르뷔엔=Longyearbyen
EE Europe/Tallinn 탈린=Tallinn
LV Europe/Riga 리가=Riga
LT Europe/Vilnius 빌뉴스=Vilnius
BY Europe/Minsk 민스크=Minsk
UA Europe/Kyiv 키이우=Kyiv,리비우=Lviv,오데사=Odesa,하르키우=Kharkiv
UA Europe/Simferopol 심페로폴=Simferopol
MD Europe/Chisinau 키시너우=Chisinau
IM Europe/Isle_of_Man 더글러스=Douglas
JE Europe/Jersey 세인트헬리어=Saint Helier
GG Europe/Guernsey 세인트피터포트=Saint Peter Port
US America/New_York 뉴욕=New York,워싱턴 D.C.=Washington D.C.,보스턴=Boston,필라델피아=Philadelphia,애틀랜타=Atlanta,마이애미=Miami,올랜도=Orlando,샬럿=Charlotte,피츠버그=Pittsburgh,클리블랜드=Cleveland
US America/Detroit 디트로이트=Detroit
US America/Kentucky/Louisville 루이빌=Louisville
US America/Kentucky/Monticello 몬티셀로=Monticello (Kentucky)
US America/Indiana/Indianapolis 인디애나폴리스=Indianapolis
US America/Indiana/Vincennes 빈센스=Vincennes
US America/Indiana/Winamac 위너맥=Winamac
US America/Indiana/Marengo 머렝고=Marengo
US America/Indiana/Petersburg 피터즈버그=Petersburg (Indiana)
US America/Indiana/Vevay 비베이=Vevay
US America/Indiana/Tell_City 텔시티=Tell City
US America/Indiana/Knox 녹스=Knox
US America/Chicago 시카고=Chicago,댈러스=Dallas,휴스턴=Houston,오스틴=Austin,샌안토니오=San Antonio,미니애폴리스=Minneapolis,뉴올리언스=New Orleans,내슈빌=Nashville,캔자스시티=Kansas City,세인트루이스=St. Louis,밀워키=Milwaukee
US America/Menominee 메노미니=Menominee
US America/North_Dakota/Center 센터=Center (North Dakota)
US America/North_Dakota/New_Salem 뉴세일럼=New Salem
US America/North_Dakota/Beulah 뷸라=Beulah
US America/Denver 덴버=Denver,솔트레이크시티=Salt Lake City,앨버커키=Albuquerque
US America/Boise 보이시=Boise
US America/Phoenix 피닉스=Phoenix,투손=Tucson
US America/Los_Angeles 로스앤젤레스=Los Angeles,샌프란시스코=San Francisco,시애틀=Seattle,라스베이거스=Las Vegas,샌디에이고=San Diego,새너제이=San Jose (California),포틀랜드=Portland,새크라멘토=Sacramento
US America/Anchorage 앵커리지=Anchorage
US America/Juneau 주노=Juneau
US America/Sitka 싯카=Sitka
US America/Metlakatla 메틀라카틀라=Metlakatla
US America/Yakutat 야쿠타트=Yakutat
US America/Nome 놈=Nome
US America/Adak 에이댁=Adak
US Pacific/Honolulu 호놀룰루=Honolulu,마우이=Maui
CA America/Toronto 토론토=Toronto,오타와=Ottawa,몬트리올=Montreal,퀘벡시티=Quebec City
CA America/Vancouver 밴쿠버=Vancouver,빅토리아=Victoria (Canada)
CA America/Edmonton 캘거리=Calgary,에드먼턴=Edmonton,밴프=Banff
CA America/Winnipeg 위니펙=Winnipeg
CA America/Regina 리자이나=Regina,새스커툰=Saskatoon
CA America/Swift_Current 스위프트커런트=Swift Current
CA America/Halifax 핼리팩스=Halifax
CA America/Glace_Bay 글레이스베이=Glace Bay
CA America/Moncton 멍크턴=Moncton
CA America/Goose_Bay 구스베이=Goose Bay
CA America/Blanc-Sablon 블랑사블롱=Blanc-Sablon
CA America/St_Johns 세인트존스=St. John's (Canada)
CA America/Iqaluit 이칼루이트=Iqaluit
CA America/Atikokan 애티코칸=Atikokan
CA America/Resolute 레졸루트=Resolute
CA America/Rankin_Inlet 랭킨인렛=Rankin Inlet
CA America/Cambridge_Bay 케임브리지베이=Cambridge Bay
CA America/Inuvik 이누빅=Inuvik
CA America/Creston 크레스턴=Creston
CA America/Dawson_Creek 도슨크리크=Dawson Creek
CA America/Fort_Nelson 포트넬슨=Fort Nelson
CA America/Whitehorse 화이트호스=Whitehorse
CA America/Dawson 도슨=Dawson
MX America/Mexico_City 멕시코시티=Mexico City,과달라하라=Guadalajara
MX America/Cancun 칸쿤=Cancun
MX America/Monterrey 몬테레이=Monterrey
MX America/Merida 메리다=Merida
MX America/Matamoros 마타모로스=Matamoros
MX America/Chihuahua 치와와=Chihuahua
MX America/Ciudad_Juarez 시우다드후아레스=Ciudad Juarez
MX America/Ojinaga 오히나가=Ojinaga
MX America/Mazatlan 마사틀란=Mazatlan
MX America/Bahia_Banderas 푸에르토바야르타 근처 바이아데반데라스=Bahia de Banderas
MX America/Hermosillo 에르모시요=Hermosillo
MX America/Tijuana 티후아나=Tijuana
GT America/Guatemala 과테말라시티=Guatemala City
BZ America/Belize 벨리즈시티=Belize City
SV America/El_Salvador 산살바도르=San Salvador
HN America/Tegucigalpa 테구시갈파=Tegucigalpa
NI America/Managua 마나과=Managua
CR America/Costa_Rica 산호세=San Jose (Costa Rica)
PA America/Panama 파나마시티=Panama City
CU America/Havana 아바나=Havana
JM America/Jamaica 킹스턴=Kingston
HT America/Port-au-Prince 포르토프랭스=Port-au-Prince
DO America/Santo_Domingo 산토도밍고=Santo Domingo,푼타카나=Punta Cana
PR America/Puerto_Rico 산후안=San Juan
BS America/Nassau 나소=Nassau
BM Atlantic/Bermuda 해밀턴=Hamilton
TC America/Grand_Turk 그랜드터크=Grand Turk
KY America/Cayman 조지타운=George Town
TT America/Port_of_Spain 포트오브스페인=Port of Spain
BB America/Barbados 브리지타운=Bridgetown
LC America/St_Lucia 캐스트리스=Castries
VC America/St_Vincent 킹스타운=Kingstown
GD America/Grenada 세인트조지스=St. George's
DM America/Dominica 로조=Roseau
AG America/Antigua 세인트존스=St. John's (Antigua)
KN America/St_Kitts 바스테르=Basseterre
AI America/Anguilla 더밸리=The Valley
MS America/Montserrat 브레이즈=Brades
VG America/Tortola 로드타운=Road Town
VI America/St_Thomas 샬럿아말리에=Charlotte Amalie
GP America/Guadeloupe 푸앵타피트르=Pointe-a-Pitre
MQ America/Martinique 포르드프랑스=Fort-de-France
BL America/St_Barthelemy 구스타비아=Gustavia
MF America/Marigot 마리고=Marigot
SX America/Lower_Princes 필립스버그=Philipsburg
CW America/Curacao 빌렘스타트=Willemstad
AW America/Aruba 오라녜스타트=Oranjestad
BQ America/Kralendijk 크랄렌데이크=Kralendijk
PM America/Miquelon 생피에르=Saint-Pierre
GL America/Nuuk 누크=Nuuk
GL America/Danmarkshavn 단마르크스하운=Danmarkshavn
GL America/Scoresbysund 이토코르토르미트=Ittoqqortoormiit
GL America/Thule 툴레=Thule
CO America/Bogota 보고타=Bogota,메데인=Medellin,카르타헤나=Cartagena
VE America/Caracas 카라카스=Caracas
GY America/Guyana 조지타운=Georgetown
SR America/Paramaribo 파라마리보=Paramaribo
GF America/Cayenne 카옌=Cayenne
EC America/Guayaquil 키토=Quito,과야킬=Guayaquil
EC Pacific/Galapagos 갈라파고스=Galapagos
PE America/Lima 리마=Lima,쿠스코=Cusco
BO America/La_Paz 라파스=La Paz,우유니=Uyuni
BR America/Sao_Paulo 상파울루=Sao Paulo,리우데자네이루=Rio de Janeiro,브라질리아=Brasilia,벨루오리존치=Belo Horizonte,쿠리치바=Curitiba,포르투알레그리=Porto Alegre
BR America/Bahia 사우바도르=Salvador
BR America/Fortaleza 포르탈레자=Fortaleza
BR America/Recife 헤시피=Recife
BR America/Maceio 마세이오=Maceio
BR America/Belem 벨렝=Belem
BR America/Santarem 산타렝=Santarem
BR America/Araguaina 아라과이나=Araguaina
BR America/Campo_Grande 캄푸그란지=Campo Grande
BR America/Cuiaba 쿠이아바=Cuiaba
BR America/Manaus 마나우스=Manaus
BR America/Porto_Velho 포르투벨류=Porto Velho
BR America/Boa_Vista 보아비스타=Boa Vista
BR America/Eirunepe 에이루네페=Eirunepe
BR America/Rio_Branco 히우브랑쿠=Rio Branco
BR America/Noronha 페르난두지노로냐=Fernando de Noronha
PY America/Asuncion 아순시온=Asuncion
UY America/Montevideo 몬테비데오=Montevideo
CL America/Santiago 산티아고=Santiago
CL America/Punta_Arenas 푼타아레나스=Punta Arenas
CL America/Coyhaique 코이아이케=Coyhaique
CL Pacific/Easter 이스터섬=Easter Island
AR America/Argentina/Buenos_Aires 부에노스아이레스=Buenos Aires
AR America/Argentina/Cordoba 코르도바=Cordoba,로사리오=Rosario
AR America/Argentina/Mendoza 멘도사=Mendoza
AR America/Argentina/Salta 살타=Salta,바릴로체=Bariloche
AR America/Argentina/Jujuy 후후이=Jujuy
AR America/Argentina/Tucuman 투쿠만=Tucuman
AR America/Argentina/Catamarca 카타마르카=Catamarca
AR America/Argentina/La_Rioja 라리오하=La Rioja
AR America/Argentina/San_Juan 산후안=San Juan (Argentina)
AR America/Argentina/San_Luis 산루이스=San Luis
AR America/Argentina/Rio_Gallegos 리오가예고스=Rio Gallegos
AR America/Argentina/Ushuaia 우수아이아=Ushuaia
FK Atlantic/Stanley 스탠리=Stanley
GS Atlantic/South_Georgia 그리트비켄=Grytviken
EG Africa/Cairo 카이로=Cairo,알렉산드리아=Alexandria,룩소르=Luxor
LY Africa/Tripoli 트리폴리=Tripoli
TN Africa/Tunis 튀니스=Tunis
DZ Africa/Algiers 알제=Algiers
MA Africa/Casablanca 카사블랑카=Casablanca,마라케시=Marrakesh,라바트=Rabat
EH Africa/El_Aaiun 엘아이운=El Aaiun
SD Africa/Khartoum 하르툼=Khartoum
SS Africa/Juba 주바=Juba
ET Africa/Addis_Ababa 아디스아바바=Addis Ababa
ER Africa/Asmara 아스마라=Asmara
DJ Africa/Djibouti 지부티=Djibouti
SO Africa/Mogadishu 모가디슈=Mogadishu
KE Africa/Nairobi 나이로비=Nairobi,몸바사=Mombasa
UG Africa/Kampala 캄팔라=Kampala
TZ Africa/Dar_es_Salaam 다르에스살람=Dar es Salaam,도도마=Dodoma,잔지바르=Zanzibar
RW Africa/Kigali 키갈리=Kigali
BI Africa/Bujumbura 부줌부라=Bujumbura
CD Africa/Kinshasa 킨샤사=Kinshasa
CD Africa/Lubumbashi 루붐바시=Lubumbashi
CG Africa/Brazzaville 브라자빌=Brazzaville
GA Africa/Libreville 리브르빌=Libreville
GQ Africa/Malabo 말라보=Malabo
CM Africa/Douala 두알라=Douala,야운데=Yaounde
CF Africa/Bangui 방기=Bangui
TD Africa/Ndjamena 은자메나=N'Djamena
NE Africa/Niamey 니아메=Niamey
NG Africa/Lagos 라고스=Lagos,아부자=Abuja
BJ Africa/Porto-Novo 코토누=Cotonou,포르토노보=Porto-Novo
TG Africa/Lome 로메=Lome
GH Africa/Accra 아크라=Accra
CI Africa/Abidjan 아비장=Abidjan
BF Africa/Ouagadougou 와가두구=Ouagadougou
ML Africa/Bamako 바마코=Bamako
SN Africa/Dakar 다카르=Dakar
GM Africa/Banjul 반줄=Banjul
GW Africa/Bissau 비사우=Bissau
GN Africa/Conakry 코나크리=Conakry
SL Africa/Freetown 프리타운=Freetown
LR Africa/Monrovia 몬로비아=Monrovia
MR Africa/Nouakchott 누악쇼트=Nouakchott
CV Atlantic/Cape_Verde 프라이아=Praia
ST Africa/Sao_Tome 상투메=Sao Tome
SH Atlantic/St_Helena 제임스타운=Jamestown
AO Africa/Luanda 루안다=Luanda
ZM Africa/Lusaka 루사카=Lusaka
ZW Africa/Harare 하라레=Harare
MW Africa/Blantyre 블랜타이어=Blantyre,릴롱궤=Lilongwe
MZ Africa/Maputo 마푸투=Maputo
BW Africa/Gaborone 가보로네=Gaborone
NA Africa/Windhoek 빈트후크=Windhoek
ZA Africa/Johannesburg 요하네스버그=Johannesburg,케이프타운=Cape Town,더반=Durban,프리토리아=Pretoria
LS Africa/Maseru 마세루=Maseru
SZ Africa/Mbabane 음바바네=Mbabane
MG Indian/Antananarivo 안타나나리보=Antananarivo
MU Indian/Mauritius 포트루이스=Port Louis
SC Indian/Mahe 빅토리아=Victoria (Seychelles)
KM Indian/Comoro 모로니=Moroni
YT Indian/Mayotte 마무주=Mamoudzou
RE Indian/Reunion 생드니=Saint-Denis
IO Indian/Chagos 디에고가르시아=Diego Garcia
CX Indian/Christmas 플라잉피시코브=Flying Fish Cove
CC Indian/Cocos 웨스트아일랜드=West Island
TF Indian/Kerguelen 포르토프랑세=Port-aux-Francais
AU Australia/Sydney 시드니=Sydney,캔버라=Canberra,뉴캐슬=Newcastle
AU Australia/Melbourne 멜버른=Melbourne
AU Australia/Brisbane 브리즈번=Brisbane,골드코스트=Gold Coast,케언스=Cairns
AU Australia/Lindeman 린더먼섬=Lindeman Island
AU Australia/Adelaide 애들레이드=Adelaide
AU Australia/Darwin 다윈=Darwin
AU Australia/Broken_Hill 브로컨힐=Broken Hill
AU Australia/Perth 퍼스=Perth
AU Australia/Eucla 유클라=Eucla
AU Australia/Hobart 호바트=Hobart
AU Australia/Lord_Howe 로드하우섬=Lord Howe Island
AU Antarctica/Macquarie 매쿼리섬=Macquarie Island
NF Pacific/Norfolk 노퍽섬 킹스턴=Kingston (Norfolk Island)
NZ Pacific/Auckland 오클랜드=Auckland,웰링턴=Wellington,크라이스트처치=Christchurch,퀸스타운=Queenstown
NZ Pacific/Chatham 채텀제도=Chatham Islands
PG Pacific/Port_Moresby 포트모르즈비=Port Moresby
PG Pacific/Bougainville 부건빌=Bougainville
FJ Pacific/Fiji 수바=Suva,난디=Nadi
SB Pacific/Guadalcanal 호니아라=Honiara
VU Pacific/Efate 포트빌라=Port Vila
NC Pacific/Noumea 누메아=Noumea
GU Pacific/Guam 괌 하갓냐=Hagatna (Guam)
MP Pacific/Saipan 사이판=Saipan
PW Pacific/Palau 코로르=Koror
FM Pacific/Pohnpei 팔리키르=Palikir
FM Pacific/Chuuk 추크=Chuuk
FM Pacific/Kosrae 코스라에=Kosrae
MH Pacific/Majuro 마주로=Majuro
MH Pacific/Kwajalein 콰절레인=Kwajalein
NR Pacific/Nauru 야렌=Yaren
KI Pacific/Tarawa 타라와=Tarawa
KI Pacific/Kanton 칸톤섬=Kanton
KI Pacific/Kiritimati 키리티마티=Kiritimati
TV Pacific/Funafuti 푸나푸티=Funafuti
WF Pacific/Wallis 마타우투=Mata-Utu
WS Pacific/Apia 아피아=Apia
AS Pacific/Pago_Pago 파고파고=Pago Pago
TO Pacific/Tongatapu 누쿠알로파=Nuku'alofa
NU Pacific/Niue 알로피=Alofi
CK Pacific/Rarotonga 아바루아=Avarua
TK Pacific/Fakaofo 파카오포=Fakaofo
PF Pacific/Tahiti 타히티 파페에테=Papeete (Tahiti),보라보라=Bora Bora
PF Pacific/Marquesas 마르키즈제도=Marquesas Islands
PF Pacific/Gambier 강비에제도=Gambier Islands
PN Pacific/Pitcairn 애덤스타운=Adamstown
UM Pacific/Midway 미드웨이섬=Midway
UM Pacific/Wake 웨이크섬=Wake Island
AQ Antarctica/McMurdo 맥머도 기지=McMurdo Station
AQ Antarctica/Troll 트롤 기지=Troll Station
AQ Antarctica/Palmer 파머 기지=Palmer Station
AQ Antarctica/Rothera 로데라 기지=Rothera Station
AQ Antarctica/Syowa 쇼와 기지=Syowa Station
AQ Antarctica/Mawson 모슨 기지=Mawson Station
AQ Antarctica/Vostok 보스토크 기지=Vostok Station
AQ Antarctica/Casey 케이시 기지=Casey Station
AQ Antarctica/Davis 데이비스 기지=Davis Station
AQ Antarctica/DumontDUrville 뒤몽뒤르빌 기지=Dumont d'Urville Station`;

export interface City { id: string; cc: string; tz: string; ko: string; en: string }
export const WORLD: City[] = TABLE.split('\n').flatMap((line) => {
  const [, cc, tz, names] = /^(\S+) (\S+) (.+)$/.exec(line)!;
  return names!.split(',').map((x) => { const [ko, en] = x.split('=') as [string, string]; return { id: `${cc}:${en}`, cc: cc!, tz: tz!, ko, en }; });
});
/** 저장된 값에서 도시 찾기. 예전에는 시간대 이름(Asia/Tokyo)만 적었다 */
const OLD: Record<string, string> = { 'Asia/Shanghai': 'CN:Beijing', 'Asia/Kolkata': 'IN:New Delhi' };
export const cityOf = (id: string): City | undefined => WORLD.find((x) => x.id === (OLD[id] ?? id)) ?? WORLD.find((x) => x.tz === id);
/** 오래된 휴대폰이 아직 모르는 시간대 이름은 같은 시각의 옛 이름으로 */
const SAME: Record<string, string> = { 'Europe/Kyiv': 'Europe/Kiev', 'America/Nuuk': 'America/Godthab', 'Pacific/Kanton': 'Pacific/Enderbury', 'America/Ciudad_Juarez': 'America/Ojinaga', 'America/Coyhaique': 'America/Punta_Arenas', 'Asia/Qostanay': 'Asia/Almaty' };
export const clockOf = (tz: string, lang: string, opt: Intl.DateTimeFormatOptions): ((at: number) => string) => {
  for (const timeZone of [tz, SAME[tz]]) if (timeZone) try { const f = new Intl.DateTimeFormat(lang, { ...opt, timeZone }); return (at) => f.format(at); } catch { /* 다음 이름 */ }
  return () => '-';
};
const flat = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/[\s.'()-]/g, '');
/** 도시 이름(한국어·영어), 나라 이름 어느 쪽으로 쳐도 찾는다 */
export const findCities = (q: string, country: (cc: string) => string): City[] => { const k = flat(q); return k ? WORLD.filter((x) => [x.ko, x.en, country(x.cc)].some((s) => flat(s).includes(k))) : []; };
