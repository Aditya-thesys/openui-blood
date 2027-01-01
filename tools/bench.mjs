// Time this parser and lang-core in turns on the same pages, streamed 16 characters at a time with a
// result after every chunk.   node tools/bench.mjs <cli> <openui checkout> [rounds]
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createParser, createStreamingParser } from "@openuidev/lang-core";
import { read, samples } from "./pages.mjs";

const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];

// lang-core's turn, in a process of its own: warmed up, then median nanoseconds like the Blood side.
if (process.argv[2] === "--lang-core") {
  const [library, source] = [read(process.argv[3]), readFileSync(process.argv[4], "utf8")];
  const parser = createParser(library.schema, library.root), stream = createStreamingParser(library.schema, library.root);
  const streamed = () => { stream.set(""); for (let i = 0; i < source.length; i += 16) stream.push(source.slice(i, i + 16)); stream.getResult(true); };
  const time = (run) => {
    for (let i = 0, t = performance.now(); i < 3 || performance.now() - t < 700; i++) run();
    const samples = [];
    for (const start = performance.now(); !samples.length || performance.now() - start < 200; ) { const t = performance.now(); run(); samples.push(performance.now() - t); }
    return median(samples) * 1e6;
  };
  console.log(JSON.stringify([time(() => parser.parse(source)), 0, time(streamed), 0]));
  process.exit();
}

const [cli, openui, rounds = "5"] = process.argv.slice(2);
const list = samples(openui).map((p) => ({ ...p, name: path.basename(p.name, ".oui") })), { library } = list[0];
// Longer pages: the dashboard repeated under new names.
const dashboard = list.find((p) => p.name === "dashboard").source.trim().split("\n"), names = new Set(dashboard.map((l) => /^\w+/.exec(l)[0]));
for (const n of [4, 16]) {
  const copies = Array.from({ length: n }, (_, i) => dashboard.map((l) => l.replace(/"(?:\\.|[^"\\])*"|\b\w+\b/g, (t) => (names.has(t) ? `${t}_${i}` : t))).join("\n"));
  list.push({ name: `dashboard x${n}`, library, source: [`root = Stack([${copies.map((_, i) => `root_${i}`).join(", ")}])`, ...copies].join("\n") });
}
const dir = mkdtempSync(path.join(tmpdir(), "openui-bench-")), libraryFile = path.join(dir, "library.json");
writeFileSync(libraryFile, JSON.stringify(library));

const turns = [[cli], [process.execPath, fileURLToPath(import.meta.url), "--lang-core"]];
const speedup = { whole: [], streamed: [] };
for (const { name, source } of list) {
  const file = path.join(dir, "page.oui"), times = [[[], []], [[], []]];
  writeFileSync(file, source);
  let allocations = 0;
  for (let r = 0; r < Number(rounds); r++) turns.forEach(([command, ...args], who) => {
    const [whole, a, streamed, b] = JSON.parse(execFileSync(command, [...args, libraryFile, file, "200"]));
    times[who][0].push(whole / 1000);
    times[who][1].push(streamed / 1000);
    allocations += a + b;
  });
  const row = ["whole", "streamed"].map((mode, i) => {
    // The best round: other programs on the machine can only add time.
    const ours = Math.min(...times[0][i]), theirs = Math.min(...times[1][i]);
    if (!name.includes(" x")) speedup[mode].push(theirs / ours);
    return `${mode}: ${ours.toFixed(1)} vs ${theirs.toFixed(1)} us, ${(theirs / ours).toFixed(1)}x`;
  });
  console.log(name.padEnd(20), String(source.length).padStart(6), "bytes  ", row.join("   "), "  allocations", allocations);
}
for (const [mode, x] of Object.entries(speedup)) console.log(`${mode}, geometric mean of the ${x.length} pages: ${Math.exp(x.reduce((a, b) => a + Math.log(b), 0) / x.length).toFixed(1)}x`);
