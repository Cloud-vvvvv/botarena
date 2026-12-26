// BotArena — the hand-in program (Node 22, standard library only).
//
// Two autonomous bots walk into a sealed-bid auction and neither can see
// the other's hand: 30 delivery orders, 24 capacity each, hidden integer
// bids, lowest valid bid wins. Then the same 30 orders run again with the
// seats swapped, so tie priority never gets the last word. Every duel is
// a pure function of its seed — open the replay, step to any order, and
// the log hash proves nobody touched the record.
//
// The arena itself is plain static files under game/: open game/index.html
// in desktop Chrome and it runs offline, no build step, no network. This
// program copies game/ and screenshots/ into the output directory and
// writes dossier.json there with the vendored make.fun library — that
// dossier is what the judge reads.
//
// Outside the grader, point MAKEFUN_OUTPUT_DIR at a scratch folder:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DossierError,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`dossier written to ${join(out, 'dossier.json')}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
