import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const source = join(root, "school-app");
const target = join(root, "dist", "mobile-web");

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });

let indexHtml = await import("node:fs/promises").then(({ readFile }) =>
  readFile(join(source, "index.html"), "utf8")
);
const apiBase = (process.env.MOBILE_API_BASE || "").replace(/\/$/, "");
if (apiBase) {
  indexHtml = indexHtml.replace(
    "</head>",
    `    <meta name="classroom-api-base" content="${apiBase}" />\n  </head>`
  );
}
await import("node:fs/promises").then(({ writeFile }) =>
  writeFile(join(target, "index.html"), indexHtml)
);
await cp(join(source, "manifest.webmanifest"), join(target, "manifest.webmanifest"));
await cp(join(source, "sw.js"), join(target, "sw.js"));
await cp(join(source, "assets"), join(target, "assets"), { recursive: true });

console.log(`Mobile web assets copied to ${target}`);
