/**
 * 악보로 부르기의 처음 곡. 저작권 보호 기간이 끝난 노래만 담는다(지은이가 1962년 이전에 세상을 떠났거나 옛 민요). 번역한 노랫말은 옮긴 사람의 권리가 따로 있어 처음 말 그대로 둔다.
 * 음표는 직접 적었고, 반주는 앱이 그 자리에서 소리로 만든다(음원 파일 없음). 한 줄이 노랫말 한 줄이다.
 * lines의 앞은 음이름과 옥타브:박(안 쓰면 1박), 뒤는 음마다 노랫말 한 마디. '~'는 앞 말을 이어 부르고, 끝에 '-'가 붙으면 다음 마디와 한 낱말이다. pick은 첫 마디 앞의 박 수
 */
export interface MrSong { id: string; title: string; by: string; bpm: number; beats: number; pick: number; chordBeats: number; chords: string; lines: [string, string][] }
export const MR_SONGS: MrSong[] = [
  { id: 'arirang', title: '아리랑', by: '우리 민요', bpm: 84, beats: 3, pick: 0, chordBeats: 3, chords: 'F F F F F C F F F C F F F C F F', lines: [
    ['C4:1.5 D4:.5 C4:.5 D4:.5 F4:1.5 G4:.5 F4:.5 G4:.5 A4 G4:.5 A4:.5 F4:.5 D4:.5', '아- ~ 리- 랑 아- ~ 리- 랑 아- 라- ~ 리- 요'],
    ['C4:1.5 D4:.5 C4:.5 D4:.5 F4:1.5 G4:.5 F4:.5 G4:.5 A4:.5 G4:.5 F4:.5 D4:.5 C4:.5 D4:.5 F4:1.5 G4:.5 F4 F4:3', '아- ~ 리- 랑 고- ~ 개- 로 넘- ~ 어- ~ ~ ~ 간- ~ ~ 다'],
    ['C5:2 C5 C5 A4 G4 A4 G4:.5 A4:.5 F4:.5 D4:.5', '나- 를 버- 리- 고 가- 시- 는 님- 은'],
    ['C4:1.5 D4:.5 C4:.5 D4:.5 F4:1.5 G4:.5 F4:.5 G4:.5 A4:.5 G4:.5 F4:.5 D4:.5 C4:.5 D4:.5 F4:1.5 G4:.5 F4 F4:3', '십- ~ 리- 도 못- ~ 가- 서 발- ~ 병- ~ ~ ~ 난- ~ ~ 다'],
  ] },
  { id: 'twinkle', title: 'Twinkle, Twinkle, Little Star', by: '프랑스 옛 가락, 제인 테일러 시', bpm: 100, beats: 4, pick: 0, chordBeats: 2, chords: 'C C F C F C G C C F C G C F C G C C F C F C G C', lines: [
    ['C4 C4 G4 G4 A4 A4 G4:2', 'Twin- kle twin- kle lit- tle star'],
    ['F4 F4 E4 E4 D4 D4 C4:2', 'how I won- der what you are'],
    ['G4 G4 F4 F4 E4 E4 D4:2', 'Up a- bove the world so high'],
    ['G4 G4 F4 F4 E4 E4 D4:2', 'like a dia- mond in the sky'],
    ['C4 C4 G4 G4 A4 A4 G4:2', 'Twin- kle twin- kle lit- tle star'],
    ['F4 F4 E4 E4 D4 D4 C4:2', 'how I won- der what you are'],
  ] },
  { id: 'amazing', title: 'Amazing Grace', by: '미국 옛 가락, 존 뉴턴 시', bpm: 84, beats: 3, pick: 1, chordBeats: 3, chords: 'F F Bb F F C C C F F Bb F F C F F', lines: [
    ['C4 F4:2 A4:.5 F4:.5 A4:2 G4 F4:2 D4 C4:2', 'A- ma- zing ~ grace how sweet the sound'],
    ['C4 F4:2 A4:.5 F4:.5 A4:2 G4 C5:5', 'that saved a ~ wretch like me'],
    ['A4 C5:2 A4:.5 F4:.5 A4:2 G4 F4:2 D4 C4:2', 'I once was ~ lost but now am found'],
    ['C4 F4:2 A4:.5 F4:.5 A4:2 G4 F4:5', 'was blind but ~ now I see'],
  ] },
  { id: 'silent', title: 'Silent Night', by: '프란츠 그루버, 존 영 옮김', bpm: 92, beats: 3, pick: 0, chordBeats: 3, chords: 'C C C C G G C C F F C C F F C C G G C C C G C C', lines: [
    ['G4:1.5 A4:.5 G4 E4:3 G4:1.5 A4:.5 G4 E4:3', 'Si- ~ lent night ho- ~ ly night'],
    ['D5:2 D5 B4:3 C5:2 C5 G4:3', 'all is calm all is bright'],
    ['A4:2 A4 C5:1.5 B4:.5 A4 G4:1.5 A4:.5 G4 E4:3', 'Round yon vir- ~ gin mo- ther and child'],
    ['A4:2 A4 C5:1.5 B4:.5 A4 G4:1.5 A4:.5 G4 E4:3', 'Ho- ly in- fant so ten- der and mild'],
    ['D5:2 D5 F5:1.5 D5:.5 B4 C5:3 E5:3', 'Sleep in hea- ven- ly peace ~'],
    ['C5:1.5 G4:.5 E4 G4:1.5 F4:.5 D4 C4:6', 'sleep ~ in hea- ven- ly peace'],
  ] },
  { id: 'jingle', title: 'Jingle Bells', by: '제임스 피어폰트', bpm: 120, beats: 4, pick: 0, chordBeats: 4, chords: 'C C C C F C D G C C C C F C G C', lines: [
    ['E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:.5 E4:4', 'Jin- gle bells jin- gle bells jin- gle all the way'],
    ['F4 F4 F4:1.5 F4:.5 F4 E4 E4 E4:.5 E4:.5 E4 D4 D4 E4 D4:2 G4:2', 'Oh what fun it is to ride in a one- horse o- pen sleigh hey'],
    ['E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:.5 E4:4', 'Jin- gle bells jin- gle bells jin- gle all the way'],
    ['F4 F4 F4:1.5 F4:.5 F4 E4 E4 E4:.5 E4:.5 G4 G4 F4 D4 C4:4', 'Oh what fun it is to ride in a one- horse o- pen sleigh'],
  ] },
  { id: 'auld', title: 'Auld Lang Syne', by: '스코틀랜드 옛 가락, 로버트 번스 시', bpm: 96, beats: 4, pick: 1, chordBeats: 4, chords: 'F C F Bb F C Bb F F C F Bb F C Bb F', lines: [
    ['C4 F4:1.5 F4:.5 F4 A4 G4:1.5 F4:.5 G4', 'Should auld ac- quain- tance be for- got'],
    ['A4 F4:1.5 F4:.5 A4 C5 D5:3', 'and ne- ver brought to mind'],
    ['D5 C5:1.5 A4:.5 A4 F4 G4:1.5 F4:.5 G4', 'Should auld ac- quain- tance be for- got'],
    ['A4 F4:1.5 D4:.5 D4 C4 F4:3', 'and days of auld lang syne'],
    ['D5 C5:1.5 A4:.5 A4 F4 G4:1.5 F4:.5 G4', 'For auld ~ lang ~ syne my dear'],
    ['D5 C5:1.5 A4:.5 A4 C5 D5:3', 'for auld ~ lang ~ syne'],
    ['D5 C5:1.5 A4:.5 A4 F4 G4:1.5 F4:.5 G4', 'we\'ll take a cup o\' kind- ness yet'],
    ['A4 F4:1.5 D4:.5 D4 C4 F4:3', 'for days of auld lang syne'],
  ] },
  { id: 'birthday', title: 'Happy Birthday', by: '힐 자매', bpm: 104, beats: 3, pick: 1, chordBeats: 3, chords: 'C G G C C F C C', lines: [
    ['G4:.75 G4:.25 A4 G4 C5 B4:2', 'Hap- py birth- day to you'],
    ['G4:.75 G4:.25 A4 G4 D5 C5:2', 'hap- py birth- day to you'],
    ['G4:.75 G4:.25 G5 E5 C5 B4 A4', 'Hap- py birth- day my dear friend'],
    ['F5:.75 F5:.25 E5 C5 D5 C5:2', 'hap- py birth- day to you'],
  ] },
  { id: 'ode', title: 'An die Freude', by: '베토벤, 실러 시', bpm: 112, beats: 4, pick: 0, chordBeats: 4, chords: 'C G C G C G C C', lines: [
    ['E4 E4 F4 G4 G4 F4 E4 D4', 'Freu- de schö- ner Göt- ter- fun- ken'],
    ['C4 C4 D4 E4 E4:1.5 D4:.5 D4:2', 'Toch- ter aus E- ly- si- um'],
    ['E4 E4 F4 G4 G4 F4 E4 D4', 'wir be- tre- ten feu- er- trun- ken'],
    ['C4 C4 D4 E4 D4:1.5 C4:.5 C4:2', 'Himm- li- sche dein Hei- lig- tum'],
  ] },
  { id: 'susanna', title: 'Oh! Susanna', by: '스티븐 포스터', bpm: 120, beats: 4, pick: 1, chordBeats: 4, chords: 'C C C G C C G C F F C G C C G C', lines: [
    ['C4:.5 D4:.5 E4 G4 G4:1.5 A4:.5 G4 E4 C4:1.5 D4:.5 E4 E4 D4 C4 D4:3', 'Oh I come from Al- a- ba- ma with my ban- jo on my knee'],
    ['C4:.5 D4:.5 E4 G4 G4:1.5 A4:.5 G4 E4 C4:1.5 D4:.5 E4 E4 D4 D4 C4:4', 'I\'m ~ going to Lou\'- si- a- na my ~ true love for to see'],
    ['F4:2 F4:2 A4 A4:2 A4 G4 G4 E4 C4 D4:3', 'Oh Su- san- na oh don\'t you cry for me'],
    ['C4:.5 D4:.5 E4 G4 G4:1.5 A4:.5 G4 E4 C4:1.5 D4:.5 E4 E4 D4 D4 C4:3', 'for I come from Al- a- ba- ma with my ban- jo on my knee'],
  ] },
  { id: 'wish', title: 'We Wish You a Merry Christmas', by: '영국 옛 노래', bpm: 132, beats: 3, pick: 1, chordBeats: 3, chords: 'C F D G E Am G C C G D G C C G C', lines: [
    ['G4 C5 C5:.5 D5:.5 C5:.5 B4:.5 A4 A4', 'We wish you a mer- ry Christ- mas'],
    ['A4 D5 D5:.5 E5:.5 D5:.5 C5:.5 B4 G4', 'we wish you a mer- ry Christ- mas'],
    ['G4 E5 E5:.5 F5:.5 E5:.5 D5:.5 C5 A4', 'we wish you a mer- ry Christ- mas'],
    ['G4:.5 G4:.5 A4 D5 B4 C5:2', 'and a hap- py new year'],
    ['G4 C5 C5 C5 B4:2 B4 C5 B4 A4 G4:2', 'Good ti- dings we bring to you and your kin'],
    ['D5 E5 D5 C5 G5 G4 G4:.5 G4:.5 A4 D5 B4 C5:2', 'good ti- dings for Christ- mas and a hap- py new year'],
  ] },
  { id: 'joy', title: 'Joy to the World', by: '헨델 가락, 아이작 와츠 시', bpm: 96, beats: 4, pick: 0, chordBeats: 4, chords: 'C C F C C C G C G C', lines: [
    ['C5 B4:.75 A4:.25 G4:1.5 F4:.5 E4 D4 C4:1.5', 'Joy to the world the Lord is come'],
    ['G4:.5 A4:1.5 A4:.5 B4:1.5 B4:.5 C5:1.5', 'let earth re- ceive her King'],
    ['C5:.5 C5:.5 B4:.5 A4:.5 G4:.5 G4:.75 F4:.25 E4:.5', 'let ev- ~ \'ry ~ heart ~ ~'],
    ['C5:.5 C5:.5 B4:.5 A4:.5 G4:.5 G4:.75 F4:.25 E4:.5', 'pre- pare ~ Him ~ room ~ ~'],
    ['E4:.5 E4:.5 E4:.5 E4:.5 E4:.25 F4:.25 G4:1.5', 'and hea- ven and na- ture sing'],
    ['F4:.25 E4:.25 D4:.5 D4:.5 D4:.5 D4:.25 E4:.25 F4:1.5', 'and ~ hea- ven and na- ture sing'],
    ['E4:.25 D4:.25 C4:.5 C5 A4:.5 G4:.75 F4:.25 E4:.5 F4:.5 E4 D4 C4:2', 'and ~ hea- ven and hea- ~ ven and na- ture sing'],
  ] },
];
