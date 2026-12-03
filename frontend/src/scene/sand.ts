import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from "three";

/** Side of the sand tile, in pixels. */
export const SAND_TILE = 128;
/** Side of the sand tile on the ground, in metres. */
export const SAND_TILE_METRES = 10;

/** Wind ripples per tile, along x and z: whole numbers so that the tile repeats without a seam. */
const RIPPLES_X = 7;
const RIPPLES_Z = 3;

/** Pseudo-random grain from 0 to 1, the same for the same pixel. */
function grain(x: number, y: number): number {
  const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

/** Brightness of a pixel of the tile, from 0 to 1: bright sand, wind ripples and grains. */
export function sandShade(x: number, y: number): number {
  const ripple = Math.sin((2 * Math.PI * (RIPPLES_X * x + RIPPLES_Z * y)) / SAND_TILE);
  return 0.9 + ripple * 0.03 + (grain(x, y) - 0.5) * 0.08;
}

/** A small tiling sand texture, computed rather than downloaded: grey levels that tint the sand colour. */
export function sandTexture(): DataTexture {
  const data = new Uint8Array(SAND_TILE * SAND_TILE * 4);
  for (let y = 0; y < SAND_TILE; y += 1) {
    for (let x = 0; x < SAND_TILE; x += 1) {
      const i = (y * SAND_TILE + x) * 4;
      data.fill(Math.round(sandShade(x, y) * 255), i, i + 3);
      data[i + 3] = 255;
    }
  }
  const texture = new DataTexture(data, SAND_TILE, SAND_TILE);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  // Filtered and mipmapped: a raw data texture is sampled pixel by pixel, which shimmers from 30 m up.
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
