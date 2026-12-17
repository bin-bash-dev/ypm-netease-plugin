#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8"));
const out = path.resolve(process.argv[2] ?? path.join(repo, "dist", `companion-${pkg.version}`));
if (fs.existsSync(out)) throw new Error(`output already exists: ${out}`);
fs.mkdirSync(out, { recursive: true });

function copyTree(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error(`refusing symlink in variant source: ${entry.name}`);
    const from = path.join(src, entry.name); const to = path.join(dest, entry.name);
    if (entry.isDirectory()) { fs.mkdirSync(to, { recursive: true }); copyTree(from, to); }
    else if (entry.isFile()) fs.copyFileSync(from, to);
  }
}
for (const file of ["index.js", "companion-entry.js", "README.md", "LICENSE"]) fs.copyFileSync(path.join(repo, file), path.join(out, file));
for (const dir of ["src", "locales"]) copyTree(path.join(repo, dir), path.join(out, dir));
const base = JSON.parse(fs.readFileSync(path.join(repo, "plugin.json"), "utf8"));
const variant = { ...base, id: "binbash.netease.companion", name: "网易云音乐 Companion 预览", description: "网易云音乐源插件的 companion 开发变体：显式 IPC 权限，仅用于临时一起听过渡界面。", version: `${pkg.version}-companion.1`, main: "companion-entry.js", permissions: { ...base.permissions, ipc: ["ypm-netease-together"] } };
fs.writeFileSync(path.join(out, "plugin.json"), JSON.stringify(variant, null, 2) + "\n");
let files = 0; const count = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) count(path.join(d,e.name)); else files++; } }; count(out);
console.log(JSON.stringify({ output: out, id: variant.id, version: variant.version, main: variant.main, ipc: variant.permissions.ipc, files }));
