// nftables.ts
// Utility for generating nftables configuration snippets for wg_architect

/**
 * Generate a focused nftables config that only allows traffic explicitly
 * declared in the WireGuard graph:
 *
 *  - The global VPN subnet is allowed in both directions (saddr + daddr) in
 *    the forward chain — it covers every peer within the tunnel.
 *  - Each "outlier" subnet (a node address or routed LAN subnet that falls
 *    outside the VPN subnet) gets its own saddr + daddr pair, so traffic
 *    to/from those networks is also forwarded.
 *  - If the node declares accessible subnets (natSubnets), a postrouting
 *    chain masquerades VPN traffic destined for those LANs.
 */
export function generateNftablesConfig({
  listenPort,
  vpnSubnet,
  outlierSubnets = [],
  natSubnets = [],
}: {
  listenPort: string | number;
  vpnSubnet?: string;
  /** Subnets/IPs from the graph that are outside the VPN subnet (e.g. routed LANs). */
  outlierSubnets?: string[];
  /** Node's own declared accessible subnets — these get NAT masquerade rules. */
  natSubnets?: string[];
}): string {
  const forwardRules: string[] = [];

  /** Build a forward rule, omitting the ip qualifier for 0.0.0.0/0. */
  const iif = (subnet: string) =>
    subnet === "0.0.0.0/0"
      ? `    iifname "wg0" accept`
      : `    iifname "wg0" ip saddr ${subnet} accept`;

  const oif = (subnet: string) =>
    subnet === "0.0.0.0/0"
      ? `    oifname "wg0" accept`
      : `    oifname "wg0" ip daddr ${subnet} accept`;

  // Allow all traffic to/from the VPN subnet (covers every peer in the tunnel)
  if (vpnSubnet) {
    forwardRules.push(iif(vpnSubnet));
    forwardRules.push(oif(vpnSubnet));
  }

  // Allow traffic to/from each outlier subnet individually
  for (const subnet of outlierSubnets) {
    forwardRules.push(iif(subnet));
    forwardRules.push(oif(subnet));
  }

  // Build postrouting / NAT chain for declared accessible subnets
  const postroutingLines: string[] = [];
  if (natSubnets.length > 0) {
    postroutingLines.push("  chain postrouting {");
    postroutingLines.push("    type nat hook postrouting priority srcnat;");
    for (const subnet of natSubnets) {
      if (subnet === "0.0.0.0/0") {
        // Internet gateway: masquerade all wg0 traffic going out
        postroutingLines.push(`    iifname "wg0" masquerade`);
      } else {
        postroutingLines.push(
          `    iifname "wg0" ip daddr ${subnet} masquerade`,
        );
      }
    }
    postroutingLines.push("  }");
  }

  return [
    "table inet wg_architect {",
    "  chain input {",
    "    type filter hook input priority 0;",
    `    udp dport ${listenPort} accept`,
    "  }",
    "  chain forward {",
    "    type filter hook forward priority 0;",
    ...forwardRules,
    "  }",
    ...postroutingLines,
    "}",
  ].join("\n");
}
