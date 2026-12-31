import os from "node:os";

const gib = 1024 ** 3;

/**
 * How many of Flesh's jobs run side by side. On 24 threads, 8 make 3.4 times as many models as 2 do, and
 * each takes a seventh longer; 16 add four tenths to that, and each takes six tenths longer. A
 * detailed model holds about 0.35 GB while it is built, and one that fills its heap far more.
 */
export function fleshPlaces(threads = os.availableParallelism(), memory = os.totalmem()): number {
  return Math.max(1, Math.min(Math.floor(threads / 2), Math.floor(memory / (2 * gib)), 8));
}
