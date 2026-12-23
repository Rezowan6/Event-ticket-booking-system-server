import { createHash } from 'node:crypto';
import bcrypt from 'bcrypt';

const BCRYPT_ROUNDS = 12;
const PASSWORD_HASH_VERSION = 's256$';

function preHashPassword(plain: string): string {
  // bcrypt only processes the first 72 input bytes. SHA-256 keeps long and
  // non-ASCII passwords distinct while providing a fixed-size bcrypt input.
  return createHash('sha256').update(plain, 'utf8').digest('base64url');
}

export async function hashPassword(plain: string): Promise<string> {
  const hash = await bcrypt.hash(preHashPassword(plain), BCRYPT_ROUNDS);
  return `${PASSWORD_HASH_VERSION}${hash}`;
}

export async function comparePassword(plain: string, encodedHash: string): Promise<boolean> {
  if (encodedHash.startsWith(PASSWORD_HASH_VERSION)) {
    return bcrypt.compare(preHashPassword(plain), encodedHash.slice(PASSWORD_HASH_VERSION.length));
  }

  // Backward compatibility for existing hashes created before the versioned pre-hash.
  return bcrypt.compare(plain, encodedHash);
}

export function needsPasswordRehash(encodedHash: string): boolean {
  return !encodedHash.startsWith(PASSWORD_HASH_VERSION);
}
