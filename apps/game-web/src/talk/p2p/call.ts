/**
 * 음성·영상 통화 한 건. 사람마다 직접 이어지는 그물 모양이라 서버에 방송 장비가 없어도 된다 (음성 8명, 영상 4명까지).
 *   건 사람: ring → 받은 사람: join → 이미 통화 중인 기기가 새 기기에게 offer
 */
import { newId, type Sig } from './signal.ts';
import { Link, type Out } from './rtc.ts';

export const CALL_MAX = { audio: 8, video: 4 } as const, RING_MS = 45_000;
export interface Net { me: string; dev: string; send(to: readonly string[], s: Omit<Sig, 'dev'>): Promise<unknown>; peer(): Promise<RTCPeerConnection> }
export interface Seat { user: string; dev: string; stream: MediaStream; state: RTCPeerConnectionState | 'new'; mic: boolean; cam: boolean; pc: RTCPeerConnection }
export type EndWhy = 'me' | 'left' | 'declined' | 'busy' | 'missed' | 'failed' | 'elsewhere';
type Media = { audio: MediaStreamTrack | null; video: MediaStreamTrack | null };

export class Call {
  readonly id: string; readonly room: string; readonly video: boolean; readonly out: boolean;
  /** 나를 뺀 상대들 */
  readonly people: string[];
  readonly seats = new Map<string, Seat>();
  /** 아직 받지 않은 사람의 답 */
  readonly said = new Map<string, 'declined' | 'busy'>();
  state: 'calling' | 'ringing' | 'talking' | 'ended' = 'calling';
  why: EndWhy | '' = ''; startedAt = 0;
  /** 녹음: 통화에 있는 모두가 좋다고 해야 켜지고, 누구든 멈추게 할 수 있다. taping은 녹음하고 있는 상대 기기 */
  rec: '' | 'ask' | 'on' = ''; readonly taping = new Set<string>(); onRec: (dev: string, what: 'ask' | 'on' | 'off' | 'no') => void = () => {}; private oks = new Set<string>();
  onChange: () => void = () => {}; onEnd: (why: EndWhy) => void = () => {};
  private net: Net; private links = new Map<string, Link>(); private chans = new Map<string, RTCDataChannel>(); private making = new Map<string, Promise<Link>>();
  /** 울리는 동안 통화 안에 있는 기기들. 모두 나가면 벨을 멈춘다 */
  private inside = new Set<string>();
  private media: Media = { audio: null, video: null }; private timer = 0;
  private constructor(net: Net, a: { id: string; room: string; video: boolean; out: boolean; people: string[] }) { this.net = net; this.id = a.id; this.room = a.room; this.video = a.video; this.out = a.out; this.people = a.people; }

  /** 전화 걸기 */
  static start(net: Net, room: string, people: string[], video: boolean, media: Media): Call {
    const c = new Call(net, { id: newId(), room, video, out: true, people: people.filter((u) => u !== net.me) });
    c.media = media; c.ring(); c.timer = setTimeout(() => { if (c.state === 'calling') c.finish('missed', true); }, RING_MS) as unknown as number;
    return c;
  }
  /** 걸려 온 전화 */
  static incoming(net: Net, s: Sig & { from: string }): Call {
    const c = new Call(net, { id: s.id, room: s.room, video: !!s.video, out: false, people: [...new Set([s.from, ...s.people ?? []])].filter((u) => u !== net.me) });
    c.state = 'ringing'; c.inside.add(s.dev); c.timer = setTimeout(() => { if (c.state === 'ringing') c.finish('missed'); }, RING_MS) as unknown as number;
    return c;
  }
  /** 아직 들어오지 않은 사람에게 벨을 울린다 (다시 부르기도 같은 일) */
  ring() { const here = new Set([...this.seats.values()].map((s) => s.user)), to = this.people.filter((u) => !here.has(u)); to.forEach((u) => this.said.delete(u)); if (to.length) void this.say({ k: 'ring', video: this.video, people: [this.net.me, ...this.people], at: Date.now() }, to); this.onChange(); }
  accept(media: Media) { if (this.state !== 'ringing') return; clearTimeout(this.timer); this.media = media; this.state = 'talking'; this.startedAt = Date.now(); void this.say({ k: 'join' }, [...this.people, this.net.me]); this.timer = setTimeout(() => { if (!this.seats.size) this.finish('failed', true); }, 25_000) as unknown as number; this.onChange(); }
  decline() { if (this.state === 'ringing') { void this.say({ k: 'decline' }, [...this.people, this.net.me]); this.finish('me'); } }
  hangup() { this.finish('me', true); }
  private say(s: Out, to: readonly string[]) { return this.net.send(to, { ...s, id: this.id, room: this.room } as Omit<Sig, 'dev'>).catch(() => {}); }
  private finish(why: EndWhy, tell = false) {
    if (this.state === 'ended') return;
    if (tell) void this.say({ k: 'leave' }, this.people);
    this.state = 'ended'; this.why = why; clearTimeout(this.timer); this.links.forEach((l) => l.close()); this.links.clear(); this.seats.clear();
    this.media.audio?.stop(); this.media.video?.stop(); this.onChange(); this.onEnd(why);
  }
  private drop(dev: string, why: EndWhy) {
    const was = this.seats.delete(dev); this.taping.delete(dev); if (this.rec === 'ask') this.stopRec(); this.links.get(dev)?.close(); this.links.delete(dev); this.chans.delete(dev);
    if (was && !this.seats.size && this.state === 'talking') this.finish(why, why === 'failed'); else if (was) this.onChange();
  }
  private async link(user: string, dev: string): Promise<Link> {
    const old = this.links.get(dev) ?? this.making.get(dev); if (old) return old;
    const make = this.net.peer().then((pc) => {
      const l = new Link(pc, this.net.dev, user, dev, (s) => void this.say({ ...s, to: dev }, [user]));
      const seat: Seat = { user, dev, stream: new MediaStream(), state: 'new', mic: true, cam: this.video, pc };
      const chan = pc.createDataChannel('state', { negotiated: true, id: 0 }); this.chans.set(dev, chan);
      chan.onopen = () => this.tellState();
      chan.onmessage = (e) => { try { const v = JSON.parse(String(e.data).slice(0, 100)) as { mic?: unknown; cam?: unknown; rec?: unknown }; seat.mic = v.mic === true; seat.cam = v.cam === true; this.hear(dev, v.rec); this.onChange(); } catch { /* 알 수 없는 상태 글 */ } };
      pc.ontrack = (e) => { if (!seat.stream.getTracks().includes(e.track)) seat.stream.addTrack(e.track); this.onChange(); };
      l.beforeAnswer = async () => { for (const t of pc.getTransceivers()) { if (t.direction !== 'stopped') t.direction = 'sendrecv'; await t.sender.replaceTrack(t.receiver.track.kind === 'audio' ? this.media.audio : this.media.video); } };
      l.onState = (s) => { seat.state = s; if (s === 'connected') this.limit(); if (s === 'failed') this.drop(dev, 'failed'); else this.onChange(); };
      setTimeout(() => { if (this.seats.get(dev) === seat && pc.connectionState !== 'connected' && !['disconnected'].includes(pc.connectionState)) this.drop(dev, 'failed'); }, 30_000);
      this.links.set(dev, l); this.seats.set(dev, seat); this.stopRec(); return l; // 새로 들어온 사람은 녹음에 동의한 적이 없다
    }).finally(() => this.making.delete(dev));
    this.making.set(dev, make); return make;
  }
  async signal(s: Sig & { from: string }) {
    if (s.id !== this.id || s.room !== this.room || s.dev === this.net.dev || (s.to && s.to !== this.net.dev) || this.state === 'ended') return;
    if (s.from !== this.net.me && !this.people.includes(s.from)) return;
    if (this.state === 'ringing') {
      if (s.from === this.net.me && (s.k === 'join' || s.k === 'decline')) this.finish('elsewhere'); // 내 다른 기기에서 받음
      else if (s.k === 'join') this.inside.add(s.dev);
      else if (s.k === 'leave') { this.inside.delete(s.dev); if (!this.inside.size) this.finish('missed'); }
      return;
    }
    if (s.from === this.net.me) return;
    if (s.k === 'join') {
      if (this.seats.size >= CALL_MAX[this.video ? 'video' : 'audio'] - 1) return;
      if (this.state === 'calling') { this.state = 'talking'; this.startedAt = Date.now(); clearTimeout(this.timer); }
      this.said.delete(s.from);
      const l = await this.link(s.from, s.dev); if (this.ended) { l.close(); return; }
      if (!l.pc.getTransceivers().length) { l.pc.addTransceiver(this.media.audio ?? 'audio', { direction: 'sendrecv' }); l.pc.addTransceiver(this.media.video ?? 'video', { direction: 'sendrecv' }); }
      await l.offer(); this.onChange();
    } else if (s.k === 'offer') { if (this.state === 'talking' && (this.links.has(s.dev) || this.seats.size < CALL_MAX[this.video ? 'video' : 'audio'] - 1)) await (await this.link(s.from, s.dev)).signal(s); }
    else if (s.k === 'answer' || s.k === 'cand') await (await (this.links.get(s.dev) ?? this.making.get(s.dev)))?.signal(s);
    else if (s.k === 'leave') this.drop(s.dev, 'left');
    else if (s.k === 'decline' || s.k === 'busy') {
      this.said.set(s.from, s.k === 'busy' ? 'busy' : 'declined');
      if (this.state === 'calling' && this.people.every((u) => this.said.has(u))) this.finish(s.k === 'busy' ? 'busy' : 'declined', true); else this.onChange();
    }
  }
  get ended() { return this.state === 'ended'; }
  get mic() { return !!this.media.audio?.enabled; }
  get cam() { return this.media.video; }
  get voice() { return this.media.audio; }
  setMic(on: boolean) { if (this.media.audio) this.media.audio.enabled = on; this.tellState(); this.onChange(); }
  /** 카메라나 화면 공유로 바꾼다. 다시 연결하지 않고 보내는 그림만 바뀐다 */
  async setVideo(t: MediaStreamTrack | null) {
    const old = this.media.video; this.media.video = t; if (old && old !== t) old.stop();
    for (const l of this.links.values()) await l.pc.getTransceivers().find((x) => x.receiver.track.kind === 'video')?.sender.replaceTrack(t);
    this.tellState(); this.onChange();
  }
  private tellState(rec?: string, to?: string) { const v = JSON.stringify({ mic: this.mic, cam: !!this.media.video, rec }); for (const [d, c] of this.chans) if (c.readyState === 'open' && (!to || d === to)) c.send(v); }
  /** 모두에게 녹음해도 되는지 묻는다. 물을 수 없는 사람이 있으면 false */
  askRec(): boolean {
    if (this.rec || !this.seats.size || [...this.seats.keys()].some((d) => this.chans.get(d)?.readyState !== 'open')) return false;
    this.rec = 'ask'; this.oks.clear(); this.tellState('ask'); return true;
  }
  answerRec(dev: string, yes: boolean) { this.tellState(yes ? 'ok' : 'no', dev); }
  stopRec() { if (!this.rec) return; this.rec = ''; this.tellState('off'); this.onRec(this.net.dev, 'off'); this.onChange(); }
  private hear(dev: string, rec: unknown) {
    if (rec === 'ask') this.onRec(dev, 'ask');
    else if (rec === 'on') this.taping.add(dev);
    else if (rec === 'off') { this.taping.delete(dev); this.onRec(dev, 'off'); }
    else if (rec === 'no' && this.rec) { this.stopRec(); this.onRec(dev, 'no'); }
    else if (rec === 'ok' && this.rec === 'ask') { this.oks.add(dev); if ([...this.seats.keys()].every((d) => this.oks.has(d))) { this.rec = 'on'; this.tellState('on'); this.onRec(this.net.dev, 'on'); } }
  }
  /** 여럿이면 한 사람에게 보내는 그림을 줄인다 (휴대폰 데이터·발열) */
  private limit() {
    for (const l of this.links.values()) for (const t of l.pc.getTransceivers()) if (t.receiver.track.kind === 'video') { const p = t.sender.getParameters(); if (!p.encodings?.length) continue; p.encodings[0]!.maxBitrate = this.links.size > 1 ? 400_000 : 1_200_000; void t.sender.setParameters(p).catch(() => {}); }
  }
}
