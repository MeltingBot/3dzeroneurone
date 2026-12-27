/** Suivi des mains par la webcam. L'image reste sur le poste : le modèle est livré avec la page. */
import { HandLandmarker } from '@mediapipe/tasks-vision';
import { HandReader, type HandState } from './gestures';

/** Version en un seul fichier : ressources compressées dans la page. Version hébergée : dossier hands/. */
async function asset(name: string): Promise<{ url: string; bytes?: Uint8Array }> {
  const inline = document.getElementById(`asset-${name}`)?.textContent?.trim();
  if (!inline) return { url: new URL(`hands/${name}`, document.baseURI).href };
  const gz = Uint8Array.from(atob(inline), (c) => c.charCodeAt(0));
  const bytes = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const type = name.endsWith('.js') ? 'text/javascript' : name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
  return { url: URL.createObjectURL(new Blob([bytes], { type })), bytes };
}

export class Hands {
  video = document.createElement('video');
  private stream: MediaStream | null = null; private lm: HandLandmarker | null = null;
  private reader = new HandReader(); private last = -1; private stopped = false;
  frames = 0;
  set solo(on: boolean) { this.reader.solo = on; }
  get aspect() { return this.video.videoWidth / this.video.videoHeight || 4 / 3; }
  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('La caméra demande une page en HTTPS ou ouverte depuis le disque.');
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false });
    try {
      this.video.srcObject = this.stream; this.video.muted = true; this.video.playsInline = true; await this.video.play();
      const [js, wasm, model] = await Promise.all(['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'hand_landmarker.task'].map(asset));
      const make = (delegate: 'GPU' | 'CPU') => HandLandmarker.createFromOptions(
        { wasmLoaderPath: js.url, wasmBinaryPath: wasm.url },
        { baseOptions: { ...(model.bytes ? { modelAssetBuffer: model.bytes } : { modelAssetPath: model.url }), delegate }, runningMode: 'VIDEO', numHands: 2 });
      this.lm = await make('GPU').catch(() => make('CPU'));
      if (this.stopped) this.stop();
    } catch (e) { this.stop(); throw e; }
  }
  read(now: number): { hands: HandState[]; swipe: 0 | 1 | -1 } | null {
    const v = this.video; if (!this.lm || v.readyState < 2 || v.currentTime === this.last) return null;
    this.last = v.currentTime; this.frames++;
    const r = this.lm.detectForVideo(v, now), input = r.landmarks.map((pts, i) => ({ pts: pts.map((p) => ({ x: 1 - p.x, y: p.y })), world: r.worldLandmarks[i] }));
    return this.reader.read(input, now, this.aspect);
  }
  stop() { this.stopped = true; this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; this.lm?.close(); this.lm = null; }
}
