const CAMP_RADIUS = 24;
const DUNE_RAMP = 30;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Height of the sand at a ground position, in metres. Flat around the camp, dunes beyond. */
export function heightAt(x: number, z: number): number {
  const fade = clamp01((Math.hypot(x, z) - CAMP_RADIUS) / DUNE_RAMP);
  const crest = Math.pow(1 - Math.abs(Math.sin(x * 0.045 + z * 0.018)), 2.2);
  const swell = Math.sin(z * 0.09 - x * 0.03) * 2.5;
  const ripple = Math.sin(x * 0.21 + z * 0.13) * 0.5;
  return (crest * 9 + swell + ripple) * fade + fade * fade * 4;
}
