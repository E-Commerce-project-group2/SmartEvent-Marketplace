import {
  BufferAttribute, BufferGeometry, LinearFilter, Mesh, PerspectiveCamera, PlaneGeometry,
  Points, Scene, ShaderMaterial, Texture, WebGLRenderer,
} from 'three';

/** WebGL view of the table story. It draws only while something is moving. */
export interface TableScene {
  show(stage: number): void;
  setVisible(visible: boolean): void;
  destroy(): void;
}

const TRANSITION_MS = 750;
const SPARKLES = 70;

// The sprite holds 3 x 3 frames. New items appear in a circle growing from the table centre,
// with a gold edge only where the two frames differ.
const FRAME_SHADER = `
uniform sampler2D map;
uniform float fromFrame, toFrame, progress;
varying vec2 vUv;

vec4 frame(float index, vec2 point) {
  // The last row of the sprite sits 8px lower than the others.
  if (index > 5.5) point.y += 8.0 / 418.0;
  vec2 cell = (clamp(point, 0.002, 0.998) + vec2(mod(index, 3.0), floor(index / 3.0))) / 3.0;
  return texture2D(map, vec2(cell.x, 1.0 - cell.y));
}

void main() {
  vec2 point = vec2(vUv.x, 1.0 - vUv.y);
  vec4 before = frame(fromFrame, point);
  vec4 after = frame(toFrame, point);
  float distanceFromTable = distance(point, vec2(0.5, 0.55));
  float radius = progress * 0.9;
  float revealed = 1.0 - smoothstep(radius - 0.16, radius, distanceFromTable);
  vec4 color = mix(before, after, revealed);
  float edge = revealed * (1.0 - revealed) * 4.0;
  float glow = edge * clamp(length(after - before), 0.0, 1.0) * sin(progress * 3.14159);
  color.rgb += vec3(1.0, 0.76, 0.32) * glow * 0.65;
  color.a = max(color.a, glow * 0.45);
  gl_FragColor = color;
}`;

const PLANE_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SPARKLE_VERTEX = `
uniform float progress, pixelRatio;
varying float alpha;
void main() {
  // position holds three random numbers per sparkle: angle, distance and size.
  float angle = position.x * 6.28318;
  float reach = 0.1 + progress * (0.2 + position.y * 0.22);
  vec3 moved = vec3(cos(angle) * reach, sin(angle) * reach * 0.7 + progress * 0.08 - 0.05, 0.04);
  alpha = sin(progress * 3.14159) * (0.45 + position.z * 0.55);
  gl_PointSize = (2.0 + position.z * 5.0) * pixelRatio;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(moved, 1.0);
}`;

const SPARKLE_FRAGMENT = `
varying float alpha;
void main() {
  float a = smoothstep(0.5, 0.05, distance(gl_PointCoord, vec2(0.5))) * alpha;
  gl_FragColor = vec4(vec3(0.8, 0.58, 0.2) * a, a);
}`;

async function loadImage(source: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = source;
  await image.decode();
  return image;
}

export async function createTableScene(
  host: HTMLElement, source: string, stage: number, onLost: () => void,
): Promise<TableScene> {
  const image = await loadImage(source);
  // Throws when WebGL is not available; the caller then keeps the plain images.
  const renderer = new WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power' });
  const win = host.ownerDocument.defaultView!;
  const pixelRatio = Math.min(win.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  host.appendChild(canvas);

  const texture = new Texture(image);
  texture.premultiplyAlpha = true;
  texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;

  const uniforms = {
    map: { value: texture },
    fromFrame: { value: stage },
    toFrame: { value: stage },
    progress: { value: 0 },
    pixelRatio: { value: pixelRatio },
  };
  const shared = { uniforms, transparent: true, premultipliedAlpha: true, depthTest: false };
  const planeGeometry = new PlaneGeometry(1, 1);
  const planeMaterial = new ShaderMaterial({ ...shared, vertexShader: PLANE_VERTEX, fragmentShader: FRAME_SHADER });
  const sparkleGeometry = new BufferGeometry();
  sparkleGeometry.setAttribute('position',
    new BufferAttribute(Float32Array.from({ length: SPARKLES * 3 }, () => Math.random()), 3));
  const sparkleMaterial = new ShaderMaterial({ ...shared, vertexShader: SPARKLE_VERTEX, fragmentShader: SPARKLE_FRAGMENT });

  const table = new Mesh(planeGeometry, planeMaterial);
  const sparkles = new Points(sparkleGeometry, sparkleMaterial);
  sparkles.frustumCulled = false;
  const scene = new Scene();
  scene.add(table, sparkles);
  // At this distance a plane of height 1 fills the view exactly.
  const camera = new PerspectiveCamera(30, 1, 0.1, 10);
  camera.position.z = 0.5 / Math.tan((15 * Math.PI) / 180);

  let time = 0; // 0 = fromFrame, 1 = toFrame
  let goal = 0;
  let tiltX = 0, tiltY = 0, pointerX = 0, pointerY = 0;
  let visible = true;
  let pending = 0;
  let previous = 0;

  const draw = (now: number) => {
    pending = 0;
    const delta = previous ? Math.min(now - previous, 50) : 16;
    previous = now;
    const step = delta / TRANSITION_MS;
    time = goal > time ? Math.min(goal, time + step) : Math.max(goal, time - step);
    const follow = 1 - Math.exp(-delta / 120);
    tiltX += (pointerX - tiltX) * follow;
    tiltY += (pointerY - tiltY) * follow;

    const eased = time * time * (3 - 2 * time);
    const lift = Math.sin(eased * Math.PI);
    uniforms.progress.value = eased;
    table.rotation.set(tiltY * 0.07 - lift * 0.07, tiltX * 0.1, 0);
    table.scale.setScalar(1 + lift * 0.02);
    sparkles.visible = lift > 0.01;
    renderer.render(scene, camera);

    const moving = time !== goal || Math.abs(pointerX - tiltX) > 0.002 || Math.abs(pointerY - tiltY) > 0.002;
    if (moving) requestDraw();
    else previous = 0;
  };
  const requestDraw = () => {
    if (visible && !pending) pending = win.requestAnimationFrame(draw);
  };

  const resize = new ResizeObserver(() => {
    const size = host.clientWidth;
    if (!size) return;
    renderer.setSize(size, size);
    requestDraw();
  });
  resize.observe(host);

  const pointerArea = host.closest<HTMLElement>('.table-setup-layout') ?? host;
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const box = host.getBoundingClientRect();
    pointerX = Math.max(-1, Math.min(1, (event.clientX - box.left) / box.width * 2 - 1));
    pointerY = Math.max(-1, Math.min(1, (event.clientY - box.top) / box.height * 2 - 1));
    requestDraw();
  };
  const onPointerLeave = () => { pointerX = pointerY = 0; requestDraw(); };
  pointerArea.addEventListener('pointermove', onPointerMove, { passive: true });
  pointerArea.addEventListener('pointerleave', onPointerLeave);
  const onContextLost = () => onLost();
  canvas.addEventListener('webglcontextlost', onContextLost);

  return {
    show(next: number): void {
      const { fromFrame, toFrame } = uniforms;
      if (next === toFrame.value) goal = 1;
      else if (next === fromFrame.value) goal = 0;
      else {
        // Start from whichever frame is mostly on screen.
        fromFrame.value = time > 0.5 ? toFrame.value : fromFrame.value;
        toFrame.value = next;
        time = 0;
        goal = 1;
      }
      requestDraw();
    },
    setVisible(next: boolean): void {
      visible = next;
      if (visible) requestDraw();
      else {
        win.cancelAnimationFrame(pending);
        pending = previous = 0;
      }
    },
    destroy(): void {
      visible = false;
      win.cancelAnimationFrame(pending);
      resize.disconnect();
      pointerArea.removeEventListener('pointermove', onPointerMove);
      pointerArea.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      planeGeometry.dispose();
      planeMaterial.dispose();
      sparkleGeometry.dispose();
      sparkleMaterial.dispose();
      texture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
