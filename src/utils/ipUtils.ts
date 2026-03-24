// ipUtils.ts
// IPv4 address helpers and CIDR compression utilities

/** Convert a dotted-decimal IP string to a 32-bit unsigned integer. */
export function ipToInt(ip: string): number {
  return ip.split(".").reduce((acc, octet) => ((acc << 8) | parseInt(octet, 10)) >>> 0, 0);
}

/** Convert a 32-bit unsigned integer to a dotted-decimal IP string. */
export function intToIp(n: number): string {
  return [24, 16, 8, 0].map((shift) => (n >>> shift) & 0xff).join(".");
}

/**
 * Compress a list of IPs/CIDRs by merging consecutive /32 addresses into the
 * largest valid CIDR block that exactly covers them.
 *
 * Rules:
 *  - Non-/32 entries (e.g. 192.168.1.0/24) are passed through unchanged.
 *  - A group of /32s is merged into /N only when EVERY address in that
 *    aligned block is present in the original list — no extra IPs are ever
 *    included.
 *  - Blocks are tried from largest (/16) down to /31 so we always pick the
 *    biggest valid aggregation first.
 */
export function compressIpList(ips: string[]): string[] {
  const exact: number[] = [];
  const others: string[] = [];

  for (const ip of ips) {
    const slash = ip.indexOf("/");
    const prefix = slash >= 0 ? ip.slice(slash + 1) : "32";
    const addr = slash >= 0 ? ip.slice(0, slash) : ip;

    if (prefix === "32") {
      exact.push(ipToInt(addr));
    } else {
      others.push(ip);
    }
  }

  if (exact.length === 0) return others;

  // Build a set for O(1) membership checks
  const ipSet = new Set(exact);
  const sorted = [...ipSet].sort((a, b) => a - b);
  const used = new Set<number>();
  const result: string[] = [...others];

  for (const ip of sorted) {
    if (used.has(ip)) continue;

    let bestBits = 32;
    let bestBase = ip;

    // Try block sizes from /16 (65 536 addrs) down to /31 (2 addrs).
    // We iterate smallest-bits first so we pick the largest block on the first
    // successful match and break immediately.
    for (let bits = 16; bits <= 31; bits++) {
      const blockSize = 1 << (32 - bits); // number of addresses in block
      const mask = (~(blockSize - 1)) >>> 0;
      const base = (ip & mask) >>> 0;

      // `ip` must be the first address of this block — otherwise the block
      // was (or will be) handled starting from a lower IP.
      if (base !== ip) continue;

      // Every address in the block must be present in the original list.
      let allPresent = true;
      for (let i = 0; i < blockSize; i++) {
        if (!ipSet.has(((base + i) >>> 0))) {
          allPresent = false;
          break;
        }
      }

      if (allPresent) {
        bestBits = bits;
        bestBase = base;
        break; // largest valid block found for this ip
      }
    }

    // Mark all addresses in the chosen block as consumed
    const blockSize = 1 << (32 - bestBits);
    for (let i = 0; i < blockSize; i++) {
      used.add(((bestBase + i) >>> 0));
    }

    result.push(`${intToIp(bestBase)}/${bestBits}`);
  }

  return result;
}
