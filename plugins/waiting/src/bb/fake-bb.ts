import type { BbAdapter } from "./bb-adapter.js";

/**
 * A fake bb in memory, for the tests of the list. It starts with no threads
 * and no interactions. Each later ticket adds the state and the controls that
 * its tests need, next to the call that it adds to `BbAdapter`.
 */
export type FakeBb = BbAdapter;

export function createFakeBb(): FakeBb {
  return {};
}
