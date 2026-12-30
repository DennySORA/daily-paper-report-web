/*
 * The ambient scene behind every page, rendered on three r188. Six layers from far to near: haze, two silk
 * sheets, light strands, dust and a few large soft lights. Swap silk() for a surface that belongs to the product.
 */
import * as THREE from "three/webgpu";
import {
  Fn,
  abs,
  cameraPosition,
  color,
  cross,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  fract,
  hash,
  instanceIndex,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalize,
  pass,
  positionLocal,
  positionView,
  positionWorld,
  rtt,
  screenUV,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import type { Palette } from "./palette";
import type { Activity, SceneKind, StageParts, StageScene } from "./stage";

type Scalar = THREE.Node<"float">;

/** Share of the scene's own light that reaches the page. It fills the gaps and never competes with the content. */
const QUIET = 0.1;

const createUniforms = () => ({
  flow: uniform(40), // drives every layer, advances faster while work runs
  time: uniform(0),
  enter: uniform(0), // 0 to 1 while the scene unfolds
  busy: uniform(0), // eased 0 to 1
  error: uniform(0), // eased 0 to 1
  pulse: uniform(10), // seconds since the last success
});
type Uniforms = ReturnType<typeof createUniforms>;

// The four brand stops as one ramp. An error swaps it for violet to the error token, since cyan mixed with red is gray.
const createRamp = (u: Uniforms, palette: Palette) => (x: Scalar) => {
  const at = x.clamp(0, 1).mul(3);
  const cool = mix(color(palette.cyan), color(palette.blue), at.clamp(0, 1));
  const warm = mix(color(palette.iris), color(palette.violet), at.sub(2).clamp(0, 1));
  const alarm = mix(color(palette.violet), color(palette.error), x.clamp(0, 1));
  return mix(mix(cool, warm, smoothstep(1, 2, at)), alarm, u.error);
};
type Ramp = ReturnType<typeof createRamp>;

const glowing = () => {
  const material = new THREE.MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  material.blending = THREE.AdditiveBlending;
  return material;
};

const haze = (u: Uniforms, ramp: Ramp, palette: Palette) =>
  Fn(() => {
    const p = vec3(screenUV.mul(vec2(1.7, 1.25)), u.flow.mul(0.05)).toVar();
    const warp = mx_noise_float(p.mul(1.3)).toVar();
    const cloud = mx_fractal_noise_float(p.add(vec3(warp.mul(0.9), warp.mul(0.5), 0)), 3)
      .mul(0.5)
      .add(0.5);
    const hue = mx_noise_float(
      p
        .mul(0.8)
        .add(vec3(4.1, 2.3, 7.7))
        .add(warp),
    )
      .mul(0.5)
      .add(0.5);
    return ramp(hue.mul(1.25).sub(0.1))
      .mul(smoothstep(0.42, 0.95, cloud))
      .mul(0.32)
      .add(color(palette.canvas));
  })();

/** A folded sheet that shines where it turns edge-on. A success sends one ring through it. */
function silk(u: Uniforms, ramp: Ramp, high: boolean, seed: number, fold: number, gain: number) {
  const height = (at: THREE.Node<"vec2">) => {
    const p = vec3(at.mul(vec2(0.16, 0.34)), u.flow.mul(0.07).add(seed));
    const wide = mx_noise_float(p.add(mx_noise_float(p.mul(0.7)).mul(0.8))).mul(fold);
    return wide.add(mx_noise_float(vec3(at.mul(vec2(0.5, 0.7)), u.flow.mul(0.11).add(seed * 2))).mul(fold * 0.22));
  };
  const plane = uv().sub(0.5).mul(vec2(34, 12));
  const ring = exp(abs(plane.length().sub(u.pulse.mul(9))).mul(-1.1)).mul(exp(u.pulse.mul(-0.8)));
  const material = glowing();
  material.positionNode = vec3(positionLocal.xy, height(positionLocal.xy).mul(u.enter).add(ring.mul(0.8)));
  const face = normalize(cross(dFdx(positionWorld), dFdy(positionWorld))); // the normal of the displaced surface
  const edgeOn = float(1)
    .sub(abs(dot(face, normalize(cameraPosition.sub(positionWorld)))))
    .pow(3.2);
  const across = smoothstep(0, 0.2, uv().x).mul(smoothstep(1, 0.8, uv().x));
  const soft = across.mul(smoothstep(0, 0.3, uv().y)).mul(smoothstep(1, 0.7, uv().y));
  const thread = sin(uv().y.mul(620)).mul(0.22).add(0.78);
  const drift = mx_noise_float(vec3(plane.mul(0.12), seed))
    .mul(0.35)
    .toVertexStage();
  material.colorNode = ramp(uv().x.mul(0.9).add(drift));
  const light = edgeOn.mul(thread).mul(u.busy.mul(0.45).add(1)).mul(gain);
  material.opacityNode = light.add(ring.mul(0.42)).mul(soft).mul(u.enter);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(34, 12, high ? 260 : 130, high ? 90 : 44), material);
  mesh.frustumCulled = false;
  return mesh;
}

/** Thin strands with packets of light traveling along them. Running work lights more packets. */
function strands(u: Uniforms, ramp: Ramp, count: number) {
  const seed = (offset: number) => hash(instanceIndex.add(offset));
  const curve = (s: Scalar) => {
    const x = s.sub(0.5).mul(26);
    const band = mix(-1.5, 1.9, smoothstep(0.35, 0.65, seed(5))); // above and below the middle
    const shared = mx_noise_float(vec3(x.mul(0.13), band, u.flow.mul(0.05))).mul(2.6);
    const own = mx_noise_float(vec3(x.mul(0.3), seed(31).mul(14), u.flow.mul(0.06))).mul(0.55);
    const z = mix(-9, 0.5, seed(3).pow(1.3)).add(sin(x.mul(0.3).add(seed(37).mul(44))).mul(0.5));
    return vec3(x, band.add(seed(7).sub(0.5).mul(1.1)).add(shared).add(own), z);
  };
  const s = uv().x;
  const here = curve(s).toVar();
  const ahead = normalize(curve(s.add(0.004)).sub(here));
  const side = normalize(vec3(ahead.y.negate(), ahead.x, 0));
  const material = glowing();
  material.positionNode = here.add(side.mul(uv().y.sub(0.5)).mul(mix(0.012, 0.034, seed(11).pow(3))));
  const travel = fract(
    s
      .mul(mix(1, 2.4, seed(17)))
      .sub(u.flow.mul(mix(0.03, 0.075, seed(13))))
      .add(seed(19)),
  );
  const packet = smoothstep(0.86, 1, travel).mul(smoothstep(1, 0.994, travel));
  const lit = smoothstep(0, 0.12, u.busy.mul(0.7).add(0.42).sub(seed(23)));
  const sweep = exp(abs(s.sub(u.pulse.mul(0.75))).mul(-16)).mul(exp(u.pulse.mul(-0.6)));
  const ends = smoothstep(0, 0.14, s).mul(smoothstep(1, 0.86, s));
  const core = smoothstep(0, 0.35, uv().y).mul(smoothstep(1, 0.65, uv().y));
  const far = exp(positionView.z.add(4).mul(0.16)).clamp(0, 1);
  material.colorNode = ramp(seed(29).mul(0.8).add(s.mul(0.3))).mul(packet.mul(1.8).add(1));
  const light = packet.mul(lit).mul(0.9).add(sweep.mul(0.7)).add(0.1);
  material.opacityNode = light.mul(ends).mul(core).mul(far).mul(u.enter);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 200, 1), material);
  mesh.count = count; // instances, WebGPURenderer only
  mesh.frustumCulled = false;
  return mesh;
}

interface DustOptions {
  count: number;
  near: number;
  far: number;
  small: number;
  large: number;
  light: number;
}

function dust(u: Uniforms, ramp: Ramp, offset: number, options: DustOptions) {
  const seed = (index: number) => hash(instanceIndex.add(offset + index));
  const z = mix(options.far, options.near, seed(1));
  const reach = z.negate().add(7); // the field widens with distance
  const x = fract(seed(4).add(u.flow.mul(mix(0.001, 0.0035, seed(2)))))
    .sub(0.5)
    .mul(reach)
    .mul(1.55);
  const y = seed(5)
    .sub(0.5)
    .mul(reach)
    .mul(0.95)
    .add(sin(u.time.mul(0.15).add(seed(3).mul(20))).mul(0.18));
  const material = new THREE.SpriteNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  material.blending = THREE.AdditiveBlending;
  material.positionNode = vec3(x, y, z);
  material.scaleNode = mix(options.small, options.large, seed(6).pow(5)); // most stay tiny
  material.colorNode = ramp(seed(7));
  const disc = smoothstep(0.5, options.large > 0.1 ? 0.3 : 0.05, uv().sub(0.5).length());
  const twinkle = sin(u.time.mul(mix(0.3, 1.1, seed(8))).add(seed(9).mul(30)))
    .mul(0.4)
    .add(0.6);
  material.opacityNode = disc.mul(twinkle).mul(options.light).mul(u.enter);
  const sprite = new THREE.Sprite(material);
  sprite.count = options.count;
  sprite.frustumCulled = false;
  return sprite;
}

function create({ renderer, camera, palette, high }: StageParts): StageScene {
  const u = createUniforms();
  const ramp = createRamp(u, palette);
  const scene = new THREE.Scene();
  const sky = rtt(haze(u, ramp, palette), null, null, { resolutionScale: 0.25, depthBuffer: false });
  const background = sky.sample(screenUV).rgb;
  scene.backgroundNode = background;

  const lower = silk(u, ramp, high, 1.7, 2.3, 0.5);
  lower.position.set(0, -1.75, -5.5);
  lower.rotation.x = -Math.PI / 2 + 0.2;
  const upper = silk(u, ramp, high, 5.3, 2.6, 0.31);
  upper.position.set(0, 2.5, -8.5);
  upper.rotation.x = -Math.PI / 2 - 0.3;
  const lines = strands(u, ramp, high ? 44 : 22);
  const count = high ? 2600 : 700;
  const specks = dust(u, ramp, 1000, { count, near: 1, far: -11, small: 0.008, large: 0.04, light: 0.6 });
  const near = { count: high ? 16 : 8, near: 3.6, far: 1.4 };
  const orbs = dust(u, ramp, 5000, { ...near, small: 0.1, large: 0.42, light: 0.045 });
  scene.add(lower, upper, lines, specks, orbs);

  const scenePass = pass(scene, camera, { samples: 4 });
  const frame = scenePass.getTextureNode();
  const glow = high ? bloom(frame, 0.32, 0.6, 0.12) : null; // strength, radius, threshold
  glow?.setResolutionScale(0.25);
  const vignette = mix(0.7, 1, smoothstep(1.25, 0.3, screenUV.sub(0.5).length()));
  const pipeline = new THREE.RenderPipeline(renderer);
  const lit = (glow ? frame.rgb.add(glow.rgb) : frame.rgb).mul(vignette);
  pipeline.outputNode = vec4(mix(color(palette.canvas), lit, QUIET), 1);

  const target = { busy: 0, error: 0 };
  const pointer = new THREE.Vector2();
  const eased = new THREE.Vector2();
  const viewpoint = new THREE.Vector3(0, 0.25, 7);
  const stand = viewpoint.clone();
  return {
    pointer,
    setActivity(activity: Activity) {
      target.busy = activity === "busy" ? 1 : 0;
      target.error = activity === "error" ? 1 : 0;
    },
    succeed() {
      u.pulse.value = 0;
    },
    setView(view) {
      const turn = view * 1.7;
      viewpoint.set(Math.sin(turn) * 3, 0.45 - Math.cos(turn) * 0.2, 6.7 + Math.cos(turn) * 0.3);
    },
    update(time, delta) {
      const quick = 1 - Math.exp(-2.4 * delta);
      u.time.value = time;
      u.enter.value += (1 - u.enter.value) * (1 - Math.exp(-1.6 * delta));
      u.busy.value += (target.busy - u.busy.value) * quick;
      u.error.value += (target.error - u.error.value) * quick;
      u.flow.value += delta * (0.5 + 1.3 * u.busy.value);
      u.pulse.value += delta;
      eased.lerp(pointer, quick);
      stand.lerp(viewpoint, 1 - Math.exp(-1.8 * delta));
      camera.position.set(stand.x + eased.x * 0.4 + Math.sin(time * 0.05) * 0.2, stand.y + eased.y * 0.2, stand.z);
      camera.lookAt(stand.x * 0.6 + eased.x * 0.15, 0.1, -3);
      pipeline.render();
    },
    dispose() {
      for (const item of [lower, upper, lines]) item.geometry.dispose();
      for (const item of [lower, upper, lines, specks, orbs]) item.material.dispose();
      for (const item of [sky, background, scenePass, glow, pipeline]) item?.dispose(); // background owns a mesh
    },
  };
}

// Reinhard keeps the darkest tone on the canvas token. Beyond a pixel ratio of 1.5 the haze looks the same.
export const ambient: SceneKind = { fov: 46, maxDpr: 1.5, toneMapping: THREE.ReinhardToneMapping, create };
