import { generateKeyPairSync } from 'node:crypto';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  publicKeyEncoding: { type: 'spki', format: 'der' },
});

process.stdout.write(`GROUP_SESSION_PRIVATE_KEY_B64=${privateKey.toString('base64')}\n`);
process.stdout.write(`GROUP_SESSION_PUBLIC_KEY_B64=${publicKey.toString('base64')}\n`);
