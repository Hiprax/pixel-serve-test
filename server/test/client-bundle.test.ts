import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";

const CLIENT_DIR = fileURLToPath(new URL("../../client", import.meta.url));

describe("production build of the demo client", () => {
  const files: string[] = [];
  const modules: string[] = [];
  let page = "";

  beforeAll(async () => {
    // The client's own Vite, which need not be the one this workspace would find.
    const vitePath = createRequire(`${CLIENT_DIR}/package.json`).resolve(
      "vite",
    );
    const { build } = (await import(
      pathToFileURL(vitePath).href
    )) as typeof import("vite");

    // Vitest sets `NODE_ENV` to "test". Vite keeps a value that is already set and
    // would then bundle the development files of React. Without one it chooses the
    // value itself, as in `npm run build`.
    vi.stubEnv("NODE_ENV", undefined);
    const result = await build({
      root: CLIENT_DIR,
      logLevel: "error",
      build: { write: false },
    }).finally(() => vi.unstubAllEnvs());

    const output = [result]
      .flat()
      .flatMap((bundle) => ("output" in bundle ? bundle.output : []));
    for (const file of output) {
      files.push(`/${file.fileName}`);
      if (file.type === "chunk") {
        modules.push(...file.moduleIds.map((id) => id.replaceAll("\\", "/")));
      } else if (file.fileName === "index.html") {
        page = String(file.source);
      }
    }
  });

  // `pixel-serve-client` is linked with `file:`, so its `import "react"` finds
  // the copy in its own `node_modules`. With a second React in the bundle the
  // first hook throws and the page stays empty, although the build succeeds.
  it("has one copy of React, shared with the linked package", () => {
    expect(modules).toContainEqual(
      expect.stringMatching(/\/pixel-serve-client\/dist\/index\.mjs$/),
    );
    const copiesOfReact = new Set(
      modules
        .filter((id) => id.includes("/node_modules/react/"))
        .map((id) => id.split("/node_modules/react/")[0]),
    );
    expect([...copiesOfReact]).toHaveLength(1);
  });

  it("has the production files of React, not the development ones", () => {
    const filesOfReact = modules.filter((id) =>
      /\/node_modules\/react(?:-dom)?\/cjs\//.test(id),
    );
    expect(filesOfReact).toContainEqual(
      expect.stringMatching(/\/react\/cjs\/react\.production\.js$/),
    );
    expect(filesOfReact.filter((id) => id.endsWith(".development.js"))).toEqual(
      [],
    );
  });

  // Vite leaves a link to a file that does not exist as it is, without a
  // warning, and every visit to the page then requests it in vain. Without any
  // icon link, browsers request `/favicon.ico`.
  it("requests no file that does not exist", () => {
    expect(page).toContain('<link rel="icon"');
    const links = [
      ...page.matchAll(/<(?:link|script)\b[^>]*?\b(?:href|src)="(\/[^"]*)"/g),
    ].map((match) => match[1]!);
    expect(links).toContainEqual(expect.stringMatching(/^\/assets\/.+\.js$/));
    // Files in `public` are copied when the build is written, which it is not here.
    const exists = (link: string): boolean =>
      files.includes(link) || existsSync(`${CLIENT_DIR}/public${link}`);
    expect(links.filter((link) => !exists(link))).toEqual([]);
  });
});
