/** Liaison directe entre deux appareils (WebRTC). Les codes d'appairage passent par QR, aucun serveur ne sert d'intermédiaire. */
import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';

const MARK = 'ZN3D1';
type Kind = 'offer' | 'answer';

const b64 = (hex: string) => btoa(String.fromCharCode(...hex.split(':').map((h) => parseInt(h, 16)))).replace(/=+$/, '');
const hex = (s: string) => [...atob(s)].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()).join(':');

/** Une description WebRTC tient en 2 000 caractères ; un QR lisible en demande dix fois moins. On garde l'indispensable. */
export function pack(kind: Kind, sdp: string): string {
  const get = (k: string) => new RegExp(`a=${k}:(\\S+)`).exec(sdp)?.[1] ?? '';
  const seen = new Set<string>();
  for (const m of sdp.matchAll(/a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gi)) seen.add(`${m[1]},${m[2]}`);
  // IPv4 et noms .local d'abord : ce sont eux qui servent sur un réseau local
  const cands = [...seen].sort((a, b) => +(a.split(':').length > 2) - +(b.split(':').length > 2)).slice(0, 4);
  return [MARK, kind[0], get('ice-ufrag'), get('ice-pwd'), b64(/a=fingerprint:sha-256 (\S+)/i.exec(sdp)?.[1] ?? ''), ...cands].join('|');
}
export function unpack(code: string): { type: Kind; sdp: string } | null {
  const at = code.indexOf(MARK); if (at < 0) return null;
  const [, k, ufrag, pwd, print, ...cands] = decodeURIComponent(code.slice(at)).trim().split('|');
  if (!/^[oa]$/.test(k) || !/^[\w+/-]{4,256}$/.test(ufrag) || !/^[\w+/-]{22,256}$/.test(pwd) || !/^[\w+/]{43}$/.test(print ?? '')) return null;
  const ok = cands.filter((c) => /^[\w.:-]+,\d{1,5}$/.test(c));
  return { type: k === 'o' ? 'offer' : 'answer', sdp: [
    'v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
    `a=ice-ufrag:${ufrag}`, `a=ice-pwd:${pwd}`, `a=fingerprint:sha-256 ${hex(print)}`, `a=setup:${k === 'o' ? 'actpass' : 'active'}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144',
    ...ok.map((c, i) => { const [ip, port] = c.split(','); return `a=candidate:${i + 1} 1 udp ${2113937151 - i * 256} ${ip} ${port} typ host`; }), '',
  ].join('\r\n') };
}

export function drawQr(canvas: HTMLCanvasElement, text: string) {
  const q = qrcode(0, 'L'); q.addData(text, 'Byte'); q.make();
  const n = q.getModuleCount(), k = 6, pad = 4; canvas.width = canvas.height = (n + pad * 2) * k;
  const g = canvas.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + pad) * k, (y + pad) * k, k, k);
}

/** Lit la caméra jusqu'à trouver un code du genre attendu */
export class Scanner {
  private timer = 0; private stream: MediaStream | null = null;
  constructor(private video: HTMLVideoElement) {}
  /** Ouvrir la caméra lève aussi le masquage des adresses locales : à faire avant de créer le code */
  async open(back: boolean) {
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: back ? 'environment' : 'user', width: { ideal: 1280 }, height: { ideal: 720 } } });
    this.video.srcObject = this.stream; await this.video.play();
  }
  read(kind: Kind, found: (code: string) => void) {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
    const look = () => {
      const w = this.video.videoWidth, h = this.video.videoHeight;
      if (w) {
        const k = Math.min(1, 900 / Math.max(w, h)); c.width = w * k; c.height = h * k; g.drawImage(this.video, 0, 0, c.width, c.height);
        const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data;
        if (r && unpack(r)?.type === kind) { found(r); return; }
      }
      this.timer = window.setTimeout(look, 120);
    };
    look();
  }
  close() { clearTimeout(this.timer); this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; }
}

const CHUNK = 60_000, BLOCK = CHUNK * 64;
export class Link {
  onOpen: () => void = () => {}; onClose: () => void = () => {};
  onText: (m: any) => void = () => {}; onPose: (p: Float32Array) => void = () => {}; onBlob: (b: Blob, head: any) => void = () => {};
  private pc = new RTCPeerConnection();
  private main = this.pc.createDataChannel('main', { negotiated: true, id: 0 });
  /** La pose périmée ne vaut rien : canal sans renvoi ni ordre */
  private quick = this.pc.createDataChannel('pose', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
  private inbox: { head: any; size: number; parts: BlobPart[]; got: number } | null = null;
  private queue: Promise<void> = Promise.resolve(); private over = false; private wasOpen = false;
  constructor() {
    this.main.binaryType = this.quick.binaryType = 'arraybuffer';
    this.main.onopen = () => { this.wasOpen = true; this.onOpen(); };
    this.main.onclose = () => this.close();
    this.pc.onconnectionstatechange = () => { if (this.pc.connectionState === 'failed' && this.wasOpen) this.close(); };
    this.quick.onmessage = (e) => { if (e.data.byteLength % 4 === 0) this.onPose(new Float32Array(e.data)); };
    this.main.onmessage = (e) => {
      if (typeof e.data === 'string') {
        const m = JSON.parse(e.data);
        if (m.t === 'blob') { this.inbox = { head: m, size: m.size, parts: [], got: 0 }; if (!m.size) this.inbox = null; } else this.onText(m);
      } else if (this.inbox) {
        const b = this.inbox; b.parts.push(e.data); b.got += e.data.byteLength; if (b.parts.length > 300) b.parts = [new Blob(b.parts)];
        if (b.got >= b.size) { this.inbox = null; this.onBlob(new Blob(b.parts), b.head); }
      }
    };
  }
  get open() { return this.main.readyState === 'open'; }
  get opened() { return this.wasOpen; }
  private async local(kind: Kind) {
    await this.pc.setLocalDescription();
    // Sans serveur extérieur, la recherche d'adresses locales est brève
    if (this.pc.iceGatheringState !== 'complete') await new Promise<void>((ok) => { const t = setTimeout(ok, 2500); this.pc.addEventListener('icegatheringstatechange', () => { if (this.pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); });
    return pack(kind, this.pc.localDescription!.sdp);
  }
  offer() { return this.local('offer'); }
  async answer(code: string) { const d = unpack(code); if (d?.type !== 'offer') throw new Error('code du PC non reconnu'); await this.pc.setRemoteDescription(d); return this.local('answer'); }
  async accept(code: string) { const d = unpack(code); if (d?.type !== 'answer') throw new Error('code du téléphone non reconnu'); await this.pc.setRemoteDescription(d); }
  /** Tout passe par une file : un état ne double jamais l'archive en cours d'envoi */
  text(m: object) { this.queue = this.queue.then(() => { if (this.open) this.main.send(JSON.stringify(m)); }).catch(() => {}); }
  pose(p: Float32Array) { if (this.quick.readyState === 'open' && this.quick.bufferedAmount < 2000) this.quick.send(p as Float32Array<ArrayBuffer>); }
  blob(data: ArrayBuffer | Blob, head: object) {
    const b = data instanceof Blob ? data : new Blob([data]);
    this.queue = this.queue.then(async () => {
      if (!this.open) return; this.main.send(JSON.stringify({ ...head, t: 'blob', size: b.size })); this.main.bufferedAmountLowThreshold = 1e6; let block: ArrayBuffer | null = null, from = 0;
      for (let i = 0; i < b.size && this.open; i += CHUNK) {
        // Lu par blocs sur le disque : l'archive n'entre jamais entière en mémoire
        if (i - from >= BLOCK || !block) { from = i; block = await b.slice(i, i + BLOCK).arrayBuffer(); }
        if (this.main.bufferedAmount > 4e6) await new Promise<void>((ok) => { this.main.addEventListener('bufferedamountlow', () => ok(), { once: true }); this.main.addEventListener('close', () => ok(), { once: true }); });
        if (this.open) this.main.send(block.slice(i - from, i - from + CHUNK));
      }
    }).catch(() => {});
  }
  close() { if (this.over) return; this.over = true; this.pc.close(); this.onClose(); }
}
