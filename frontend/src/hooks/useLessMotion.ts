import { useReducedMotion } from 'motion/react';
import { useTheme } from './useTheme';

/** True when the device or the person's own setting asks for less motion. */
export const useLessMotion = () => {
  const device = useReducedMotion();
  return useTheme().lessMotion || Boolean(device);
};
