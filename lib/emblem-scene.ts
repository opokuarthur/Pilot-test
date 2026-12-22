import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { EMBLEM_CENTER, EMBLEM_PIECES } from "./emblem";

const UNIT = 1 / 200; // artwork px -> world units
const EMBLEM_WIDTH = 1120 * UNIT;
const EMBLEM_HEIGHT = 456 * UNIT;
const FOV = 32;
const ASSEMBLE_SECONDS = 2.6;
const EXIT_SECONDS = 0.75;

const easeOut = (t: number) => 1 - (1 - t) ** 4;
const easeIn = (t: number) => t ** 3;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

type Piece = {
  mesh: THREE.Mesh;
  home: THREE.Vector3;
  scatter: THREE.Vector3;
  spin: THREE.Euler;
  delay: number;
};

/** A dark studio with a few strip lights, so the metal has something to reflect. */
function studioEnvironment(renderer: THREE.WebGLRenderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x0a0a0b);
  const geometry = new THREE.PlaneGeometry(1, 1);
  const panel = (color: number, power: number, pos: [number, number, number], size: [number, number]) => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.color.set(color).multiplyScalar(power);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...pos);
    mesh.scale.set(size[0], size[1], 1);
    mesh.lookAt(0, 0, 0);
    studio.add(mesh);
  };
  panel(0xffffff, 9, [0, 7, 3], [9, 2]);
  panel(0xffffff, 8, [-7, 1.5, 4], [1.2, 7]);
  panel(0xffffff, 5, [7, 0, 4], [2, 6]);
  panel(0xffffff, 1.2, [0, -6, 2], [9, 2]);
  panel(0xffffff, 1, [1.5, 1, 9], [4, 2]);
  panel(0xffffff, 6, [5, 3, -6], [2, 6]);
  panel(0xffffff, 5, [-5, 0, -7], [3, 5]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(studio, 0.02);
  pmrem.dispose();
  geometry.dispose();
  studio.traverse((o) => {
    if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose();
  });
  return target;
}

function buildPieces(material: THREE.Material): Piece[] {
  const loader = new SVGLoader();
  return EMBLEM_PIECES.map((d, index) => {
    const svg = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="${d}"/></svg>`);
    const shapes = svg.paths.flatMap((p) => p.toShapes());
    const extruded = new THREE.ExtrudeGeometry(shapes, {
      depth: index === 0 ? 40 : 26,
      bevelEnabled: true,
      bevelThickness: 5,
      bevelSize: 2.6,
      bevelOffset: -1.6,
      bevelSegments: 4,
      curveSegments: 14,
    });
    // SVG's y axis points down. Rotating (not mirroring) keeps the faces outward.
    extruded.translate(-EMBLEM_CENTER[0], -EMBLEM_CENTER[1], 0);
    extruded.rotateX(Math.PI);
    extruded.scale(UNIT, UNIT, UNIT);
    const geometry = toCreasedNormals(extruded, 0.5);
    if (geometry !== extruded) extruded.dispose();

    geometry.computeBoundingBox();
    const home = geometry.boundingBox!.getCenter(new THREE.Vector3());
    geometry.translate(-home.x, -home.y, -home.z);
    home.z = 0;

    const mesh = new THREE.Mesh(geometry, material);
    const rand = (k: number) => {
      const s = Math.sin(index * 127.1 + k * 311.7) * 43758.5453;
      return (s - Math.floor(s)) * 2 - 1;
    };
    return {
      mesh,
      home,
      scatter: new THREE.Vector3(home.x * 1.3 + rand(1) * 2, home.y * 2 + rand(2) * 2.4, rand(3) * 4),
      spin: new THREE.Euler(rand(4) * 3, rand(5) * 3, rand(6) * 2),
      // The bird lands first, then the wings build outward.
      delay: Math.min(0.42, Math.abs(home.x) * 0.15),
    };
  });
}

export type EmblemScene = {
  setDark: (dark: boolean) => void;
  start: () => void;
  exit: () => Promise<void>;
  dispose: () => void;
};

/** Throws if WebGL is unavailable; the caller shows the flat emblem instead. */
export function createEmblemScene(canvas: HTMLCanvasElement, flash: () => number, onReady: () => void): EmblemScene {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const environment = studioEnvironment(renderer);
  scene.environment = environment.texture;

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  const material = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.12 });
  let light = 1;
  let backlight = 0; // how far lightning behind it drops the emblem into shadow
  const setDark = (dark: boolean) => {
    // Polished black on the white page; glazed white marble on the dark one.
    material.color.set(dark ? 0xf4f2ee : 0x050506);
    material.metalness = dark ? 0 : 0.2;
    material.roughness = dark ? 0.5 : 0.3;
    light = dark ? 1.15 : 0.9;
    backlight = dark ? 0.75 : 0;
  };
  setDark(false);
  const pieces = buildPieces(material);
  const emblem = new THREE.Group();
  pieces.forEach((p) => emblem.add(p.mesh));
  scene.add(emblem);

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // About a ninth of the screen's height, but never wider than a narrow phone.
    const viewHeight = Math.max(EMBLEM_HEIGHT / 0.115, EMBLEM_WIDTH / 0.7 / camera.aspect);
    camera.position.z = viewHeight / 2 / Math.tan((FOV * Math.PI) / 360);
    camera.updateProjectionMatrix();
    emblem.position.y = viewHeight * 0.32; // centred 18% down
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  // Turning: idle drift, drag with momentum, and a slight lean toward the cursor.
  const IDLE = reducedMotion ? 0 : 0.42;
  let angle = reducedMotion ? 0 : -0.9;
  let velocity = IDLE;
  let dragging = false;
  let lastX = 0;
  let lastMove = 0;
  const lean = { x: 0, y: 0 };

  const onDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    velocity = 0;
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (dragging) {
      const delta = (e.clientX - lastX) * 0.009;
      const dt = Math.max(0.008, (e.timeStamp - lastMove) / 1000);
      angle += delta;
      velocity = THREE.MathUtils.clamp(delta / dt, -9, 9);
      lastX = e.clientX;
    } else if (e.pointerType === "mouse" && !reducedMotion) {
      lean.x = (e.clientY / window.innerHeight - 0.5) * 0.3;
      lean.y = (e.clientX / window.innerWidth - 0.5) * 0.3;
    }
    lastMove = e.timeStamp;
  };
  const onUp = (e: PointerEvent) => {
    if (e.timeStamp - lastMove > 90) velocity = 0;
    dragging = false;
  };
  canvas.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);

  let assembled = reducedMotion ? 1 : 0;
  let started = false;
  let exiting = false;
  let exited = 0;
  let finishExit: (() => void) | null = null;
  let leanX = 0;
  let leanY = 0;
  let last = performance.now();
  let ready = false;

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (started) assembled = Math.min(1, assembled + dt / ASSEMBLE_SECONDS);
    if (exiting) exited = Math.min(1, exited + dt / EXIT_SECONDS);
    if (!dragging) {
      velocity += (IDLE - velocity) * Math.min(1, dt * 1.6);
      angle += velocity * dt;
    }
    leanX += (lean.x - leanX) * Math.min(1, dt * 5);
    leanY += (lean.y - leanY) * Math.min(1, dt * 5);
    emblem.rotation.set(leanX, angle + leanY, 0);
    // Swap to the mirrored emblem while it is edge-on, so the name also reads
    // correctly from behind. The outline is near-symmetrical, so it doesn't show.
    emblem.scale.x = Math.cos(angle + leanY) < 0 ? -1 : 1;

    const burst = easeIn(exited);
    for (const { mesh, home, scatter, spin, delay } of pieces) {
      const away = 1 - easeOut(clamp01((assembled - delay) / 0.58));
      mesh.position.copy(home).addScaledVector(scatter, away * 3 + burst * 1.8);
      const turn = away + burst;
      mesh.rotation.set(spin.x * turn, spin.y * turn, spin.z * turn);
      mesh.scale.setScalar(1 - away * 0.85);
    }
    emblem.position.z = burst * camera.position.z * 0.9;

    scene.environmentIntensity = light * (1 - backlight * flash());
    renderer.render(scene, camera);
    if (!ready) {
      ready = true;
      onReady();
    }
    if (exited === 1 && finishExit) {
      finishExit();
      finishExit = null;
    }
  };
  renderer.setAnimationLoop(frame); // pauses by itself in background tabs

  return {
    setDark,
    start: () => {
      started = true;
    },
    exit: () =>
      new Promise((resolve) => {
        if (reducedMotion) return resolve();
        exiting = true;
        finishExit = resolve;
      }),
    dispose: () => {
      finishExit?.();
      renderer.setAnimationLoop(null);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      pieces.forEach((p) => p.mesh.geometry.dispose());
      material.dispose();
      environment.dispose();
      renderer.dispose();
    },
  };
}
