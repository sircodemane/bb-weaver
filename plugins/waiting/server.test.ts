import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { afterEach, describe, expect, it } from "vitest";
import plugin from "./server.js";

describe("bb waiting list", () => {
  let dispose: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await dispose?.();
    dispose = undefined;
  });

  async function loadPlugin() {
    const { bb, harness } = createFakePluginHost({ pluginId: "weaver-waiting" });
    dispose = () => harness.lifecycle.dispose();
    await plugin(bb);
    return harness;
  }

  it("registers the command `bb waiting`", async () => {
    const harness = await loadPlugin();

    expect(harness.registrations.cli?.name).toBe("waiting");
  });

  it("says that nothing waits when the list is empty", async () => {
    const harness = await loadPlugin();

    const result = await harness.behavior.runCli(["list"]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout.trim()).toBe("Nothing waits for you.");
  });

  it("prints [] with --json when the list is empty", async () => {
    const harness = await loadPlugin();

    const result = await harness.behavior.runCli(["list", "--json"]);

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual([]);
  });
});
