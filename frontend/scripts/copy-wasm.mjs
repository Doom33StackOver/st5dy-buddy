import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const srcDir = path.join(frontendDir, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const destDir = path.join(frontendDir, "public", "wasm");

if (!existsSync(srcDir)) {
  console.error(`MediaPipe WASM source directory not found: ${srcDir}`);
  process.exit(1);
}

mkdirSync(destDir, { recursive: true });

// Remove previous copied WASM files while preserving .gitkeep.
for (const entry of readdirSync(destDir)) {
  if (entry === ".gitkeep") continue;
  rmSync(path.join(destDir, entry), { recursive: true, force: true });
}

cpSync(srcDir, destDir, { recursive: true });
console.log(`Copied MediaPipe WASM assets from ${srcDir} to ${destDir}`);
