/** Random values for acting the way a person would. */

/**
 * A random number from `min` up to, but not including, `max`.
 *
 * @param {number} min
 * @param {number} max
 */
export function random(min, max) {
  return min + Math.random() * (max - min);
}

/** @param {number} probability From 0 to 1. */
export function chance(probability) {
  return Math.random() < probability;
}
