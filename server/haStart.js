// How the Home Assistant app starts Marco (homeassistant/app/marco/Dockerfile). The Supervisor makes /data for root and
// writes the app's options there for root only, so this runs as root for a moment: it reads the options, gives /data to
// the image's `node` user, becomes that user, and only then loads the server.
import fs from 'node:fs';
import path from 'node:path';

const DATA = process.env.DATA_DIR || '/data';
const OPTIONS = path.join(DATA, 'options.json');
/** The image's `node` user. */
const UID = 1000;
const GID = 1000;

/** The app's options as the variables Marco reads (docs/CONFIGURATION.md): what is set there already wins. */
function readOptions(env = process.env) {
  let o = {};
  try {
    o = JSON.parse(fs.readFileSync(OPTIONS, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('[ha-app] options not read:', err.message);
  }
  for (const [key, v] of Object.entries(o)) {
    const name = key.toUpperCase();
    const text = Array.isArray(v) ? v.join(',') : String(v ?? '');
    if (/^[a-z_]+$/.test(key) && text && env[name] === undefined) env[name] = text;
  }
}

function own(p) {
  const st = fs.lstatSync(p);
  if (st.uid !== UID || st.gid !== GID) fs.lchownSync(p, UID, GID);
  if (st.isDirectory()) for (const f of fs.readdirSync(p)) own(path.join(p, f));
}

readOptions();
// The Supervisor sets TZ to Home Assistant's time zone. Marco has a setting for it, and a TZ would keep that setting from
// changing how calendars are read, so it is only the first value of a fresh install (index.js).
if (process.env.TZ) process.env.MARCO_HA_TZ = process.env.TZ;
delete process.env.TZ;
if (process.getuid?.() === 0) {
  for (const f of fs.readdirSync(DATA)) if (f !== 'options.json') own(path.join(DATA, f));
  fs.chownSync(DATA, UID, GID);
  process.initgroups('node', GID);
  process.setgid(GID);
  process.setuid(UID);
}
await import('./index.js');
