"use client";
import { useEffect, useRef } from "react";
import type * as T from "three";

/**
 * Fixed WebGL point cloud behind the marketing page. It morphs as you scroll:
 * globe (research the web) -> network (find companies and people) -> envelope (emails you approve).
 * Shapes are generated procedurally, so no images are loaded. Pointer pushes nearby points away.
 * Pure illustration: it carries no data. Honors prefers-reduced-motion and the bright/dark theme.
 */

// Deterministic RNG so the network shape is the same on every load.
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

type Gen = (n: number) => Float32Array;
const fill = (n: number, one: (out: number[]) => void): Float32Array => {
  const a = new Float32Array(n * 3);
  const p: number[] = [0, 0, 0];
  for (let i = 0; i < n; i++) { one(p); a[i * 3] = p[0]; a[i * 3 + 1] = p[1]; a[i * 3 + 2] = p[2]; }
  return a;
};
const j = (s: number) => (Math.random() - 0.5) * s;

const globe: Gen = (n) => fill(n, (o) => {
  const r = Math.random();
  let lat: number, lon: number, R = 4.1;
  if (r < 0.5) { lat = (Math.floor(Math.random() * 11) - 5) * (Math.PI / 12); lon = Math.random() * Math.PI * 2; }       // parallels
  else if (r < 0.8) { lon = Math.floor(Math.random() * 18) * (Math.PI / 9); lat = (Math.random() - 0.5) * Math.PI; }       // meridians
  else if (r < 0.9) { lat = Math.asin(Math.random() * 2 - 1); lon = Math.random() * Math.PI * 2; }                          // surface dust
  else { // tilted orbit ring
    const a = Math.random() * Math.PI * 2; R = 5.4;
    o[0] = Math.cos(a) * R + j(0.05); o[1] = Math.sin(a) * R * 0.32 + j(0.05); o[2] = Math.sin(a) * R * 0.9; return;
  }
  o[0] = Math.cos(lat) * Math.cos(lon) * R + j(0.04);
  o[1] = Math.sin(lat) * R + j(0.04);
  o[2] = Math.cos(lat) * Math.sin(lon) * R + j(0.04);
});

const network: Gen = (n) => {
  const rnd = seeded(7);
  const nodes = Array.from({ length: 22 }, () => { const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()); return [Math.cos(a) * d * 5.6, Math.sin(a) * d * 3.8, (rnd() - 0.5) * 3]; });
  const edges: [number, number][] = [];
  nodes.forEach((a, i) => {
    nodes.map((b, k) => [k, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])] as const).filter(([k]) => k !== i).sort((x, y) => x[1] - y[1]).slice(0, 2).forEach(([k]) => edges.push([i, k]));
  });
  return fill(n, (o) => {
    if (Math.random() < 0.4) { const c = nodes[Math.floor(Math.random() * nodes.length)]; const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.45; o[0] = c[0] + g(); o[1] = c[1] + g(); o[2] = c[2] + g(); return; }
    const [a, b] = edges[Math.floor(Math.random() * edges.length)]; const t = Math.random(), A = nodes[a], B = nodes[b];
    o[0] = A[0] + (B[0] - A[0]) * t + j(0.06); o[1] = A[1] + (B[1] - A[1]) * t + j(0.06); o[2] = A[2] + (B[2] - A[2]) * t + j(0.06);
  });
};

const envelope: Gen = (n) => {
  const W = 5.2, H = 3.4;
  const lines: [number, number, number, number][] = [
    [-W, -H, W, -H], [W, -H, W, H], [W, H, -W, H], [-W, H, -W, -H], // outline
    [-W, H, 0, 0.3], [W, H, 0, 0.3], // flap
    [-W, -H, -1.2, -0.5], [W, -H, 1.2, -0.5], // lower folds
  ];
  return fill(n, (o) => {
    if (Math.random() < 0.18) { o[0] = j(W * 2); o[1] = j(H * 2); o[2] = j(0.3); return; }
    const l = lines[Math.floor(Math.random() * lines.length)]; const t = Math.random();
    o[0] = l[0] + (l[2] - l[0]) * t + j(0.07); o[1] = l[1] + (l[3] - l[1]) * t + j(0.07); o[2] = j(0.35);
  });
};

const VERT = /* glsl */ `
uniform float uProgress, uIntro, uTime, uPixel, uSize;
uniform vec2 uCursor;
attribute vec3 position2, position3;
attribute float scale;
varying float vScale, vVawe;
varying vec3 vPos;
void main() {
  float progress = uProgress * 1.999;
  float f = fract(progress);
  vec3 posA = mix(position, position2, step(1.0, progress));
  vec3 posB = mix(position2, position3, step(1.0, progress));
  vec3 mixed = mix(posA, posB, smoothstep(0.01, 0.99, f));
  float vawe = sin(smoothstep(0.1, 0.95, f) * 3.14159);
  vawe = vawe * vawe * vawe;
  vec3 pos = mixed * (1.0 + vawe * 5.0);
  vec4 world = modelMatrix * vec4(pos, 1.0);
  world.xyz += normalize(normal) * vawe * 6.0 * scale;
  float sf = scale * 2.0 - 1.0;
  float off = scale * 10.0;
  float intensity = (0.05 + vawe * 0.2) * sf;
  world.x += sin(uTime * scale + off) * intensity;
  world.y += cos(uTime * scale + off) * intensity;
  vec2 diff = world.xy - uCursor;
  float near = 1.0 - smoothstep(0.0, 4.0, length(diff));
  world.xyz += normalize(vec3(diff, 1.0)) * near * (0.5 + vawe);
  float size = clamp(6.0 * scale, 2.0, 6.0);
  gl_PointSize = uPixel * uSize * (size + (sin(uTime * 5.0 + off) * 0.5 + 0.5) * 1.9 * sf - 1.5 * vawe * sf) + near * 12.0 * uPixel;
  vScale = scale; vVawe = vawe; vPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uIntro, uTime, uOpacity;
uniform vec3 uColorA, uColorD;
varying float vScale, vVawe;
varying vec3 vPos;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
void main() {
  float strength = smoothstep(0.7, 0.8, 1.0 - 2.0 * distance(gl_PointCoord, vec2(0.5)));
  float pct = noise((vPos + uTime * 0.5) * 0.5) * 2.0 - 0.5;
  vec3 color = mix(uColorD, uColorA, pct);
  float a = vScale * uIntro;
  a *= (1.0 - smoothstep(1.0, -3.0, vPos.z) * 0.8) * (1.0 - vVawe * 0.3);
  a *= uOpacity;
  gl_FragColor = vec4(color, a * strength);
}`;

export function ParticleField({ subtle = false }: { subtle?: boolean } = {}) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      const THREE = await import("three");
      if (disposed) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const small = window.innerWidth <= 768;
      const count = small ? 18000 : 50000;

      let renderer: T.WebGLRenderer;
      try { renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance" }); } catch { return; }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setClearColor(0x000000, 0);
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
      camera.position.set(0, 0, 60);

      const geo = new THREE.BufferGeometry();
      const p1 = globe(count);
      for (let n = count - 1; n > 0; n--) { // shuffle shape 1 so points pair up randomly with shapes 2 and 3
        const i = Math.floor(Math.random() * n);
        for (let k = 0; k < 3; k++) { const t = p1[n * 3 + k]; p1[n * 3 + k] = p1[i * 3 + k]; p1[i * 3 + k] = t; }
      }
      const normals = new Float32Array(count * 3), scales = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        normals.set([v.x, v.y, v.z], i * 3); scales[i] = Math.random();
      }
      geo.setAttribute("position", new THREE.BufferAttribute(p1, 3));
      geo.setAttribute("position2", new THREE.BufferAttribute(network(count), 3));
      geo.setAttribute("position3", new THREE.BufferAttribute(envelope(count), 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      geo.setAttribute("scale", new THREE.BufferAttribute(scales, 1));

      const light = () => document.documentElement.dataset.theme === "light";
      const uniforms = {
        uProgress: { value: 0 }, uIntro: { value: reduce ? 1 : 0 }, uTime: { value: 0 },
        uPixel: { value: renderer.getPixelRatio() }, uSize: { value: small ? 1.5 : 1.9 },
        uCursor: { value: new THREE.Vector2(99, 99) },
        uOpacity: { value: (small ? 0.45 : 1.0) * (subtle ? 0.5 : 1) },
        uColorA: { value: new THREE.Color("#C8FF3D") }, uColorD: { value: new THREE.Color("#7C6CFF") },
      };
      const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending });
      const applyTheme = () => {
        const l = light();
        uniforms.uColorA.value.set(l ? "#5B47F5" : "#D6FF5C");
        uniforms.uColorD.value.set(l ? "#1E1480" : "#8C7CFF");
        material.blending = l ? THREE.NormalBlending : THREE.AdditiveBlending;
        material.needsUpdate = true;
        dustMaterial.blending = material.blending; dustMaterial.needsUpdate = true;
      };

      // Background dust: 900 drifting specks that rotate with the scroll (adds depth).
      const dustN = small ? 400 : 900, dustPos = new Float32Array(dustN * 3), dustNorm = new Float32Array(dustN * 3), dustScale = new Float32Array(dustN);
      for (let i = 0; i < dustN; i++) {
        for (let k = 0; k < 3; k++) { dustPos[i * 3 + k] = (Math.random() - 0.5) * 26; dustNorm[i * 3 + k] = Math.random() - 0.5; }
        dustScale[i] = Math.random() * 2;
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
      dustGeo.setAttribute("position2", new THREE.BufferAttribute(dustPos, 3));
      dustGeo.setAttribute("position3", new THREE.BufferAttribute(dustPos, 3));
      dustGeo.setAttribute("normal", new THREE.BufferAttribute(dustNorm, 3));
      dustGeo.setAttribute("scale", new THREE.BufferAttribute(dustScale, 1));
      const dustMaterial = material.clone();
      dustMaterial.uniforms = { ...uniforms, uProgress: { value: 0 } };
      const dust = new THREE.Points(dustGeo, dustMaterial);
      dust.frustumCulled = false;
      scene.add(dust);

      applyTheme();
      const mo = new MutationObserver(applyTheme);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

      const cloud = new THREE.Points(geo, material);
      cloud.frustumCulled = false;
      scene.add(cloud);

      // Scroll path: where the cloud sits at each of the three shapes (right, left, right) so text stays readable.
      const stops = small ? [[0, 5.0], [0, 5.0], [0, 5.0]] : [[4.6, 0.2], [-4.6, -0.2], [4.6, -0.3]];
      let target = 0, shown = 0;
      const onScroll = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        target = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      };
      onScroll();

      const mouse = new THREE.Vector2(0, 0), ray = new THREE.Raycaster();
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1), hit = new THREE.Vector3();
      const onMove = (e: PointerEvent) => {
        if (reduce || e.pointerType === "touch") return;
        mouse.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      };
      const onResize = () => {
        renderer.setSize(window.innerWidth, window.innerHeight);
        camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("resize", onResize);

      const clock = new THREE.Clock();
      let raf = 0, intro = 0;
      const tick = () => {
        raf = requestAnimationFrame(tick);
        const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
        if (!reduce) { intro = Math.min(1, intro + dt / 2.6); uniforms.uIntro.value = 1 - Math.pow(1 - intro, 4); }
        shown += (target - shown) * (reduce ? 1 : Math.min(1, dt * 4));
        uniforms.uProgress.value = shown;
        uniforms.uTime.value = reduce ? 0 : t;
        // position along the path
        const s = shown * 2, i0 = Math.min(1, Math.floor(s)), f = s - i0;
        const e = f * f * (3 - 2 * f);
        cloud.position.x = stops[i0][0] + (stops[i0 + 1][0] - stops[i0][0]) * e;
        cloud.position.y = stops[i0][1] + (stops[i0 + 1][1] - stops[i0][1]) * e;
        const fit = Math.min(1, camera.aspect / 1.25, window.innerHeight / 720);
        cloud.scale.setScalar(Math.max(0.5, fit * (small ? 0.7 : 0.95)));
        if (!reduce) { cloud.rotation.y = Math.sin(t * 0.5) * 0.15; cloud.rotation.z = Math.sin(-t * 0.5) * 0.08; }
        // camera drifts toward the pointer; cursor uniform follows the ray hit
        camera.position.x += (mouse.x * 3 - camera.position.x) * Math.min(1, dt * 4);
        camera.position.y += (mouse.y * 3 - camera.position.y) * Math.min(1, dt * 4);
        const zTarget = reduce ? 12 : 12 + 48 * Math.pow(1 - Math.min(1, t / 3), 4); // fly-in from far away
        camera.position.z += (zTarget - camera.position.z) * Math.min(1, dt * 12);
        camera.lookAt(0, 0, 0);
        ray.setFromCamera(mouse, camera);
        if (ray.ray.intersectPlane(plane, hit)) {
          uniforms.uCursor.value.x += (hit.x - uniforms.uCursor.value.x) * Math.min(1, dt * 4);
          uniforms.uCursor.value.y += (hit.y - uniforms.uCursor.value.y) * Math.min(1, dt * 4);
        }
        dust.rotation.y = shown * Math.PI * 2; dust.rotation.x = shown * Math.PI * 1.2;
        renderer.render(scene, camera);
      };
      tick();

      cleanup = () => {
        cancelAnimationFrame(raf);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("resize", onResize);
        mo.disconnect();
        geo.dispose(); dustGeo.dispose(); material.dispose(); dustMaterial.dispose(); renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => { disposed = true; cleanup(); };
  }, [subtle]);

  return <div ref={host} aria-hidden className="pointer-events-none fixed inset-0 -z-10" />;
}
