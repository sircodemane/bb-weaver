import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The rules for every Weaver plugin (ADR-0002 in bb-weaver-design): each plugin
// is a package in plugins/<name>/, and its plugin ID is weaver-<name>.

const pluginsDir = join(import.meta.dirname, "..", "plugins");
const folders = readdirSync(pluginsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

function readPackage(folder: string): { name: string; bb?: { server?: string } } {
  return JSON.parse(readFileSync(join(pluginsDir, folder, "package.json"), "utf8"));
}

/** The plugin ID that bb makes from a package name (bb 0.52.0, quickstart "Plugin id"). */
function pluginIdOf(packageName: string): string {
  const lastPart = packageName.split("/").pop() ?? "";
  return lastPart
    .replace(/^bb-plugin-/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

describe("the plugins of Weaver", () => {
  it("has at least one plugin", () => {
    expect(folders.length).toBeGreaterThan(0);
  });

  it.each(folders)("plugins/%s is a bb plugin with the ID weaver-<folder>", (folder) => {
    const pkg = readPackage(folder);

    expect(pkg.bb?.server).toBeTruthy();
    expect(pluginIdOf(pkg.name)).toBe(`weaver-${folder}`);
  });

  it.each(folders)("plugins/%s uses no name with the reserved prefix bb--", (folder) => {
    const pkg = readPackage(folder);

    expect(pkg.name.startsWith("bb--")).toBe(false);
    expect(pluginIdOf(pkg.name).startsWith("bb--")).toBe(false);
  });
});
