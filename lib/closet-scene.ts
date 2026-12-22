import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { imageOf, viewsOf, type View } from "./wardrobe";

const SIZE = 3; // width and height of a garment image in world units
const GRID = 72;
const ANGLE: Record<View, number> = { front: 0, left: -Math.PI / 2, back: Math.PI, right: Math.PI / 2 };

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Missing ${src}`));
    image.src = src;
  });

/** Distance from every cell to the nearest zero cell, by two sweeps. */
function distances(field: Float32Array, n: number) {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= n || y >= n ? 1e3 : field[y * n + x]);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      field[y * n + x] = Math.min(at(x, y), at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.41, at(x + 1, y - 1) + 1.41);
  for (let y = n - 1; y >= 0; y--)
    for (let x = n - 1; x >= 0; x--)
      field[y * n + x] = Math.min(at(x, y), at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.41, at(x - 1, y + 1) + 1.41);
  return field;
}

/** Puffs a flat cut-out up into a rounded half: thickest in the middle, zero at the edges. */
function inflate(image: CanvasImageSource, angle: number, round: boolean) {
  const fine = 4; // measure the outline more finely than the mesh, so edges stay smooth
  const n = GRID * fine + 1;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, n, n);
  const alpha = context.getImageData(0, 0, n, n).data;
  const inside = new Float32Array(n * n);
  const outside = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const solid = alpha[i * 4 + 3] > 127;
    inside[i] = solid ? 1e3 : 0;
    outside[i] = solid ? 0 : 1e3;
  }
  distances(inside, n);
  distances(outside, n);

  const m = GRID + 1;
  let height = new Float32Array(m * m);
  const reach = (round ? 20 : 11) * fine; // caps are rounder than clothes on a hanger
  const depth = round ? 0.55 : 0.2;
  for (let y = 0; y < m; y++)
    for (let x = 0; x < m; x++) {
      const i = y * fine * n + x * fine;
      const d = (inside[i] - outside[i]) / reach;
      // Carrying the slope on below zero puts the seam exactly on the outline.
      height[y * m + x] = d > 0 ? 1 - (1 - Math.min(d, 1)) ** 2 : Math.max(d * 2, -0.5);
    }
  for (let pass = 0; pass < 3; pass++) {
    const next = height.slice();
    for (let y = 1; y < m - 1; y++)
      for (let x = 1; x < m - 1; x++) {
        const i = y * m + x;
        if (height[i] > 0.25) next[i] = (height[i] * 2 + height[i - 1] + height[i + 1] + height[i - m] + height[i + m]) / 6;
      }
    height = next;
  }
  const geometry = new THREE.PlaneGeometry(SIZE, SIZE, GRID, GRID);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) position.setZ(i, height[i] * depth);
  geometry.rotateY(angle);
  geometry.computeVertexNormals();
  // Where the hook should meet it: the highest filled row.
  const top = Math.floor(Math.max(0, inside.findIndex((d) => d > 0)) / n);
  const split = inside[(top + fine) * n + (n >> 1)] === 0; // a pair, with nothing in the middle to hang from
  return { geometry, split, top: SIZE / 2 - (top / n) * SIZE };
}

/** A soft shadow in the shape of the garment, so white clothes still stand off a white wall. */
function shadowOf(image: CanvasImageSource) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  // Many faint, slightly shifted copies add up to a blur (canvas filters are missing in Safari).
  const copies = 60;
  context.globalAlpha = 0.045;
  for (let i = 0; i < copies; i++) {
    const angle = i * 2.4;
    const spread = 15 * Math.sqrt(i / copies);
    context.drawImage(image, 24 + Math.cos(angle) * spread, 24 + Math.sin(angle) * spread, 208, 208);
  }
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-in";
  context.fillRect(0, 0, 256, 256);
  const size = (SIZE * 256) / 208;
  const geometry = new THREE.PlaneGeometry(size, size);
  const map = new THREE.CanvasTexture(canvas);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.26, depthWrite: false });
  return { mesh: new THREE.Mesh(geometry, material), parts: [geometry, map, material] };
}

type Hung = {
  slug: string;
  group: THREE.Group;
  body: THREE.Group;
  shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  views: { material: THREE.MeshLambertMaterial; mesh: THREE.Mesh; angle: number }[];
  allRound: boolean;
  frontOnly: boolean;
  dispose: () => void;
};

export type ClosetScene = {
  /** Hangs these pieces on the rail; they slide in from the side. */
  hang: (slugs: string[], start: number) => Promise<void>;
  focus: (index: number) => void;
  /** Brings the focused piece off the rail so it can be turned by hand. */
  open: (value: boolean) => void;
  /** Turns the open piece to one of its photographed sides. */
  show: (view: View) => void;
  dispose: () => void;
};

export function createClosetScene(
  canvas: HTMLCanvasElement,
  events: { onFocus: (index: number) => void; onPick: (index: number) => void },
): ClosetScene {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = pmrem.fromScene(new RoomEnvironment(), 0.04);
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xffffff, 1.15);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xc4c4cc, 2.2));
  key.position.set(-2.5, 3, 6);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9da4, metalness: 1, roughness: 0.25, envMap: room.texture });
  const railGeometry = new THREE.CylinderGeometry(0.035, 0.035, 60, 16).rotateZ(Math.PI / 2);
  const rail = new THREE.Mesh(railGeometry, steel);
  scene.add(rail);

  const hookCurve = new THREE.CatmullRomCurve3(
    [[-0.09, -0.02], [-0.07, 0.06], [0, 0.1], [0.075, 0.05], [0.07, -0.04], [0, -0.1], [0, -0.2]].map(([z, y]) => new THREE.Vector3(0, y, z)),
  );
  const hookGeometry = new THREE.TubeGeometry(hookCurve, 28, 0.013, 8);
  const stemGeometry = new THREE.CylinderGeometry(0.013, 0.013, 1, 8).translate(0, -0.5, 0);

  let pieces: Hung[] = [];
  let ticket = 0;
  let target = 0;
  let current = 0;
  let slide = 0; // 1 while a new rack is still off to the side
  let opened = false;
  let openness = 0;
  let spin = 0;
  let spinVelocity = 0;
  let spinTarget: number | null = null;
  let restUntil = 0; // an open piece revolves by itself, except for a while after you touch it
  let frontOf = -1;
  let wide = true;
  let railY = 2;
  let viewHeight = 6.4;

  const build = async (slug: string): Promise<Hung> => {
    const names = viewsOf(slug);
    const allRound = names.length === 4;
    const frontOnly = names.length === 1;
    const images: { image: HTMLImageElement | HTMLCanvasElement; angle: number }[] = await Promise.all(
      names.map(async (view) => ({ image: await loadImage(imageOf(slug, view)), angle: ANGLE[view] })),
    );
    if (frontOnly) {
      // No photo of the back: close the shape with the front flipped. It is never turned far enough to see.
      const flipped = document.createElement("canvas");
      const { image } = images[0];
      flipped.width = image.width;
      flipped.height = image.height;
      const context = flipped.getContext("2d")!;
      context.scale(-1, 1);
      context.drawImage(image, -image.width, 0);
      images.push({ image: flipped, angle: Math.PI });
    }
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    const views: Hung["views"] = [];
    const trash: { dispose: () => void }[] = [];
    let top = 0;
    let split = false;
    images.forEach(({ image, angle }, i) => {
      const half = inflate(image, angle, allRound);
      if (i === 0) ({ top, split } = half);
      const map = new THREE.Texture(image);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      map.needsUpdate = true;
      const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, alphaToCoverage: true });
      const mesh = new THREE.Mesh(half.geometry, material);
      body.add(mesh);
      views.push({ material, mesh, angle });
      trash.push(half.geometry, map, material);
    });
    const hook = new THREE.Mesh(hookGeometry, steel);
    const stem = new THREE.Mesh(stemGeometry, steel);
    const drop = 0.34;
    stem.position.y = -0.18;
    stem.scale.y = drop - 0.17;
    group.add(hook, stem);
    if (split) {
      const bar = new THREE.Mesh(stemGeometry, steel);
      bar.rotation.z = Math.PI / 2;
      bar.scale.y = 1.3;
      bar.position.set(-0.65, 0, 0);
      const pivot = new THREE.Group(); // turns with the piece
      pivot.position.y = -drop - 0.02;
      pivot.add(bar);
      group.add(pivot);
    }
    body.position.y = -drop - top;
    const { mesh: shadow, parts } = shadowOf(images[0].image);
    shadow.position.set(0.04, body.position.y - 0.1, -0.45);
    group.add(shadow);
    trash.push(...parts);
    return { slug, group, body, shadow, views, allRound, frontOnly, dispose: () => trash.forEach((t) => t.dispose()) };
  };

  const clear = () => {
    pieces.forEach((p) => {
      scene.remove(p.group);
      p.dispose();
    });
    pieces = [];
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    wide = w > 760 && w / h >= 1.2; // the same test as the wide layout in globals.css
    // Fit one whole garment on a phone, a stretch of rail on a desktop.
    viewHeight = wide ? 6.4 : Math.max(7, 3.1 / camera.aspect);
    railY = viewHeight * (wide ? 0.31 : 0.3);
    camera.position.set(0, 0, viewHeight / 2 / Math.tan((camera.fov * Math.PI) / 360));
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const clampIndex = (i: number) => Math.min(pieces.length - 1, Math.max(0, i));
  const focus = (index: number) => {
    target = clampIndex(index);
  };

  // Drag or flick along the rail; once a piece is open, the same drag turns it.
  let down: { x: number; y: number; from: number; moved: boolean; last: number; at: number } | null = null;
  const pxPerPiece = () => Math.max(90, canvas.clientWidth * 0.16);
  const onDown = (e: PointerEvent) => {
    down = { x: e.clientX, y: e.clientY, from: target, moved: false, last: e.clientX, at: e.timeStamp };
    canvas.setPointerCapture(e.pointerId);
    spinVelocity = 0;
    spinTarget = null;
  };
  const onMove = (e: PointerEvent) => {
    if (!down) return;
    if (Math.abs(e.clientX - down.x) > 6) down.moved = true;
    if (opened) {
      const delta = (e.clientX - down.last) * 0.011;
      spin += delta;
      spinVelocity = THREE.MathUtils.clamp(delta / Math.max(0.008, (e.timeStamp - down.at) / 1000), -9, 9);
    } else if (down.moved) {
      target = Math.min(pieces.length - 0.6, Math.max(-0.4, down.from - (e.clientX - down.x) / pxPerPiece()));
    }
    down.last = e.clientX;
    down.at = e.timeStamp;
  };
  const raycaster = new THREE.Raycaster();
  const onUp = (e: PointerEvent) => {
    if (!down) return;
    const { moved, at } = down;
    down = null;
    if (e.timeStamp - at > 90) spinVelocity = 0;
    if (opened) {
      restUntil = performance.now() + 2500;
      return;
    }
    if (moved || e.type === "pointercancel") {
      focus(Math.round(target));
      return;
    }
    const box = canvas.getBoundingClientRect();
    raycaster.setFromCamera(
      new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2),
      camera,
    );
    const hit = raycaster.intersectObjects(pieces.map((p) => p.body))[0];
    const index = hit ? pieces.findIndex((p) => p.body === hit.object.parent) : -1;
    if (index < 0) return;
    if (index === Math.round(current)) events.onPick(index);
    else focus(index);
  };
  let wheel = 0;
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const amount = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (opened) {
      restUntil = performance.now() + 2500;
      spinTarget = null;
      spinVelocity = THREE.MathUtils.clamp(spinVelocity + amount * 0.01, -6, 6);
      return;
    }
    wheel += amount;
    if (Math.abs(wheel) > 45) {
      focus(Math.round(target) + Math.sign(wheel));
      wheel = 0;
    }
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  let last = performance.now();
  const ease = (rate: number, dt: number) => (still ? 1 : 1 - Math.exp(-rate * dt));
  renderer.setAnimationLoop((now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const before = current;
    current += (target - current) * ease(8, dt);
    slide += (0 - slide) * ease(4.2, dt);
    openness += ((opened ? 1 : 0) - openness) * ease(6, dt);
    if (opened && !down) {
      const piece = pieces[frontOf];
      const revolving = !still && now > restUntil;
      if (revolving) spinTarget = null;
      if (piece?.frontOnly) {
        // Only one side was photographed, so it sways instead of going all the way round.
        const sway = revolving ? Math.sin((now - restUntil) / 1400) * 0.75 : THREE.MathUtils.clamp(spin, -0.9, 0.9);
        spin += (sway - spin) * ease(4, dt);
      } else if (revolving) {
        spinVelocity += (0.95 - spinVelocity) * ease(2, dt);
        spin += spinVelocity * dt;
      } else if (spinTarget !== null) spin += (spinTarget - spin) * ease(6, dt);
      else {
        spin += spinVelocity * dt;
        spinVelocity *= Math.exp(-2.2 * dt);
        if (piece?.allRound && Math.abs(spinVelocity) < 1.2) {
          const side = Math.PI / 2; // come to rest on a photographed side, never between two
          spin += (Math.round(spin / side) * side - spin) * ease(5, dt);
        }
      }
    } else if (!opened) spin += (Math.round(spin / (Math.PI * 2)) * Math.PI * 2 - spin) * ease(7, dt);

    const nearest = clampIndex(Math.round(current));
    if (pieces.length && nearest !== frontOf) {
      frontOf = nearest;
      events.onFocus(nearest);
    }

    const speed = still ? 0 : (current - before) / Math.max(dt, 0.001);
    pieces.forEach((piece, i) => {
      const d = i - current;
      const near = Math.min(1, Math.abs(d));
      const side = Math.sign(d);
      const isOpen = i === frontOf ? openness : 0;
      const gap = pieces.length > 3 ? 1.45 : 1.75;
      const x = side * (near * gap + Math.max(0, Math.abs(d) - 1) * 0.62);
      const away = i === frontOf ? 0 : openness * side * 9;
      piece.group.position.set(
        x * (1 - isOpen) + slide * (13 + i * 0.7) + away + (wide ? -1.35 * isOpen : 0),
        railY + isOpen * (wide ? -0.2 : 0.06 * viewHeight),
        (1 - near) * 0.75 * (1 - isOpen) + isOpen * (wide ? 2.2 : 0.4),
      );
      // Side-on along the rail, swinging round to face you at the centre.
      const face = -side * near * 1.12 * (1 - isOpen);
      piece.group.rotation.set(0, 0, THREE.MathUtils.clamp(speed * 0.022 + slide * 0.22, -0.2, 0.2));
      const turn = face + (i === frontOf ? spin : 0);
      piece.group.children.forEach((child) => (child.rotation.y = turn));
      // The shadow stays on the wall, narrowing as clothes turn; a cap's fades, as its side has another outline.
      const facing = Math.abs(Math.cos(turn));
      piece.shadow.rotation.y = 0;
      piece.shadow.scale.x = piece.allRound ? 1 : Math.max(0.3, facing);
      piece.shadow.material.opacity = piece.allRound ? 0.26 * facing ** 3 : 0.26;
      const shade = 1 - 0.14 * near * (1 - isOpen);
      piece.views.forEach(({ material, mesh, angle }) => {
        material.color.setScalar(shade);
        // Photographed from four sides: show whichever one faces you.
        if (piece.allRound) mesh.visible = Math.cos(turn + angle) > Math.SQRT1_2;
      });
    });
    rail.visible = openness < 0.97;
    rail.position.y = railY + openness * 2.2;
    renderer.render(scene, camera);
  });

  return {
    hang: async (slugs, start) => {
      const mine = ++ticket;
      const next = await Promise.all(slugs.map(build));
      if (mine !== ticket) {
        next.forEach((p) => p.dispose());
        return;
      }
      clear();
      pieces = next;
      pieces.forEach((p) => scene.add(p.group));
      target = current = clampIndex(start);
      frontOf = -1;
      spin = spinVelocity = 0;
      slide = still ? 0 : 1;
    },
    focus,
    open: (value) => {
      if (value && !opened) {
        spin = 0;
        spinVelocity = 0;
        restUntil = performance.now() + 900; // a moment to take in the front first
      }
      opened = value;
      spinTarget = null;
    },
    show: (view) => {
      spinVelocity = 0;
      restUntil = performance.now() + 5000;
      const full = Math.PI * 2;
      spinTarget = Math.round((spin + ANGLE[view]) / full) * full - ANGLE[view]; // the short way round
    },
    dispose: () => {
      ticket++;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      clear();
      [hookGeometry, stemGeometry, railGeometry, steel, room].forEach((x) => x.dispose());
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      renderer.dispose();
    },
  };
}
