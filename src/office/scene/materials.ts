import {
  AdditiveBlending,
  Color,
  DataTexture,
  FloatType,
  MeshStandardMaterial,
  RGBAFormat,
  ShaderMaterial,
} from 'three';
import { SLOTS, type Look, type Slot } from './looks';

/** One texel per slot. Changing the theme changes these small textures, not hundreds of materials. */
function swatches(texel: (slot: Slot) => readonly [number, number, number]): DataTexture {
  const data = new Float32Array(SLOTS.flatMap((slot) => [...texel(slot), 1]));
  const texture = new DataTexture(data, SLOTS.length, 1, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return texture;
}

export function paletteMaterial({ palette }: Look): MeshStandardMaterial {
  const color = new Color();
  const map = swatches((slot) => color.set(palette[slot][0]).toArray() as [number, number, number]);
  const surface = swatches((slot) => [0, palette[slot][1] ?? 0.8, palette[slot][2] ?? 0]);
  const glow = swatches((slot) => {
    const { r, g, b } = color.set(palette[slot][0]).multiplyScalar(palette[slot][3] ?? 0);
    return [r, g, b];
  });
  const material = new MeshStandardMaterial({
    map,
    roughness: 1,
    metalness: 1,
    roughnessMap: surface,
    metalnessMap: surface,
    emissive: '#ffffff',
    emissiveMap: glow,
    vertexColors: true,
  });
  material.addEventListener('dispose', () => [map, surface, glow].forEach((t) => t.dispose()));
  return material;
}

/** Soft light around lamps and neon, much cheaper than a bloom pass. */
export const haloMaterial = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexColors: true,
    vertexShader: `
      varying vec2 vAt;
      varying vec3 vColor;
      void main() {
        vAt = uv * 2.0 - 1.0;
        vColor = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vAt;
      varying vec3 vColor;
      void main() {
        vec2 fade = max(vec2(0.0), 1.0 - vAt * vAt);
        gl_FragColor = vec4(vColor * fade.x * fade.y * fade.y, 1.0);
        #include <colorspace_fragment>
      }`,
  });
