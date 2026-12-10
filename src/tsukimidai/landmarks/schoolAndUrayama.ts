import { LANDMARKS } from '../config';
import { getUrayamaHillHeight } from './urayamaHill';

/**
 * Terrain height on Urayama (Back Mountain) 45 m sculpted hill.
 */
export function getUrayamaHeight(
  x: number,
  z: number,
  centerX = LANDMARKS.urayama.x,
  centerZ = LANDMARKS.urayama.z
): number {
  const dx = centerX - LANDMARKS.urayama.x;
  const dz = centerZ - LANDMARKS.urayama.z;
  return getUrayamaHillHeight(x - dx, z - dz);
}
