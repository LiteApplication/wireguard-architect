/**
 * Routing utilities for WireGuard network topology
 * Implements shortest path routing with graph traversal
 */

/**
 * Represents the network as an undirected graph
 */
class NetworkGraph {
  private adjacencyList: Map<string, Set<string>>;

  constructor(nodes: any[], links: any[]) {
    this.adjacencyList = new Map();

    // Initialize all nodes
    for (const node of nodes) {
      this.adjacencyList.set(node.id, new Set());
    }

    // Add edges
    for (const link of links) {
      this.adjacencyList.get(link.a)?.add(link.b);
      this.adjacencyList.get(link.b)?.add(link.a);
    }
  }

  /**
   * Get neighbors of a node
   */
  getNeighbors(nodeId: string): string[] {
    return Array.from(this.adjacencyList.get(nodeId) || new Set());
  }

  /**
   * Compute shortest distances from a source node to all other nodes using BFS
   */
  computeDistances(sourceId: string): Map<string, number> {
    const distances = new Map<string, number>();
    const queue: string[] = [sourceId];
    distances.set(sourceId, 0);

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const currentDist = distances.get(currentId)!;
      const neighbors = this.getNeighbors(currentId);

      for (const neighbor of neighbors) {
        if (!distances.has(neighbor)) {
          distances.set(neighbor, currentDist + 1);
          queue.push(neighbor);
        }
      }
    }

    return distances;
  }

  /**
   * Find the best next hop (neighbor) to reach a destination
   * Returns the neighbor that provides the shortest path
   * Returns null if destination is unreachable
   */
  findBestNextHop(
    startId: string,
    destinationId: string,
  ): { neighbor: string; distance: number } | null {
    const directNeighbors = this.getNeighbors(startId);
    if (directNeighbors.length === 0) return null;

    let bestNeighbor: string | null = null;
    let shortestDistance = Infinity;

    // For each direct neighbor, compute distances from that neighbor
    for (const neighbor of directNeighbors) {
      const distances = this.computeDistances(neighbor);
      const distanceToDestination = distances.get(destinationId) ?? Infinity;

      // Total distance is 1 (to neighbor) + distance from neighbor to destination
      const totalDistance = 1 + distanceToDestination;

      // Pick the neighbor with shortest distance (with deterministic tiebreaker)
      if (
        totalDistance < shortestDistance ||
        (totalDistance === shortestDistance &&
          (!bestNeighbor || neighbor < bestNeighbor))
      ) {
        shortestDistance = totalDistance;
        bestNeighbor = neighbor;
      }
    }

    // Return null if destination is unreachable (infinite distance)
    if (shortestDistance === Infinity || !bestNeighbor) return null;

    return { neighbor: bestNeighbor, distance: shortestDistance };
  }
}

export interface NetworkNode {
  id: string;
  address: string;
  subnets: string;
}

export interface NetworkLink {
  a: string;
  b: string;
}

/**
 * Finds the shortest path between two nodes using BFS
 * @param fromNodeId Source node ID
 * @param toNodeId Destination node ID
 * @param nodes All nodes in the network
 * @param links All links in the network
 * @returns Array of node IDs representing the shortest path, or empty array if no path exists
 */
export function findShortestPath(
  fromNodeId: string,
  toNodeId: string,
  nodes: any[],
  links: any[],
): string[] {
  if (fromNodeId === toNodeId) {
    return [fromNodeId];
  }

  const graph = new NetworkGraph(nodes, links);
  const queue: string[] = [fromNodeId];
  const visited = new Set<string>([fromNodeId]);
  const parent = new Map<string, string>();

  while (queue.length > 0) {
    const current = queue.shift()!;

    if (current === toNodeId) {
      const path: string[] = [];
      let node: string | undefined = toNodeId;
      while (node !== undefined) {
        path.unshift(node);
        node = parent.get(node);
      }
      return path;
    }

    const neighbors = graph.getNeighbors(current);
    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        parent.set(neighbor, current);
        queue.push(neighbor);
      }
    }
  }

  return [];
}

/**
 * Gets all reachable subnets from a starting node via the shortest path to a neighbor
 * Computes the actual best neighbor for each IP using graph traversal
 * Only includes IPs that are actually reachable from the source node
 * @param startNodeId Source node ID
 * @param viaNeighborId Direct neighbor to route through
 * @param nodes All nodes in the network
 * @param links All links in the network
 * @param getAutoIp Optional function to calculate auto IP for a node
 * @returns Array of reachable subnet strings in CIDR notation, none duplicated
 */
export function getReachableSubnets(
  startNodeId: string,
  viaNeighborId: string,
  nodes: any[],
  links: any[],
  getAutoIp?: (nodeId: string) => string,
): string[] {
  const graph = new NetworkGraph(nodes, links);
  const reachable = new Set<string>();

  // For each node in the network (except start), determine its best neighbor
  for (const node of nodes) {
    if (node.id === startNodeId) continue;

    // Find which neighbor provides the shortest path to this node
    const result = graph.findBestNextHop(startNodeId, node.id);

    // Only add if:
    // 1. Node is reachable (result is not null)
    // 2. Best route is via our specific peer
    if (result && result.neighbor === viaNeighborId) {
      // Add this node's address
      const nodeIp =
        node.address ||
        (getAutoIp ? getAutoIp(node.id) : `10.0.0.${nodes.indexOf(node) + 1}`);
      if (nodeIp) {
        reachable.add(nodeIp.includes("/") ? nodeIp : `${nodeIp}/32`);
      }

      // Add this node's subnets
      if (node.subnets) {
        const subnets = node.subnets
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean);
        subnets.forEach((s: string) => reachable.add(s));
      }
    }
  }

  return Array.from(reachable);
}

/**
 * Finds direct neighbors of a node
 * @param nodeId Node ID
 * @param links All links in the network
 * @returns Array of neighbor node IDs
 */
export function findDirectNeighbors(nodeId: string, links: any[]): string[] {
  const neighbors: string[] = [];
  for (const link of links) {
    if (link.a === nodeId) {
      neighbors.push(link.b);
    } else if (link.b === nodeId) {
      neighbors.push(link.a);
    }
  }
  return neighbors;
}

/**
 * Builds a routing table showing the next hop for reaching each subnet from a source node
 * Uses actual graph traversal to find the optimal next hop for each destination
 * Only includes subnets that are actually reachable from the source
 * @param startNodeId Source node ID
 * @param nodes All nodes in the network
 * @param links All links in the network
 * @param getAutoIp Optional function to calculate auto IP
 * @returns Map of subnet -> next hop node ID
 */
export function buildRoutingTable(
  startNodeId: string,
  nodes: any[],
  links: any[],
  getAutoIp?: (nodeId: string) => string,
): Map<string, string> {
  const graph = new NetworkGraph(nodes, links);
  const routingTable = new Map<string, string>();

  // For each node, determine its best next hop
  for (const node of nodes) {
    if (node.id === startNodeId) continue;

    const result = graph.findBestNextHop(startNodeId, node.id);

    // Skip if unreachable
    if (!result) continue;

    // Add this node's address and subnets
    const nodeIp =
      node.address ||
      (getAutoIp ? getAutoIp(node.id) : `10.0.0.${nodes.indexOf(node) + 1}`);
    if (nodeIp) {
      routingTable.set(
        nodeIp.includes("/") ? nodeIp : `${nodeIp}/32`,
        result.neighbor,
      );
    }

    if (node.subnets) {
      node.subnets
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean)
        .forEach((subnet: string) => routingTable.set(subnet, result.neighbor));
    }
  }

  return routingTable;
}
