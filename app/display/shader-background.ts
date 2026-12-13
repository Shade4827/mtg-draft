import {
  LinearSRGBColorSpace,
  Mesh,
  NoToneMapping,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";

// 見た目はここだけ変える。色は 0 から 1 の RGB で、CSS の色と同じ明るさになる。
export const shaderBackgroundTuning = {
  // 地の色。--bg (#0e0e10) に合わせる。
  base: [0.0549, 0.0549, 0.0627],
  // ノイズの明るい部分に乗る赤み。
  tint: [0.78, 0.12, 0.14],
  // 揺らぎの速さ。0 で静止。
  speed: 0.07,
  // 赤みの強さ。0 で単色。
  intensity: 0.32,
  // 模様の大きさ。小さいほど細かい。
  scale: 1.05,
  // 描画解像度は devicePixelRatio と、この値の小さい方。
  maxPixelRatio: 1.5,
} as const;

const vertexShader = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform vec2 uResolution;
uniform vec3 uBase;
uniform vec3 uTint;
uniform float uSpeed;
uniform float uIntensity;
uniform float uScale;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  value += 0.55 * noise(p);
  p = p * 2.03 + vec2(1.7, 9.2);
  value += 0.3 * noise(p);
  p = p * 2.03 + vec2(8.3, 2.8);
  value += 0.15 * noise(p);
  return value;
}

void main() {
  vec2 screen = gl_FragCoord.xy / max(uResolution, vec2(1.0));
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 uv = vec2(screen.x * aspect, screen.y);
  float t = uTime * uSpeed;

  float n1 = fbm(uv * uScale + vec2(t, t * 0.35));
  float n2 = fbm(uv * uScale + vec2(4.2 - t * 0.45, n1));
  float field = mix(n1, n2, 0.5);
  float glow = smoothstep(0.38, 0.9, field);

  vec2 fromCenter = (screen - 0.5) * vec2(aspect, 1.0);
  float edge = smoothstep(0.2, 1.05, length(fromCenter));
  float shade = mix(0.94, 1.02, field);

  vec3 color = uBase * shade;
  color += uTint * glow * uIntensity * mix(0.28, 1.0, edge);
  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

function webglSupported(): boolean {
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

// WebGL が使えなければ canvas を隠して、既存の地色を見せる。
export function mountShaderBackground(canvas: HTMLCanvasElement): () => void {
  if (!webglSupported()) {
    canvas.hidden = true;
    return () => {};
  }

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
  } catch {
    canvas.hidden = true;
    return () => {};
  }

  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.setClearColor(0x0e0e10, 1);

  const resolution = new Vector2(1, 1);
  const time = { value: 0 };
  const material = new ShaderMaterial({
    uniforms: {
      uTime: time,
      uResolution: { value: resolution },
      uBase: {
        value: new Vector3(
          shaderBackgroundTuning.base[0],
          shaderBackgroundTuning.base[1],
          shaderBackgroundTuning.base[2],
        ),
      },
      uTint: {
        value: new Vector3(
          shaderBackgroundTuning.tint[0],
          shaderBackgroundTuning.tint[1],
          shaderBackgroundTuning.tint[2],
        ),
      },
      uSpeed: { value: shaderBackgroundTuning.speed },
      uIntensity: { value: shaderBackgroundTuning.intensity },
      uScale: { value: shaderBackgroundTuning.scale },
    },
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const geometry = new PlaneGeometry(2, 2);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;

  function resize(): void {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, shaderBackgroundTuning.maxPixelRatio);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(resolution);
  }

  function draw(now: number): void {
    time.value = motion.matches ? 0 : now * 0.001;
    renderer.render(scene, camera);
  }

  function halt(): void {
    cancelAnimationFrame(frame);
  }

  function tick(now: number): void {
    draw(now);
    frame = requestAnimationFrame(tick);
  }

  function syncLoop(): void {
    halt();
    if (motion.matches) {
      draw(0);
      return;
    }
    if (document.hidden) return;
    frame = requestAnimationFrame(tick);
  }

  function onContextLost(): void {
    halt();
    canvas.hidden = true;
  }

  const observer = new ResizeObserver(() => {
    resize();
  });
  observer.observe(canvas);
  canvas.addEventListener("webglcontextlost", onContextLost);
  document.addEventListener("visibilitychange", syncLoop);
  motion.addEventListener("change", syncLoop);

  resize();
  syncLoop();

  return () => {
    halt();
    observer.disconnect();
    canvas.removeEventListener("webglcontextlost", onContextLost);
    document.removeEventListener("visibilitychange", syncLoop);
    motion.removeEventListener("change", syncLoop);
    geometry.dispose();
    material.dispose();
    renderer.dispose();
  };
}
