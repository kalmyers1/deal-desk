/**
 * Draws the neighborhood in 3D.
 *
 * This file knows nothing about the game. It is given a layout (scenery) and
 * draws it, reports clicks on the listed building, and reports how fast it is
 * drawing. Whatever a deal's building shows must be passed in from a view of
 * what the player knows: nothing here may reach for game state.
 *
 * Speed rules, because a city only grows:
 *  - Shadows are worked out once, not every frame.
 *  - Sharpness is capped on very high-resolution screens.
 *  - On the light setting nothing moves by itself, so a frame is drawn only
 *    when the camera moves or something changes.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { BOARD_TEXT } from "./subject";
import type { SubjectState, UnitMark } from "./subject";
import type { Layout } from "./layout";

export type Quality = "full" | "light";
export type ViewName = "street" | "block" | "city";

export interface SceneOptions {
  readonly canvas: HTMLCanvasElement;
  /** An element kept above the listed building. The scene moves it; the page owns what it says. */
  readonly label: HTMLElement;
  readonly layout: Layout;
  readonly quality: Quality;
  /** What the listed building shows: only what the player has been told. */
  readonly subject: SubjectState;
  /** True when the person has asked their device for less motion. */
  readonly calm: boolean;
  readonly onPick: () => void;
  /** Called about once a second: frames a second while the scene was being drawn, or null when it was mostly still. */
  readonly onFrameRate: (framesPerSecond: number | null) => void;
}

export interface SceneHandle {
  setQuality(quality: Quality): void;
  setCalm(calm: boolean): void;
  setView(view: ViewName): void;
  setSubject(subject: SubjectState): void;
  dispose(): void;
}

const SKY = 0xc9d3d8;

function standard(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 });
}

/** Draws floors and window bays inside the material, so hundreds of buildings cost one draw call. */
function withWindowBays(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld; varying float vUp;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; vUp = normal.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld; varying float vUp;")
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nfloat floorPart = fract((vWorld.y - 0.4) / 3.5); float bayPart = fract((vWorld.x + vWorld.z) / 3.4);\nfloat bay = step(0.32, floorPart) * step(floorPart, 0.78) * step(0.28, bayPart) * (1.0 - abs(vUp));\ndiffuseColor.rgb *= 1.0 - 0.3 * bay;",
      );
  };
  return material;
}

export function createScene(options: SceneOptions): SceneHandle {
  const { canvas, label, layout } = options;
  // Throws when the browser cannot start 3D graphics. The page catches it and falls back to the list.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(SKY);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(SKY, 500, 1700);
  const camera = new THREE.PerspectiveCamera(42, 1, 1, 3000);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa39f, 1.9));
  const sun = new THREE.DirectionalLight(0xfff2df, 2.8);
  sun.position.set(-260, 320, 240);
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 380, bottom: -380, near: 50, far: 1100 });
  scene.add(sun);

  const pitch = layout.blockSize + layout.streetWidth;
  const spanX = layout.columns * pitch + layout.streetWidth;
  const spanZ = layout.rows * pitch + layout.streetWidth;
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, shadows: "cast" | "receive" | "none" = "cast") => {
    const mesh = new THREE.Mesh(keep(geometry), keep(material));
    mesh.position.set(x, y, z);
    mesh.castShadow = shadows === "cast";
    mesh.receiveShadow = shadows !== "none";
    scene.add(mesh);
    return mesh;
  };
  const flat = (width: number, depth: number, color: number, y: number) => {
    const mesh = add(new THREE.PlaneGeometry(width, depth), standard(color), 0, y, 0, "receive");
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  };
  flat(2600, 2600, 0x8f9a9c, 0);
  flat(spanX, spanZ, 0x6e7a7e, 0.05);

  const placer = new THREE.Object3D();
  const color = new THREE.Color();
  const instances = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number, place: (index: number) => void, tint?: (index: number) => void) => {
    const mesh = new THREE.InstancedMesh(keep(geometry), keep(material), count);
    for (let i = 0; i < count; i++) {
      placer.rotation.set(0, 0, 0);
      placer.scale.set(1, 1, 1);
      place(i);
      placer.updateMatrix();
      mesh.setMatrixAt(i, placer.matrix);
      if (tint) {
        tint(i);
        mesh.setColorAt(i, color);
      }
    }
    scene.add(mesh);
    return mesh;
  };

  // Lane marks.
  const marks: [number, number, boolean][] = [];
  for (let row = 0; row <= layout.rows; row++) for (let k = -spanX / 2 + 8; k <= spanX / 2 - 8; k += 14) marks.push([k, (row - layout.rows / 2) * pitch, false]);
  for (let column = 0; column <= layout.columns; column++) for (let k = -spanZ / 2 + 8; k <= spanZ / 2 - 8; k += 14) marks.push([(column - layout.columns / 2) * pitch, k, true]);
  instances(new THREE.BoxGeometry(5, 0.05, 0.5), new THREE.MeshBasicMaterial({ color: 0xe8ece8 }), marks.length, (i) => {
    const [x, z, turned] = marks[i]!;
    placer.position.set(x, 0.1, z);
    placer.rotation.y = turned ? Math.PI / 2 : 0;
  });

  // Blocks.
  const slab = new THREE.BoxGeometry(layout.blockSize, 0.4, layout.blockSize);
  for (const block of layout.blocks) add(slab, standard(block.park ? 0xa9bc9a : 0xd9ddd6), block.x, 0.2, block.z, "receive");

  // Neighboring buildings: scenery.
  const buildings = instances(
    new THREE.BoxGeometry(1, 1, 1),
    withWindowBays(standard(0xffffff)),
    layout.lots.length,
    (i) => {
      const lot = layout.lots[i]!;
      placer.position.set(lot.x, 0.4 + lot.height / 2, lot.z);
      placer.scale.set(lot.width, lot.height, lot.depth);
    },
    (i) => {
      const shade = 0.66 + layout.lots[i]!.tone * 0.2;
      color.setRGB(shade, shade * 0.985, shade * 0.95);
    },
  );
  buildings.castShadow = true;
  buildings.receiveShadow = true;

  const trees = instances(new THREE.IcosahedronGeometry(3, 1), standard(0x8fa886), layout.trees.length, (i) => {
    const tree = layout.trees[i]!;
    placer.position.set(tree.x, 0.4 + 4.2 * tree.scale, tree.z);
    placer.scale.set(tree.scale, tree.scale * 1.25, tree.scale);
  });
  trees.castShadow = true;

  // Mountains to the east, as the Wasatch stands east of the valley.
  {
    const segments = 60;
    const positions: number[] = [];
    const colors: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const z = -900 + (1800 * i) / segments;
      const height = 170 + 70 * Math.sin(i * 0.55) + 50 * Math.sin(i * 1.7 + 1) + 30 * Math.sin(i * 4.1);
      positions.push(560, 0, z, 760 + 30 * Math.sin(i), height, z + 10 * Math.sin(i * 3), 1100, 0, z);
      colors.push(0.6, 0.65, 0.68, 0.95, 0.96, 0.97, 0.56, 0.61, 0.65);
      if (i < segments) {
        const a = i * 3;
        index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    add(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: THREE.DoubleSide }), 0, 0, 0, "none");
  }

  // Cars: scenery, and the only thing that moves by itself.
  const cars = instances(
    new THREE.BoxGeometry(4.2, 1.4, 1.9),
    standard(0xffffff),
    layout.cars.length,
    () => placer.position.set(0, -10, 0),
    (i) => {
      const shade = 0.25 + layout.cars[i]!.tone * 0.5;
      color.setRGB(shade, shade, shade + 0.03);
    },
  );
  const carProgress = layout.cars.map((car) => car.start);
  const moveCars = (seconds: number) => {
    layout.cars.forEach((car, i) => {
      const progress = (carProgress[i]! + car.speed * seconds * 4) % 1;
      carProgress[i] = progress;
      const length = car.eastWest ? spanX : spanZ;
      const along = (car.direction > 0 ? progress : 1 - progress) * length - length / 2;
      const side = car.direction * 4.5;
      placer.scale.set(1, 1, 1);
      placer.position.set(car.eastWest ? along : car.line + side, 0.8, car.eastWest ? car.line - side : along);
      placer.rotation.set(0, car.eastWest ? 0 : Math.PI / 2, 0);
      placer.updateMatrix();
      cars.setMatrixAt(i, placer.matrix);
    });
    cars.instanceMatrix.needsUpdate = true;
  };

  // The listed building. Its shape is scenery; the windows, the board and the vans show what the player has been told (see ./subject.ts).
  const plot = layout.subject;
  const front = plot.z + plot.depth / 2;
  const subject = add(new THREE.BoxGeometry(plot.width, plot.height, plot.depth), standard(0xb89478), plot.x, 0.4 + plot.height / 2, plot.z);
  add(new THREE.BoxGeometry(plot.width + 1, 0.5, plot.depth + 1), standard(0x8d9794), plot.x, 0.4 + plot.height + 0.25, plot.z);
  add(new THREE.BoxGeometry(plot.width, 0.25, 1.6), standard(0xa9aeab), plot.x, 0.4 + plot.height / 2, front + 0.8);
  add(new THREE.BoxGeometry(plot.width, 0.9, 0.08), standard(0x3d464c), plot.x, 0.4 + plot.height / 2 + 0.55, front + 1.56, "none");
  {
    // Outside stairs at the east end.
    const stairs = add(new THREE.BoxGeometry(5.2, 0.3, 1.3), standard(0x6e777b), plot.x + plot.width / 2 + 1.9, 0.4 + plot.height / 4, front + 0.8);
    stairs.rotation.z = -Math.atan2(plot.height / 2, 5);
  }
  const MARKS: Record<UnitMark, THREE.MeshStandardMaterial> = {
    unknown: keep(new THREE.MeshStandardMaterial({ color: 0x8794a0, roughness: 0.5 })),
    claimed: keep(new THREE.MeshStandardMaterial({ color: 0xa08a5c, emissive: 0xe0a93b, emissiveIntensity: 0.3, roughness: 0.6 })),
    confirmed: keep(new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffc24a, emissiveIntensity: 1.5, roughness: 0.6 })),
    unpaid: keep(new THREE.MeshStandardMaterial({ color: 0x14181b, roughness: 0.9 })),
  };
  const paneGeometry = keep(new THREE.BoxGeometry(2.3, 1.5, 0.12));
  const doorGeometry = keep(new THREE.BoxGeometry(1, 2.2, 0.12));
  const doorMaterial = keep(standard(0x2c3d52));
  const vanGeometry = keep(new THREE.BoxGeometry(5, 2.2, 2.2));
  const vanMaterial = keep(standard(0xf3f4f1));
  const boardGeometry = keep(new THREE.PlaneGeometry(6, 2.6));
  const postMaterial = keep(standard(0x3d464c));
  const postGeometry = keep(new THREE.BoxGeometry(0.25, 3.4, 0.25));
  const BOARD_COLORS: Record<string, string> = { "for-sale": "#f2b33d", selling: "#f2b33d", "under-contract": "#ff7a59", yours: "#4fd08f", sold: "#97a4b0" };
  let subjectParts = new THREE.Group();
  let boardTexture: THREE.CanvasTexture | null = null;
  let boardMaterial: THREE.MeshBasicMaterial | null = null;
  const drawSubject = (state: SubjectState) => {
    scene.remove(subjectParts);
    boardTexture?.dispose();
    boardMaterial?.dispose();
    boardTexture = null;
    boardMaterial = null;
    subjectParts = new THREE.Group();
    // Units fill the ground floor first, as the unit numbers on a small walk-up do.
    const lower = Math.ceil(state.units.length / 2);
    state.units.forEach((mark, i) => {
      const upper = i >= lower;
      const inRow = upper ? state.units.length - lower : lower;
      const slot = plot.width / inRow;
      const x = plot.x - plot.width / 2 + slot * ((upper ? i - lower : i) + 0.5);
      const y = 0.4 + (upper ? plot.height * 0.75 : plot.height * 0.25);
      const pane = new THREE.Mesh(paneGeometry, MARKS[mark]);
      pane.position.set(x + 0.55, y + 0.25, front + 0.05);
      const door = new THREE.Mesh(doorGeometry, doorMaterial);
      door.position.set(x - 1.45, y - 0.1, front + 0.05);
      subjectParts.add(pane, door);
    });
    if (state.board !== "none") {
      const picture = document.createElement("canvas");
      picture.width = 480;
      picture.height = 208;
      const pen = picture.getContext("2d");
      if (pen) {
        pen.fillStyle = BOARD_COLORS[state.board] ?? "#f2b33d";
        pen.fillRect(0, 0, 480, 208);
        pen.fillStyle = "#10151a";
        pen.font = `700 ${state.board === "under-contract" ? 54 : 86}px "Segoe UI", system-ui, sans-serif`;
        pen.textAlign = "center";
        pen.textBaseline = "middle";
        pen.fillText(BOARD_TEXT[state.board], 240, 108);
      }
      boardTexture = new THREE.CanvasTexture(picture);
      boardTexture.colorSpace = THREE.SRGBColorSpace;
      boardMaterial = new THREE.MeshBasicMaterial({ map: boardTexture, side: THREE.DoubleSide });
      const boardX = plot.x - plot.width / 2 - 1;
      const board = new THREE.Mesh(boardGeometry, boardMaterial);
      board.position.set(boardX, 4.4, front + 5.5);
      for (const dx of [-2.6, 2.6]) {
        const post = new THREE.Mesh(postGeometry, postMaterial);
        post.position.set(boardX + dx, 2.1, front + 5.5);
        subjectParts.add(post);
      }
      subjectParts.add(board);
    }
    for (let i = 0; i < state.visitors; i++) {
      const van = new THREE.Mesh(vanGeometry, vanMaterial);
      van.position.set(plot.x + plot.width / 2 - 3 - i * 6.5, 1.5, front + 9.5);
      van.castShadow = true;
      subjectParts.add(van);
    }
    scene.add(subjectParts);
    renderer.shadowMap.needsUpdate = true;
  };
  drawSubject(options.subject);
  {
    const hw = plot.width / 2 + 3;
    const hd = plot.depth / 2 + 3;
    const corners = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
      [-hw, -hd],
    ].map(([dx, dz]) => new THREE.Vector3(plot.x + dx!, 0.55, plot.z + dz!));
    scene.add(new THREE.Line(keep(new THREE.BufferGeometry().setFromPoints(corners)), keep(new THREE.LineBasicMaterial({ color: 0xa8431f }))));
  }
  const labelAnchor = new THREE.Vector3(plot.x, 0.4 + plot.height + 6, plot.z);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI / 2 - 0.04;
  controls.minDistance = 25;
  controls.maxDistance = 900;

  const views: Record<ViewName, { position: THREE.Vector3; target: THREE.Vector3 }> = {
    street: { position: new THREE.Vector3(plot.x + 6, 7, plot.z + 58), target: new THREE.Vector3(plot.x, 5, plot.z) },
    block: { position: new THREE.Vector3(plot.x + 95, 88, plot.z + 110), target: new THREE.Vector3(plot.x + 10, 2, plot.z - 6) },
    city: { position: new THREE.Vector3(250, 260, 420), target: new THREE.Vector3(-40, 0, 0) },
  };
  let flight: { from: { position: THREE.Vector3; target: THREE.Vector3 }; to: ViewName; startedAt: number } | null = null;
  let quality = options.quality;
  let calm = options.calm;
  let dirty = true;
  let disposed = false;
  // Speed is measured only across frames drawn back to back, so a scene that is standing still reports nothing instead of a low number.
  let measuredFrames = 0;
  let measuredMs = 0;
  let drewLastTick = false;

  const applyQuality = () => {
    const full = quality === "full";
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, full ? 1.25 : 1));
    renderer.shadowMap.enabled = full;
    sun.castShadow = full;
    renderer.shadowMap.needsUpdate = true;
    cars.visible = full && !calm;
    measuredFrames = 0;
    measuredMs = 0;
    drewLastTick = false;
    dirty = true;
  };
  const jumpTo = (name: ViewName) => {
    camera.position.copy(views[name].position);
    controls.target.copy(views[name].target);
    controls.update();
    dirty = true;
  };
  applyQuality();
  jumpTo("block");
  controls.addEventListener("change", () => {
    dirty = true;
  });

  // A press that does not drag is a click on the scene.
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  let pressedAt: { x: number; y: number } | null = null;
  const onDown = (event: PointerEvent) => {
    pressedAt = { x: event.clientX, y: event.clientY };
    flight = null;
  };
  const onUp = (event: PointerEvent) => {
    if (!pressedAt || Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) > 5) return;
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    if (ray.intersectObject(subject, false).length > 0) options.onPick();
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);

  const projected = new THREE.Vector3();
  let countedFrom = performance.now();
  let last = countedFrom;
  let request = 0;
  const frame = (now: number) => {
    if (disposed) return;
    request = requestAnimationFrame(frame);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
      dirty = true;
    }
    const elapsed = now - last;
    const seconds = Math.min(0.1, elapsed / 1000);
    last = now;
    if (flight) {
      const t = Math.min(1, (now - flight.startedAt) / 1100);
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      camera.position.lerpVectors(flight.from.position, views[flight.to].position, eased);
      controls.target.lerpVectors(flight.from.target, views[flight.to].target, eased);
      if (t >= 1) flight = null;
      dirty = true;
    }
    controls.update(); // marks the scene dirty through its change event while the camera is still gliding
    const moving = cars.visible;
    if (moving) moveCars(seconds);
    if (dirty || moving) {
      dirty = false;
      renderer.render(scene, camera);
      if (drewLastTick) {
        measuredFrames++;
        measuredMs += elapsed;
      }
      drewLastTick = true;
      projected.copy(labelAnchor).project(camera);
      const visible = projected.z < 1 && Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1;
      label.style.visibility = visible ? "visible" : "hidden";
      label.style.transform = `translate(-50%, -100%) translate(${(((projected.x + 1) / 2) * width).toFixed(1)}px, ${(((1 - projected.y) / 2) * height).toFixed(1)}px)`;
    } else {
      drewLastTick = false;
    }
    if (now - countedFrom >= 1000) {
      options.onFrameRate(measuredMs >= 400 ? Math.round((measuredFrames * 1000) / measuredMs) : null);
      measuredFrames = 0;
      measuredMs = 0;
      countedFrom = now;
    }
  };
  request = requestAnimationFrame(frame);

  return {
    setQuality(next) {
      quality = next;
      applyQuality();
    },
    setCalm(next) {
      calm = next;
      applyQuality();
    },
    setView(name) {
      if (calm) jumpTo(name);
      else flight = { from: { position: camera.position.clone(), target: controls.target.clone() }, to: name, startedAt: performance.now() };
    },
    setSubject(next) {
      drawSubject(next);
      dirty = true;
    },
    dispose() {
      disposed = true;
      boardTexture?.dispose();
      boardMaterial?.dispose();
      cancelAnimationFrame(request);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      controls.dispose();
      for (const item of disposables) item.dispose();
      renderer.dispose();
    },
  };
}
