// Create the personal-data encryption key (DATA_ENC_KEY) in server/.env if it is not there yet.
// The key is never printed. Back up server/.env (or at least this line) somewhere safe and offline:
// if the key is lost, the encrypted fields (ID numbers, bank accounts, addresses) cannot be recovered by anyone.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const envFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env');
const text = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
if (/^DATA_ENC_KEY=\S+/m.test(text)) {
  console.log('DATA_ENC_KEY already exists in server/.env — nothing changed.');
} else {
  const line = `\n# Personal-data encryption key (AES-256-GCM). BACK IT UP OFFLINE: without it encrypted fields are lost.\nDATA_ENC_KEY=${crypto.randomBytes(32).toString('base64')}\n`;
  fs.writeFileSync(envFile, text.replace(/\s*$/, '') + '\n' + line);
  console.log('DATA_ENC_KEY added to server/.env (not shown). Back up that file offline, then restart the server.');
}
