// The tube room: one search goes in, a brass chamber keeps everything about you,
// and coloured capsules carry only the question to each engine and back.
import * as THREE from "./vendor/three.module.min.js";

const { Vector3: V, Color } = THREE;
const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/* Glass: clear face-on, bright at the edges, with two long window reflections */
const glass = (tint, strength = 1) =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tint: { value: new Color(tint) }, glow: { value: 0 }, strength: { value: strength } },
    vertexShader: `varying vec3 n; varying vec3 e;
      void main(){ vec4 p = modelViewMatrix * vec4(position,1.); e = normalize(-p.xyz); n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 tint; uniform float glow, strength; varying vec3 n; varying vec3 e;
      void main(){ float f = pow(1. - abs(dot(n,e)), 1.7);
        vec3 h1 = normalize(e + normalize(vec3(-.35,.9,.55))), h2 = normalize(e + normalize(vec3(.3,-.8,.6)));
        float s = pow(max(dot(n,h1),0.), 60.) * .85 + pow(max(dot(n,h2),0.), 40.) * .22;
        vec3 c = mix(tint * .75, vec3(.86,.97,.92), f * .55) * (.35 + f) + s + tint * glow * (.35 + f);
        gl_FragColor = vec4(c, clamp((.07 + f * .62 + s + glow * .22) * strength, 0., 1.)); }`,
  });

/* A small studio for the metal to reflect: warm lamp, cool window, green room */
function studio(renderer) {
  const room = new THREE.Scene();
  room.background = new Color("#0a2a21");
  const panel = (color, power, w, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
  };
  panel("#ffe2b8", 9, 6, 1.6, -3, 6, 3); panel("#cfe9ff", 5, 1.4, 6, 7, 1, 3); panel("#ffd9a0", 3, 8, 0.5, 2, -4, 5); panel("#134d3c", 1, 14, 6, 0, -7, 0);
  const pmrem = new THREE.PMREMGenerator(renderer), map = pmrem.fromScene(room, 0.03).texture;
  pmrem.dispose();
  return map;
}

function slip(text) {
  const c = document.createElement("canvas"); c.width = 320; c.height = 96;
  const g = c.getContext("2d");
  g.fillStyle = "#f3ecdc"; g.fillRect(0, 0, 320, 96); g.fillStyle = "#123528"; g.beginPath(); g.arc(26, 48, 9, 0, 7); g.fill();
  g.font = '600 38px "Archivo", sans-serif'; g.textBaseline = "middle"; g.fillText(text, 52, 51);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createScene(canvas, engines, onLabels) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
  scene.environment = studio(renderer);
  const lamp = new THREE.DirectionalLight("#ffe6c4", 2.2); lamp.position.set(-4, 7, 6); scene.add(lamp);

  const brass = new THREE.MeshStandardMaterial({ color: "#d9a860", metalness: 1, roughness: 0.24 });
  const dark = new THREE.MeshStandardMaterial({ color: "#8a6230", metalness: 1, roughness: 0.38 });
  const steel = new THREE.MeshStandardMaterial({ color: "#c9d2cd", metalness: 1, roughness: 0.3 });
  let world, lines = [], inlet, chamber, rings = [], ports = [], capsules = [], slips = [], tall = false, width = 0, height = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  const ringGeo = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true), lipGeo = new THREE.TorusGeometry(1, 0.13, 14, 44);
  /* A coupling: a sleeve with two rolled lips, set around a tube */
  function coupling(point, tangent, r, len = 0.2, mat = brass) {
    const g = new THREE.Group();
    const sleeve = new THREE.Mesh(ringGeo, mat); sleeve.scale.set(r * 1.16, len, r * 1.16); g.add(sleeve);
    for (const s of [-1, 1]) { const lip = new THREE.Mesh(lipGeo, mat); lip.rotation.x = Math.PI / 2; lip.position.y = (s * len) / 2; lip.scale.setScalar(r * 1.16); g.add(lip); }
    g.position.copy(point); g.quaternion.setFromUnitVectors(new V(0, 1, 0), tangent.clone().normalize());
    world.add(g); return g;
  }
  function tube(points, r, tint, strength) {
    const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 150, r, 22), glass(tint, strength));
    world.add(mesh); return { curve, mesh, r };
  }
  function capsule(color, r) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.66, r * 1.5, 10, 24), new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.15, emissive: color, emissiveIntensity: 0.42 }));
    g.add(body);
    for (const s of [-1, 1]) { const band = new THREE.Mesh(ringGeo, brass); band.scale.set(r * 0.74, r * 0.34, r * 0.74); band.position.y = s * r * 0.78; g.add(band); }
    g.visible = false; world.add(g); return g;
  }
  const up = new V(0, 1, 0), at = new V(), dir = new V();
  function place(obj, line, t) {
    line.curve.getPointAt(clamp(t), at); line.curve.getTangentAt(clamp(t), dir);
    obj.position.copy(at); obj.quaternion.setFromUnitVectors(up, dir);
  }

  function build() {
    if (world) { scene.remove(world); world.traverse((o) => { o.geometry && o.geometry !== ringGeo && o.geometry !== lipGeo && o.geometry.dispose(); }); }
    world = new THREE.Group(); scene.add(world); lines = []; rings = []; ports = []; capsules = []; slips = [];
    const n = engines.length, r = tall ? 0.2 : 0.165, cx = tall ? -1.5 : -2.5, endX = tall ? 2.0 : 5.55, gap = tall ? 0.72 : 0.52;

    inlet = tube([new V(-22, 1.9, -2.4), new V(-12, 1.6, -1.6), new V(-7.4, 1.4, -0.8), new V(-5, 0.35, 0), new V(cx - 1.0, 0, 0), new V(cx - 0.5, 0, 0)], 0.34, "#bfe9d8", 1.1);
    for (const t of [0.55, 0.72, 0.86]) coupling(inlet.curve.getPointAt(t), inlet.curve.getTangentAt(t), 0.34, 0.24);
    const query = capsule(new Color("#fff6e4"), 0.34);
    capsules.push({ obj: query, line: inlet, kind: "in" });

    engines.forEach((engine, i) => {
      const k = i - (n - 1) / 2, y = -k * gap, z = Math.sin((i / (n - 1)) * Math.PI) * (tall ? 0.5 : 1.0) - 0.4;
      // Fan out from a tight bundle on the chamber's face
      const a = (i / n) * Math.PI * 2 + 0.4, by = Math.sin(a) * 0.5, bz = Math.cos(a) * 0.5;
      const line = tube([new V(cx + 0.45, by, bz), new V(cx + 0.95, by * 1.15, bz * 1.1), new V(cx + (tall ? 1.7 : 2.3), y * 0.55 + by * 0.4, z * 0.6 + bz * 0.5), new V(endX - (tall ? 1.1 : 2.2), y, z), new V(endX - 0.5, y, z), new V(endX, y, z)], r, engine.color, engine.quiet ? 0.6 : 1);
      line.engine = engine; lines.push(line);
      for (const t of tall ? [0.6] : [0.52, 0.78]) coupling(line.curve.getPointAt(t), line.curve.getTangentAt(t), r, 0.13);
      const end = line.curve.getPointAt(1), port = coupling(end, new V(1, 0, 0), r * 1.18, 0.3, brass);
      const cap = new THREE.Mesh(new THREE.CircleGeometry(r * 1.32, 40), new THREE.MeshStandardMaterial({ color: engine.color, emissive: engine.color, emissiveIntensity: 0.25, roughness: 0.35 }));
      cap.position.set(0, -0.16, 0); cap.rotation.x = -Math.PI / 2; port.add(cap);
      ports.push({ port, cap, point: end.clone().add(new V(0.34, 0, 0)), name: engine.name });
      const obj = capsule(new Color(engine.color), r); capsules.push({ obj, line, kind: "out", name: engine.name });
    });

    /* The chamber: glass drum between brass plates, with turning steel combs inside */
    chamber = new THREE.Group(); chamber.position.set(cx, 0, 0); chamber.rotation.z = Math.PI / 2; world.add(chamber);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 1.0, 56, 1, true), glass("#ffd9a0", 1.15)); chamber.add(drum); chamber.drum = drum;
    const profile = [[0, 0], [0.7, 0], [0.98, 0.03], [1.04, 0.1], [1.0, 0.17], [0.9, 0.2], [0.72, 0.26], [0.42, 0.3], [0.38, 0.42], [0, 0.42]].map(([x, y]) => new THREE.Vector2(x, y));
    for (const s of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.LatheGeometry(profile, 72), brass); plate.position.y = s * 0.44; if (s < 0) plate.rotation.x = Math.PI; chamber.add(plate);
      for (let i = 0; i < 10; i++) { const b = (i / 10) * Math.PI * 2, bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 6), dark); bolt.position.set(Math.cos(b) * 0.86, s * 0.66, Math.sin(b) * 0.86); chamber.add(bolt); }
    }
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Group(), hoop = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 10, 60), steel); hoop.rotation.x = Math.PI / 2; ring.add(hoop);
      for (let j = 0; j < 14; j++) { const a = (j / 14) * Math.PI * 2, blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.3), steel); blade.position.set(Math.cos(a) * 0.47, 0, Math.sin(a) * 0.47); blade.rotation.y = -a + Math.PI / 2 + 0.5; ring.add(blade); }
      ring.position.y = -0.33 + i * 0.22; chamber.add(ring); rings.push(ring);
    }
    /* What it keeps: paper slips that drop out underneath */
    ["cookies", "account", "last page", "browser"].forEach((text, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.32), new THREE.MeshStandardMaterial({ map: slip(text), side: THREE.DoubleSide, roughness: 0.85, transparent: true }));
      m.visible = false; world.add(m); slips.push({ m, i });
    });
  }

  function resize() {
    width = canvas.clientWidth; height = canvas.clientHeight;
    if (!width || !height) return;
    const wasTall = tall; tall = width < 720;
    if (!world || tall !== wasTall) build();
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Fit the room to the frame: wide screens by width, phones by height
    const span = tall ? 5.6 : 12.4, rise = tall ? 7.6 : 6.1, half = Math.tan((camera.fov * Math.PI) / 360);
    camera.position.set(tall ? 0.75 : 0.15, 0.25, Math.max(rise / 2 / half, span / 2 / half / camera.aspect) + 0.6);
    camera.updateProjectionMatrix();
  }

  /* ---- One search: goes in at 0, through the chamber, out at 1.15 s, back when each engine answers ---- */
  let run = null, clock = 0;
  const IN = 1.0, OUT = 1.15, TRIP = 0.95;
  function send(names) { run = { start: clock, names: new Set(names), back: new Map() }; }
  function answer(name, ok) { if (run) run.back.set(name, { at: Math.max(clock, run.start + OUT + TRIP + 0.05), ok }); }

  function update(dt) {
    clock += dt;
    const t = run ? clock - run.start : 99, busy = run && t < 1.6;
    chamber.drum.material.uniforms.glow.value += ((busy ? 0.95 : 0.12) - chamber.drum.material.uniforms.glow.value) * Math.min(1, dt * 7);
    rings.forEach((ring, i) => { ring.rotation.y += dt * (busy ? 7 : 0.45) * (i % 2 ? -1 : 1); });

    for (const c of capsules) {
      if (c.kind === "in") {
        c.obj.visible = t < IN; if (c.obj.visible) place(c.obj, c.line, ease(t / IN) * 0.98);
        c.line.mesh.material.uniforms.glow.value = t < IN ? 0.5 * Math.sin((t / IN) * Math.PI) : 0;
        continue;
      }
      const asked = run?.names.has(c.name), back = run?.back.get(c.name), port = ports.find((p) => p.name === c.name);
      let glow = 0, lit = asked ? 0.5 : 0.18;
      c.obj.visible = false;
      if (asked && t >= OUT) {
        const out = (t - OUT) / TRIP, home = back ? (clock - back.at) / TRIP : -1;
        if (out < 1) { c.obj.visible = true; place(c.obj, c.line, ease(out)); glow = 0.6 * Math.sin(out * Math.PI); }
        else if (home < 0) { lit = 0.7 + 0.5 * Math.sin(clock * 9); }
        else if (home < 1 && back.ok) { c.obj.visible = true; place(c.obj, c.line, 1 - ease(home)); glow = 0.6 * Math.sin(home * Math.PI); lit = 1.1; }
        else lit = back.ok ? 0.9 : 0.05;
      }
      c.line.mesh.material.uniforms.glow.value = glow; port.cap.material.emissiveIntensity = lit;
    }
    for (const { m, i } of slips) {
      const s = t - 0.95 - i * 0.12, life = 2.3; m.visible = s > 0 && s < life;
      if (!m.visible) continue;
      const k = s / life, side = i % 2 ? 1 : -1;
      m.position.set(chamber.position.x + (i - 1.5) * (0.3 + 0.95 * Math.sqrt(k)), -0.85 - k * k * 2.3 - k * 0.6 - (i % 2) * 0.28 * Math.sqrt(k), 0.75 + i * 0.06 + k * 0.3);
      m.rotation.set(Math.sin(k * 7 + i) * 0.55, side * Math.sin(k * 5) * 0.5, side * (0.12 + k * 0.35) + Math.sin(k * 6 + i) * 0.14);
      m.material.opacity = clamp((1 - k) * 3.2);
    }
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3); pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3);
    world.rotation.y = -0.1 + pointer.x * 0.13; world.rotation.x = 0.06 + pointer.y * 0.07;
  }
  const spot = new V();
  function draw() {
    renderer.render(scene, camera);
    onLabels?.(ports.map((p) => { spot.copy(p.point); world.localToWorld(spot); spot.project(camera); return { name: p.name, x: ((spot.x + 1) / 2) * width, y: ((1 - spot.y) / 2) * height }; }));
  }

  resize();
  return { resize, update, draw, send, answer, point: (x, y) => { pointer.tx = x; pointer.ty = y; }, finish: () => { clock += 30; } };
}
