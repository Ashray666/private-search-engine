// The room behind the page: a head made of 86 plates in front of one lit panel.
// `story` runs from 0 to 8 as the page scrolls. Each whole number is one arrangement of the plates.
import * as THREE from "./vendor/three.module.min.js";
import { plates, COUNT, PITCH } from "./head.js";

const V = THREE.Vector3, WALL = -2.6, FLOOR = -0.86;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t);
const bell = (x, w) => Math.exp(-((x / w) ** 2)), rand = (i) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/* The seven details, from the crown down. `fate`: what happens to them on the way to an engine. */
export const BANDS = [
  { id: "cookies", from: 1.0, to: 0.68, fate: "stop" }, { id: "page", from: 0.68, to: 0.56, fate: "stop" }, { id: "screen", from: 0.56, to: 0.45, fate: "stop" },
  { id: "browser", from: 0.45, to: 0.325, fate: "swap" }, { id: "search", from: 0.325, to: 0.165, fate: "same" }, { id: "language", from: 0.165, to: -0.02, fate: "swap" }, { id: "address", from: -0.02, to: -0.8, fate: "same" },
];
/* Which ten plates stay when the other 76 are switched off */
export const TEN = [4, 12, 20, 25, 30, 34, 37, 41, 46, 72];
// Four plates to a point, split by which engine gave them: DuckDuckGo, Brave, Bing. The scores are 6.00, 4.75, 1.50, 1.17, 1.00 and 0.33
export const STACKS = [[12, 6, 6], [3, 12, 4], [4, 2, 0], [3, 0, 2], [0, 0, 4], [0, 1, 0]], TONE = [0, 0.4, 0.95];

const LIGHT = /* glsl */ `
uniform vec3 uBright,uMid,uDark; uniform vec4 uRect; uniform sampler2D uWord; uniform float uWordOn;
float box(vec2 p,vec2 b){vec2 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,q.y),0.);}
vec3 wall(vec2 p,float blur){
  float d=box(p-uRect.xy,uRect.zw), panel=smoothstep(.012+blur,-.012-blur,d);
  float up=clamp((p.y-uRect.y)/(uRect.w*2.)+.5,0.,1.);
  vec3 lit=mix(uMid*1.12,uBright,smoothstep(.0,.95,up*.62+.38*smoothstep(uRect.z,0.,abs(p.x-uRect.x))));
  lit*=1.-.16*exp(-abs(d)*9.)*panel;
  float spill=exp(-max(d,0.)*1.55); vec3 around=uDark+uMid*(.2*spill*spill+.12*spill);
  return mix(around,lit,panel);
}`;

export function createWorld(canvas) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.autoClear = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40), head = new THREE.Group(); scene.add(head);
  const word = document.createElement("canvas"); word.width = 1024; word.height = 640; const pen = word.getContext("2d"), wordMap = new THREE.CanvasTexture(word); wordMap.colorSpace = THREE.NoColorSpace; wordMap.anisotropy = 4;
  const shared = { uBright: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uDark: { value: new THREE.Color() }, uRect: { value: new THREE.Vector4() }, uWord: { value: wordMap }, uWordOn: { value: 0 }, uAt: { value: new V() }, uFloor: { value: 0 } };

  const room = new THREE.Mesh(new THREE.PlaneGeometry(40, 24), new THREE.ShaderMaterial({ uniforms: shared, depthWrite: false,
    vertexShader: "varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
    fragmentShader: `${LIGHT} uniform vec3 uAt; varying vec3 vP; void main(){vec3 c=wall(vP.xy,0.);vec2 t=(vP.xy-uRect.xy-uAt.xy)/(vec2(3.2,2.)*uAt.z)+.5;float w=(t.x>0.&&t.x<1.&&t.y>0.&&t.y<1.)?texture2D(uWord,t).r:0.;c=mix(c,uMid*.82,w*uWordOn);gl_FragColor=vec4(c,1.);}` }));
  room.position.z = WALL; room.renderOrder = -2; scene.add(room);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 14).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: shared, transparent: true, depthWrite: false,
    vertexShader: "varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
    fragmentShader: `${LIGHT} uniform float uFloor; varying vec3 vP; void main(){vec3 r=normalize(vP-cameraPosition);r.y=-r.y;float t=(${WALL.toFixed(1)}-vP.z)/min(r.z,-.02);vec2 h=vP.xy+r.xy*t;float f=.07+.42*pow(1.-clamp(r.y,0.,1.),4.);vec3 c=mix(uDark*.8,wall(h,.05+t*.09),f);gl_FragColor=vec4(c,uFloor);}` }));
  floor.position.set(0, FLOOR, WALL + 7); floor.renderOrder = -1; scene.add(floor);

  const VERT = `attribute vec3 plain,plainNormal; attribute float edge; uniform float uPlain; varying vec3 vP,vN; varying float vE;
  void main(){vec3 p=mix(position,plain,uPlain),n=normalize(mix(normal,plainNormal,uPlain));vec4 w=modelMatrix*vec4(p,1.);vP=w.xyz;vN=mat3(modelMatrix)*n;vE=edge;gl_Position=projectionMatrix*viewMatrix*w;}`;
  const FRAG = `${LIGHT} uniform float uFade,uOpen,uLit; varying vec3 vP,vN; varying float vE;
  void main(){
    vec3 N=normalize(vN),v=normalize(cameraPosition-vP),R=reflect(-v,N); if(dot(N,v)<0.)N=-N;
    float ao=mix(smoothstep(.45,1.,vE)*.94+.06,1.,uOpen), fres=.05+.95*pow(1.-max(dot(N,v),0.),4.);
    vec3 to=vec3(uRect.xy+clamp(vP.xy-uRect.xy,-uRect.zw,uRect.zw)*.6,${WALL.toFixed(1)})-vP; float back=max(dot(N,normalize(to))*.72+.28,0.);
    vec3 c=uDark*.3+mix(uMid,uBright,.35)*back*back*.36*ao;
    float t=(${WALL.toFixed(1)}-vP.z)/min(R.z,-.001); vec3 mirror=R.z<-.02?wall(vP.xy+R.xy*t,.12):uDark*.5;
    c+=mirror*fres*ao*.95;
    c+=uMid*.17*max(dot(N,normalize(vec3(-.75,.35,.9))),0.)*ao;                      // a little fill from the front, so the face has form
    c+=vec3(1.)*.045*pow(max(dot(R,normalize(vec3(-.6,.7,.6))),0.),18.)*ao;
    c=mix(c,mix(uMid*.8,uBright*1.1,uLit)*(.5+.6*max(dot(N,normalize(vec3(-.3,.5,.8))),0.)),smoothstep(0.,.35,uLit)*.92);
    gl_FragColor=vec4(c,uFade);
  }`;
  const set = plates().map((p, i) => {
    const own = { uPlain: { value: 0 }, uFade: { value: 1 }, uOpen: { value: 0 }, uLit: { value: 0 } };
    const mesh = new THREE.Mesh(p.geometry, new THREE.ShaderMaterial({ uniforms: { ...shared, ...own }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, transparent: true }));
    mesh.frustumCulled = false; head.add(mesh); return { ...p, i, mesh, own, band: BANDS.findIndex((b) => p.y > b.to), push: 0, turn: 0 };
  });

  /* ---------- Arrangements ---------- */
  let narrow = false, poses = [], shots = [];
  const col = (h) => new THREE.Color(h).convertSRGBToLinear !== undefined ? new THREE.Color().setStyle(h, THREE.SRGBColorSpace) : new THREE.Color(h);
  const LOOKS = [
    ["#dbe6ee", "#4f86b0", "#081722"], ["#9fbdd2", "#23506f", "#050e16"], ["#ffc4b3", "#d23c43", "#2a0817"], ["#c3f0e4", "#1d8f8a", "#04232a"],
    ["#ffdcb5", "#c9652c", "#2a0f07"], ["#ffdcb5", "#c9652c", "#2a0f07"], ["#e0efc6", "#5c9a4f", "#0a1f14"], ["#8fb0c6", "#1f4660", "#040b12"], ["#dbe6ee", "#4f86b0", "#081722"],
  ].map((l) => l.map(col));

  function arrange() {
    const still = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, plain: 0, fade: 1, open: 0, lit: 0, s: 1, h: 1 };
    const whole = set.map((p) => ({ ...still, y: p.y }));
    const gap = narrow ? 0.15 : 0.082, open = set.map((p) => ({ ...still, y: p.y + (4 - p.band) * gap - (p.band === 6 ? 0 : 0), open: 0.03 }));
    const stripped = set.map((p, i) => {
      const o = open[i], fate = BANDS[p.band].fate;
      if (fate === "stop") return { ...o, z: -3.6 - rand(i) * 1.4, y: o.y + (rand(i + 9) - 0.5) * 0.5, ry: (rand(i + 3) - 0.5) * 2.4, rx: (rand(i + 5) - 0.5) * 0.9, fade: 0 };
      return { ...o, plain: fate === "swap" ? 1 : 0 };
    });
    // The head stands whole, then all but ten plates fall out of it. The ten that stay still trace a face.
    const row = set.map((p) => ({ ...still, y: p.y }));
    const ten = set.map((p, i) => {
      const k = TEN.indexOf(i);
      if (k < 0) return { ...still, y: p.y - 2.6 - rand(i) * 1.1, x: (rand(i + 7) - 0.5) * 1.3, z: (rand(i + 2) - 0.5) * 1.6, rx: (rand(i) - 0.5) * 2.6, rz: (rand(i + 4) - 0.5) * 2.2, open: 0.5, fade: 0 };
      return { ...still, y: 0.98 - k * 0.197, open: 0.3, h: 4.2, s: i > 60 ? 0.86 : 1 };
    });
    let n = 0; const piles = set.map((p) => ({ ...still, y: 2.6 + rand(p.i) * 1.2, x: (rand(p.i + 2) - 0.5) * 4, plain: 1, fade: 0, open: 0.35 }));
    const size = narrow ? 0.128 : 0.2;
    STACKS.forEach((parts, s) => { let k = 0; parts.forEach((h, tone) => { for (let q = 0; q < h; q++, k++) { const at = 18 + n++; piles[at] = { ...still, x: (s - 2.5) * (narrow ? 0.3 : 0.46), y: FLOOR + 0.02 + k * PITCH * (narrow ? 1.75 : 2.1), z: -set[at].cz * 0.4 * (size / set[at].radius), plain: 1, open: 0.2, s: size / set[at].radius, h: 1.7, lit: TONE[tone] }; } }); });
    poses = [whole, whole, open, stripped, row, ten, piles, whole, whole];
    // yaw: which way the head faces. x, y: where it stands. cam: distance, height, sideways. rect: the lit panel. 
    const w = narrow;
    shots = [
      { yaw: -1.5, x: w ? 0.12 : 0.62, y: w ? -1.34 : -0.2, dist: w ? 6.6 : 4.5, cy: 0.12, cx: 0, rect: w ? [0.25, -1.76, 1.05, 1.6] : [2.12, 0.18, 2.4, 1.9], floor: 0, scale: 1 },
      { yaw: -1.05, x: w ? 0.9 : 1.62, y: -0.2, dist: w ? 6.6 : 4.5, cy: 0.12, cx: 0, rect: w ? [1.5, 0.1, 0.7, 2.4] : [2.5, 0.1, 0.62, 2.6], floor: 0, scale: 1 },
      { yaw: -1.5, x: w ? 0.56 : 0.06, y: w ? -0.1 : -0.2, dist: w ? 9 : 5.8, cy: 0.05, cx: 0, rect: w ? [1.0, 0.05, 1.12, 2.3] : [0.1, 0.0, 1.3, 1.68], floor: 0, scale: 1 },
      { yaw: -1.5, x: w ? 0.56 : 0.06, y: w ? -0.1 : -0.2, dist: w ? 9 : 5.8, cy: 0.05, cx: 0, rect: w ? [1.0, 0.05, 1.12, 2.3] : [0.1, 0.0, 1.3, 1.68], floor: 0, scale: 1 },
      { yaw: -1.42, x: w ? -0.4 : 0.4, y: w ? 0.23 : 0.3, dist: w ? 7.4 : 5.8, cy: 0.42, cx: 0, rect: w ? [0, 0.66, 1.5, 1.3] : [0, 0.45, 2.75, 1.2], floor: 0, scale: w ? 0.56 : 0.72 },
      { yaw: -1.42, x: w ? -0.4 : 0.4, y: w ? 0.23 : 0.3, dist: w ? 7.4 : 5.8, cy: 0.42, cx: 0, rect: w ? [0, 0.66, 1.5, 1.3] : [0, 0.45, 2.75, 1.2], floor: 0, scale: w ? 0.56 : 0.72 },
      { yaw: 0, x: w ? 0 : 0.78, y: 0, dist: w ? 8 : 5.6, cy: w ? 0.55 : 0.4, cx: 0, rect: w ? [0, -0.5, 1.02, 0.55] : [1.12, 0.22, 1.5, 1.22], floor: 1, scale: w ? 0.86 : 0.84 },
      { yaw: Math.PI * 1.06, x: w ? 0.7 : 1.05, y: -0.3, dist: w ? 6.2 : 4.1, cy: 0.1, cx: 0, rect: w ? [0.9, 0.3, 0.12, 3] : [1.45, 0.3, 0.16, 3], floor: 0, scale: 1 },
      { yaw: Math.PI * 0.5, x: w ? 0.1 : 1.02, y: w ? -0.75 : -0.3, dist: w ? 8.2 : 5.6, cy: 0.05, cx: 0, rect: w ? [0.2, -0.2, 1.2, 1.4] : [1.45, 0.05, 1.2, 1.6], floor: 0, scale: 1 },
    ];
  }

  /* ---------- Picture: light spilling over edges, grain, and lenses that smear when you move fast ---------- */
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), pass = (f, u) => new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: f });
  const half = { type: THREE.HalfFloatType, depthBuffer: false }, sharp = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), a = new THREE.WebGLRenderTarget(4, 4, half), b = new THREE.WebGLRenderTarget(4, 4, half);
  const blur = pass("uniform sampler2D t;uniform vec2 d;varying vec2 u;void main(){vec4 c=texture2D(t,u)*.227;for(int i=1;i<5;i++){float f=float(i),w=i==1?.195:i==2?.122:i==3?.054:.016;c+=(texture2D(t,u+d*f)+texture2D(t,u-d*f))*w;}gl_FragColor=c;}", { t: { value: null }, d: { value: new THREE.Vector2() } });
  const out = pass(`uniform sampler2D t,g;uniform float time,smear,on;uniform vec2 res;varying vec2 u;
    float n(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453);}
    void main(){vec2 c=u-.5;vec2 o=c*dot(c,c)*(.004+smear*.03);vec3 s=vec3(texture2D(t,u-o).r,texture2D(t,u).g,texture2D(t,u+o).b);vec3 h=texture2D(g,u).rgb;
    s=s*.93+h*.13; s*=1.-dot(c,c)*.34; s*=on; s=mix(s*12.92,1.055*pow(max(s,0.),vec3(1./2.4))-.055,step(.0031308,s));
    s+=(n(gl_FragCoord.xy)-.5)*.018; gl_FragColor=vec4(s,1.);}`, { t: { value: sharp.texture }, g: { value: b.texture }, time: { value: 0 }, smear: { value: 0 }, on: { value: 0 }, res: { value: new THREE.Vector2() } });
  const draw = (m, target) => { quad.material = m; gl.setRenderTarget(target); gl.render(quad, flat); };

  let W = 1, H = 1, ratio = 1, time = 0, shown = 0, last = 0, waveAt = -9, talk = 0, count = -1;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, in: 0 }, cur = {}, tmp = new V();
  function resize(w, h, quality = 1) {
    W = w; H = h; const wasNarrow = narrow; narrow = w / h < 0.86; if (!poses.length || narrow !== wasNarrow) arrange();
    ratio = Math.min(window.devicePixelRatio || 1, 1.75) * quality; gl.setPixelRatio(ratio); gl.setSize(w, h, false);
    const pw = Math.round(w * ratio), ph = Math.round(h * ratio); sharp.setSize(pw, ph); a.setSize(pw >> 2, ph >> 2); b.setSize(pw >> 2, ph >> 2); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  function write(n) {
    if (n === count) return; count = n; pen.fillStyle = "#000"; pen.fillRect(0, 0, 1024, 640); pen.fillStyle = "#fff"; pen.textAlign = "center"; pen.textBaseline = "alphabetic"; pen.font = '700 620px "Radio Canada Big", sans-serif'; pen.letterSpacing = "-30px"; pen.fillText(String(n), 497, 536); wordMap.needsUpdate = true;
  }

  function update(dt, story) {
    time += dt; const k = Math.min(7, Math.floor(story)), f = clamp(story - k), A = poses[k], B = poses[k + 1], SA = shots[k], SB = shots[k + 1], e = ease(f);
    const speed = clamp(Math.abs(story - last) / Math.max(dt, 0.001) * 0.5); last = story; shown = mix(shown, speed, 0.12);
    pointer.x = mix(pointer.x, pointer.tx, 0.06); pointer.y = mix(pointer.y, pointer.ty, 0.06); talk *= Math.exp(-dt * 5);
    for (const key of ["yaw", "x", "y", "dist", "cy", "floor", "scale"]) cur[key] = mix(SA[key], SB[key], e);
    const fit = Math.max(1, (narrow ? 0.46 : 1.5) / camera.aspect); // stand further back when the window is narrow
    camera.position.set(pointer.x * 0.16, cur.cy + pointer.y * 0.1, cur.dist * fit); camera.lookAt(pointer.x * 0.03, cur.cy * 0.55 + 0.05, 0);
    if (story > 3.4 && story < 6.6) camera.lookAt(0, 0.12, 0);
    head.rotation.y = cur.yaw + (story < 3.5 || story > 6.6 || (story > 3.5 && story < 5.5) ? Math.sin(time * 0.35) * 0.035 + pointer.x * 0.1 : pointer.x * 0.05); head.position.set(cur.x, cur.y, 0); head.scale.setScalar(cur.scale);
    ["uBright", "uMid", "uDark"].forEach((u, c) => shared[u].value.copy(LOOKS[k][c]).lerp(LOOKS[k + 1][c], e)); shared.uRect.value.set(...SA.rect.map((v, i) => mix(v, SB.rect[i], e))); shared.uFloor.value = cur.floor; floor.visible = cur.floor > 0.01;
    shared.uAt.value.set(narrow ? 0 : -1.18, narrow ? 0.78 : 0.02, narrow ? 0.42 : 1.02); shared.uWordOn.value = clamp((story - 3.55) * 4) * clamp((5.75 - story) * 4); if (story > 3.4 && story < 5.9) write(Math.round(mix(82, 10, ease(clamp((story - 4.12) / 0.76)))));
    // Where the pointer is, in the plane of the head
    tmp.set(pointer.tx, pointer.ty, 0.5).unproject(camera).sub(camera.position).normalize(); const reach = camera.position.z / -tmp.z, px = camera.position.x + tmp.x * reach - cur.x, py = (camera.position.y + tmp.y * reach - cur.y) / cur.scale;
    const near = pointer.in * clamp(1.3 - Math.abs(px) * 1.35) * (story < 2 || story > 7.5 ? 1 : story < 3 ? 0.35 : 0), wave = time - waveAt;
    for (const p of set) {
      const s = p.mesh, P = A[p.i], Q = B[p.i], late = k === 3 || k === 4 || k === 5 ? rand(p.i) * 0.45 : k === 2 ? (p.band < 0 ? 0 : p.band * 0.07) : Math.abs(p.y - 0.24) * 0.22, t = ease(clamp((f * 1.5 - late) / Math.max(0.4, 1.5 - 0.5)));
      const want = near * bell(p.y - py, 0.075) * (p.i % 2 ? 1 : -0.8) + (wave < 1.6 ? bell(Math.abs(p.y - 0.235) - wave * 1.15, 0.09) * 0.9 : 0);
      p.push = mix(p.push, want, 1 - Math.exp(-dt * 9)); const mouth = bell(p.y - 0.235, 0.05) * talk;
      s.position.set(mix(P.x, Q.x, t), mix(P.y, Q.y, t), mix(P.z, Q.z, t) + p.push * 0.13 + mouth * 0.05 * Math.sin(time * 31 + p.i)); s.rotation.set(mix(P.rx, Q.rx, t), mix(P.ry, Q.ry, t) + p.push * 0.16, mix(P.rz, Q.rz, t)); const wide = mix(P.s, Q.s, t); s.scale.set(wide, mix(P.h, Q.h, t), wide);
      const u = p.own; u.uPlain.value = mix(P.plain, Q.plain, t); u.uFade.value = mix(P.fade, Q.fade, ease(clamp(t * (Q.fade < P.fade ? 1.7 : 1.15)))); u.uOpen.value = mix(P.open, Q.open, t) + Math.abs(p.push) * 0.3; u.uLit.value = mix(P.lit, Q.lit, t) + Math.abs(p.push) * 0.1; s.visible = u.uFade.value > 0.01;
    }
    out.uniforms.smear.value = shown; out.uniforms.time.value = time % 10; out.uniforms.on.value = Math.min(1, time * 0.9);
    camera.updateMatrixWorld(); head.updateMatrixWorld(true);
  }
  function render() {
    gl.setRenderTarget(sharp); gl.clear(); gl.render(scene, camera);
    blur.uniforms.t.value = sharp.texture; blur.uniforms.d.value.set(2.2 / a.width, 0); draw(blur, a); blur.uniforms.t.value = a.texture; blur.uniforms.d.value.set(0, 2.2 / a.height); draw(blur, b);
    blur.uniforms.t.value = b.texture; blur.uniforms.d.value.set(5 / a.width, 0); draw(blur, a); blur.uniforms.t.value = a.texture; blur.uniforms.d.value.set(0, 5 / a.height); draw(blur, b);
    draw(out, null);
  }
  const reachBack = (p) => { p.geometry.computeBoundingBox(); return p.geometry.boundingBox.min.z; };
  const screen = (v) => { v.applyMatrix4(head.matrixWorld).project(camera); return { x: (v.x * 0.5 + 0.5) * W, y: (0.5 - v.y * 0.5) * H }; };
  return {
    resize, update, render, get narrow() { return narrow; }, get frame() { return gl.info.render.frame; },
    point: (x, y, inside) => { pointer.tx = x; pointer.ty = y; pointer.in = inside ? 1 : 0; },
    speak: () => { talk = Math.min(1, talk + 0.6); }, wave: () => { waveAt = time; talk = 1; },
    mouth: () => screen(new V(0, 0.229, 0.45)),
    /** Left edge of the lit panel, in screen pixels */
    panel: () => { const v = new V(shared.uRect.value.x - shared.uRect.value.z, 0, WALL).project(camera); return (v.x * 0.5 + 0.5) * W; },
    panelRight: () => { const v = new V(shared.uRect.value.x + shared.uRect.value.z, 0, WALL).project(camera); return (v.x * 0.5 + 0.5) * W; },
    /** Middle of each band, on the face side and the back of the head */
    bands: () => BANDS.map((b, i) => {
      const mine = set.filter((p) => p.band === i), p = i === 6 ? mine[8] : mine[mine.length >> 1], y = i === 6 ? poses[2][p.i].y : mine.reduce((t, q) => t + poses[2][q.i].y, 0) / mine.length, box = p.geometry.boundingBox ?? (p.geometry.computeBoundingBox(), p.geometry.boundingBox), at = (z) => screen(new V(0, y, z)), disc = b.fate === "swap";
      return { front: at(box.max.z), back: at(disc ? p.cz * 0.4 - p.radius : box.min.z), after: at(disc ? p.cz * 0.4 + p.radius : box.max.z) };
    }),
    /** Just under the number on the wall */
    number: () => { const at = shared.uAt.value, v = new V(shared.uRect.value.x + at.x, shared.uRect.value.y + at.y - 0.78 * at.z, WALL).project(camera); return { x: (v.x * 0.5 + 0.5) * W, y: (0.5 - v.y * 0.5) * H }; },
    /** Where each of the ten plates ends, on the side away from the face */
    ten: () => TEN.map((i) => screen(new V(0, poses[5][i].y, reachBack(set[i])))),
    stacks: () => STACKS.map((h, s) => screen(new V((s - 2.5) * (narrow ? 0.3 : 0.46), FLOOR, 0))),
  };
}
