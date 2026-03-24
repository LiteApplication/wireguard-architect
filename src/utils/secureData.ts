import nacl from "tweetnacl";
import type { EncryptedEnvelope, NetworkSnapshot } from "../types/network";

const ENCRYPT_ITERATIONS = 250000;

function encodeBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function decodeBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

function utf8ToBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function bytesToUtf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

async function deriveEncryptionKey(
  passphrase: string,
  salt: Uint8Array,
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    utf8ToBytes(passphrase) as unknown as BufferSource,
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as unknown as BufferSource,
      iterations: ENCRYPT_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    256,
  );

  return new Uint8Array(bits);
}

export async function encryptSnapshot(
  snapshot: NetworkSnapshot,
  passphrase: string,
): Promise<EncryptedEnvelope> {
  const salt = nacl.randomBytes(16);
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const key = await deriveEncryptionKey(passphrase, salt);

  const wrapped = {
    version: 1,
    exportedAt: new Date().toISOString(),
    data: snapshot,
  };

  const ciphertext = nacl.secretbox(
    utf8ToBytes(JSON.stringify(wrapped)),
    nonce,
    key,
  );

  return {
    format: "wg-architect-encrypted-export",
    version: 1,
    kdf: {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: ENCRYPT_ITERATIONS,
      salt: encodeBase64(salt),
    },
    cipher: {
      name: "XSalsa20-Poly1305",
      nonce: encodeBase64(nonce),
    },
    payload: encodeBase64(ciphertext),
  };
}

export async function decryptSnapshot(
  envelope: EncryptedEnvelope,
  passphrase: string,
): Promise<NetworkSnapshot> {
  if (envelope.format !== "wg-architect-encrypted-export") {
    throw new Error("Unsupported file format");
  }

  const salt = decodeBase64(envelope.kdf.salt);
  const nonce = decodeBase64(envelope.cipher.nonce);
  const ciphertext = decodeBase64(envelope.payload);
  const key = await deriveEncryptionKey(passphrase, salt);
  const plaintext = nacl.secretbox.open(ciphertext, nonce, key);

  if (!plaintext) {
    throw new Error("Incorrect password or corrupted file");
  }

  const parsed = JSON.parse(bytesToUtf8(plaintext));
  if (
    !parsed?.data?.nodes ||
    !parsed?.data?.links ||
    !parsed?.data?.globalSettings
  ) {
    throw new Error("Invalid snapshot payload");
  }

  return parsed.data as NetworkSnapshot;
}
