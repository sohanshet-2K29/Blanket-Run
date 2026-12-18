import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeed, buildCleanSeed } from './seed.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');
const file = path.join(dir, 'demo-db.json');

// Fresh local installations start with an empty platform (admin only).
// Set SEED_MODE=demo before starting the server if you explicitly want
// the pre-populated Bengaluru scenario for a presentation or testing.
function initialSeed() {
  return process.env.SEED_MODE === 'demo' ? buildSeed() : buildCleanSeed();
}

export function readDb() {
  fs.mkdirSync(dir, { recursive: true });

  // Do not overwrite an existing database: registrations and activity persist.
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(initialSeed(), null, 2));
  }

  const db = JSON.parse(fs.readFileSync(file, 'utf8'));
  db.users ||= [];
  db.donations ||= [];
  db.requirements ||= [];
  db.allocations ||= [];
  db.deliveries ||= [];
  db.notifications ||= [];
  return db;
}

export function writeDb(db) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(db, null, 2));
}

// `npm run reset` restores the populated demo scenario.
// `npm run reset:clean` resets to the fresh-platform experience.
export function resetDb({ clean = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(clean ? buildCleanSeed() : buildSeed(), null, 2));
}
