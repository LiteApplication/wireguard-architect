export interface NodeData {
  id: string;
  x: number;
  y: number;
  name: string;
  address: string;
  endpoint: string;
  subnets: string;
  listenPort: number;
  keepalive: string;
  privateKey: string;
  publicKey: string;
  isExternal?: boolean;
}

export interface LinkData {
  a: string;
  b: string;
  psk: string | null;
}

export interface GlobalSettings {
  subnet: string;
  dns: string;
  keepalive: number;
  usePsk: boolean;
  resolveDnsLookup: boolean;
  commandEnableIpForwarding: boolean;
  commandAppendNftRules: boolean;
  commandRunWgQuick: boolean;
}

export interface NetworkSnapshot {
  nodes: NodeData[];
  links: LinkData[];
  globalSettings: GlobalSettings;
}

export interface EncryptedEnvelope {
  format: "wg-architect-encrypted-export";
  version: number;
  kdf: {
    name: "PBKDF2";
    hash: "SHA-256";
    iterations: number;
    salt: string;
  };
  cipher: {
    name: "XSalsa20-Poly1305";
    nonce: string;
  };
  payload: string;
}

export interface SavedSchema {
  id: string;
  name: string;
  encrypted: boolean;
  savedAt: string;
  payload: string;
}
