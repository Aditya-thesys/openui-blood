import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const read = (f) => JSON.parse(readFileSync(f, "utf8"));

/** Every .oui file below `dir`, with the library.json beside or above it. */
export function pages(dir, library) {
  if (existsSync(path.join(dir, "library.json"))) library = read(path.join(dir, "library.json"));
  if (library && !library.schema) library = { schema: library };
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) return pages(f, library);
    return e.name.endsWith(".oui") && library ? [{ name: path.relative(process.cwd(), f), library, source: readFileSync(f, "utf8") }] : [];
  });
}

export const samples = (openui) => pages(path.join(openui, "benchmarks/samples"), { root: "Stack", schema: read(path.join(openui, "benchmarks/schema.json")) });
