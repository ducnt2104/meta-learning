import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');
const sourceDir = path.resolve(frontendRoot, '..', 'wasm-core', 'pkg');
const targetDir = path.resolve(frontendRoot, 'src', 'wasm-pkg');

const sourceEntry = path.join(sourceDir, 'wasm_core.js');
const targetEntry = path.join(targetDir, 'wasm_core.js');

function copyDirSync(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '.gitignore' || entry.name === 'README.md') continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

if (fs.existsSync(sourceEntry)) {
  fs.rmSync(targetDir, { recursive: true, force: true });
  copyDirSync(sourceDir, targetDir);
  console.log('[sync-wasm] Synced wasm-core/pkg -> src/wasm-pkg');
} else if (fs.existsSync(targetEntry)) {
  console.log('[sync-wasm] Using existing src/wasm-pkg');
} else {
  console.log('[sync-wasm] wasm-core/pkg not found yet — using TypeScript fallback engine');
}
