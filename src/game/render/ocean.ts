import * as THREE from "three";

/** dirX, dirZ, frequency, amplitude, speed */
const WAVES = [
  [0.94, 0.34, 0.21, 0.2, 1.1],
  [-0.42, 0.91, 0.33, 0.12, 1.5],
  [0.62, -0.78, 0.58, 0.06, 1.9],
  [-0.99, -0.12, 0.95, 0.032, 2.4],
];

const calmAt = (x: number, z: number, ext: number) => {
  const t = Math.max(0, Math.min(1, (Math.hypot(x, z) - ext) / 22));
  return 0.32 + 0.68 * t * t * (3 - 2 * t);
};

export function waveHeight(x: number, z: number, t: number, rx: number, rz: number, ext: number, storm: number) {
  let h = 0;
  for (const [dx, dz, f, a, s] of WAVES) h += Math.sin(((x + rx) * dx + (z + rz) * dz) * f + t * s) * a;
  return h * calmAt(x, z, ext) * (1 + storm);
}

export function makeOcean() {
  const data = new Uint8Array(64 * 64 * 4);
  const mask = new THREE.DataTexture(data, 64, 64);
  mask.magFilter = THREE.LinearFilter;
  mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  const uniforms = {
    uTime: { value: 0 },
    uOff: { value: new THREE.Vector2() },
    uCenter: { value: new THREE.Vector2() },
    uExt: { value: 4 },
    uStorm: { value: 0 },
    uDay: { value: 1 },
    uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
    uFog: { value: new THREE.Color("#8fd0dc") },
    uSky: { value: new THREE.Color("#4fb0d8") },
    uMask: { value: mask },
    uIsles: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0, 0, -1)) },
  };
  const waveGlsl = WAVES.map(([dx, dz, f, a, s]) => `ph = dot(wp, vec2(${dx.toFixed(3)}, ${dz.toFixed(3)})) * ${f.toFixed(3)} + uTime * ${s.toFixed(3)}; h += sin(ph) * ${a.toFixed(3)}; grad += cos(ph) * ${(a * f).toFixed(5)} * vec2(${dx.toFixed(3)}, ${dz.toFixed(3)});`).join("\n");
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime, uExt, uStorm; uniform vec2 uOff, uCenter;
      varying vec3 vPos; varying vec2 vGrad; varying float vH;
      void main() {
        vec3 p = position; p.xz += uCenter;
        vec2 wp = p.xz + uOff;
        float h = 0.0, ph; vec2 grad = vec2(0.0);
        ${waveGlsl}
        float k = (0.32 + 0.68 * smoothstep(0.0, 1.0, clamp((length(p.xz) - uExt) / 22.0, 0.0, 1.0))) * (1.0 + uStorm);
        p.y = h * k; vGrad = grad * k; vH = h * k; vPos = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime, uDay, uStorm; uniform vec2 uOff; uniform vec3 uSun, uFog, uSky; uniform sampler2D uMask; uniform vec3 uIsles[6];
      varying vec3 vPos; varying vec2 vGrad; varying float vH;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 wp = vPos.xz + uOff;
        float dist = length(cameraPosition - vPos);
        float detail = 1.0 - smoothstep(20.0, 140.0, dist);
        vec2 q = wp * 1.3 + vec2(uTime * 0.5, uTime * 0.31);
        vec2 q2 = wp * 3.1 - vec2(uTime * 0.43, -uTime * 0.6);
        vec2 ripple = vec2(noise(q) - noise(q + vec2(5.2, 1.3)), noise(q + vec2(2.7, 9.1)) - noise(q + vec2(8.3, 4.4)));
        ripple += 0.6 * vec2(noise(q2) - noise(q2 + vec2(3.2, 7.3)), noise(q2 + vec2(6.7, 1.1)) - noise(q2 + vec2(1.3, 2.4)));
        vec3 n = normalize(vec3(-vGrad.x - ripple.x * 0.22 * detail, 1.0, -vGrad.y - ripple.y * 0.22 * detail));
        vec3 v = normalize(cameraPosition - vPos);
        if (cameraPosition.y < vH) {
          float c = pow(max(0.0, noise(wp * 0.7 + ripple + uTime * 0.3)), 3.0);
          vec3 under = mix(vec3(0.0, 0.2, 0.42), vec3(0.22, 0.66, 0.82), clamp(dot(-v, vec3(0,1,0)) * 1.1 + c * 0.6 + ripple.x * 0.4, 0.0, 1.0)) * (0.35 + 0.65 * uDay);
          gl_FragColor = vec4(mix(under, uFog, clamp(dist / 45.0, 0.0, 1.0)), 0.88);
          #include <colorspace_fragment>
          return;
        }
        float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        vec3 deep = vec3(0.001, 0.070, 0.17), mid = vec3(0.004, 0.20, 0.33);
        vec3 col = mix(deep, mid, clamp(vH * 1.8 + 0.45 + noise(wp * 0.05) * 0.5 - 0.25, 0.0, 1.0));
        float shallow = 0.0, shore = 0.0;
        for (int i = 0; i < 6; i++) {
          if (uIsles[i].z < 0.0) continue;
          float d = length(vPos.xz - uIsles[i].xy) - uIsles[i].z;
          shallow = max(shallow, 1.0 - smoothstep(-2.0, 14.0, d));
          shore = max(shore, (1.0 - smoothstep(0.0, 2.2, abs(d - 0.6 - sin(uTime * 1.2) * 0.5))));
        }
        col = mix(col, vec3(0.02, 0.46, 0.45), shallow * 0.85);
        col *= 0.2 + 0.8 * uDay;
        col = mix(col, uSky, fres * 0.75);
        vec3 r = reflect(-v, n);
        float spec = pow(max(dot(r, uSun), 0.0), 220.0) * 1.6 + pow(max(dot(r, uSun), 0.0), 24.0) * 0.1;
        col += vec3(1.0, 0.92, 0.75) * spec * uDay * (1.0 - uStorm);
        // foam: hull, shore and wave crests
        float m = texture2D(uMask, (vPos.xz / 2.0 + 32.5) / 64.0).r;
        float grain = noise(wp * 4.0 + uTime * 0.8) * 0.65 + noise(wp * 11.0 - uTime) * 0.35;
        float foam = smoothstep(0.03, 0.42, m) * smoothstep(0.42, 0.72, grain);
        foam += shore * smoothstep(0.35, 0.7, grain);
        foam += smoothstep(0.2, 0.42, vH) * smoothstep(0.62, 0.85, grain) * (0.25 + uStorm);
        col = mix(col, vec3(0.85, 0.95, 0.97) * (0.3 + 0.7 * uDay), clamp(foam, 0.0, 0.85));
        float alpha = clamp(0.8 + fres * 0.4 + foam + smoothstep(8.0, 40.0, dist) * 0.2 - shallow * 0.18, 0.0, 1.0);
        col = mix(col, uFog, smoothstep(70.0, 290.0, dist));
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(640, 640, 220, 220);
  geo.rotateX(-Math.PI / 2);
  // concentrate vertices around the player
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const warp = (v: number) => Math.sign(v) * Math.pow(Math.abs(v) / 320, 1.8) * 320;
    p.setX(i, warp(p.getX(i)));
    p.setZ(i, warp(p.getZ(i)));
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const setMask = (cells: string[]) => {
    data.fill(0);
    for (const k of cells) {
      const [x, z] = k.split(",").map(Number);
      if (Math.abs(x) < 31 && Math.abs(z) < 31) data[((z + 32) * 64 + (x + 32)) * 4] = 255;
    }
    mask.needsUpdate = true;
  };
  return { mesh, uniforms, setMask };
}

export function makeSky() {
  const uniforms = { uTime: { value: 0 }, uDay: { value: 1 }, uSun: { value: new THREE.Vector3() }, uStorm: { value: 0 }, uHorizon: { value: new THREE.Color() } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime, uDay, uStorm; uniform vec3 uSun, uHorizon; varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        vec3 zenith = mix(vec3(0.004, 0.008, 0.03), vec3(0.012, 0.22, 0.52), uDay);
        vec3 col = mix(uHorizon, zenith, pow(up, 0.55));
        vec2 uv = d.xz / (d.y + 0.12) + uTime * 0.004;
        float n = noise(uv * 1.3) * 0.55 + noise(uv * 3.1) * 0.3 + noise(uv * 7.7) * 0.15;
        float cloud = smoothstep(0.62 - uStorm * 0.35, 0.95, n) * smoothstep(0.02, 0.2, d.y);
        col = mix(col, mix(vec3(0.9, 0.95, 0.97), vec3(0.16, 0.2, 0.24), uStorm) * (0.1 + 0.9 * uDay), cloud * 0.75);
        float s = max(dot(d, uSun), 0.0);
        col += vec3(1.0, 0.85, 0.55) * (pow(s, 900.0) * 3.0 + pow(s, 12.0) * 0.18) * (1.0 - uStorm) * step(-0.05, uSun.y);
        if (uDay < 0.4) col += vec3(step(0.9975, hash(floor(d.xz * 260.0 / (d.y + 0.5))))) * (0.4 - uDay) * 2.0 * up;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}
