import type { LinkData, NodeData } from "../types/network";

export function buildFullyConnectedByEndpoint(
  nodes: NodeData[],
  existingLinks: LinkData[],
  usePsk: boolean,
  generatePsk: () => string,
): LinkData[] {
  const rebuiltLinks: LinkData[] = [];

  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const nodeA = nodes[i];
      const nodeB = nodes[j];
      const hasEndpoint =
        Boolean(nodeA.endpoint?.trim()) || Boolean(nodeB.endpoint?.trim());

      if (!hasEndpoint) {
        continue;
      }

      const existingLink = existingLinks.find(
        (link) =>
          (link.a === nodeA.id && link.b === nodeB.id) ||
          (link.a === nodeB.id && link.b === nodeA.id),
      );

      rebuiltLinks.push({
        a: nodeA.id,
        b: nodeB.id,
        psk: usePsk ? existingLink?.psk || generatePsk() : null,
      });
    }
  }

  return rebuiltLinks;
}

export function buildMinimalConnectedByEndpoint(
  nodes: NodeData[],
  existingLinks: LinkData[],
  usePsk: boolean,
  generatePsk: () => string,
): LinkData[] {
  const endpoints = nodes.filter((node) =>
    Boolean(node.endpoint?.trim() && !node.isExternal),
  );
  const nonEndpoints = nodes.filter(
    (node) => !node.endpoint?.trim() || node.isExternal,
  );

  if (endpoints.length === 0) {
    return [];
  }

  const rebuiltLinks: LinkData[] = [];
  const degrees = new Map<string, number>();

  const addLink = (aId: string, bId: string): void => {
    const existingLink = existingLinks.find(
      (link) =>
        (link.a === aId && link.b === bId) ||
        (link.a === bId && link.b === aId),
    );

    rebuiltLinks.push({
      a: aId,
      b: bId,
      psk: usePsk ? existingLink?.psk || generatePsk() : null,
    });

    degrees.set(aId, (degrees.get(aId) || 0) + 1);
    degrees.set(bId, (degrees.get(bId) || 0) + 1);
  };

  for (const node of nodes) {
    degrees.set(node.id, 0);
  }

  for (let i = 1; i < endpoints.length; i += 1) {
    const parent = endpoints[Math.floor((i - 1) / 2)];
    const child = endpoints[i];
    addLink(parent.id, child.id);
  }

  for (const node of nonEndpoints) {
    let bestEndpoint = endpoints[0];
    let bestDegree = degrees.get(bestEndpoint.id) || 0;

    for (let i = 1; i < endpoints.length; i += 1) {
      const candidate = endpoints[i];
      const candidateDegree = degrees.get(candidate.id) || 0;
      if (candidateDegree < bestDegree) {
        bestEndpoint = candidate;
        bestDegree = candidateDegree;
      }
    }

    addLink(bestEndpoint.id, node.id);
  }

  return rebuiltLinks;
}

export function buildNoConnection(
  _: NodeData[],
  __: LinkData[],
  ___: boolean,
  ____: () => string,
): LinkData[] {
  return [];
}
