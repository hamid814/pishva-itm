// Local setup only. Append once without displaying the key or overwriting existing secrets.
import { randomBytes } from 'node:crypto';
import { readFileSync, appendFileSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { parseEnv } from 'node:util';

const file = 'config/config.env';
const lock = file + '.vault.lock';
const fd = openSync(lock,'wx',0o600);
try {
  const values = parseEnv(readFileSync(file,'utf8'));
  if ((process.env.NODE_ENV || values.NODE_ENV) !== 'development' || values.NODE_ENV === 'production')
    throw Error('Local development only');
  if (Object.hasOwn(values,'MOADIAN_MASTER_KEY') || process.env.MOADIAN_MASTER_KEY !== undefined) {
    console.log('MOADIAN_MASTER_KEY already configured. No changes made.');
  } else {
    appendFileSync(file,'\nMOADIAN_MASTER_KEY=' + randomBytes(32).toString('hex') + '\n');
    console.log('Master key added to config/config.env. Back it up securely and restart the server.');
  }
} finally {
  closeSync(fd);
  unlinkSync(lock);
}
