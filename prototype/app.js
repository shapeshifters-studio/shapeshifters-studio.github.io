/*
 * Les Shapeshifters: landing prototype.
 *
 * 1. Loader, then the logo assembles from particles flying in from the edges.
 * 2. Scrolling: the three black and white films become particle fields that
 *    dissolve and morph into each other; one red sentence runs across them.
 *    The mouse pushes particles around and makes them sound.
 * 3. The particles fall into the hole: ENTER THE VOID, split into depth layers.
 *    Each typed letter takes you deeper; "@" is a drop, ".com" is all the way in.
 * 4. The chrome coin (submit) falls into the hole, the flower appears, the coin
 *    drops into a slot machine that rolls to the member number, which becomes a charm.
 *
 * PROTOTYPE: no email is sent anywhere. The count is read from the live Worker.
 */

import * as THREE from "three";

/* ---------- Utilities ---------- */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const map = (v, a, b) => clamp((v - a) / (b - a));
const sstep = (a, b, v) => { const t = map(v, a, b); return t * t * (3 - 2 * t); };
const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const COARSE = matchMedia("(pointer: coarse)").matches;
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SHAPE = matchMedia("(max-aspect-ratio: 3/4)").matches ? "tall" : "wide";
const ASSETS = "../assets/web/";
const COUNT_URL = "https://member-counter.dev-shapeshifters.workers.dev";
const FALLBACK_NUMBER = 31;

// Per film: invert (silhouette on white becomes particles), then the
// brightness range that turns into particles.
const FILMS = [
  { name: "video1", invert: 0, lo: 0.05, hi: 0.7, label: "The lab" },
  { name: "video2", invert: 0, lo: 0.3, hi: 0.92, label: "Generation" },
  { name: "video3", invert: 1, lo: 0.2, hi: 0.85, label: "Community" },
];
const LINES = [
  "The research lab for experimental anomaly",
  "Generation across art philosophy and science",
  "A community of shapeshifters is underway",
];

// Where the hole is in the void film (fraction of the 16:9 frame, from bottom-left).
const HOLE = { x: 0.47, y: 0.6 };

// Scroll choreography, as fractions of the whole scroll.
const P = { introEnd: 0.05, filmsStart: 0.04, filmsEnd: 0.7, voidStart: 0.68, voidFull: 0.8, gateAt: 0.9 };

/* ---------- Sound (all synthesised, no files) ---------- */

class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.lastTick = 0;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());

    this.master = c.createGain();
    this.master.gain.value = 0;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    this.out = c.createGain();
    this.out.connect(this.master);

    const conv = c.createConvolver();
    conv.buffer = this.impulse(4.5, 2.6);
    this.verb = c.createGain();
    this.verb.gain.value = 0.55;
    this.verb.connect(conv).connect(this.master);

    const delay = c.createDelay(2);
    delay.delayTime.value = 0.34;
    const fb = c.createGain();
    fb.gain.value = 0.4;
    const tone = c.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 2400;
    delay.connect(tone).connect(fb).connect(delay);
    delay.connect(this.master);
    fb.connect(this.verb);
    this.echo = c.createGain();
    this.echo.gain.value = 0.6;
    this.echo.connect(delay);

    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // Drone: low, filtered, opens and closes with the depth.
    this.droneFilter = c.createBiquadFilter();
    this.droneFilter.type = "lowpass";
    this.droneFilter.frequency.value = 260;
    this.droneFilter.Q.value = 5;
    this.droneGain = c.createGain();
    this.droneGain.gain.value = 0;
    [55, 55.4, 82.5, 110.3].forEach((f, i) => {
      const o = c.createOscillator();
      o.type = i < 2 ? "sawtooth" : "sine";
      o.frequency.value = f;
      o.connect(this.droneFilter);
      o.start();
    });
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.out);
    this.droneGain.connect(this.verb);

    // Wind: filtered noise that follows the mouse speed.
    const n = c.createBufferSource();
    n.buffer = this.noiseBuf;
    n.loop = true;
    this.windFilter = c.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 900;
    this.windFilter.Q.value = 1.4;
    this.windGain = c.createGain();
    this.windGain.gain.value = 0;
    n.connect(this.windFilter).connect(this.windGain);
    this.windGain.connect(this.out);
    this.windGain.connect(this.verb);
    n.start();
  }

  impulse(sec, decay) {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * sec);
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) {
      this.init();
      this.ctx?.resume();
    }
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(on ? 0.85 : 0, t, 0.2);
  }

  get ok() {
    return this.enabled && this.ctx;
  }

  env(g, t, attack, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
  }

  sends(g, verb, echo) {
    if (verb) { const s = this.ctx.createGain(); s.gain.value = verb; g.connect(s).connect(this.verb); }
    if (echo) { const s = this.ctx.createGain(); s.gain.value = echo; g.connect(s).connect(this.echo); }
  }

  tone({ freq, type = "sine", dur = 0.4, gain = 0.2, attack = 0.005, verb = 0.3, echo = 0, glide = null, when = 0 }) {
    if (!this.ok) return;
    const c = this.ctx;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + attack + dur);
    const g = c.createGain();
    this.env(g, t, attack, gain, dur);
    o.connect(g);
    g.connect(this.out);
    this.sends(g, verb, echo);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  noise({ dur = 0.1, gain = 0.1, freq = 2000, q = 1, type = "bandpass", verb = 0.2, echo = 0, sweepTo = null, attack = 0.003, when = 0 }) {
    if (!this.ok) return;
    const c = this.ctx;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + attack + dur);
    f.Q.value = q;
    const g = c.createGain();
    this.env(g, t, attack, gain, dur);
    s.connect(f).connect(g);
    g.connect(this.out);
    this.sends(g, verb, echo);
    s.start(t, Math.random());
    s.stop(t + attack + dur + 0.05);
  }

  drone(level, cutoff) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.droneGain.gain.setTargetAtTime(level, t, 0.5);
    this.droneFilter.frequency.setTargetAtTime(cutoff, t, 0.3);
  }

  wind(level, freq) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(level, t, 0.08);
    this.windFilter.frequency.setTargetAtTime(freq, t, 0.12);
  }

  // The logo gathering itself.
  swell() {
    this.noise({ dur: 2.4, gain: 0.12, freq: 180, sweepTo: 7000, q: 2.5, attack: 1.6, verb: 0.6 });
    this.tone({ freq: 110, glide: 220, type: "triangle", dur: 2.2, gain: 0.08, attack: 1.4, verb: 0.6 });
  }

  // Pentatonic glints for particles under the mouse.
  sparkle(height) {
    const scale = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];
    const step = scale[Math.floor(clamp(height) * (scale.length - 1))];
    const freq = 392 * Math.pow(2, step / 12);
    this.tone({ freq, type: "sine", dur: 0.6, gain: 0.035, attack: 0.002, verb: 0.7, echo: 0.3 });
  }

  // A key in the void: lower and wetter the deeper you are.
  key(depth) {
    const freq = 880 * Math.pow(0.5, clamp(depth / 3.5) * 2.2) * (1 + (Math.random() - 0.5) * 0.04);
    this.tone({ freq, type: "triangle", dur: 0.22, gain: 0.09, verb: 0.35 + depth * 0.12, echo: 0.25 + depth * 0.1 });
    this.noise({ dur: 0.03, gain: 0.05, freq: 5200, q: 0.8, type: "highpass", verb: 0.1 });
  }

  drop() {
    this.tone({ freq: 160, glide: 36, type: "sine", dur: 1.8, gain: 0.5, attack: 0.01, verb: 0.5 });
    this.noise({ dur: 1.4, gain: 0.14, freq: 1600, sweepTo: 80, type: "lowpass", q: 3, verb: 0.6 });
  }

  whoosh() {
    this.noise({ dur: 0.7, gain: 0.1, freq: 300, sweepTo: 3800, q: 4, attack: 0.25, verb: 0.5 });
  }

  // Inharmonic partials: struck metal.
  ting(base = 1180) {
    [1, 2.76, 5.4, 8.93].forEach((r, i) => {
      this.tone({ freq: base * r, type: "sine", dur: 1.6 / (i + 1), gain: 0.12 / (i + 1), attack: 0.001, verb: 0.5, echo: 0.15 });
    });
  }

  tick() {
    if (!this.ok) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTick < 0.035) return;
    this.lastTick = now;
    this.noise({ dur: 0.018, gain: 0.08, freq: 3600, q: 3, verb: 0.05 });
  }

  clunk() {
    this.tone({ freq: 190, glide: 70, type: "sine", dur: 0.25, gain: 0.3, verb: 0.2 });
    this.noise({ dur: 0.07, gain: 0.12, freq: 900, type: "lowpass", verb: 0.15 });
  }

  chime() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this.tone({ freq: f, type: "triangle", dur: 1.4, gain: 0.07, when: i * 0.09, verb: 0.6, echo: 0.3 });
    });
  }

  buzz() {
    this.tone({ freq: 92, type: "sawtooth", dur: 0.25, gain: 0.06, verb: 0.1 });
  }
}

const sound = new Sound();

/* ---------- DOM ---------- */

const canvas = $(".gl");
const loader = $(".loader");
const loaderCount = $(".loader-count span");
const nav = $(".nav");
const soundButton = $(".sound");
const hint = $(".hint");
const track = $(".track");
const trackInner = $(".track-inner");
const hud = $(".hud");
const hudIndex = $(".hud-index");
const hudLabel = $(".hud-label");
const hudBar = $(".hud-bar i");
const gate = $(".gate");
const gateTitle = $(".gate-title");
const form = $(".signup");
const email = $("#email");
const coin = $(".signup .coin");
const coinFly = $(".coin-fly");
const depthText = $(".depth b");
const errorText = $(".error");
const reward = $(".reward");
const machineCoin = $(".machine-coin");
const lever = $(".lever");
const reels = $$(".reel");
const charm = $(".charm");
const charmNumber = $(".charm-number b");
const flash = $(".flash");
const cursor = $(".cursor");
const announce = $(".announce");

history.scrollRestoration = "manual";
scrollTo(0, 0);

/* ---------- Film grain tile ---------- */

{
  const c = document.createElement("canvas");
  c.width = c.height = 160;
  const g = c.getContext("2d");
  const img = g.createImageData(160, 160);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  $(".grain").style.backgroundImage = `url(${c.toDataURL()})`;
}

/* ---------- The sentence track ---------- */

const logoUrl = `${ASSETS}logo_chrome.webp`;
LINES.forEach((line, i) => {
  const sent = document.createElement("span");
  sent.className = "sent";
  for (const ch of line) {
    const s = document.createElement("span");
    s.className = "ch";
    s.textContent = ch;
    sent.appendChild(s);
  }
  trackInner.appendChild(sent);
  if (i < LINES.length - 1) {
    const sep = document.createElement("img");
    sep.className = "sep";
    sep.src = logoUrl;
    sep.alt = "";
    trackInner.appendChild(sep);
  }
});
const trackChars = $$(".ch", trackInner);
let trackKeys = [];

function measureTrack() {
  const sents = $$(".sent", trackInner);
  const vw = innerWidth;
  const centre = (el) => vw / 2 - (el.offsetLeft + el.offsetWidth / 2);
  const first = sents[0];
  const last = sents[sents.length - 1];
  trackKeys = [
    [0, vw * 0.92 - first.offsetLeft],
    [0.35, centre(sents[0])],
    [1.35, centre(sents[1])],
    [2.35, centre(sents[2])],
    [3, vw * 0.08 - (last.offsetLeft + last.offsetWidth)],
  ];
}

function trackX(fp) {
  for (let i = 0; i < trackKeys.length - 1; i++) {
    const [a, xa] = trackKeys[i];
    const [b, xb] = trackKeys[i + 1];
    if (fp <= b) return lerp(xa, xb, sstep(a, b, fp) * 0.5 + map(fp, a, b) * 0.5);
  }
  return trackKeys[trackKeys.length - 1][1];
}

/* ---------- Videos ---------- */

function makeVideo(name, loop = true) {
  const v = document.createElement("video");
  v.src = `${ASSETS}${SHAPE}/${name}.mp4`;
  v.muted = true;
  v.loop = loop;
  v.playsInline = true;
  v.preload = "auto";
  v.setAttribute("playsinline", "");
  v.disablePictureInPicture = true;
  return v;
}

const filmVideos = FILMS.map((f) => makeVideo(f.name));
const voidVideo = makeVideo("video_enter_the_void");
const flowerVideo = makeVideo("video_flor", false);
const allVideos = [...filmVideos, voidVideo, flowerVideo];

function videoTexture(v) {
  const t = new THREE.VideoTexture(v);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

const filmTex = filmVideos.map(videoTexture);
const voidTex = videoTexture(voidVideo);
const flowerTex = videoTexture(flowerVideo);

/* ---------- WebGL ---------- */

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // shaders pass video colours straight through
renderer.setClearColor(0x000000, 1);
const PR = Math.min(devicePixelRatio, 2);
renderer.setPixelRatio(PR);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
camera.position.z = 5;

const view = { w: 1, h: 1, W: 1, H: 1 }; // world units, then CSS pixels

// Cover-fit: how much of a video's UV range the screen sees.
function coverScale(video) {
  const va = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : SHAPE === "tall" ? 0.75 : 16 / 9;
  const sa = view.W / view.H;
  return sa > va ? new THREE.Vector2(1, va / sa) : new THREE.Vector2(sa / va, 1);
}

const COMMON_POINT_FRAG = /* glsl */ `
  varying float vA;
  varying vec3 vC;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.12, d) * vA;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vC, a);
  }
`;

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

/* Logo particles */

const logoMat = new THREE.ShaderMaterial({
  transparent: true,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    uT: { value: 0 },
    uScatter: { value: 0 },
    uTime: { value: 0 },
    uScale: { value: 2.5 },
    uSpread: { value: 6 },
    uSize: { value: 2.4 },
    uPR: { value: PR },
    uMouse: { value: new THREE.Vector2(99, 99) },
    uSweep: { value: -3 },
  },
  vertexShader: /* glsl */ `
    uniform float uT, uScatter, uTime, uScale, uSpread, uSize, uPR, uSweep;
    uniform vec2 uMouse;
    attribute vec3 aStart;
    attribute vec3 aColor;
    attribute float aRand;
    varying float vA;
    varying vec3 vC;
    void main() {
      float t = clamp((uT - aRand * 0.45) / 0.55, 0.0, 1.0);
      float e = 1.0 - pow(1.0 - t, 4.0);
      vec3 target = vec3(position.xy * uScale, 0.0);
      vec3 p = mix(aStart * uSpread, target, e);

      // A vortex while flying in.
      float ang = (1.0 - e) * (aRand - 0.5) * 7.0;
      p.xy = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p.xy;

      // Breathing once assembled.
      p += vec3(sin(uTime * 1.3 + aRand * 60.0), cos(uTime * 1.1 + aRand * 40.0), 0.0) * 0.006 * e;

      // Pushed by the mouse.
      vec2 dm = p.xy - uMouse;
      float f = exp(-dot(dm, dm) * 10.0) * e;
      p.xy += normalize(dm + 1e-4) * f * 0.22;
      p.z += f * 0.6;

      // Blown apart by the first scroll.
      vec3 dir = normalize(vec3(p.xy + (aRand - 0.5) * 0.6, (aRand - 0.25) * 2.5));
      p += dir * uScatter * uScatter * (2.0 + aRand * 5.0);

      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = uSize * uPR * (0.7 + aRand * 0.7) * (5.0 / -mv.z);

      float sheen = exp(-pow(position.x * 1.2 + position.y * 0.8 - uSweep, 2.0) * 18.0);
      vC = min(aColor * 1.15 + sheen * 0.7, vec3(1.0));
      vA = smoothstep(0.0, 0.25, t) * (1.0 - smoothstep(0.35, 1.0, uScatter)) * (0.75 + 0.25 * e);
    }
  `,
  fragmentShader: COMMON_POINT_FRAG,
});
const logoPoints = new THREE.Points(new THREE.BufferGeometry(), logoMat);
logoPoints.renderOrder = 5;
logoPoints.frustumCulled = false;
scene.add(logoPoints);
let logoAspect = 1324 / 1541;

async function buildLogo() {
  const img = new Image();
  img.src = logoUrl;
  await img.decode();
  logoAspect = img.naturalWidth / img.naturalHeight;
  const W = 340;
  const H = Math.round(W / logoAspect);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, W, H);
  const data = g.getImageData(0, 0, W, H).data;
  const pts = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (data[i + 3] > 120) pts.push([x, y, data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]);
    }
  }
  for (let i = pts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pts[i], pts[j]] = [pts[j], pts[i]];
  }
  const n = Math.min(pts.length, COARSE ? 9000 : 22000);
  const pos = new Float32Array(n * 3);
  const start = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const rnd = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, r, gg, b] = pts[i];
    pos[i * 3] = (x / W - 0.5) * logoAspect + (Math.random() - 0.5) * 0.002;
    pos[i * 3 + 1] = -(y / H - 0.5);
    const a = Math.random() * Math.PI * 2;
    const rad = 0.55 + Math.random() * 0.6;
    start[i * 3] = Math.cos(a) * rad;
    start[i * 3 + 1] = Math.sin(a) * rad;
    start[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
    col.set([r, gg, b], i * 3);
    rnd[i] = Math.random();
  }
  const geo = logoPoints.geometry;
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aStart", new THREE.BufferAttribute(start, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
}

/* Film particles */

const filmUniforms = {
  uTexA: { value: filmTex[0] },
  uTexB: { value: filmTex[1] },
  uParA: { value: new THREE.Vector3() },
  uParB: { value: new THREE.Vector3() },
  uScaleA: { value: new THREE.Vector2(1, 1) },
  uScaleB: { value: new THREE.Vector2(1, 1) },
  uMix: { value: 0 },
  uTime: { value: 0 },
  uSize: { value: 6 },
  uPR: { value: PR },
  uOpacity: { value: 0 },
  uCollapse: { value: 0 },
  uMouse: { value: new THREE.Vector2(99, 99) },
  uMouseF: { value: 1 },
  uHole: { value: new THREE.Vector2() },
};

const LUM_GLSL = /* glsl */ `
  float lum(sampler2D t, vec2 uv, vec2 sc, vec3 par) {
    vec2 u = (uv - 0.5) * sc + 0.5;
    float l = dot(texture2D(t, u).rgb, vec3(0.299, 0.587, 0.114));
    l = mix(l, 1.0 - l, par.x);
    return smoothstep(par.y, par.z, l);
  }
`;

const filmMat = new THREE.ShaderMaterial({
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: filmUniforms,
  vertexShader: /* glsl */ `
    uniform sampler2D uTexA, uTexB;
    uniform vec3 uParA, uParB;
    uniform vec2 uScaleA, uScaleB, uMouse, uHole;
    uniform float uMix, uTime, uSize, uPR, uOpacity, uCollapse, uMouseF;
    attribute vec2 aUv;
    attribute float aRand;
    varying float vA;
    varying vec3 vC;
    ${LUM_GLSL}
    void main() {
      float la = lum(uTexA, aUv, uScaleA, uParA);
      float lb = lum(uTexB, aUv, uScaleB, uParB);
      float m = smoothstep(aRand * 0.45, aRand * 0.45 + 0.55, uMix);
      float l = mix(la, lb, m);
      vec3 p = position;

      // Mid-morph, every particle leaves its place and swirls.
      float tw = sin(m * 3.14159);
      float ang = aRand * 6.2831 + uTime * 0.6;
      p.xy += tw * vec2(cos(ang), sin(ang)) * (0.25 + aRand * 0.7);
      p.z += tw * (aRand - 0.5) * 3.0;
      p.z += l * 0.35;

      // Some bright particles keep drifting off: the figures fade as they move.
      float isD = step(0.84, aRand);
      float dr = fract(uTime * (0.05 + aRand * 0.08) + aRand * 17.0);
      p.y += isD * dr * 0.9 * l;
      p.x += isD * sin(dr * 6.0 + aRand * 40.0) * 0.12 * l;

      vec2 dm = p.xy - uMouse;
      float f = exp(-dot(dm, dm) * 5.0) * uMouseF;
      p.xy += normalize(dm + 1e-4) * f * 0.35;
      p.z += f * 1.2;

      // Falling into the hole.
      float c = clamp(uCollapse * 1.7 - aRand * 0.7, 0.0, 1.0);
      c *= c;
      p.xy = mix(p.xy, uHole + (p.xy - uHole) * 0.02, c);
      p.z -= c * 4.0;

      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = uSize * uPR * (0.1 + l * 1.05) * (5.0 / -mv.z);
      vA = uOpacity * smoothstep(0.04, 0.3, l) * (1.0 - isD * dr) * (1.0 - c * 0.5);
      vC = mix(vec3(0.93, 0.92, 0.9), vec3(0.88, 0.17, 0.22), clamp(f * 1.4 + tw * 0.45, 0.0, 1.0));
    }
  `,
  fragmentShader: COMMON_POINT_FRAG,
});
const filmPoints = new THREE.Points(new THREE.BufferGeometry(), filmMat);
filmPoints.renderOrder = 4;
filmPoints.frustumCulled = false;
scene.add(filmPoints);

function buildGrid() {
  const cols = COARSE ? 120 : 230;
  const rows = Math.max(2, Math.round(cols * (view.H / view.W)));
  const n = cols * rows;
  const pos = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const rnd = new Float32Array(n);
  let k = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) / cols + (Math.random() - 0.5) * 0.002;
      const v = (j + 0.5) / rows + (Math.random() - 0.5) * 0.002;
      pos[k * 3] = (u - 0.5) * view.w;
      pos[k * 3 + 1] = (v - 0.5) * view.h;
      uv[k * 2] = u;
      uv[k * 2 + 1] = v;
      rnd[k] = Math.random();
      k++;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aUv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
  filmPoints.geometry.dispose();
  filmPoints.geometry = geo;
  filmUniforms.uSize.value = (view.W / cols) * 1.25;
}

/* A faint ghost of the films behind the particles. */

const ghostMat = new THREE.ShaderMaterial({
  transparent: true,
  depthTest: false,
  depthWrite: false,
  uniforms: { ...filmUniforms, uOpacity: { value: 0 } },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D uTexA, uTexB;
    uniform vec3 uParA, uParB;
    uniform vec2 uScaleA, uScaleB;
    uniform float uMix, uOpacity;
    varying vec2 vUv;
    ${LUM_GLSL}
    void main() {
      float l = mix(lum(uTexA, vUv, uScaleA, uParA), lum(uTexB, vUv, uScaleB, uParB), smoothstep(0.2, 0.8, uMix));
      gl_FragColor = vec4(vec3(l), uOpacity);
    }
  `,
});
const ghost = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ghostMat);
ghost.renderOrder = 1;
scene.add(ghost);

/* The void: the film cut into depth layers that zoom at different speeds. */

const voidMat = new THREE.ShaderMaterial({
  transparent: true,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    uTex: { value: voidTex },
    uScale: { value: new THREE.Vector2(1, 1) },
    uCenter: { value: new THREE.Vector2(HOLE.x, HOLE.y) },
    uAspect: { value: 16 / 9 },
    uDepth: { value: 0 },
    uAb: { value: 0 },
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uMouse: { value: new THREE.Vector2() },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D uTex;
    uniform vec2 uScale, uCenter, uMouse;
    uniform float uAspect, uDepth, uAb, uTime, uOpacity;
    varying vec2 vUv;
    #define LAYERS 6

    vec3 fetch(vec2 uv) {
      vec2 o = (uv - uCenter) * uAb;
      uv = clamp(uv, 0.001, 0.999);
      return vec3(texture2D(uTex, uv + o).r, texture2D(uTex, uv).g, texture2D(uTex, uv - o).b);
    }

    void main() {
      vec2 uv = (vUv - 0.5) * uScale + 0.5;
      vec3 col = vec3(0.0);
      // The cut edges show only once you start moving in.
      float layered = smoothstep(0.5, 1.4, uDepth);
      for (int i = 0; i < LAYERS; i++) {
        float k = float(i) / float(LAYERS - 1);       // 0: deepest, 1: nearest
        float zoom = exp(uDepth * (0.22 + k * k * 1.25));
        vec2 par = uMouse * 0.012 * (0.2 + k);
        vec2 luv = uCenter + (uv - uCenter) / zoom - par / zoom;
        vec2 dv = (luv - uCenter) * vec2(uAspect, 1.0);
        float d = length(dv);
        float a = atan(dv.y, dv.x);

        // Each layer is the frame with a ragged hole cut in it, like layered paper.
        float r = k * 0.62 + 0.025 * sin(a * 3.0 + k * 5.0) + 0.018 * sin(a * 7.0 - k * 2.0 + uTime * 0.25);
        vec3 c = fetch(luv);
        if (i == 0) { col = c; continue; }

        float shadow = smoothstep(r - 0.12, r, d) * (1.0 - smoothstep(r, r + 0.01, d));
        col *= 1.0 - 0.65 * shadow * layered;
        float mask = smoothstep(r, r + 0.006, d);
        float rim = smoothstep(r, r + 0.004, d) - smoothstep(r + 0.004, r + 0.014, d);
        col = mix(col, c, mask) + rim * 0.05 * layered * (1.0 - k * 0.5);
      }

      // Deeper means darker, with a red pulse at the bottom of the hole.
      vec2 sc = (uv - uCenter) * vec2(uAspect, 1.0);
      float dc = length(sc);
      col *= exp(-uDepth * 0.22);
      float pulse = 0.6 + 0.4 * sin(uTime * 2.0);
      col += vec3(0.57, 0.13, 0.16) * 0.8 * exp(-dc * dc * 14.0) * smoothstep(1.5, 4.0, uDepth) * pulse;
      float vig = smoothstep(1.25, 0.25, length((vUv - 0.5) * vec2(1.6, 1.0)));
      gl_FragColor = vec4(col * vig, uOpacity);
    }
  `,
});
const voidPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), voidMat);
voidPlane.renderOrder = 2;
scene.add(voidPlane);

/* Spores rushing past while falling. */

const sporeMat = new THREE.ShaderMaterial({
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: { uTravel: { value: 0 }, uOpacity: { value: 0 }, uPR: { value: PR }, uHole: { value: new THREE.Vector2() } },
  vertexShader: /* glsl */ `
    uniform float uTravel, uOpacity, uPR;
    uniform vec2 uHole;
    attribute float aRand;
    varying float vA;
    varying vec3 vC;
    void main() {
      vec3 p = position;
      p.xy += uHole;
      p.z = mod(p.z + uTravel * (0.6 + aRand * 0.8) + 30.0, 34.5) - 30.0;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = uPR * (1.2 + aRand * 2.8) * (6.0 / max(0.4, -mv.z));
      vA = uOpacity * smoothstep(-30.0, -18.0, p.z) * (1.0 - smoothstep(3.6, 4.5, p.z)) * (0.35 + aRand * 0.65);
      vC = mix(vec3(1.0, 0.93, 0.82), vec3(0.9, 0.25, 0.28), step(0.9, aRand));
    }
  `,
  fragmentShader: COMMON_POINT_FRAG,
});
{
  const n = COARSE ? 500 : 1100;
  const pos = new Float32Array(n * 3);
  const rnd = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.15 + Math.pow(Math.random(), 0.7) * 4;
    pos.set([Math.cos(a) * r, Math.sin(a) * r, -30 + Math.random() * 34.5], i * 3);
    rnd[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
  const spores = new THREE.Points(geo, sporeMat);
  spores.renderOrder = 6;
  spores.frustumCulled = false;
  scene.add(spores);
}

/* The flower. */

const flowerMat = new THREE.ShaderMaterial({
  transparent: true,
  depthTest: false,
  depthWrite: false,
  uniforms: { uTex: { value: flowerTex }, uScale: { value: new THREE.Vector2(1, 1) }, uOpacity: { value: 0 }, uZoom: { value: 1 }, uShift: { value: 0 } },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D uTex;
    uniform vec2 uScale;
    uniform float uOpacity, uZoom, uShift;
    varying vec2 vUv;
    void main() {
      vec2 uv = (vUv - 0.5) * uScale / uZoom + 0.5;
      uv.y -= uShift; // lifts the flower to make room for the machine
      gl_FragColor = vec4(texture2D(uTex, uv).rgb, uOpacity);
    }
  `,
});
const flowerPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flowerMat);
flowerPlane.renderOrder = 3;
scene.add(flowerPlane);

/* ---------- Layout ---------- */

function holeWorld() {
  const s = voidMat.uniforms.uScale.value;
  const sx = (HOLE_UV.x - 0.5) / s.x + 0.5;
  const sy = (HOLE_UV.y - 0.5) / s.y + 0.5;
  return new THREE.Vector2((sx - 0.5) * view.w, (sy - 0.5) * view.h);
}

// The hole's position inside whichever crop of the void film was loaded.
const HOLE_UV = new THREE.Vector2(HOLE.x, HOLE.y);
function updateHole() {
  const v = voidVideo;
  const va = v.videoWidth ? v.videoWidth / v.videoHeight : SHAPE === "tall" ? 0.75 : 16 / 9;
  const full = 16 / 9;
  HOLE_UV.set((HOLE.x * full - (full - va) / 2) / va, HOLE.y);
  voidMat.uniforms.uCenter.value.copy(HOLE_UV);
  voidMat.uniforms.uAspect.value = va;
}

function resize() {
  view.W = innerWidth;
  view.H = innerHeight;
  renderer.setSize(view.W, view.H, false);
  camera.aspect = view.W / view.H;
  camera.updateProjectionMatrix();
  view.h = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  view.w = view.h * camera.aspect;
  for (const m of [ghost, voidPlane, flowerPlane]) m.scale.set(view.w, view.h, 1);

  logoMat.uniforms.uScale.value = Math.min(view.h * 0.56, view.w * 0.7 / logoAspect);
  logoMat.uniforms.uSpread.value = Math.max(view.w, view.h) * 1.1;
  logoMat.uniforms.uSize.value = COARSE ? 2.6 : 2.2;

  voidMat.uniforms.uScale.value.copy(coverScale(voidVideo));
  flowerMat.uniforms.uScale.value.copy(coverScale(flowerVideo));
  updateHole();
  const hw = holeWorld();
  filmUniforms.uHole.value.copy(hw);
  sporeMat.uniforms.uHole.value.copy(hw);

  buildGrid();
  measureTrack();
}

/* ---------- Input ---------- */

const mouse = { x: innerWidth / 2, y: innerHeight / 2, sx: innerWidth / 2, sy: innerHeight / 2, speed: 0, lastSpark: 0, moved: false };
const cursorDot = $("i", cursor);
const cursorRing = $("b", cursor);

function onPointer(x, y) {
  const dt = Math.max(1, performance.now() - (mouse.t || 0));
  const dist = Math.hypot(x - mouse.x, y - mouse.y);
  mouse.speed = Math.max(mouse.speed, (dist / dt) * 1000);
  mouse.x = x;
  mouse.y = y;
  mouse.t = performance.now();
  mouse.moved = true;
}

addEventListener("pointermove", (e) => onPointer(e.clientX, e.clientY), { passive: true });
addEventListener("touchmove", (e) => { const t = e.touches[0]; if (t) onPointer(t.clientX, t.clientY); }, { passive: true });

document.addEventListener("pointerover", (e) => {
  cursor.classList.toggle("hover", Boolean(e.target.closest("[data-hover], a, button, input")));
});

function mouseWorld() {
  return new THREE.Vector2((mouse.sx / view.W - 0.5) * view.w, -(mouse.sy / view.H - 0.5) * view.h);
}

soundButton.addEventListener("click", () => setSound(!sound.enabled));

function setSound(on) {
  sound.setEnabled(on);
  soundButton.setAttribute("aria-pressed", String(on));
  $(".sound-label", soundButton).textContent = on ? "Sound on" : "Sound off";
}

/* ---------- State ---------- */

const state = {
  phase: "loading", // loading > intro > scroll > diving > reward
  introStart: 0,
  assembled: false,
  scroll: 0,
  scrollVel: 0,
  depth: 0,
  depthVel: 0,
  typedDepth: 0,
  plunge: 0,
  jolt: 0,
  travel: 0,
  flower: 0,
  flowerTarget: 0,
  flowerShift: 0,
  gateShown: false,
  number: null,
};

/* ---------- Loading ---------- */

async function load() {
  const font = document.fonts.load('300 1em "Aspekta"').catch(() => {});
  const logo = buildLogo();
  let done = 0;
  const total = allVideos.length + 2;
  let shown = 0;
  const bump = () => done++;
  font.then(bump);
  logo.then(bump);
  const videos = allVideos.map(
    (v) =>
      new Promise((res) => {
        const ok = () => { bump(); res(); };
        if (v.readyState >= 3) return ok();
        v.addEventListener("canplaythrough", ok, { once: true });
        v.addEventListener("error", ok, { once: true });
        v.load();
      }),
  );

  const counting = (async () => {
    for (;;) {
      const target = (done / total) * 100;
      shown = Math.min(100, shown + Math.max(1.2, (target - shown) * 0.1));
      if (shown > target) shown = target;
      loaderCount.textContent = String(Math.floor(shown)).padStart(3, "0");
      if (shown >= 100) return;
      await wait(16);
    }
  })();

  // Never hold anyone on the loader for more than 12 s.
  await Promise.race([Promise.all([font, logo, ...videos, counting]), wait(12000).then(() => logo)]);
  loaderCount.textContent = "100";
  resize();
  loader.classList.add("ready");
  $(".loader-label").textContent = "Les Shapeshifters";
}

$$(".loader-enter button").forEach((b) =>
  b.addEventListener("click", () => enter(b.dataset.sound === "1")),
);

async function enter(withSound) {
  if (state.phase !== "loading") return;
  setSound(withSound);
  // iOS allows playback only inside a tap: start every film now.
  allVideos.forEach((v) => {
    v.play().then(() => { if (v === flowerVideo) v.pause(); }).catch(() => {});
  });
  loader.classList.add("gone");
  state.phase = "intro";
  state.introStart = performance.now() + 500;
  sound.drone(0.05, 240);
  setTimeout(() => sound.swell(), 350);
  nav.classList.add("show");
}

/* ---------- The void: typing ---------- */

function emailDepth(v) {
  const at = v.indexOf("@");
  const local = at < 0 ? v.length : at;
  let d = Math.min(local, 28) * 0.05;
  if (at >= 0) {
    d += 0.65;
    const domain = v.slice(at + 1);
    const dot = domain.lastIndexOf(".");
    d += Math.min(dot < 0 ? domain.length : dot, 20) * 0.05;
    if (dot >= 0) d += 0.45 + Math.min(domain.length - dot - 1, 4) * 0.32;
  }
  return d;
}

let lastValue = "";
email.addEventListener("input", () => {
  const v = email.value;
  const grew = v.length > lastValue.length;
  const added = grew ? v.slice(lastValue.length) : "";
  state.typedDepth = emailDepth(v.trim());
  if (grew) {
    state.jolt = 1;
    state.depthVel += 1.2;
    if (added.includes("@")) {
      state.depthVel += 3;
      state.jolt = 2.5;
      sound.drop();
    } else if (added.includes(".") && v.includes("@")) {
      sound.whoosh();
    }
    sound.key(state.depth);
  } else {
    sound.tick();
  }
  lastValue = v;
  errorText.textContent = "";
  form.classList.toggle("valid", isEmail(v));
});

function isEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
}

async function fetchNumber() {
  try {
    const { count } = await (await fetch(COUNT_URL)).json();
    if (Number.isInteger(count)) return count + 1;
  } catch (e) {}
  return FALLBACK_NUMBER;
}

function showGate() {
  if (state.gateShown) return;
  state.gateShown = true;
  gate.classList.add("show");
  fetchNumber().then((n) => (state.number = n));
  if (!COARSE) setTimeout(() => email.focus({ preventScroll: true }), 600);
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (state.phase === "diving" || state.phase === "reward") return;
  if (!isEmail(email.value)) {
    errorText.textContent = "That email doesn't look complete yet";
    form.classList.remove("shake");
    void form.offsetWidth;
    form.classList.add("shake");
    sound.buzz();
    return;
  }
  state.phase = "diving";
  email.blur();
  document.body.classList.add("is-locked");
  // PROTOTYPE: the live site posts the form to Brevo here (see ../main.js).
  await coinDive();
  await showReward();
});

/* ---------- The coin's journey ---------- */

function placeFly(rect) {
  Object.assign(coinFly.style, {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    visibility: "visible",
  });
}

async function coinDive() {
  const r = coin.getBoundingClientRect();
  placeFly(r);
  coin.style.visibility = "hidden";
  sound.ting(1250);

  // To the hole, on screen.
  const hw = holeWorld();
  const hx = (hw.x / view.w + 0.5) * view.W;
  const hy = (-hw.y / view.h + 0.5) * view.H;
  const dx = hx - (r.left + r.width / 2);
  const dy = hy - (r.top + r.height / 2);

  for (let i = 0; i < 7; i++) setTimeout(() => sound.tick(), 120 + i * 120);
  const anim = coinFly.animate(
    [
      { transform: "translate(0,0) rotateY(0deg) scale(1)", opacity: 1 },
      { transform: `translate(${dx * 0.45}px, ${dy - 160}px) rotateY(720deg) scale(2.4)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) rotateY(1080deg) scale(2.1)`, opacity: 1, offset: 0.68 },
      { transform: `translate(${dx}px, ${dy}px) rotateY(1260deg) scale(0.04)`, opacity: 0 },
    ],
    { duration: REDUCED ? 600 : 2300, easing: "cubic-bezier(.65,0,.35,1)", fill: "forwards" },
  );

  setTimeout(() => {
    gate.classList.remove("show");
    state.plunge = 5;
    state.depthVel += 4;
    sound.drop();
  }, REDUCED ? 300 : 1500);

  await anim.finished;
  coinFly.style.visibility = "hidden";
  await wait(REDUCED ? 200 : 900);
}

function buildReels() {
  reels.forEach((reel) => {
    const strip = $(".strip", reel);
    strip.innerHTML = "";
    for (let k = 0; k < 6; k++) {
      for (let d = 0; d < 10; d++) {
        const cell = document.createElement("div");
        cell.textContent = d;
        strip.appendChild(cell);
      }
    }
  });
}
buildReels();

function easeOutBack(t, s = 1.1) {
  const c3 = s + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
}

function spin(number) {
  const digits = String(number).padStart(4, "0").slice(-4).split("").map(Number);
  return Promise.all(
    reels.map(
      (reel, i) =>
        new Promise((res) => {
          const strip = $(".strip", reel);
          const h = reel.clientHeight;
          const target = (5 * 10 + digits[i]) * h;
          const dur = (REDUCED ? 500 : 1700) + i * (REDUCED ? 100 : 480);
          const t0 = performance.now();
          let lastY = 0;
          let lastCell = -1;
          const frame = (now) => {
            const t = Math.min(1, (now - t0) / dur);
            const y = easeOutBack(t) * target;
            const v = Math.abs(y - lastY);
            lastY = y;
            strip.style.transform = `translateY(${-y}px)`;
            strip.style.filter = `blur(${Math.min(7, v * 0.12).toFixed(2)}px)`;
            const cell = Math.round(y / h);
            if (cell !== lastCell) {
              lastCell = cell;
              if (t < 0.97) sound.tick();
            }
            if (t < 1) return requestAnimationFrame(frame);
            strip.style.filter = "";
            reel.classList.add("locked");
            sound.clunk();
            res();
          };
          requestAnimationFrame(frame);
        }),
    ),
  );
}

async function showReward() {
  state.phase = "reward";
  state.flowerTarget = 1;
  flowerVideo.currentTime = 0;
  flowerVideo.play().catch(() => {});
  sound.drone(0.03, 1200);

  const number = state.number ?? (await fetchNumber());
  charmNumber.textContent = String(number).padStart(4, "0");

  await wait(REDUCED ? 200 : 1400);
  reward.classList.add("show", "machine-in");
  await wait(REDUCED ? 200 : 1100);

  // The same coin drops into the machine.
  machineCoin.style.opacity = 1;
  sound.ting(1400);
  const drop = machineCoin.animate(
    [
      { transform: "translateY(-120px) rotateY(0deg)", opacity: 0 },
      { transform: "translateY(-20px) rotateY(360deg)", opacity: 1, offset: 0.5 },
      { transform: "translateY(110px) rotateY(540deg)", opacity: 1 },
    ],
    { duration: REDUCED ? 300 : 1100, easing: "cubic-bezier(.5,0,.75,0)", fill: "forwards" },
  );
  await drop.finished;
  sound.clunk();
  lever.classList.add("pull");
  await wait(250);

  await spin(number);
  sound.chime();
  announce.textContent = `You are shapeshifter number ${number}`;
  await wait(REDUCED ? 200 : 1000);

  flash.classList.add("go");
  sound.ting(980);
  reward.classList.add("charm-in");
  await wait(600);
  reward.classList.add("done");
}

/* ---------- Frame loop ---------- */

const clock = new THREE.Clock();

function updateFilms(p, time) {
  const fp = map(p, P.filmsStart, P.filmsEnd) * 3; // 0..3
  const idx = Math.min(2, Math.floor(fp));
  const frac = fp - idx;
  const m = idx < 2 ? sstep(0.6, 1.0, frac) : 0;
  const A = FILMS[idx];
  const B = FILMS[Math.min(2, idx + 1)];

  filmUniforms.uTexA.value = filmTex[idx];
  filmUniforms.uTexB.value = filmTex[Math.min(2, idx + 1)];
  filmUniforms.uParA.value.set(A.invert, A.lo, A.hi);
  filmUniforms.uParB.value.set(B.invert, B.lo, B.hi);
  filmUniforms.uScaleA.value.copy(coverScale(filmVideos[idx]));
  filmUniforms.uScaleB.value.copy(coverScale(filmVideos[Math.min(2, idx + 1)]));
  filmUniforms.uMix.value = m;
  filmUniforms.uTime.value = time;

  const on = sstep(P.filmsStart, P.filmsStart + 0.05, p) * (1 - sstep(P.voidStart + 0.04, P.voidFull, p));
  filmUniforms.uOpacity.value = on;
  filmUniforms.uCollapse.value = sstep(P.voidStart - 0.03, P.voidFull - 0.02, p);
  ghostMat.uniforms.uOpacity.value = on * 0.1;
  ghostMat.uniforms.uMix.value = m;

  // The sentence.
  const trackOn = sstep(P.filmsStart, P.filmsStart + 0.03, p) * (1 - sstep(P.filmsEnd - 0.02, P.filmsEnd + 0.01, p));
  track.style.opacity = trackOn;
  if (trackOn > 0) {
    trackInner.style.transform = `translate3d(${trackX(fp).toFixed(1)}px,0,0)`;
    const vel = clamp(state.scrollVel * 40, -1.5, 1.5);
    trackChars.forEach((c, i) => {
      const y = Math.sin(i * 0.42 + time * 2.2) * vel * 26;
      const r = Math.sin(i * 0.31 + time * 1.7) * vel * 6;
      c.style.transform = Math.abs(vel) > 0.01 ? `translate3d(0,${y.toFixed(1)}px,0) rotate(${r.toFixed(1)}deg)` : "";
    });
  }

  hud.classList.toggle("show", p > P.filmsStart + 0.02 && p < P.voidStart);
  hudIndex.textContent = `(0${idx + 1})`;
  hudLabel.textContent = FILMS[m > 0.5 ? idx + 1 : idx].label;
  hudBar.style.transform = `scaleX(${map(p, P.filmsStart, P.filmsEnd).toFixed(3)})`;

  return { on, idx };
}

let lastVideoCheck = 0;
function manageVideos(p, idx, now) {
  if (now - lastVideoCheck < 300) return;
  lastVideoCheck = now;
  const need = new Set();
  if (state.phase === "reward") need.add(flowerVideo);
  else {
    if (p < P.voidFull) { need.add(filmVideos[idx]); need.add(filmVideos[Math.min(2, idx + 1)]); }
    if (p > P.voidStart - 0.08) need.add(voidVideo);
  }
  for (const v of [...filmVideos, voidVideo]) {
    if (need.has(v) && v.paused) v.play().catch(() => {});
    if (!need.has(v) && !v.paused) v.pause();
  }
}

function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  const time = clock.elapsedTime;
  const now = performance.now();

  // Scroll, smoothed.
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const target = clamp(scrollY / maxScroll);
  const prev = state.scroll;
  state.scroll = state.phase === "diving" || state.phase === "reward" ? state.scroll : damp(state.scroll, target, 5, dt);
  state.scrollVel = damp(state.scrollVel, (state.scroll - prev) / Math.max(dt, 1e-3) / 60, 8, dt);
  const p = state.scroll;

  // Mouse, smoothed.
  mouse.sx = damp(mouse.sx, mouse.x, 14, dt);
  mouse.sy = damp(mouse.sy, mouse.y, 14, dt);
  mouse.speed = damp(mouse.speed, 0, 6, dt);
  cursorDot.style.transform = `translate3d(${mouse.x}px,${mouse.y}px,0)`;
  cursorRing.style.transform = `translate3d(${mouse.sx}px,${mouse.sy}px,0)`;
  const mw = mouse.moved ? mouseWorld() : new THREE.Vector2(99, 99);

  // 1. Logo.
  if (state.phase !== "loading") {
    const t = REDUCED ? 1 : clamp((now - state.introStart) / 2800, 0, 1.2);
    logoMat.uniforms.uT.value = t;
    if (!state.assembled && t >= 1) {
      state.assembled = true;
      state.phase = "scroll";
      document.body.classList.remove("is-locked");
      hint.classList.add("show");
      sound.ting(1320);
      state.sweepStart = time;
    }
  }
  logoMat.uniforms.uTime.value = time;
  logoMat.uniforms.uMouse.value.copy(mw);
  logoMat.uniforms.uScatter.value = sstep(0.002, P.introEnd, p);
  logoMat.uniforms.uSweep.value = state.sweepStart ? -2 + (time - state.sweepStart) * 2.2 : -3;
  logoPoints.visible = p < P.introEnd + 0.02;
  if (p > 0.008) hint.classList.remove("show");

  // 2. Films.
  const { on: filmsOn, idx } = updateFilms(p, time);
  filmUniforms.uMouse.value.copy(mw);
  filmUniforms.uMouseF.value = damp(filmUniforms.uMouseF.value, 0.7 + clamp(mouse.speed / 2500) * 1.3, 4, dt);
  filmPoints.visible = filmsOn > 0.001 || filmUniforms.uCollapse.value < 1;
  ghost.visible = filmsOn > 0.001;

  // Mouse sound over the particles.
  const mouseZone = Math.max(filmsOn, state.phase === "scroll" ? 1 - sstep(0, P.introEnd, p) : 0);
  if (sound.ok) {
    sound.wind(clamp(mouse.speed / 3000) * 0.22 * mouseZone, 250 + (1 - mouse.sy / view.H) * 2600);
    if (mouseZone > 0.3 && mouse.speed > 700 && now - mouse.lastSpark > 70 && Math.random() < mouse.speed / 5000) {
      mouse.lastSpark = now;
      sound.sparkle(1 - mouse.sy / view.H);
    }
  }

  // 3. The void.
  const voidIn = sstep(P.voidStart, P.voidFull, p);
  const scrollDepth = map(p, P.voidFull, 1) * 0.45;
  const targetDepth = scrollDepth + state.typedDepth + state.plunge;
  // A spring, so each key gives a small jolt forward.
  state.depthVel += (targetDepth - state.depth) * 38 * dt;
  state.depthVel *= Math.exp(-7.5 * dt);
  state.depth += state.depthVel * dt;
  state.jolt = damp(state.jolt, 0, 5, dt);

  voidMat.uniforms.uDepth.value = Math.max(0, state.depth);
  voidMat.uniforms.uAb.value = 0.004 + clamp(Math.abs(state.depthVel) * 0.012, 0, 0.05);
  voidMat.uniforms.uTime.value = time;
  voidMat.uniforms.uMouse.value.set(mouse.sx / view.W - 0.5, -(mouse.sy / view.H - 0.5));
  state.flower = damp(state.flower, state.flowerTarget, 1.4, dt);
  voidMat.uniforms.uOpacity.value = voidIn * (1 - state.flower);
  voidPlane.visible = voidIn > 0.001 && state.flower < 0.999;

  state.travel += dt * (0.8 + Math.abs(state.depthVel) * 6 + state.depth * 0.6);
  sporeMat.uniforms.uTravel.value = state.travel;
  sporeMat.uniforms.uOpacity.value = voidIn * (1 - state.flower) * clamp(0.25 + state.depth * 0.35);

  // Camera trembles on every jolt.
  camera.position.x = (Math.random() - 0.5) * 0.02 * state.jolt;
  camera.position.y = (Math.random() - 0.5) * 0.02 * state.jolt;

  if (p > P.gateAt && state.phase === "scroll") showGate();
  const d = state.depth;
  const typed = Math.max(0, d - scrollDepth); // the title only moves when you type
  gateTitle.style.setProperty("--s", (1 + typed * 0.85 + typed * typed * 0.12).toFixed(3));
  gateTitle.style.setProperty("--o", (1 - sstep(0.5, 2.2, typed)).toFixed(3));
  gateTitle.style.setProperty("--b", `${(sstep(0.8, 2.4, typed) * 8).toFixed(1)}px`);
  depthText.textContent = String(Math.round(Math.max(0, d) * 333)).padStart(4, "0");

  if (sound.ok && state.phase !== "reward") {
    if (voidIn > 0.01) sound.drone(0.05 + voidIn * 0.05, 120 + 900 * Math.exp(-d * 0.5));
    else sound.drone(0.05, 240 + filmsOn * 200);
  }

  // 4. The flower.
  flowerMat.uniforms.uOpacity.value = state.flower;
  flowerMat.uniforms.uZoom.value = 1.0 + (1 - state.flower) * 0.25;
  flowerPlane.visible = state.flower > 0.001;
  state.flowerShift = damp(state.flowerShift, reward.classList.contains("machine-in") ? 0.17 : 0, 1.6, dt);
  flowerMat.uniforms.uShift.value = state.flowerShift;

  // The charm tilts with the cursor.
  if (reward.classList.contains("charm-in")) {
    const nx = mouse.sx / view.W - 0.5;
    const ny = mouse.sy / view.H - 0.5;
    charm.style.setProperty("--rx", `${(-ny * 26).toFixed(2)}deg`);
    charm.style.setProperty("--ry", `${(nx * 34).toFixed(2)}deg`);
    charm.style.setProperty("--sx", `${(50 + nx * 120).toFixed(1)}%`);
  }

  manageVideos(p, idx, now);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

/* ---------- Start ---------- */

addEventListener("resize", () => {
  resize();
});

if (window.visualViewport) {
  const fit = () => {
    gate.style.setProperty("--view-top", `${visualViewport.offsetTop}px`);
    gate.style.setProperty("--view-height", `${visualViewport.height}px`);
  };
  visualViewport.addEventListener("resize", fit);
  visualViewport.addEventListener("scroll", fit);
}

for (const v of allVideos) v.addEventListener("loadedmetadata", resize);

resize();
requestAnimationFrame(frame);
load();
