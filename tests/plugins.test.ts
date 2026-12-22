import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The rules for every Weaver plugin (ADR-0002 in bb-weaver-design): each plugin
// is a package in plugins/<name>/, and its plugin ID is weaver-<name>.

const pluginsDir = join(import.meta.dirname, "..", "plugins");
const folders = readdirSync(pluginsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

type PluginPackage = {
  name: string;
  keywords?: string[];
  bb?: { server?: string };
  bbMarketplace?: { category?: string };
};

function readPackage(folder: string): PluginPackage {
  return JSON.parse(readFileSync(join(pluginsDir, folder, "package.json"), "utf8"));
}

/** bb's fixed catalog categories (bb 0.52.0, PLUGIN_CATALOG_CATEGORIES). */
const bbCategories = [
  "agents-and-providers",
  "cloud-and-remote",
  "code-and-reviews",
  "command-line",
  "file-viewers-and-editors",
  "memory-and-context",
  "notifications",
  "plugin-development",
  "security",
  "tasks-and-workflows",
  "themes-and-appearance",
  "thread-content",
  "thread-management",
  "token-usage-and-limits",
  "utilities",
];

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

  // The marketplace entry copies these fields (design/marketplace.md, "The text of an entry").
  it.each(folders)("plugins/%s has a marketplace category that bb knows", (folder) => {
    const pkg = readPackage(folder);

    expect(bbCategories).toContain(pkg.bbMarketplace?.category);
  });

  // keywords holds only the tags: bb drops bb-plugin, bb and bb-plugins from the tags,
  // and Weaver plugins do not use npm, so they need none of them.
  it.each(folders)("plugins/%s has marketplace tags that bb accepts", (folder) => {
    const tags = readPackage(folder).keywords ?? [];

    expect(tags.length).toBeGreaterThan(0);
    expect(tags.length).toBeLessThanOrEqual(10);
    for (const tag of tags) {
      expect(tag).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(tag.length).toBeLessThanOrEqual(32);
      expect(["bb-plugin", "bb", "bb-plugins"]).not.toContain(tag);
    }
  });
});
