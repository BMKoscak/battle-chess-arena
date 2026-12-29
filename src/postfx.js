import * as THREE from 'three';

// ---------------------------------------------------------------- Custom Cinematic Grade ShaderPass
// Placed between UnrealBloomPass and OutputPass for vignette, chromatic aberration bursts,
// impact flash, film grain, and warm-vs-cool split-tone grading.
export const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.34 },
    uChromatic: { value: 0.0 },
    uFlash: { value: 0.0 },
    uGrain: { value: 0.015 },
    uSaturation: { value: 1.08 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uChromatic;
    uniform float uFlash;
    uniform float uGrain;
    uniform float uSaturation;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 dir = dist > 0.0001 ? centered / dist : vec2(0.0);

      // Radial chromatic aberration burst on heavy impacts & transformations
      float ca = uChromatic * (0.4 + dist * 1.4);
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + dir * ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - dir * ca).b;

      // Subtle warm highlight / cool shadow split-tone + saturation boost
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      vec3 coolTint = vec3(0.95, 0.98, 1.05);
      vec3 warmTint = vec3(1.05, 1.01, 0.94);
      col *= mix(coolTint, warmTint, smoothstep(0.15, 0.85, luma));

      // Impact exposure flash
      col += vec3(1.0, 0.86, 0.62) * uFlash;

      // Smooth radial vignette
      float vig = 1.0 - smoothstep(0.32, 0.92, dist) * uVignette;
      col *= clamp(vig, 0.25, 1.0);

      // Subtle anti-banding film grain
      float g = (rand(vUv * 480.0 + fract(uTime) * 19.3) - 0.5) * uGrain;
      col += g;

      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

// ---------------------------------------------------------------- Volumetric Cathedral God-Rays
export function createVolumetricGodRays() {
  const group = new THREE.Group();
  group.name = 'godRays';

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xffcf82) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.7);
        float verticalFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float shimmer = 0.84 + 0.16 * sin(vUv.y * 12.0 - uTime * 0.7 + vUv.x * 6.283);
        float alpha = fresnel * verticalFade * shimmer * 0.065;
        gl_FragColor = vec4(uColor * 1.35, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const configs = [
    { pos: [-7.5, 6.2, -5.5], rot: [0.35, 0, -0.42], rTop: 1.1, rBot: 3.6, h: 14.5 },
    { pos: [-2.4, 7.0, -7.2], rot: [0.42, 0, -0.22], rTop: 1.2, rBot: 4.0, h: 15.5 },
    { pos: [2.8, 7.0, -7.0], rot: [0.42, 0, 0.24], rTop: 1.2, rBot: 4.0, h: 15.5 },
    { pos: [7.8, 6.0, -5.2], rot: [0.34, 0, 0.44], rTop: 1.0, rBot: 3.4, h: 14.0 },
  ];

  for (const cfg of configs) {
    const geom = new THREE.CylinderGeometry(cfg.rTop, cfg.rBot, cfg.h, 24, 1, true);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(...cfg.pos);
    mesh.rotation.set(...cfg.rot);
    group.add(mesh);
  }

  return {
    group,
    update: (t) => {
      mat.uniforms.uTime.value = t;
    },
  };
}

// ---------------------------------------------------------------- Animated Flame Shader Material
export function createAnimatedFlameMaterial(colorCore = 0xfff0aa, colorTip = 0xff5a12, intensity = 3.2) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCore: { value: new THREE.Color(colorCore) },
      uTip: { value: new THREE.Color(colorTip) },
      uIntensity: { value: intensity },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vLocalY;
      void main() {
        vUv = uv;
        vLocalY = clamp((position.y + 0.15) * 2.2, 0.0, 1.0);
        vec3 p = position;
        float sway = sin(uTime * 11.0 + position.x * 5.0 + position.z * 4.0) * 0.035 * vLocalY;
        float flick = cos(uTime * 17.0 + position.z * 6.0) * 0.025 * vLocalY;
        p.x += sway;
        p.z += flick;
        p.y *= 1.0 + sin(uTime * 15.0 + position.x * 3.0) * 0.09 * vLocalY;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCore;
      uniform vec3 uTip;
      uniform float uIntensity;
      varying vec2 vUv;
      varying float vLocalY;
      void main() {
        float pulse = 0.88 + 0.18 * sin(uTime * 18.0 + vLocalY * 7.0);
        vec3 col = mix(uCore, uTip, smoothstep(0.05, 0.88, vLocalY));
        gl_FragColor = vec4(col * uIntensity * pulse, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------- Live 3D Brass Clock Hands
export function createClockHands(radius, initialHours = 10, initialMinutes = 10) {
  const group = new THREE.Group();
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0x1e150e,
    roughness: 0.28,
    metalness: 0.88,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0xdca944,
    roughness: 0.22,
    metalness: 0.96,
  });

  const thick = Math.max(0.02, radius * 0.022);
  const hourPivot = new THREE.Group();
  const hourLen = radius * 0.56;
  const hourMesh = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 0.075, hourLen, thick),
    brassMat,
  );
  hourMesh.position.y = hourLen * 0.42;
  hourPivot.add(hourMesh);
  group.add(hourPivot);

  const minPivot = new THREE.Group();
  const minLen = radius * 0.78;
  const minMesh = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 0.048, minLen, thick * 1.15),
    brassMat,
  );
  minMesh.position.y = minLen * 0.44;
  minPivot.position.z = thick * 0.7;
  minPivot.add(minMesh);
  group.add(minPivot);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.075, radius * 0.075, thick * 2.8, 16),
    hubMat,
  );
  hub.rotation.x = Math.PI / 2;
  hub.position.z = thick * 0.6;
  group.add(hub);

  let minutes = initialHours * 60 + initialMinutes;
  const apply = () => {
    const hAngle = -((minutes / 720) % 1) * Math.PI * 2;
    const mAngle = -((minutes / 60) % 1) * Math.PI * 2;
    hourPivot.rotation.z = hAngle;
    minPivot.rotation.z = mAngle;
  };
  apply();

  return {
    group,
    update: (dt, rateMinutesPerSec = 0.05) => {
      minutes += dt * rateMinutesPerSec;
      apply();
    },
  };
}
