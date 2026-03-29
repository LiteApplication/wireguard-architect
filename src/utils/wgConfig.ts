/**
 * WireGuard configuration file generator.
 *
 * This module is intentionally free of Vue reactivity – it works with plain
 * data values so that it can be called both from computed properties and from
 * one-off utility functions (e.g. for QR-code generation).
 */

import type { NodeData, LinkData, GlobalSettings } from '../types/network'
import { getReachableSubnets } from './routing'
import { compressIpList } from './ipUtils'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Derive the automatic tunnel IP for a node based on its position in the
 * nodes array and the global VPN subnet.
 */
export function getAutoIp(nodeId: string, nodes: NodeData[], subnet: string): string {
  const index = nodes.findIndex((n) => n.id === nodeId)
  if (index < 0) return '10.0.0.1'
  const prefix = subnet.split('/')[0].split('.').slice(0, 3).join('.')
  return `${prefix}.${index + 1}`
}

/**
 * Returns the reachable subnets from `startNodeId` when routing via
 * `viaNeighborId`, using `getAutoIp` based on the given node list / subnet.
 */
function reachableSubnets(
  startNodeId: string,
  viaNeighborId: string,
  nodes: NodeData[],
  links: LinkData[],
  subnet: string,
): string[] {
  return getReachableSubnets(
    startNodeId,
    viaNeighborId,
    nodes,
    links,
    (id) => getAutoIp(id, nodes, subnet),
  )
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface GenerateConfigOptions {
  /** The node to generate the configuration for. */
  node: NodeData
  /** All nodes in the network. */
  nodes: NodeData[]
  /** All peering links in the network. */
  links: LinkData[]
  /** Global VPN settings. */
  settings: GlobalSettings
  /**
   * When `true` (default), `# Peer: <name>` comment lines are included
   * before each [Peer] block.  Set to `false` to strip them (e.g. for QR
   * codes, which benefit from smaller payloads).
   */
  includeComments?: boolean
}

/**
 * Generates a complete WireGuard `.conf` file for the given node.
 *
 * @returns The configuration as a plain string ready to be written to a file
 *          or displayed in a `<pre>` block.
 */
export function generateWgConfig(options: GenerateConfigOptions): string {
  const { node, nodes, links, settings, includeComments = true } = options

  const myIp = node.address || getAutoIp(node.id, nodes, settings.subnet)
  const myKeepalive = node.keepalive == -1 ? settings.keepalive : node.keepalive

  let config = '[Interface]\n'
  config += `PrivateKey = ${node.isExternal ? 'XXX' : node.privateKey}\n`
  config += `Address = ${myIp}${myIp.includes('/') ? '' : '/32'}\n`
  if (settings.dns) {
    config += `DNS = ${settings.dns}\n`
  }
  if (node.endpoint) {
    config += `ListenPort = ${node.listenPort}\n\n`
  }
  config += "\n"

  const myLinks = links.filter((link) => link.a === node.id || link.b === node.id)
  for (const link of myLinks) {
    const peerId = link.a === node.id ? link.b : link.a
    const peerNode = nodes.find((n) => n.id === peerId)
    if (!peerNode) continue;
    const peerKeepalive = Math.min(peerNode.keepalive == -1 ? settings.keepalive : peerNode.keepalive, myKeepalive)

    if (!peerNode) continue

    const allowed = compressIpList(
      reachableSubnets(node.id, peerId, nodes, links, settings.subnet),
    )

    if (includeComments) {
      config += `# Peer: ${peerNode.name}\n`
    }
    config += '[Peer]\n'
    config += `PublicKey = ${peerNode.publicKey}\n`
    if (link.psk) {
      config += `PresharedKey = ${link.psk}\n`
    }
    config += `AllowedIPs = ${allowed.join(', ')}\n`
    if (peerNode.endpoint) {
      config += `Endpoint = ${peerNode.endpoint}\n`
    }
    if (peerKeepalive) {
      config += `PersistentKeepalive = ${peerKeepalive}\n`
    }
    config += '\n'
  }

  return config
}
