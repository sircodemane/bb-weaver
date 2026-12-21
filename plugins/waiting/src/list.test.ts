import { describe, expect, it } from "vitest";
import { createFakeBb } from "./bb/fake-bb.js";
import { createList } from "./list.js";
import { createMemoryStore } from "./store/memory-store.js";

describe("the interaction list", () => {
  it("has no items when bb has no interactions and no notices are kept", async () => {
    const list = createList({ bb: createFakeBb(), store: createMemoryStore() });

    expect(await list.items()).toEqual([]);
  });
});
