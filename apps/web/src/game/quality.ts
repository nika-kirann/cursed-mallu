export type QualityName = "low" | "medium" | "high";
export type QualitySetting = QualityName | "auto";

export interface Quality {
  name: QualityName;
  /** Upper bound on rendered pixels per CSS pixel. */
  maxPixelRatio: number;
  shadowMap: number;
  shadowRange: number;
  /** Real lights shared between the nearest lamps. */
  lampLights: number;
  fogNear: number;
  fogFar: number;
  groundStep: number;
  grass: number;
  mist: number;
  textureSize: number;
  roundedCharacters: boolean;
  dust: boolean;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: {
    name: "low", maxPixelRatio: 1, shadowMap: 0, shadowRange: 0, lampLights: 2, fogNear: 6, fogFar: 62,
    groundStep: 3, grass: 1600, mist: 0, textureSize: 128, roundedCharacters: false, dust: false,
  },
  medium: {
    name: "medium", maxPixelRatio: 1.5, shadowMap: 1024, shadowRange: 22, lampLights: 4, fogNear: 8, fogFar: 88,
    groundStep: 2, grass: 5000, mist: 14, textureSize: 256, roundedCharacters: true, dust: true,
  },
  high: {
    name: "high", maxPixelRatio: 2, shadowMap: 2048, shadowRange: 30, lampLights: 7, fogNear: 10, fogFar: 118,
    groundStep: 1.5, grass: 11000, mist: 26, textureSize: 256, roundedCharacters: true, dust: true,
  },
};

/** A starting guess. Resolution adapts by itself afterwards, and the player can always override it. */
export function detectQuality(gl: WebGLRenderingContext | WebGL2RenderingContext): QualityName {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)).toLowerCase() : "";
  if (/swiftshader|llvmpipe|basic render|software/.test(gpu)) return "low";
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency || 4;
  if (matchMedia("(pointer: coarse)").matches) return memory <= 4 || cores < 8 ? "low" : "medium";
  if (memory <= 4 || cores <= 4) return "medium";
  return /intel|uhd|iris/.test(gpu) ? "medium" : "high";
}
