/**
 * Almost Alike: The Lantern Rooms
 * Six scenes, sixty differences.
 */
import { buildDossier } from './vendor/makefun-game.ts';
import { cpSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = import.meta.dirname ?? dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Copy game/
const gameSrc = join(__dirname, 'game');
const gameDest = join(outDir, 'game');
if (existsSync(gameSrc)) {
  cpSync(gameSrc, gameDest, { recursive: true });
}

// Copy screenshots/ if present
const shotsSrc = join(__dirname, 'screenshots');
const shotsDest = join(outDir, 'screenshots');
if (existsSync(shotsSrc)) {
  cpSync(shotsSrc, shotsDest, { recursive: true });
}

// Write dossier.json using buildDossier
const dossierBytes = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

writeFileSync(join(outDir, 'dossier.json'), dossierBytes);
