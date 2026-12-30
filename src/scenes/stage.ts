/*
 * The one renderer, canvas and frame loop behind the interface. It stays for the whole session and takes no room.
 * When the GPU, the renderer or a shader fails, the canvas leaves and the page's CSS backdrop stays.
 */
import * as THREE from "three/webgpu";
import { type Palette, readPalette } from "./palette";

export type Activity = "idle" | "busy" | "error";

export interface StageParts {
  renderer: THREE.WebGPURenderer;
  camera: THREE.PerspectiveCamera;
  palette: Palette;
  /** The quality tier: false on the WebGL 2 backend. */
  high: boolean;
}

export interface StageScene {
  /** -1 to 1 from the middle of the window. The scene eases toward it. */
  readonly pointer: THREE.Vector2;
  setActivity(activity: Activity): void;
  /** Answers one finished action. */
  succeed(): void;
  /** Moves the camera to the viewpoint of a route. */
  setView?(view: number): void;
  /** Advances and draws one frame. time starts at 0 when the scene is shown. */
  update(time: number, delta: number): void;
  dispose(): void;
}

export interface SceneKind {
  fov: number;
  /** The highest device pixel ratio worth drawing on high. low draws at 1. */
  maxDpr: number;
  toneMapping: THREE.ToneMapping;
  create(parts: StageParts): StageScene;
}

const ALARM = 6000; // milliseconds
const RESTARTS = 2; // after a lost device

export class Stage {
  readonly #box: HTMLElement;
  readonly #palette = readPalette();
  readonly #camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  readonly #pointer = new THREE.Vector2();
  readonly #observer = new ResizeObserver(() => {
    this.#resize();
  });
  readonly #kind: SceneKind;
  #activity: Activity = "idle";
  #view = 0;
  #renderer: THREE.WebGPURenderer | undefined;
  #scene: StageScene | undefined;
  #high = true;
  #ratio = 0;
  #time = 0;
  #last = 0;
  #alarm = 0;
  #restarts = 0;
  #disposed = false;

  constructor(box: HTMLElement, kind: SceneKind) {
    this.#box = box;
    this.#kind = kind;
    this.#observer.observe(box);
    window.addEventListener("pointermove", this.#move, { passive: true });
    void this.#start();
  }

  /** An error colors the scene for a few seconds. After that the page says it, and the scene is calm again. */
  setActivity(activity: Activity): void {
    clearTimeout(this.#alarm);
    this.#activity = activity;
    this.#scene?.setActivity(activity);
    if (activity !== "error") return;
    this.#alarm = window.setTimeout(() => {
      this.setActivity("idle");
    }, ALARM);
  }

  succeed(): void {
    this.#scene?.succeed();
  }

  setView(view: number): void {
    this.#view = view;
    this.#scene?.setView?.(view);
  }

  dispose(): void {
    this.#disposed = true;
    clearTimeout(this.#alarm);
    this.#observer.disconnect();
    window.removeEventListener("pointermove", this.#move);
    this.#close();
  }

  readonly #move = (event: PointerEvent): void => {
    this.#pointer.set((event.clientX / window.innerWidth) * 2 - 1, 1 - (event.clientY / window.innerHeight) * 2);
  };

  // The browser calls no frame while the page is hidden. The clamped delta then keeps the scene from jumping.
  readonly #frame = (now: number): void => {
    const delta = Math.min((now - this.#last) / 1000, 1 / 30);
    this.#last = now;
    if (window.devicePixelRatio !== this.#ratio) this.#resize();
    if (!this.#scene || !this.#renderer) return;
    try {
      this.#scene.pointer.copy(this.#pointer);
      this.#scene.update(this.#time, delta);
    } catch (error) {
      this.#fail(error);
      return;
    }
    this.#renderer.domElement.style.opacity = this.#time > 0 ? "1" : "0"; // fades in after the first frame
    this.#time += delta;
  };

  async #start(): Promise<void> {
    // The scenes set the samples of each pass. Dithering keeps dark gradients free of bands.
    const renderer = Object.assign(new THREE.WebGPURenderer({ antialias: false }), { dithering: true });
    renderer.onDeviceLost = (info) => {
      this.#fail(info.message);
      this.#restarts += 1;
      if (!this.#disposed && this.#restarts <= RESTARTS) void this.#start();
    };
    try {
      await renderer.init();
    } catch (error) {
      this.#fail(error);
      return;
    }
    if (this.#disposed) {
      void renderer.dispose();
      return;
    }
    this.#renderer = renderer;
    this.#high = "isWebGPUBackend" in renderer.backend;
    const canvas = renderer.domElement;
    canvas.dataset["backend"] = this.#high ? "webgpu" : "webgl2";
    canvas.style.cssText = `position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity 240ms`;
    this.#box.append(canvas);
    this.#create();
    void renderer.setAnimationLoop(this.#frame);
  }

  #create(): void {
    const renderer = this.#renderer;
    if (!renderer) return;
    this.#resize();
    renderer.toneMapping = this.#kind.toneMapping;
    this.#camera.fov = this.#kind.fov;
    this.#camera.updateProjectionMatrix();
    this.#scene = this.#kind.create({ renderer, camera: this.#camera, palette: this.#palette, high: this.#high });
    this.#scene.setActivity(this.#activity);
    this.#scene.setView?.(this.#view);
    this.#time = 0;
  }

  #resize(): void {
    const renderer = this.#renderer;
    const { clientWidth: width, clientHeight: height } = this.#box;
    if (!renderer || width === 0 || height === 0) return;
    this.#ratio = window.devicePixelRatio;
    const ratio = Math.min(this.#ratio, this.#high ? this.#kind.maxDpr : 1);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
  }

  #fail(cause: unknown): void {
    console.error("The scene stopped. The page keeps its backdrop.", cause);
    this.#close();
  }

  #close(): void {
    this.#scene?.dispose();
    this.#scene = undefined;
    const renderer = this.#renderer;
    this.#renderer = undefined;
    if (!renderer) return;
    void renderer.setAnimationLoop(null);
    renderer.domElement.remove();
    void renderer.dispose();
  }
}
