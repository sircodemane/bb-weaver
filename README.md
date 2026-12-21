# bb-weaver

The code of **Weaver**, a set of [bb](https://getbb.app) plugins. Weaver targets bb 0.52.0.

The design of Weaver is in a separate repository, `bb-weaver-design`. This repository builds what the design states.

## The plugins

| Plugin ID | Folder | What it adds |
|---|---|---|
| `weaver-waiting` | [`plugins/waiting/`](plugins/waiting/) | The interaction list: one list of all interactions and notices of all threads. Command: `bb waiting`. |

## The layout

The repository is an npm workspace. Each plugin is its own package in `plugins/<name>/`, and its plugin ID is `weaver-<name>`. The tooling is set up once, at the root, and runs over every plugin:

```sh
npm install         # installs the dependencies of all plugins
npm test            # runs the tests of all plugins (Vitest)
npm run typecheck   # runs the typecheck of all plugins (TypeScript)
```

`tests/` holds the checks for the whole repository. For example, each plugin must have the ID `weaver-<folder>`.

## Add a plugin

A new plugin needs only a new folder. Do not change the root setup.

1. Make `plugins/<name>/`.
2. Add `plugins/<name>/package.json`:
   - `"name": "weaver-<name>"`. bb makes the plugin ID from the package name. Do not start a name with `bb--`, because bb reserves that prefix.
   - A `bb` block with `name`, `description`, `branding` and `server`, and `app` when the plugin has an app part (see `plugins/waiting/package.json`).
   - `"scripts": { "typecheck": "tsc -p ." }`.
   - In `devDependencies`: `@get-bb/plugin-sdk` at the version that bb 0.52.0 pins (`0.6.255`), with `@types/react`, `better-sqlite3`, `@types/better-sqlite3`, `cron-parser` and `hono`. The SDK types and its test harness need these. A plugin with an app part also needs `react`, `react-dom`, `@types/react-dom`, `@testing-library/react`, `@testing-library/dom` and `jsdom` for the tests of the app. bb gives React to the app at runtime, so these stay dev dependencies.
   - In `dependencies`: each package that the plugin imports at runtime and that bb does not give, for example `zod`.
3. Add `plugins/<name>/tsconfig.json`, which extends `../../tsconfig.base.json`. Include `*.tsx` when the plugin has an app part.
4. Put the tests next to the code, as `*.test.ts`, or `*.test.tsx` for the app part. The root test run finds them. A test of the app part starts with `// @vitest-environment jsdom`.
5. Run `npm install` at the root, then `npm test` and `npm run typecheck`.

## Install one plugin into bb

bb installs one plugin from this repository with `--subdirectory`:

```sh
# From a clone of this repository:
bb plugin install path:. --subdirectory plugins/waiting

# From GitHub:
bb plugin install git:https://github.com/sircodemane/bb-weaver.git@main --subdirectory plugins/waiting
```

Then check it:

```sh
bb plugin list           # weaver-waiting@0.1.0  running
bb waiting list          # the items of the interaction list
bb waiting list --json   # the same items, as a JSON array
bb waiting clear <id>    # remove a notice from the list
```

A path install runs the plugin from your clone. After a change, run `bb plugin reload weaver-waiting`, or run `bb plugin dev` in the plugin folder to reload at each save.
