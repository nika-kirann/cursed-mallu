import { FOREST, LANDMARKS, PATHS, POND, WATER_LEVEL, WORLD_VISUAL_LIMIT, riverZ, terrainHeight } from "@cursed/shared";
import * as THREE from "three";
import type { Quality } from "../quality";
import { canvasTexture, groundDetail, random } from "./textures";

/** Paints the ground of the whole valley: grass, laterite paths, river banks, ash. */
function paintGround(size: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d")!;
  const k = size / (WORLD_VISUAL_LIMIT * 2);
  c.scale(k, k);
  c.translate(WORLD_VISUAL_LIMIT, WORLD_VISUAL_LIMIT);
  c.fillStyle = "#33402a";
  c.fillRect(-WORLD_VISUAL_LIMIT, -WORLD_VISUAL_LIMIT, WORLD_VISUAL_LIMIT * 2, WORLD_VISUAL_LIMIT * 2);

  const rnd = random(31);
  const patch = (x: number, z: number, r: number, color: string, alpha: number): void => {
    const g = c.createRadialGradient(x, z, 0, x, z, r);
    g.addColorStop(0, color);
    g.addColorStop(0.55, color);
    g.addColorStop(1, "transparent");
    c.globalAlpha = alpha;
    c.fillStyle = g;
    c.fillRect(x - r, z - r, r * 2, r * 2);
    c.globalAlpha = 1;
  };
  for (let i = 0; i < 700; i++) {
    const tone = ["#26331f", "#435034", "#4a4a2c", "#2a2f1e", "#3a4a2b"][Math.floor(rnd() * 5)]!;
    patch((rnd() * 2 - 1) * WORLD_VISUAL_LIMIT, (rnd() * 2 - 1) * WORLD_VISUAL_LIMIT, 3 + rnd() * 11, tone, 0.35);
  }
  patch(FOREST.x, FOREST.z, FOREST.r + 8, "#262718", 0.75);

  // River bed and muddy banks
  const river = (width: number, color: string, alpha: number): void => {
    c.beginPath();
    for (let x = -WORLD_VISUAL_LIMIT; x <= WORLD_VISUAL_LIMIT; x += 3) c.lineTo(x, riverZ(x));
    c.lineWidth = width;
    c.strokeStyle = color;
    c.globalAlpha = alpha;
    c.stroke();
    c.globalAlpha = 1;
  };
  river(19, "#4a3a28", 0.35);
  river(15, "#4d3c2a", 0.6);
  river(10, "#2c261c", 0.9);
  patch(POND.x, POND.z, POND.r + 2.5, "#3a3225", 0.95);

  // Worn paths: wide and faint first, then narrow and strong
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const [extra, color, alpha] of [[1.6, "#5a4431", 0.3], [0.6, "#6d4a34", 0.45], [-0.5, "#83563c", 0.6], [-1.5, "#916448", 0.4]] as const) {
    for (const p of PATHS) {
      c.beginPath();
      for (const [x, z] of p.points) c.lineTo(x, z);
      c.lineWidth = Math.max(0.3, p.width + extra);
      c.strokeStyle = color;
      c.globalAlpha = alpha;
      c.stroke();
    }
  }
  c.globalAlpha = 1;
  patch(0, 0, 17, "#7d533b", 0.85);
  patch(13, 1.5, 6, "#7d533b", 0.5);
  patch(0, -57, 7, "#6f4b36", 0.8);
  patch(0, -71, 24, "#4b3f2b", 0.55);
  patch(72, -8, 17, "#5a5040", 0.8);
  patch(-78, -16, 6, "#4b3b28", 0.8);
  const pyres = LANDMARKS.find((l) => l.id === "cremation")!;
  patch(pyres.x, pyres.z, 17, "#383330", 0.95);
  for (let i = 0; i < 40; i++) patch(pyres.x + (rnd() * 2 - 1) * 12, pyres.z + (rnd() * 2 - 1) * 10, 0.6 + rnd() * 2, rnd() < 0.5 ? "#191616" : "#5a5450", 0.28);
  for (const [x, z] of [[-24, 17], [25, 19], [30, -20], [-24, 67]] as const) patch(x, z, 8, "#634632", 0.7);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.flipY = false;
  return texture;
}

export function createGround(quality: Quality): THREE.Mesh {
  const n = Math.round((WORLD_VISUAL_LIMIT * 2) / quality.groundStep);
  const position = new Float32Array((n + 1) * (n + 1) * 3);
  const uv = new Float32Array((n + 1) * (n + 1) * 2);
  let i = 0;
  for (let row = 0; row <= n; row++) {
    for (let col = 0; col <= n; col++, i++) {
      const x = (col / n) * WORLD_VISUAL_LIMIT * 2 - WORLD_VISUAL_LIMIT;
      const z = (row / n) * WORLD_VISUAL_LIMIT * 2 - WORLD_VISUAL_LIMIT;
      position.set([x, terrainHeight(x, z), z], i * 3);
      uv.set([col / n, row / n], i * 2);
    }
  }
  const index: number[] = [];
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const a = row * (n + 1) + col;
      index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();

  const detail = canvasTexture(quality.textureSize, 77, groundDetail);
  detail.colorSpace = THREE.NoColorSpace;
  const material = new THREE.MeshLambertMaterial({ map: paintGround(quality.name === "low" ? 512 : 1024) });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.detailMap = { value: detail };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround;\nuniform sampler2D detailMap;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float fineGrain = texture2D(detailMap, vGround * 0.42).r;
        float broadGrain = texture2D(detailMap, vGround * 0.071 + 0.3).r;
        diffuseColor.rgb *= 0.35 + fineGrain * 0.85 + broadGrain * 0.5;`,
      );
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = "ground";
  return mesh;
}

/** River and pond: one flat sheet that only shows where the ground dips below it. */
export function createWater(shared: { time: { value: number }; moon: THREE.Vector3 }): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { moon: { value: shared.moon.clone() } }]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float time;
      uniform vec3 moon;
      varying vec3 vWorld;
      void main() {
        vec2 p = vWorld.xz;
        float t = time;
        vec3 n = normalize(vec3(
          0.05 * cos(p.x * 1.7 + t * 1.1) + 0.04 * cos(p.x * 3.1 - p.y * 2.3 + t * 1.7) + 0.03 * cos((p.x + p.y) * 6.1 - t * 2.6),
          1.0,
          0.05 * cos(p.y * 1.9 - t * 0.9) + 0.04 * sin(p.y * 3.7 + p.x * 1.9 + t * 1.4) + 0.03 * sin((p.y - p.x) * 5.3 + t * 2.2)));
        vec3 eye = normalize(cameraPosition - vWorld);
        float fresnel = 0.06 + 0.94 * pow(1.0 - max(dot(n, eye), 0.0), 4.0);
        vec3 sky = mix(vec3(0.02, 0.045, 0.06), vec3(0.09, 0.15, 0.19), fresnel);
        float glint = pow(max(dot(reflect(-eye, n), normalize(moon)), 0.0), 220.0);
        vec3 color = sky + vec3(0.75, 0.86, 1.0) * glint * 1.6;
        gl_FragColor = vec4(color, mix(0.8, 0.97, fresnel));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  material.uniforms.time = shared.time;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_VISUAL_LIMIT * 2, WORLD_VISUAL_LIMIT * 2).rotateX(-Math.PI / 2), material);
  mesh.position.y = WATER_LEVEL;
  mesh.renderOrder = 1;
  mesh.name = "water";
  return mesh;
}
