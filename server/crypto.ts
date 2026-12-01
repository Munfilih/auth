import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';

export class PortalRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'PortalRequestError';
  }
}

function getVersionControlApiKey(): string {
  return (process.env.VERSION_CONTROL_API_KEY || '').trim();
}

export function isSystemCode(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    (/^(?:\d{10}|\d{12})$/.test(value.trim()) || /^APT(?:-[A-Z0-9]{4}){5}$/.test(value.trim()))
  );
}

export function systemCodeId(systemCode: string): string {
  return createHash('sha256').update(`aptPOS-demo-system:${systemCode}`).digest('hex');
}

function registrationEncryptionKey(): Buffer {
  const apiKey = getVersionControlApiKey();
  if (!apiKey) {
    throw new PortalRequestError(
      503,
      'VERSION_CONTROL_API_KEY is required for registered-system activation.'
    );
  }
  return createHash('sha256')
    .update('aptpos-registration-credentials:v1:')
    .update(apiKey)
    .digest();
}

export function encryptRegistrationPayload(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', registrationEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return {
    version: 1,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: encrypted.toString('base64'),
  };
}

export function encryptRegistrationCredentials(username: string, password: string) {
  return encryptRegistrationPayload(JSON.stringify({ username, password }));
}

export function decryptRegistrationPayload(value: unknown): string {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('version' in value) ||
    value.version !== 1 ||
    !('iv' in value) ||
    typeof value.iv !== 'string' ||
    !('tag' in value) ||
    typeof value.tag !== 'string' ||
    !('data' in value) ||
    typeof value.data !== 'string'
  ) {
    throw new Error('Stored registration details are invalid.');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    registrationEncryptionKey(),
    Buffer.from(value.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(value.data, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export function getBusinessLicenseNumber(businessData: unknown): string | undefined {
  if (
    typeof businessData !== 'object' ||
    businessData === null ||
    !('licenseKeyCiphertext' in businessData)
  ) {
    return undefined;
  }
  const ciphertext = businessData.licenseKeyCiphertext;
  return typeof ciphertext === 'object' && ciphertext !== null
    ? decryptRegistrationPayload(ciphertext)
    : undefined;
}

export function decryptRegistrationCredentials(value: unknown): {
  username: string;
  password: string;
} {
  const credentials: unknown = JSON.parse(decryptRegistrationPayload(value));
  if (
    typeof credentials !== 'object' ||
    credentials === null ||
    !('username' in credentials) ||
    typeof credentials.username !== 'string' ||
    !('password' in credentials) ||
    typeof credentials.password !== 'string'
  ) {
    throw new Error('Stored registration credentials are invalid.');
  }
  return { username: credentials.username, password: credentials.password };
}

export function demoKeyHash(key: string): string {
  return createHash('sha256').update(key.trim()).digest('hex');
}

export function registrationKeyHash(key: string): string {
  return createHash('sha256')
    .update(`aptPOS-registration-key:v1:${key.trim()}`)
    .digest('hex');
}

export function isRegistrationKeyValid(storedHash: unknown, key: string): boolean {
  if (typeof storedHash !== 'string' || !/^[a-f0-9]{64}$/.test(storedHash)) return false;
  const expected = Buffer.from(storedHash, 'hex');
  const provided = Buffer.from(registrationKeyHash(key), 'hex');
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

export function businessLicenseKeyHash(key: string): string {
  const apiKey = getVersionControlApiKey();
  if (!apiKey) {
    throw new PortalRequestError(
      503,
      'VERSION_CONTROL_API_KEY is required for business registration.'
    );
  }
  return createHmac('sha256', apiKey)
    .update('aptPOS-business-license:v1:')
    .update(key.trim())
    .digest('hex');
}

export function isBusinessLicenseKeyValid(storedHash: unknown, key: string): boolean {
  if (typeof storedHash !== 'string' || !/^[a-f0-9]{64}$/.test(storedHash)) return false;
  const expected = Buffer.from(storedHash, 'hex');
  const provided = Buffer.from(businessLicenseKeyHash(key), 'hex');
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

export function isRegistrationKeyInput(key: string): boolean {
  return /^\d{16}$/.test(key) || (key.length >= 24 && key.length <= 128);
}

export function createNumericLicenseKey(): string {
  let key = '';
  while (key.length < 16) {
    for (const byte of randomBytes(32)) {
      if (key.length === 0) {
        if (byte >= 252) continue;
        key += String((byte % 9) + 1);
      } else {
        if (byte >= 250) continue;
        key += String(byte % 10);
      }
      if (key.length === 16) return key;
    }
  }
  return key;
}

export async function createUniqueBusinessLicenseKey(
  db: Firestore
): Promise<{ key: string; hash: string }> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const key = createNumericLicenseKey();
    const hash = businessLicenseKeyHash(key);
    const duplicate = await db
      .collection('registeredBusinesses')
      .where('licenseKeyHash', '==', hash)
      .limit(1)
      .get();
    if (duplicate.empty) return { key, hash };
  }
  throw new Error('Could not generate a unique business license key. Please retry.');
}

export function createDemoKey(): string {
  const value = (
    (BigInt(`0x${randomBytes(8).toString('hex')}`) % 900000000000n) +
    100000000000n
  ).toString();
  return value;
}
