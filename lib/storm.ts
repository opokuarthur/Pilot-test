// A generated thunderstorm: drifting clouds (WebGL) lit from behind by lightning,
// with the bolts drawn on a second, sharper 2D canvas.

const VERTEX = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time, flash, dark;
uniform vec2 strike;

float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
const mat2 turn = mat2(.8, .6, -.6, .8);
float fbm(vec2 p){
  float v = 0., a = .5;
  for (int i = 0; i < 6; i++) { v += a * noise(p); p = turn * p * 2.03 + 7.1; a *= .5; }
  return v;
}
// Rounded cells, for the heaped, cauliflower edges of storm cloud.
float cells(vec2 p){
  vec2 i = floor(p), f = fract(p);
  float d = 1.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 o = g + vec2(hash(i + g), hash(i + g + 41.7)) - f;
    d = min(d, dot(o, o));
  }
  return 1. - sqrt(d);
}
float heaped(vec2 p){
  float shape = fbm(p * .9);
  float puffs = cells(p * 2.1) * .5 + cells(p * 4.6 + 3.) * .28 + cells(p * 9.7 + 8.) * .14;
  return shape * .72 + puffs * .42 + (fbm(p * 7.) - .5) * .16;
}

void main(){
  vec2 uv = gl_FragCoord.xy / size;
  vec2 p = (gl_FragCoord.xy - .5 * size) / min(size.y, size.x * 1.35);
  float t = time * .012;

  vec2 warp = vec2(fbm(p * 1.6 + t), fbm(p * 1.6 + vec2(5.2, 1.3) - t)) - .5;
  vec2 farP = p * vec2(1.1, 1.7) + warp * .7 + vec2(t * 1.6, 0.);
  vec2 nearP = p * vec2(1.25, 1.6) + warp * .38 + vec2(t * 3.2 + 9., 4.);

  float high = fbm(farP * 1.9);
  float heap = heaped(nearP);
  float toLight = heaped(nearP + vec2(.03, .07));

  // Keep cloud behind the emblem and menu so they stay readable in a flash.
  float column = exp(-pow(p.x / .3, 2.)) * smoothstep(-.42, -.1, p.y);
  float cover = smoothstep(.5, .66, heap + column * .12 + (.45 - uv.y) * .14);
  float veil = smoothstep(.3, .72, high);
  float relief = clamp((heap - toLight) * 4.2 + .42, 0., 1.);

  vec2 s = (strike - .5) * size / min(size.y, size.x * 1.35);
  float reach = exp(-dot(p - s, p - s) * 2.6);
  float through = (1. - cover * .93) * (1. - veil * .45);
  float glow = flash * (reach * 1.7 + .22);
  float vignette = 1. - .5 * smoothstep(.35, 1.1, length(p * vec2(.8, 1.)));

  // Night
  vec3 sky = mix(vec3(.30, .32, .35), vec3(.11, .125, .15), veil);
  vec3 cloud = mix(vec3(.018, .021, .028), vec3(.23, .235, .25), relief * relief);
  vec3 night = mix(sky, cloud, cover) * vignette * (1. - column * .35);
  night += vec3(1., .97, .86) * glow * through * 1.5;
  night += vec3(.66, .65, .66) * glow * cover * relief * (1. - column * .6) * .55;
  night = min(night, 1.);

  // Day: the same storm printed on white paper
  vec3 day = mix(mix(vec3(1.), vec3(.88, .888, .905), veil), mix(vec3(.52, .535, .57), vec3(.97), relief), cover * .95);
  day = mix(day, vec3(1.), column * .5);
  day -= glow * cover * (1. - relief * .6) * (1. - column * .8) * .42;
  day += glow * through * .4;

  vec3 c = mix(day, night, dark);
  c += (hash(gl_FragCoord.xy + fract(time)) - .5) * .018;
  gl_FragColor = vec4(c, 1.);
}`;

type Point = [number, number];

/** A jagged path from a to b, by repeatedly nudging midpoints sideways. */
function jagged(a: Point, b: Point, sway: number): Point[] {
  let line: Point[] = [a, b];
  for (let step = 0; step < 6; step++) {
    line = line.flatMap((p, i) => {
      const q = line[i + 1];
      if (!q) return [p];
      const dx = q[0] - p[0], dy = q[1] - p[1];
      const k = (Math.random() - 0.5) * sway;
      return [p, [(p[0] + q[0]) / 2 - dy * k, (p[1] + q[1]) / 2 + dx * k] as Point];
    });
  }
  return line;
}

export type Storm = {
  /** 0 to about 1: how bright the current flash is. */
  flash: () => number;
  setDark: (dark: boolean) => void;
  dispose: () => void;
};

export function createStorm(sky: HTMLCanvasElement, bolts: HTMLCanvasElement, onStrike: () => void): Storm {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gl = sky.getContext("webgl", { antialias: false, depth: false });
  const ink = bolts.getContext("2d");
  if (!gl || !ink) throw new Error("Storm needs WebGL");

  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Storm shader failed");
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, "a");
  gl.vertexAttribPointer(gl.getAttribLocation(program, "a"), 2, gl.FLOAT, false, 0, 0);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const u = { size: uniform("size"), time: uniform("time"), flash: uniform("flash"), dark: uniform("dark"), strike: uniform("strike") };

  let dark = false;
  let width = 0, height = 0;
  const started = performance.now();
  const seed = Math.random() * 400;
  let strikeAt = -Infinity;
  let nextStrike = started + 1300;
  let strike: Point = [0.2, 0.7];
  let paths: { line: Point[]; weight: number }[] = [];
  let level = 0;
  let boltsClear = true;

  const resize = () => {
    if (width === sky.clientWidth && height === sky.clientHeight) return; // resizing wipes a canvas
    width = sky.clientWidth;
    height = sky.clientHeight;
    // Clouds are soft, so a small buffer stretched up looks the same and stays quick.
    const scale = Math.min(1, 900 / Math.max(width, height, 1));
    sky.width = Math.max(1, Math.round(width * scale));
    sky.height = Math.max(1, Math.round(height * scale));
    const dpr = Math.min(window.devicePixelRatio, 2);
    bolts.width = Math.round(width * dpr);
    bolts.height = Math.round(height * dpr);
    ink.setTransform(dpr, 0, 0, dpr, 0, 0);
    gl.viewport(0, 0, sky.width, sky.height);
    if (still) drawSky(started);
  };

  const drawSky = (now: number) => {
    gl.uniform2f(u.size, sky.width, sky.height);
    gl.uniform1f(u.time, seed + (now - started) / 1000);
    gl.uniform1f(u.flash, level);
    gl.uniform1f(u.dark, dark ? 1 : 0);
    gl.uniform2f(u.strike, strike[0], strike[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const launch = (now: number) => {
    strikeAt = now;
    // Bolts keep to the sides, clear of the menu.
    const side = Math.random() < 0.5 ? 0.06 + Math.random() * 0.24 : 0.7 + Math.random() * 0.24;
    strike = [side, 0.55 + Math.random() * 0.3];
    paths = [];
    if (Math.random() < 0.8) {
      const from: Point = [side * width, -10];
      const to: Point = [(side + (Math.random() - 0.5) * 0.22) * width, height * (0.62 + Math.random() * 0.4)];
      const trunk = jagged(from, to, 0.55);
      paths.push({ line: trunk, weight: 1 });
      for (let i = 0; i < 4; i++) {
        const start = trunk[Math.floor(trunk.length * (0.15 + Math.random() * 0.6))];
        const length = height * (0.08 + Math.random() * 0.2);
        const angle = Math.PI / 2 + (Math.random() - 0.5) * 1.9;
        const end: Point = [start[0] + Math.cos(angle) * length, start[1] + Math.sin(angle) * length];
        paths.push({ line: jagged(start, end, 0.6), weight: 0.45 });
      }
    }
    onStrike();
    // At most two pulses per strike and well-spaced strikes, so it never strobes.
    nextStrike = now + 2600 + Math.random() * 3200;
  };

  const drawBolts = (age: number) => {
    const strength = age < 0.5 ? Math.max(0, 1 - age / 0.5) : 0;
    if (!strength && boltsClear) return;
    ink.clearRect(0, 0, width, height);
    boltsClear = !strength;
    if (!strength) return;
    ink.lineJoin = "round";
    for (const { line, weight } of paths) {
      const trace = (color: string, w: number, blur: number) => {
        ink.strokeStyle = color;
        ink.shadowColor = color;
        ink.shadowBlur = blur;
        ink.lineWidth = w;
        ink.beginPath();
        line.forEach(([x, y], i) => (i ? ink.lineTo(x, y) : ink.moveTo(x, y)));
        ink.stroke();
      };
      ink.globalAlpha = strength * weight;
      trace(dark ? "#cfd6ff" : "#5b5d66", 2.4 * weight, 26);
      ink.globalAlpha = strength;
      trace(dark ? "#ffffff" : "#0b0b0c", 1.7 * weight + 0.3, 5);
    }
    ink.globalAlpha = 1;
  };

  let request = 0;
  let lastSky = 0;
  const frame = (now: number) => {
    request = requestAnimationFrame(frame);
    if (now - lastSky < 30) return;
    lastSky = now;
    if (now >= nextStrike) launch(now);
    const age = (now - strikeAt) / 1000;
    level = Math.exp(-age * 6) + (age > 0.24 ? 0.75 * Math.exp(-(age - 0.24) * 3.6) : 0);
    level *= Math.min(1, 0.15 + age / 0.1); // the bolt shows an instant before the sky fills
    if (level < 0.003) level = 0;
    drawSky(now);
    drawBolts(age);
  };

  const observer = new ResizeObserver(resize);
  observer.observe(sky);
  resize();
  if (!still) request = requestAnimationFrame(frame);

  return {
    flash: () => Math.min(1, level),
    setDark: (value) => {
      dark = value;
      if (still) drawSky(started);
    },
    dispose: () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      gl.deleteProgram(program);
    },
  };
}
