import { randomBytes, scryptSync } from 'node:crypto';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
if (password.length < 15 || password.length > 512) throw new Error('Saisis un mot de passe de 15 à 512 caractères.');
const salt = randomBytes(16);
console.log(salt.toString('hex') + ':' + scryptSync(password, salt, 64).toString('hex'));
