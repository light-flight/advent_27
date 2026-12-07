// Камера, микрофон и запись для «Саней Деда Мороза».
// Камера и микрофон запрашиваются одним getUserMedia по тапу (iOS иначе не даст).
// Громкость голоса — через AnalyserNode, с калибровкой по тишине и сглаживанием.
// Запись — композит игры и лица в один canvas → MediaRecorder (на iOS — mp4).

type AudioSessionNav = Navigator & { audioSession?: { type: string } };

export type Media = {
  stream: MediaStream;
  video: HTMLVideoElement | null;
  audio: MediaStreamTrack | null;
};

/**
 * Запросить камеру и микрофон. Нет камеры — пробуем только микрофон.
 * Отказ или нет API — null: игра переходит на управление тапом.
 */
export async function requestMedia(): Promise<Media | null> {
  const md = navigator.mediaDevices;
  if (!md?.getUserMedia) return null;
  // на iOS захват микрофона нужен режим play-and-record; звук игры по умолчанию «ambient»
  const session = (navigator as AudioSessionNav).audioSession;
  if (session) session.type = 'play-and-record';
  const audio: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: false };
  let stream: MediaStream | null = null;
  try {
    stream = await md.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } }, audio });
  } catch (e) {
    const name = (e as DOMException).name;
    // камеры нет или не подходит — хотя бы микрофон; если она сказала «нет», не переспрашиваем
    if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') {
      try {
        stream = await md.getUserMedia({ audio });
      } catch {
        stream = null;
      }
    }
  }
  if (!stream) {
    restoreAudioSession();
    return null;
  }
  let video: HTMLVideoElement | null = null;
  if (stream.getVideoTracks().length) {
    video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.setAttribute('playsinline', '');
    video.srcObject = stream;
    void video.play().catch(() => {});
  }
  return { stream, video, audio: stream.getAudioTracks()[0] ?? null };
}

export function restoreAudioSession(): void {
  const session = (navigator as AudioSessionNav).audioSession;
  if (session) session.type = 'ambient';
}

export function stopMedia(m: Media | null): void {
  if (!m) return;
  for (const t of m.stream.getTracks()) t.stop();
  if (m.video) m.video.srcObject = null;
  restoreAudioSession();
}

/**
 * Громкость голоса → «тяга» 0..1.
 * Сначала секунду слушаем тишину и запоминаем уровень шума; потом тяга растёт от
 * «шум + THRESHOLD дБ» до «+ THRESHOLD + RANGE дБ». Шум отслеживаем и дальше — медленно,
 * и только пока она молчит, чтобы крик не поднимал порог.
 */
export class VoiceMeter {
  /** Сколько дБ над шумом — порог, ниже которого тяги нет. */
  static THRESHOLD = 9;
  /** Сколько дБ от порога до полной тяги. */
  static RANGE = 24;

  private ctx: AudioContext;
  private analyser: AnalyserNode;
  private buf: Float32Array<ArrayBuffer>;
  private calib: number[] = [];
  floor = -60;
  /** Сырой уровень, дБ. */
  db = -100;
  /** Сглаженная тяга 0..1. */
  lift = 0;
  calibrated = false;

  /** AudioContext создаём синхронно в обработчике тапа — иначе iOS его не разбудит. */
  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.buf = new Float32Array(this.analyser.fftSize);
  }

  attach(track: MediaStreamTrack): void {
    const src = this.ctx.createMediaStreamSource(new MediaStream([track]));
    // анализатор без выхода в колонки Chrome не «прокручивает» — подключаем через тишину
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    src.connect(this.analyser).connect(mute).connect(this.ctx.destination);
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }

  /** Каждый кадр. calibrating — копим уровень тишины. */
  update(dt: number, calibrating: boolean): void {
    this.analyser.getFloatTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i];
    const rms = Math.sqrt(sum / this.buf.length);
    this.db = 20 * Math.log10(rms + 1e-9);

    if (calibrating) {
      this.calib.push(this.db);
      return;
    }
    const thr = this.floor + VoiceMeter.THRESHOLD;
    const target = Math.max(0, Math.min(1, (this.db - thr) / VoiceMeter.RANGE));
    // голос подхватываем быстро, отпускаем мягче — сани не дёргаются между слогами
    const tau = target > this.lift ? 0.06 : 0.22;
    this.lift += (target - this.lift) * Math.min(1, dt / tau);
    // шум в комнате может меняться: тихо — медленно подстраиваем порог
    if (this.db < thr) {
      const k = this.db < this.floor ? 0.5 : 0.04;
      this.floor += (this.db - this.floor) * Math.min(1, dt * k);
      this.floor = Math.max(-80, Math.min(-30, this.floor));
    }
  }

  /** Закончить калибровку: уровень тишины — нижняя треть замеров. */
  finishCalibration(): void {
    const s = this.calib.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
    if (s.length) this.floor = Math.max(-80, Math.min(-30, s[Math.floor(s.length * 0.35)]));
    this.calib = [];
    this.calibrated = true;
  }

  close(): void {
    void this.ctx.close().catch(() => {});
  }
}

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

/** Первый подходящий mimeType: на iPhone — mp4, в десктопном Chrome — mp4 или webm. */
export function pickMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of MIME_CANDIDATES) if (MediaRecorder.isTypeSupported?.(m)) return m;
  return '';
}

export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

/** Где на экране лицо (в CSS-пикселях): окошко видео и рамка вокруг. */
export type FaceRect = { video: HTMLVideoElement; hole: DOMRect; frame: DOMRect; frameImg: HTMLCanvasElement; alpha: number };

/**
 * Запись игры: каждый кадр после отрисовки Pixi копируем канвас игры в свой canvas,
 * сверху — лицо с камеры в рамке, и пишем это вместе со звуком микрофона.
 */
export class GameRecorder {
  readonly canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stopped: Promise<Blob | null> | null = null;
  private last = -1;
  mime = '';

  constructor(
    private source: HTMLCanvasElement,
    private screen: () => { w: number; h: number },
    private face: () => FaceRect | null,
    private audio: MediaStreamTrack | null,
  ) {
    this.ctx = this.canvas.getContext('2d')!;
  }

  start(): boolean {
    const { w, h } = this.screen();
    // 720 по ширине: чётко, но кодеку телефона не тяжело
    const W = 720;
    const H = Math.round((W * h) / w / 2) * 2;
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx.fillStyle = '#050820';
    this.ctx.fillRect(0, 0, W, H);
    const stream = this.canvas.captureStream(30);
    if (this.audio && this.audio.readyState === 'live') stream.addTrack(this.audio);
    const mime = pickMime();
    try {
      this.rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 4_000_000 });
    } catch {
      try {
        this.rec = new MediaRecorder(stream);
      } catch {
        this.rec = null;
        return false;
      }
    }
    this.mime = this.rec.mimeType || mime || 'video/mp4';
    this.chunks = [];
    this.rec.ondataavailable = (e) => {
      if (e.data && e.data.size) this.chunks.push(e.data);
    };
    this.stopped = new Promise((resolve) => {
      this.rec!.onstop = () => {
        // дорожку с canvas больше не пишем; микрофон не трогаем — он ещё нужен игре
        for (const t of stream.getVideoTracks()) t.stop();
        resolve(this.chunks.length ? new Blob(this.chunks, { type: this.mime.split(';')[0] }) : null);
      };
    });
    this.rec.start(1000);
    return true;
  }

  get recording(): boolean {
    return this.rec?.state === 'recording';
  }

  /** Вызывать после отрисовки кадра Pixi (в том же кадре, иначе WebGL-буфер уже пуст). */
  draw(now: number): void {
    if (!this.recording) return;
    // 30 кадров в секунду хватает
    if (now - this.last < 1000 / 31) return;
    this.last = now;
    const { canvas: c, ctx } = this;
    const k = c.width / this.screen().w;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.source, 0, 0, c.width, c.height);
    const f = this.face();
    if (!f || f.video.readyState < 2) return;
    // лицо: как object-fit: cover, зеркально
    const vw = f.video.videoWidth;
    const vh = f.video.videoHeight;
    const dx = f.hole.x * k;
    const dy = f.hole.y * k;
    const dw = f.hole.width * k;
    const dh = f.hole.height * k;
    const s = Math.max(dw / vw, dh / vh);
    const sw = dw / s;
    const sh = dh / s;
    ctx.save();
    ctx.globalAlpha = f.alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(f.video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, dw, dh);
    ctx.restore();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = f.alpha;
    ctx.drawImage(f.frameImg, f.frame.x * k, f.frame.y * k, f.frame.width * k, f.frame.height * k);
    ctx.globalAlpha = 1;
  }

  /** Остановить запись и получить файл. */
  stop(): Promise<Blob | null> {
    if (!this.rec) return Promise.resolve(null);
    if (this.rec.state !== 'inactive') this.rec.stop();
    return this.stopped ?? Promise.resolve(null);
  }

  get extension(): string {
    return this.mime.includes('webm') ? 'webm' : 'mp4';
  }
}

/** Сохранить видео: на iPhone — через «Поделиться» (там есть «Сохранить видео»), иначе скачать. */
export async function saveVideo(blob: Blob, name: string): Promise<void> {
  const file = new File([blob], name, { type: blob.type || 'video/mp4' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return;
    } catch (e) {
      // закрыла меню «Поделиться» — это не ошибка
      if ((e as DOMException).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
