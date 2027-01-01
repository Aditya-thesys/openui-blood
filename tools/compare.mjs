// Compare whole results with lang-core: programs as written, after every chunk of a random split,
// fenced, and damaged.   node tools/compare.mjs <cli> <openui checkout> [mutations] [seed] [more dirs...]
import { spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createParser, createStreamingParser } from "@openuidev/lang-core";
import { pages, samples } from "./pages.mjs";

const [cli, openui, mutations = "20", seedText = "1", ...more] = process.argv.slice(2);
console.warn = () => {};
let seed = Number(seedText) >>> 0;
const random = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const below = (n) => Math.floor(random() * n);

const JUNK = ['"', "'", "(", ")", "[", "]", "{", "}", ",", "\n", "= ", "?", ":", "$x", "@Each(", "@Sum(", "//", "#", "```", "\\", "null", "true", "-", "1e", "é", "😀", "\t", "root = ", "&&", "||", "==", ".", " ", "Query(", "Mutation(", "@Set($a, ", "\r\n", "\u00a0", "\ud800", "Action([", "0", ".5", "0x1"];
const damage = (s) => {
  for (let k = 1 + below(3); k > 0; k--) {
    const i = below(s.length + 1), r = random();
    if (r < 0.3) s = s.slice(0, i);
    else if (r < 0.5) s = s.slice(0, i) + s.slice(i + 1 + below(6));
    else if (r < 0.85) s = s.slice(0, i) + JUNK[below(JUNK.length)] + s.slice(i);
    else s = s.slice(0, i) + s.slice(below(s.length + 1)).slice(0, 200) + s.slice(i);
  }
  return s;
};
const fence = (s) => { const r = random(); return r < 0.3 ? "```openui\n" + s + "\n```" : r < 0.4 ? "Here's the page:\n\n```\n" + s + "\n```\nIt's \"done\"." : s; };
const split = (s) => { const out = []; for (let i = 0; i < s.length; ) { const n = 1 + Math.floor(random() * (random() < 0.3 ? 4 : Math.max(8, s.length / 12))); out.push(s.slice(i, i + n)); i += n; } return out; };
const depth = (s) => { let d = 0, max = 0; for (const c of s) if (c === "(") max = Math.max(max, ++d); else if (c === ")") d = Math.max(0, d - 1); return max; };

// UTF-8 that keeps half surrogate pairs, which a split can leave at the end of a chunk.
const encode = (s) => (s.isWellFormed() ? Buffer.from(s) : Buffer.concat([...s].map((c) => { const u = c.charCodeAt(0); return c.length === 1 && u >= 0xd800 && u < 0xe000 ? Buffer.from([0xed, 0x80 | ((u >> 6) & 63), 0x80 | (u & 63)]) : Buffer.from(c); })));
const word = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const request = (r) => { const texts = r.chunks ?? [r.source]; return Buffer.concat([word(r.chunks ? 1 : 0), word(texts.length), ...[JSON.stringify(r.library), ...texts].map(encode).flatMap((b) => [word(b.length), b])]); };

// The documented difference this can meet: who owns an error in a `$state` default.
const owners = (want, got) => { const a = want?.meta?.errors, b = got?.meta?.errors; return a?.length && a.length === b?.length ? { ...want, meta: { ...want.meta, errors: a.map((e, i) => (b[i].statementId?.startsWith("$") ? { ...e, statementId: b[i].statementId } : e)) } } : want; };

const json = (x) => JSON.parse(JSON.stringify(x));
const expected = ({ library: { schema, root }, source, chunks }) => {
  if (!chunks) return [json(createParser(schema, root).parse(source))];
  const s = createStreamingParser(schema, root);
  return [...chunks.map((c) => json(s.push(c))), json(s.getResult(true))];
};

const count = { programs: 0, results: 0, identical: 0, errorOwner: 0, different: 0 };
let batch = [];
const input = path.join(mkdtempSync(path.join(tmpdir(), "openui-compare-")), "requests"); // a pipe can stall in Node on macOS
const flush = () => {
  writeFileSync(input, Buffer.concat(batch.map(request)));
  const stdin = openSync(input), run = spawnSync(cli, { stdio: [stdin, "pipe", "inherit"], maxBuffer: 3e8, timeout: 120000 }), lines = run.stdout.toString().split("\n");
  closeSync(stdin);
  batch.forEach((r, i) => {
    const want = expected(r), got = run.status === 0 ? JSON.parse(lines[i]) : [];
    want.forEach((w, k) => {
      count.results++;
      if (isDeepStrictEqual(w, got[k])) count.identical++;
      else if (got[k] && isDeepStrictEqual(owners(w, got[k]), got[k])) count.errorOwner++;
      else if (++count.different <= 5) console.log(r.name, run.signal ?? run.error?.code ?? "", `result ${k}`, JSON.stringify(r.source).slice(0, 300), "\n lang-core", JSON.stringify(w).slice(0, 500), "\n blood    ", JSON.stringify(got[k])?.slice(0, 500));
    });
  });
  batch = [];
};
const add = (p, source, streamed) => { batch.push({ ...p, source, chunks: streamed && source ? split(source) : undefined }); if (batch.length === 24) flush(); };
for (const p of [...pages(path.join(openui, "spec/fixtures/1.0")), ...samples(openui), ...more.flatMap((d) => pages(d))]) {
  if (depth(p.source) > 100) continue;
  count.programs++;
  add(p, p.source, false);
  add(p, p.source, true);
  for (let m = 0; m < Number(mutations); m++) {
    const source = damage(fence(p.source));
    if (depth(source) <= 14) add(p, source, m % 2 === 1);
  }
}
if (batch.length) flush();
console.log(JSON.stringify(count));
process.exitCode = count.different ? 1 : 0;
