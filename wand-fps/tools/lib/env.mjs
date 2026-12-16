// Shared paths/helpers for the harness tools.
import { execSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const TOOLS_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const PROJECT_DIR = path.dirname(TOOLS_DIR);           // this checkout's wand-fps/

/** wand-fps/ inside the MAIN checkout (shared by every git worktree). */
export function mainProjectDir() {
  try {
    const common = execSync('git rev-parse --path-format=absolute --git-common-dir', { cwd: PROJECT_DIR }).toString().trim();
    return path.join(path.dirname(common), 'wand-fps');
  } catch { return PROJECT_DIR; }
}
export const SHOTS_ROOT = process.env.WAND_SHOTS_ROOT || path.join(mainProjectDir(), 'shots');
export const REVIEW_ROOT = process.env.WAND_REVIEW_ROOT || path.join(mainProjectDir(), 'review');

export function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (k.startsWith('no-')) { out[k.slice(3)] = false; continue; }
      const n = argv[i + 1];
      if (n === undefined || n.startsWith('--')) out[k] = true; else { out[k] = n; i++; }
    } else out._.push(a);
  }
  return out;
}

export function list(v) { return v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : null; }
export function mkdirp(d) { fs.mkdirSync(d, { recursive: true }); return d; }
