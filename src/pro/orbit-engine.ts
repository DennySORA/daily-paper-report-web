/*
 * A 3D instrument inside a pane: a camera that turns around its subject, a box with ticks, labels that stay sharp.
 * <Orbit> in orbit.tsx is the way to use it. The living background behind the page is another canvas, see src/scenes.
 */
import { instancedBufferAttribute, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";
import { clamp } from "./frame";
import { rgb, solid } from "./paint";

type Point = readonly [x: number, y: number, z: number];

/** Where the camera stands: around the target, above the ground, and how far away. Angles in radians. */
export interface OrbitView {
  turn: number;
  rise: number;
  /** For a pane of the usual shape. In a narrower one the camera steps back by itself, so the sides stay in view. */
  distance: number;
  target: Point;
}
/** The width of that shape for each pixel of its height. */
const SHAPE = 1.38;
export interface OrbitLabel {
  set: (text: string) => void;
  move: (at: Point) => void;
  show: (on: boolean) => void;
}
interface LabelOptions {
  /** Which side of the point the text lies on. */
  align?: "left" | "center" | "right";
  /** Classes, such as "rounded-sm bg-brand-cyan px-1.5 text-on-accent". */
  className?: string;
}
export type OrbitTick = readonly [at: number, text?: string];
/** Many points of a few pixels each. */
export interface OrbitPoints {
  /** x, y and z of each point. After a change call refresh(). */
  positions: Float32Array;
  /** Colors a point with a token and an opacity. */
  paint: (index: number, color: string, alpha?: number) => void;
  refresh: () => void;
}
export interface OrbitSpace {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Text at a place in the scene, as part of the page. */
  label: (text: string, at: Point, options?: LabelOptions) => OrbitLabel;
  /** Thin lines, two points for each. The color is a token. */
  lines: (points: readonly Point[], color?: string, opacity?: number) => THREE.LineSegments;
  points: (count: number, size?: number) => OrbitPoints;
  /** A box on the ground around the origin, open at the front, with lines and words at the ticks. */
  axes: (size: Point, ticks: { x?: readonly OrbitTick[]; y?: readonly OrbitTick[]; z?: readonly OrbitTick[] }) => void;
  /** The index of the point next to the pointer, or null. `positions` holds x, y and z of each. */
  nearest: (positions: Float32Array, count: number, reach?: number) => number | null;
  /** The ray under the pointer, for meshes. */
  ray: () => THREE.Raycaster;
  /** Draws again. A live subject draws anyway. */
  dirty: () => void;
}
export interface OrbitSubject {
  /** Draws on every frame, for a subject that moves by itself. */
  live?: boolean;
  update?: (time: number, delta: number) => void;
  /** What lies under the pointer, as a number of its own. */
  hit?: () => number | null;
  /** Frees what build() made. Lines and labels go by themselves. */
  dispose?: () => void;
}
export interface OrbitOptions {
  build: (space: OrbitSpace) => OrbitSubject;
  onHover: (hit: number | null, x: number, y: number) => void;
  onPick: (hit: number | null) => void;
  onFail: () => void;
}
interface Tag {
  element: HTMLElement;
  at: THREE.Vector3;
  shift: string;
  on: boolean;
}

const GRID = "var(--color-action-fg)";
const FACTOR = { left: "0%", center: "-50%", right: "-100%" } as const;

export class OrbitEngine {
  readonly #host: HTMLElement;
  readonly #options: OrbitOptions;
  readonly #scene = new THREE.Scene();
  readonly #camera = new THREE.PerspectiveCamera(24, 1, 0.1, 400);
  readonly #layer = document.createElement("div");
  readonly #tags = new Set<Tag>();
  readonly #made: { dispose(): void }[] = [];
  readonly #pointer = new THREE.Vector2(9, 9);
  readonly #ray = new THREE.Raycaster();
  readonly #abort = new AbortController();
  readonly #observer = new ResizeObserver(() => {
    this.#resize();
  });
  readonly #now = { turn: 0, rise: 0, distance: 1, target: new THREE.Vector3() };
  readonly #next = { turn: 0, rise: 0, distance: 1, target: new THREE.Vector3() };
  #home: OrbitView;
  /** How much further back the camera stands because the pane is narrow. */
  #back = 1;
  #renderer: THREE.WebGPURenderer | undefined;
  #subject: OrbitSubject = {};
  #width = 0;
  #height = 0;
  #last = 0;
  #stale = true;
  #moved = false;
  #closed = false;

  constructor(host: HTMLElement, home: OrbitView, options: OrbitOptions) {
    this.#host = host;
    this.#home = home;
    this.#options = options;
    this.#layer.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none";
    this.go(home);
    Object.assign(this.#now, { turn: home.turn, rise: home.rise, distance: home.distance });
    this.#now.target.copy(this.#next.target);
    void this.#start();
  }
  /** Glides to another view. A double click returns to the last one that was asked for. */
  go(view: OrbitView): void {
    this.#home = view;
    const full = Math.PI * 2;
    // The short way around.
    const from = this.#now.turn;
    this.#now.turn = view.turn + ((((from - view.turn + Math.PI) % full) + full) % full) - Math.PI;
    this.#next.turn = view.turn;
    this.#next.rise = view.rise;
    this.#next.distance = view.distance;
    this.#next.target.set(...view.target);
    this.#stale = true;
  }
  close(): void {
    this.#closed = true;
    this.#abort.abort();
    this.#observer.disconnect();
    this.#subject.dispose?.();
    for (const made of this.#made) made.dispose();
    this.#layer.remove();
    const renderer = this.#renderer;
    this.#renderer = undefined;
    if (!renderer) return;
    void renderer.setAnimationLoop(null);
    renderer.domElement.remove();
    void renderer.dispose();
  }

  async #start(): Promise<void> {
    const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true });
    renderer.toneMapping = THREE.NoToneMapping;
    try {
      await renderer.init();
    } catch (error) {
      console.error("The 3D view could not start.", error);
      this.#options.onFail();
      return;
    }
    if (this.#closed) {
      void renderer.dispose();
      return;
    }
    renderer.setClearColor(0x000000, 0);
    this.#renderer = renderer;
    renderer.domElement.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;cursor:grab;touch-action:none";
    this.#host.append(renderer.domElement, this.#layer);
    this.#subject = this.#options.build(this.#space());
    this.#listen(renderer.domElement);
    this.#observer.observe(this.#host);
    this.#resize();
    void renderer.setAnimationLoop(this.#frame);
  }
  #space(): OrbitSpace {
    return {
      scene: this.#scene,
      camera: this.#camera,
      label: this.#label,
      lines: this.#lines,
      points: this.#points,
      axes: this.#axes,
      nearest: this.#nearest,
      ray: () => {
        this.#ray.setFromCamera(this.#pointer, this.#camera);
        return this.#ray;
      },
      dirty: () => {
        this.#stale = true;
      },
    };
  }
  #resize(): void {
    const { clientWidth: width, clientHeight: height } = this.#host;
    this.#width = width;
    this.#height = height;
    if (!this.#renderer || width === 0 || height === 0) return;
    this.#renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.#renderer.setSize(width, height, false);
    this.#camera.aspect = width / height;
    this.#back = Math.max(1, SHAPE / this.#camera.aspect);
    this.#camera.updateProjectionMatrix();
    this.#stale = true;
  }
  readonly #frame = (now: number): void => {
    const delta = Math.min(0.1, (now - this.#last) / 1000);
    this.#last = now;
    if (!this.#renderer || this.#width === 0 || this.#height === 0) return;
    if (this.#subject.live !== true && !this.#stale) return;
    this.#stale = this.#glide(delta);
    this.#subject.update?.(now / 1000, delta);
    if (this.#moved) {
      this.#moved = false;
      const x = ((this.#pointer.x + 1) / 2) * this.#width;
      const y = ((1 - this.#pointer.y) / 2) * this.#height;
      this.#options.onHover(Math.abs(this.#pointer.x) > 1 ? null : (this.#subject.hit?.() ?? null), x, y);
    }
    this.#renderer.render(this.#scene, this.#camera);
    this.#place();
  };
  /** Moves the camera a step closer to where it should be. True while it still moves. */
  #glide(delta: number): boolean {
    const [now, next] = [this.#now, this.#next];
    const share = 1 - Math.exp(-delta * 18);
    let moving = false;
    for (const key of ["turn", "rise", "distance"] as const) {
      const rest = next[key] - now[key];
      if (Math.abs(rest) > 1e-4) moving = true;
      now[key] = Math.abs(rest) > 1e-4 ? now[key] + rest * share : next[key];
    }
    if (now.target.distanceToSquared(next.target) > 1e-7) {
      now.target.lerp(next.target, share);
      moving = true;
    }
    const distance = now.distance * this.#back;
    const flat = Math.cos(now.rise) * distance;
    this.#camera.position.set(
      now.target.x + flat * Math.sin(now.turn),
      now.target.y + distance * Math.sin(now.rise),
      now.target.z + flat * Math.cos(now.turn),
    );
    this.#camera.lookAt(now.target);
    this.#camera.updateMatrixWorld();
    return moving;
  }
  #place(): void {
    const at = new THREE.Vector3();
    for (const tag of this.#tags) {
      at.copy(tag.at).project(this.#camera);
      const seen = tag.on && at.z < 1 && Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1;
      tag.element.style.visibility = seen ? "" : "hidden";
      if (!seen) continue;
      const x = ((at.x + 1) / 2) * this.#width;
      const y = ((1 - at.y) / 2) * this.#height;
      tag.element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(${tag.shift}, -50%)`;
    }
  }

  readonly #label = (text: string, at: Point, { align = "center", className = "" }: LabelOptions = {}): OrbitLabel => {
    const element = document.createElement("div");
    element.className = `absolute top-0 left-0 text-caption whitespace-nowrap ${className === "" ? "text-fg-secondary" : className}`;
    element.textContent = text;
    this.#layer.append(element);
    const tag: Tag = { element, at: new THREE.Vector3(...at), shift: FACTOR[align], on: true };
    this.#tags.add(tag);
    this.#stale = true;
    return {
      set: (next) => {
        if (element.textContent !== next) element.textContent = next;
      },
      move: (next) => {
        tag.at.set(...next);
        this.#stale = true;
      },
      show: (on) => {
        tag.on = on;
        this.#stale = true;
      },
    };
  };
  readonly #lines = (points: readonly Point[], color = GRID, opacity = 0.2): THREE.LineSegments => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points.flat(), 3));
    const material = new THREE.LineBasicNodeMaterial({ transparent: true, opacity, depthWrite: false });
    material.color.set(solid(color));
    const lines = new THREE.LineSegments(geometry, material);
    this.#made.push(geometry, material);
    this.#scene.add(lines);
    return lines;
  };
  readonly #points: OrbitSpace["points"] = (count, size = 3) => {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 4).fill(1);
    const places = new THREE.InstancedBufferAttribute(positions, 3);
    const tints = new THREE.InstancedBufferAttribute(colors, 4);
    const material = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, sizeAttenuation: false });
    const tint = vec4(instancedBufferAttribute<"vec4">(tints));
    material.positionNode = instancedBufferAttribute<"vec3">(places);
    material.colorNode = tint.rgb;
    material.opacityNode = tint.a;
    material.size = size;
    const sprite = new THREE.Sprite(material);
    sprite.count = count;
    sprite.frustumCulled = false;
    this.#scene.add(sprite);
    this.#made.push(material);
    const linear = new THREE.Color();
    return {
      positions,
      paint: (index, color, alpha = 1) => {
        const [red, green, blue] = rgb(color);
        linear.setRGB(red / 255, green / 255, blue / 255, THREE.SRGBColorSpace);
        colors.set([linear.r, linear.g, linear.b, alpha], index * 4);
      },
      refresh: () => {
        places.needsUpdate = true;
        tints.needsUpdate = true;
        this.#stale = true;
      },
    };
  };
  readonly #axes: OrbitSpace["axes"] = (size, ticks) => {
    const [x, y, z] = [size[0] / 2, size[1], size[2] / 2];
    const edges: Point[] = [
      [-x, 0, -z], [x, 0, -z], [x, 0, -z], [x, 0, z], [x, 0, z], [-x, 0, z], [-x, 0, z], [-x, 0, -z],
      [-x, 0, -z], [-x, y, -z], [x, 0, -z], [x, y, -z], [-x, 0, z], [-x, y, z],
      [-x, y, -z], [x, y, -z], [-x, y, -z], [-x, y, z],
    ]; // prettier-ignore
    this.#lines(edges, GRID, 0.34);
    const grid: Point[] = [];
    for (const [at, text] of ticks.x ?? []) {
      grid.push([at, 0, -z], [at, 0, z], [at, 0, -z], [at, y, -z]);
      if (text !== undefined) this.#label(text, [at, 0, z + size[2] * 0.035]);
    }
    for (const [at, text] of ticks.z ?? []) {
      grid.push([-x, 0, at], [x, 0, at], [-x, 0, at], [-x, y, at]);
      if (text !== undefined) this.#label(text, [x + size[0] * 0.02, 0, at], { align: "left" });
    }
    for (const [at, text] of ticks.y ?? []) {
      grid.push([-x, at, -z], [x, at, -z], [-x, at, -z], [-x, at, z]);
      if (text !== undefined) this.#label(text, [-x - size[0] * 0.012, at, z], { align: "right" });
    }
    if (grid.length > 0) this.#lines(grid, GRID, 0.13);
  };
  readonly #nearest: OrbitSpace["nearest"] = (positions, count, reach = 9) => {
    const matrix = new THREE.Matrix4().multiplyMatrices(this.#camera.projectionMatrix, this.#camera.matrixWorldInverse);
    const m = matrix.elements;
    const [px, py] = [this.#pointer.x, this.#pointer.y];
    let best: number | null = null;
    let least = reach * reach;
    for (let index = 0; index < count; index += 1) {
      const x = positions[index * 3] ?? 0;
      const y = positions[index * 3 + 1] ?? 0;
      const z = positions[index * 3 + 2] ?? 0;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w <= 0) continue;
      const dx = (((m[0] * x + m[4] * y + m[8] * z + m[12]) / w - px) * this.#width) / 2;
      const dy = (((m[1] * x + m[5] * y + m[9] * z + m[13]) / w - py) * this.#height) / 2;
      const far = dx * dx + dy * dy;
      if (far >= least) continue;
      least = far;
      best = index;
    }
    return best;
  };

  #listen(canvas: HTMLCanvasElement): void {
    const { signal } = this.#abort;
    canvas.addEventListener(
      "pointermove",
      (event) => {
        const box = canvas.getBoundingClientRect();
        this.#pointer.set(
          ((event.clientX - box.left) / box.width) * 2 - 1,
          1 - ((event.clientY - box.top) / box.height) * 2,
        );
        this.#moved = true;
        this.#stale = true;
      },
      { signal },
    );
    canvas.addEventListener(
      "pointerleave",
      () => {
        this.#pointer.set(9, 9);
        this.#moved = true;
        this.#stale = true;
      },
      { signal },
    );
    canvas.addEventListener(
      "dblclick",
      () => {
        this.go(this.#home);
      },
      { signal },
    );
    canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const { distance } = this.#home;
        const factor = Math.exp(event.deltaY * (event.ctrlKey ? 0.01 : 0.0016));
        this.#next.distance = clamp(this.#next.distance * factor, distance * 0.35, distance * 2.2);
        this.#stale = true;
      },
      { signal, passive: false },
    );
    canvas.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        canvas.style.cursor = "grabbing";
        let [x, y, travel] = [event.clientX, event.clientY, 0];
        const move = (next: PointerEvent) => {
          const [dx, dy] = [next.clientX - x, next.clientY - y];
          [x, y] = [next.clientX, next.clientY];
          travel += Math.abs(dx) + Math.abs(dy);
          if (next.shiftKey) {
            const reach = this.#next.distance * 0.0011;
            const right = new THREE.Vector3().setFromMatrixColumn(this.#camera.matrix, 0);
            const up = new THREE.Vector3().setFromMatrixColumn(this.#camera.matrix, 1);
            this.#next.target.addScaledVector(right, -dx * reach).addScaledVector(up, dy * reach);
          } else {
            this.#next.turn -= dx * 0.006;
            this.#next.rise = clamp(this.#next.rise + dy * 0.006, 0.02, 1.55);
          }
          this.#stale = true;
        };
        canvas.addEventListener("pointermove", move);
        canvas.addEventListener(
          "lostpointercapture",
          () => {
            canvas.removeEventListener("pointermove", move);
            canvas.style.cursor = "grab";
            if (travel < 4) this.#options.onPick(this.#subject.hit?.() ?? null);
          },
          { once: true },
        );
      },
      { signal },
    );
  }
}
