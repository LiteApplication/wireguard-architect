<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import nacl from 'tweetnacl'
import { getReachableSubnets, findShortestPath } from './utils/routing'
import { compressIpList } from './utils/ipUtils'
import { buildFullyConnectedByEndpoint, buildMinimalConnectedByEndpoint, buildNoConnection } from './utils/topology'
import { decryptSnapshot, encryptSnapshot } from './utils/secureData'
import { appendBackupSnapshot } from './utils/backupStorage'
import { deleteSchemaById, loadSavedSchemas, upsertSchema } from './utils/schemaStorage'
import { generateNftablesConfig } from './utils/nftables'
import type { EncryptedEnvelope, GlobalSettings, LinkData, NetworkSnapshot, NodeData, SavedSchema } from './types/network'
import HeaderBar from './components/HeaderBar.vue'
import GlobalSettingsPanel from './components/GlobalSettingsPanel.vue'
import NodeConfigPanel from './components/NodeConfigPanel.vue'
import SchemaManagerModal from './components/SchemaManagerModal.vue'
import PasswordPromptModal from './components/PasswordPromptModal.vue'
import ToastNotification from './components/ToastNotification.vue'

const STORAGE_KEY = 'wg_architect_data'

const canvasRef = ref<HTMLCanvasElement | null>(null)
const containerRef = ref<HTMLDivElement | null>(null)
const importFileRef = ref<HTMLInputElement | null>(null)

const nodes = ref<NodeData[]>([])
const links = ref<LinkData[]>([])
const dnsCache = reactive<Record<string, string>>({})
const globalSettings = reactive<GlobalSettings>({
  subnet: '10.0.0.0/24',
  dns: '1.1.1.1',
  keepalive: 25,
  usePsk: false,
  resolveDnsLookup: true,
  commandEnableIpForwarding: false,
  commandAppendNftRules: false,
  commandRunWgQuick: true,
})

const selectedNodeId = ref<string | null>(null)
const showGlobalPanel = ref(false)
const showSchemaLibrary = ref(false)
const savedSchemas = ref<SavedSchema[]>([])
const toast = reactive({ visible: false, message: '' })

const mousePos = reactive({ x: 0, y: 0 })
const pan = reactive({ x: 0, y: 0 })
const isPanning = ref(false)
const draggingNodeId = ref<string | null>(null)
const linkingNodeId = ref<string | null>(null)
const isShiftDown = ref(false)

const passwordDialog = reactive({
  open: false,
  title: '',
  description: '',
  confirmLabel: 'Confirm',
  requireConfirmation: false,
  minLength: 0,
})

let passwordResolver: ((value: string | null) => void) | null = null
let toastTimer: ReturnType<typeof setTimeout> | undefined

const selectedNode = computed<NodeData | null>(() => nodes.value.find((node) => node.id === selectedNodeId.value) || null)

const selectedNodeConfig = computed(() => {
  if (!selectedNode.value) {
    return ''
  }

  const myNode = selectedNode.value
  const myIp = myNode.address || getAutoIp(myNode.id)
  const myKeepalive = myNode.keepalive || globalSettings.keepalive

  let config = '[Interface]\n'
  config += `PrivateKey = ${myNode.isExternal ? 'XXX' : myNode.privateKey}\n`
  config += `Address = ${myIp}${myIp.includes('/') ? '' : '/32'}\n`
  if (globalSettings.dns) {
    config += `DNS = ${globalSettings.dns}\n`
  }
  config += `ListenPort = ${myNode.listenPort}\n\n`

  const myLinks = links.value.filter((link) => link.a === myNode.id || link.b === myNode.id)
  for (const link of myLinks) {
    const peerId = link.a === myNode.id ? link.b : link.a
    const peerNode = nodes.value.find((node) => node.id === peerId)
    if (!peerNode) {
      continue
    }

    const allowed = compressIpList(getReachableSubnetsForNode(myNode.id, peerId))
    config += `# Peer: ${peerNode.name}\n`
    config += '[Peer]\n'
    config += `PublicKey = ${peerNode.publicKey}\n`
    if (link.psk) {
      config += `PresharedKey = ${link.psk}\n`
    }
    config += `AllowedIPs = ${allowed.join(', ')}\n`
    if (peerNode.endpoint) {
      config += `Endpoint = ${peerNode.endpoint}\n`
    }
    config += `PersistentKeepalive = ${myKeepalive}\n\n`
  }

  return config
})

const resolvedDns = computed(() => {
  if (!globalSettings.resolveDnsLookup || !selectedNode.value?.endpoint) {
    return ''
  }

  const { host } = parseEndpoint(selectedNode.value.endpoint)
  if (!host) {
    return ''
  }
  return dnsCache[host] || ''
})

/**
 * Collect all subnets that should appear in the nftables config for `node`:
 * returns the global VPN subnet and any "outlier" subnets (addresses / routed
 * LANs from the graph that fall outside the VPN prefix).
 */
function computeNftSubnets(node: (typeof nodes.value)[number]): {
  vpnSubnet: string
  outlierSubnets: string[]
  natSubnets: string[]
} {
  const vpnSubnet = globalSettings.subnet || '10.0.0.0/24'

  // Gather every subnet/address that this node can reach in the graph
  let allSubnets: string[] = []
  if (node.address) {
    allSubnets.push(node.address.includes('/') ? node.address : node.address + '/32')
  }
  if (node.subnets) {
    allSubnets = allSubnets.concat(node.subnets.split(',').map(s => s.trim()).filter(Boolean))
  }
  for (const peer of nodes.value) {
    if (peer.id !== node.id) {
      allSubnets = allSubnets.concat(getReachableSubnetsForNode(node.id, peer.id))
    }
  }
  allSubnets = Array.from(new Set(allSubnets))

  // Split: subnets inside the VPN range are already covered by vpnSubnet,
  // anything outside is an outlier that needs its own explicit rule.
  const [vpnBase, vpnBits] = vpnSubnet.split('/')
  const vpnPrefix = vpnBase.split('.').slice(0, Math.ceil(Number(vpnBits) / 8)).join('.')

  const outlierSubnets = allSubnets.filter(s => !s.startsWith(vpnPrefix))

  // natSubnets: the node's own declared accessible subnets (LAN subnets behind
  // this node) — these need NAT masquerade so LAN hosts can reply to VPN peers.
  const natSubnets = node.subnets
    ? node.subnets.split(',').map(s => s.trim()).filter(Boolean)
    : []

  return { vpnSubnet, outlierSubnets, natSubnets }
}

const nftablesConfigText = computed(() => {
  const listenPort = selectedNode.value?.listenPort || '<WG_LISTEN_PORT>'
  if (!selectedNode.value) {
    return generateNftablesConfig({ listenPort, vpnSubnet: globalSettings.subnet })
  }
  const { vpnSubnet, outlierSubnets, natSubnets } = computeNftSubnets(selectedNode.value)
  return generateNftablesConfig({ listenPort, vpnSubnet, outlierSubnets, natSubnets })
})

const sysctlConfigText = computed(() => {
  return ['# Added by wg_architect', 'net.ipv4.ip_forward = 1'].join('\n')
})

/**
 * A node needs IP forwarding (sysctl + nftables) if:
 * - It has a public endpoint (peers initiate connections to it), OR
 * - It acts as a relay: some other node's shortest path to a third node
 *   passes through it (i.e. it appears as an intermediate hop).
 */
const nodeNeedsForwarding = computed(() => {
  const node = selectedNode.value
  if (!node) return false

  // Explicit server: has a public endpoint
  if (node.endpoint?.trim()) return true

  // Relay detection: check if this node appears as an intermediate hop
  // on the shortest path between any two other nodes.
  const otherNodes = nodes.value.filter(n => n.id !== node.id)
  for (let i = 0; i < otherNodes.length; i++) {
    for (let j = i + 1; j < otherNodes.length; j++) {
      const path = findShortestPath(otherNodes[i].id, otherNodes[j].id, nodes.value, links.value)
      if (path.includes(node.id)) return true
    }
  }

  return false
})

function randomId() {
  return Math.random().toString(36).slice(2, 11)
}

function encodeBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
}

function generateKeyPair() {
  const privateKeyRaw = nacl.randomBytes(32)
  const publicKeyRaw = nacl.box.keyPair.fromSecretKey(privateKeyRaw).publicKey
  return {
    privateKey: encodeBase64(privateKeyRaw),
    publicKey: encodeBase64(publicKeyRaw),
  }
}

function generatePsk() {
  return encodeBase64(nacl.randomBytes(32))
}

function currentSnapshot(): NetworkSnapshot {
  return {
    nodes: nodes.value,
    links: links.value,
    globalSettings: {
      subnet: globalSettings.subnet,
      dns: globalSettings.dns,
      keepalive: globalSettings.keepalive,
      usePsk: globalSettings.usePsk,
      resolveDnsLookup: globalSettings.resolveDnsLookup,
      commandEnableIpForwarding: globalSettings.commandEnableIpForwarding,
      commandAppendNftRules: globalSettings.commandAppendNftRules,
      commandRunWgQuick: globalSettings.commandRunWgQuick,
    },
  }
}

function applySnapshot(snapshot: NetworkSnapshot): void {
  nodes.value = Array.isArray(snapshot.nodes) ? snapshot.nodes : []
  links.value = Array.isArray(snapshot.links) ? snapshot.links : []
  Object.assign(globalSettings, snapshot.globalSettings || {})
  selectedNodeId.value = null
  showGlobalPanel.value = false
  draw()
}

function openPasswordDialog(options: {
  title: string
  description?: string
  confirmLabel?: string
  requireConfirmation?: boolean
  minLength?: number
}): Promise<string | null> {
  passwordDialog.title = options.title
  passwordDialog.description = options.description || ''
  passwordDialog.confirmLabel = options.confirmLabel || 'Confirm'
  passwordDialog.requireConfirmation = Boolean(options.requireConfirmation)
  passwordDialog.minLength = options.minLength || 0
  passwordDialog.open = true

  return new Promise((resolve) => {
    passwordResolver = resolve
  })
}

function onPasswordDialogClose(): void {
  passwordDialog.open = false
  if (passwordResolver) {
    passwordResolver(null)
    passwordResolver = null
  }
}

function onPasswordDialogSubmit(password: string): void {
  passwordDialog.open = false
  if (passwordResolver) {
    passwordResolver(password)
    passwordResolver = null
  }
}

function resizeCanvas() {
  const canvas = canvasRef.value
  const container = containerRef.value
  if (!canvas || !container) {
    return
  }

  canvas.width = container.clientWidth
  canvas.height = container.clientHeight
  draw()
}

function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    return
  }

  try {
    const parsed = JSON.parse(raw)
    nodes.value = Array.isArray(parsed.nodes) ? parsed.nodes : []
    links.value = Array.isArray(parsed.links) ? parsed.links : []
    if (parsed.globalSettings) {
      Object.assign(globalSettings, parsed.globalSettings)
    }
  } catch (error) {
    console.error('Failed to load data', error)
  }
}

function saveData() {
  const snapshot = currentSnapshot()
  localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
  appendBackupSnapshot(snapshot)
}

async function exportEncryptedData(): Promise<void> {
  const passphrase = await openPasswordDialog({
    title: 'Export Encrypted File',
    description: 'Choose a strong password for this export.',
    confirmLabel: 'Export',
    requireConfirmation: true,
    minLength: 12,
  })

  if (!passphrase) {
    return
  }

  try {
    const exportEnvelope = await encryptSnapshot(currentSnapshot(), passphrase)

    const blob = new Blob([JSON.stringify(exportEnvelope, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    anchor.href = url
    anchor.download = `wg_architect_export_${stamp}.wgae`
    anchor.click()
    URL.revokeObjectURL(url)
    showToast('Encrypted export downloaded')
  } catch (error) {
    console.error('Export failed', error)
    showToast('Failed to export encrypted file')
  }
}

function triggerImportData(): void {
  importFileRef.value?.click()
}

async function importFromFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) {
    return
  }

  try {
    const text = await file.text()
    const parsed = JSON.parse(text)

    if (parsed?.format === 'wg-architect-encrypted-export') {
      const password = await openPasswordDialog({
        title: 'Import Encrypted File',
        description: 'Enter the password used during export.',
        confirmLabel: 'Import',
      })
      if (!password) {
        return
      }

      const snapshot = await decryptSnapshot(parsed as EncryptedEnvelope, password)
      applySnapshot(snapshot)
      showToast('Encrypted import successful')
      return
    }

    if (parsed?.nodes && parsed?.links && parsed?.globalSettings) {
      applySnapshot(parsed as NetworkSnapshot)
      showToast('Import successful')
      return
    }

    showToast('Unsupported import file')
  } catch (error) {
    console.error('Import failed', error)
    showToast('Import failed')
  }
}

async function saveNamedSchema(payload: { name: string; encrypt: boolean }): Promise<void> {
  try {
    let serializedPayload = ''

    if (payload.encrypt) {
      const password = await openPasswordDialog({
        title: 'Encrypt Saved Schema',
        description: 'Set a password for this schema.',
        confirmLabel: 'Save',
        requireConfirmation: true,
        minLength: 12,
      })

      if (!password) {
        return
      }

      const encrypted = await encryptSnapshot(currentSnapshot(), password)
      serializedPayload = JSON.stringify(encrypted)
    } else {
      serializedPayload = JSON.stringify(currentSnapshot())
    }

    savedSchemas.value = upsertSchema({
      id: randomId(),
      name: payload.name,
      encrypted: payload.encrypt,
      savedAt: new Date().toISOString(),
      payload: serializedPayload,
    })
    showToast('Schema saved')
  } catch (error) {
    console.error('Schema save failed', error)
    showToast('Failed to save schema')
  }
}

async function loadNamedSchema(schema: SavedSchema): Promise<void> {
  try {
    if (schema.encrypted) {
      const password = await openPasswordDialog({
        title: `Unlock Schema: ${schema.name}`,
        description: 'Enter the schema password.',
        confirmLabel: 'Load',
      })
      if (!password) {
        return
      }

      const envelope = JSON.parse(schema.payload) as EncryptedEnvelope
      const snapshot = await decryptSnapshot(envelope, password)
      applySnapshot(snapshot)
    } else {
      const snapshot = JSON.parse(schema.payload) as NetworkSnapshot
      applySnapshot(snapshot)
    }

    showSchemaLibrary.value = false
    showToast(`Loaded schema: ${schema.name}`)
  } catch (error) {
    console.error('Schema load failed', error)
    showToast('Failed to load schema')
  }
}

function deleteNamedSchema(schema: SavedSchema): void {
  savedSchemas.value = deleteSchemaById(schema.id)
  showToast(`Deleted schema: ${schema.name}`)
}

function addNode() {
  const canvas = canvasRef.value
  const width = canvas?.width || 900
  const height = canvas?.height || 650

  nodes.value.push({
    id: randomId(),
    x: width / 2 + (Math.random() - 0.5) * 200,
    y: height / 2 + (Math.random() - 0.5) * 200,
    name: `Node ${nodes.value.length + 1}`,
    address: '',
    endpoint: '',
    subnets: '',
    listenPort: 51820,
    keepalive: '',
    ...generateKeyPair(),
  })

  draw()
}

function addPresetNode(
  x: number,
  y: number,
  name: string,
  endpoint = '',
  subnets = '',
  listenPort = 51820,
): NodeData {
  return {
    id: randomId(),
    x,
    y,
    name,
    address: '',
    endpoint,
    subnets,
    listenPort,
    keepalive: '',
    ...generateKeyPair(),
  }
}

function applyPreset(preset: 'client-server' | 'internet-hub' | 'multi-subnet'): void {
  if (preset === 'client-server') {
    const server = addPresetNode(450, 220, 'Server', 'vpn.example.com:51820', '192.168.1.0/24', 51820)
    const client = addPresetNode(450, 430, 'Client 1')
    nodes.value = [server, client]
    links.value = [{ a: server.id, b: client.id, psk: globalSettings.usePsk ? generatePsk() : null }]
    showToast('Preset loaded: Client-Server')
  }

  if (preset === 'internet-hub') {
    const server = addPresetNode(450, 220, 'Internet Server', 'vpn.example.com:51820', '0.0.0.0/0', 51820)
    const c1 = addPresetNode(260, 430, 'Client 1')
    const c2 = addPresetNode(450, 470, 'Client 2')
    const c3 = addPresetNode(640, 430, 'Client 3')
    nodes.value = [server, c1, c2, c3]
    links.value = [
      { a: server.id, b: c1.id, psk: globalSettings.usePsk ? generatePsk() : null },
      { a: server.id, b: c2.id, psk: globalSettings.usePsk ? generatePsk() : null },
      { a: server.id, b: c3.id, psk: globalSettings.usePsk ? generatePsk() : null },
    ]
    showToast('Preset loaded: 3 Clients + Internet Server')
  }

  if (preset === 'multi-subnet') {
    const s1 = addPresetNode(300, 300, 'Server A', 'a.example.com:51820', '192.168.10.0/24', 51820)
    const s2 = addPresetNode(600, 300, 'Server B', 'b.example.com:51820', '192.168.20.0/24', 51820)
    const s3 = addPresetNode(450, 470, 'Server C', 'c.example.com:51820', '192.168.30.0/24', 51820)
    nodes.value = [s1, s2, s3]
    links.value = [
      { a: s1.id, b: s2.id, psk: globalSettings.usePsk ? generatePsk() : null },
      { a: s2.id, b: s3.id, psk: globalSettings.usePsk ? generatePsk() : null },
      { a: s3.id, b: s1.id, psk: globalSettings.usePsk ? generatePsk() : null },
    ]
    showToast('Preset loaded: Multi-Subnet Servers')
  }

  selectedNodeId.value = null
  showGlobalPanel.value = false
  draw()
}

function fullyConnectNodes(): void {
  if (nodes.value.length < 2) {
    showToast('Need at least two nodes')
    return
  }

  links.value = buildFullyConnectedByEndpoint(nodes.value, links.value, globalSettings.usePsk, generatePsk)
  draw()
  showToast('Links rebuilt from endpoint rule')
}

function minimalConnectNodes(): void {
  if (nodes.value.length < 2) {
    showToast('Need at least two nodes')
    return
  }

  links.value = buildMinimalConnectedByEndpoint(nodes.value, links.value, globalSettings.usePsk, generatePsk)
  if (links.value.length === 0) {
    links.value = []
    draw()
    showToast('No public endpoints: no links created')
    return
  }
  draw()
  showToast('Minimal connectivity graph generated')
}

function clearAllLinks(): void {
  links.value = buildNoConnection(nodes.value, links.value, globalSettings.usePsk, generatePsk) // returns []
  draw()
  showToast('All links cleared')
}

function getAutoIp(nodeId: string): string {
  const index = nodes.value.findIndex((node) => node.id === nodeId)
  if (index < 0) {
    return '10.0.0.1'
  }

  const subnetPrefix = globalSettings.subnet.split('/')[0].split('.').slice(0, 3).join('.')
  return `${subnetPrefix}.${index + 1}`
}

async function resolveHostname(hostname: string): Promise<void> {
  if (!globalSettings.resolveDnsLookup) {
    return
  }

  if (!hostname || /^[0-9.]+$/.test(hostname) || dnsCache[hostname]) {
    return
  }

  dnsCache[hostname] = 'Resolving...'
  try {
    const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${hostname}&type=A`, {
      headers: { Accept: 'application/dns-json' },
    })
    const data = await response.json()
    dnsCache[hostname] = data.Answer?.[0]?.data || 'Not found'
  } catch (_error) {
    dnsCache[hostname] = 'Resolution error'
  }
}

function parseEndpoint(endpoint: string): { host: string; port: number | null } {
  const trimmed = endpoint.trim()
  const parts = trimmed.split(':')
  if (parts.length !== 2) {
    return { host: '', port: null }
  }

  const host = parts[0].trim()
  const portText = parts[1].trim()
  const parsedPort = Number.parseInt(portText, 10)
  if (Number.isNaN(parsedPort)) {
    return { host, port: null }
  }

  return { host, port: parsedPort }
}

function selectNode(nodeId: string): void {
  selectedNodeId.value = nodeId
  showGlobalPanel.value = false
  draw()
}

function closeNodePanel() {
  selectedNodeId.value = null
  draw()
}

function toggleGlobalSettings() {
  showGlobalPanel.value = !showGlobalPanel.value
  selectedNodeId.value = null
  draw()
}

function updateGlobalSetting(field: keyof GlobalSettings, value: string | number | boolean): void {
  // @ts-expect-error dynamic key assignment over known keys.
  globalSettings[field] = field === 'keepalive' ? Number(value || 0) : value

  if (field === 'usePsk') {
    for (const link of links.value) {
      if (value && !link.psk) {
        link.psk = generatePsk()
      }
      if (!value) {
        link.psk = null
      }
    }
  }

  draw()
}

function updateSelectedNodeField(field: keyof NodeData, value: string | number | boolean): void {
  const node = selectedNode.value
  if (!node) {
    return
  }

  if (field === 'listenPort') {
    let port = typeof value === 'string' ? Number.parseInt(value, 10) : Number(value)
    if (Number.isNaN(port)) {
      port = 1
    }
    node.listenPort = Math.min(65535, Math.max(1, port))
    draw()
    return
  }

  // @ts-expect-error dynamic key assignment over known keys.
  node[field] = typeof value === 'string' ? value.trim() : value

  if (field === 'endpoint' && typeof value === 'string') {
    const { host, port } = parseEndpoint(value)
    if (!host) {
      draw()
      return
    }

    if (globalSettings.resolveDnsLookup) {
      resolveHostname(host)
    }
    if (port !== null && port >= 1 && port <= 65535) {
      node.listenPort = port
    }
  }

  draw()
}

function getReachableSubnetsForNode(startNodeId: string, viaNeighborId: string): string[] {
  return getReachableSubnets(startNodeId, viaNeighborId, nodes.value, links.value, getAutoIp)
}

function showToast(message: string): void {
  toast.message = message
  toast.visible = true

  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.visible = false
  }, 3000)
}

async function copyRaw(text: string, successMessage: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    showToast(successMessage)
  } catch (_error) {
    showToast('Clipboard access failed')
  }
}

function copyConfig() {
  if (!selectedNodeConfig.value) {
    return
  }
  copyRaw(selectedNodeConfig.value, 'Config copied!')
}

function copyLinuxCommand() {
  if (!selectedNodeConfig.value) {
    return
  }

  const node = selectedNode.value
  if (!node) {
    return
  }

  const commandParts: string[] = []

  if (!node.isExternal) {
    const escaped = selectedNodeConfig.value.replace(/'/g, "'\\''")
    commandParts.push('umask 077')
    commandParts.push(`printf '${escaped}' | sudo tee /etc/wireguard/wg0.conf > /dev/null`)
  }

  if (nodeNeedsForwarding.value && globalSettings.commandEnableIpForwarding) {
    commandParts.push("printf '%s\\n' '# Added by wg_architect' 'net.ipv4.ip_forward = 1' | sudo tee /etc/sysctl.d/99-wg-architect-ip-forward.conf > /dev/null")
    commandParts.push('sudo sysctl -p /etc/sysctl.d/99-wg-architect-ip-forward.conf')
  }

  if (nodeNeedsForwarding.value && globalSettings.commandAppendNftRules) {
    const { vpnSubnet, outlierSubnets, natSubnets } = computeNftSubnets(node)
    const listenPort = node.listenPort
    const nftBlock = generateNftablesConfig({ listenPort, vpnSubnet, outlierSubnets, natSubnets })
      .replace(/'/g, "'\\\\''")
      .replace(/\n/g, '\\n')
    commandParts.push(`printf '\\n${nftBlock}\\n' | sudo tee -a /etc/nftables.conf > /dev/null`)
  }

  if (globalSettings.commandRunWgQuick) {
    commandParts.push('sudo wg-quick up wg0')
  }

  if (commandParts.length === 0) {
    showToast('Nothing to copy for this external node configuration')
    return
  }

  const command = commandParts.join(' && ')
  copyRaw(command, 'Linux command copied!')
}

function downloadConfig() {
  if (!selectedNode.value) {
    return
  }

  const blob = new Blob([selectedNodeConfig.value], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${selectedNode.value.name.replace(/\s+/g, '_')}.conf`
  anchor.click()
  URL.revokeObjectURL(url)
  showToast('Downloading file...')
}

function regenerateNodeKeys() {
  if (!selectedNode.value) {
    return
  }
  Object.assign(selectedNode.value, generateKeyPair())
  showToast(`Keys regenerated for ${selectedNode.value.name}`)
}

function resetAllData(): void {
  if (!window.confirm('This will erase all nodes and links. Continue?')) {
    return
  }

  localStorage.removeItem(STORAGE_KEY)
  nodes.value = []
  links.value = []
  selectedNodeId.value = null
  showGlobalPanel.value = false
  addNode()
  showToast('Canvas reset')
}

function draw(): void {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.translate(pan.x, pan.y)

  for (const link of links.value) {
    const nodeA = nodes.value.find((node) => node.id === link.a)
    const nodeB = nodes.value.find((node) => node.id === link.b)
    if (!nodeA || !nodeB) {
      continue
    }

    const isDead = !nodeA.endpoint && !nodeB.endpoint
    ctx.beginPath()
    ctx.moveTo(nodeA.x, nodeA.y)
    ctx.lineTo(nodeB.x, nodeB.y)
    ctx.strokeStyle = isDead ? '#ef4444' : '#94a3b8'
    ctx.lineWidth = isDead ? 3 : 2
    if (isDead) {
      ctx.setLineDash([8, 4])
    }
    ctx.stroke()
    ctx.setLineDash([])
  }

  if (linkingNodeId.value && isShiftDown.value) {
    const from = nodes.value.find((node) => node.id === linkingNodeId.value)
    if (from) {
      ctx.beginPath()
      ctx.moveTo(from.x, from.y)
      ctx.lineTo(mousePos.x, mousePos.y)
      ctx.strokeStyle = '#3b82f6'
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }

  for (const node of nodes.value) {
    const isSelected = node.id === selectedNodeId.value
    const hasEndpoint = Boolean(node.endpoint?.trim())
    const isExternal = Boolean(node.isExternal)

    ctx.shadowBlur = isSelected ? 20 : 8
    ctx.shadowColor = isSelected ? 'rgba(37, 99, 235, 0.4)' : 'rgba(0, 0, 0, 0.1)'
    ctx.beginPath()
    ctx.arc(node.x, node.y, 24, 0, Math.PI * 2)
    
    // Fill color
    ctx.fillStyle = isSelected ? '#2563eb' : isExternal ? '#f3f4f6' : hasEndpoint ? '#dcfce7' : '#fff7ed'
    ctx.fill()
    
    // Border color and style
    ctx.strokeStyle = isSelected ? '#1d4ed8' : isExternal ? '#6b7280' : hasEndpoint ? '#16a34a' : '#f97316'
    ctx.lineWidth = 2
    if (isExternal && !isSelected) {
      ctx.setLineDash([4, 4])
    }
    ctx.stroke()
    ctx.setLineDash([])
    ctx.shadowBlur = 0

    // Status badge: grey for external, green for endpoint, orange for offline/internal.
    ctx.beginPath()
    ctx.arc(node.x + 16, node.y - 16, 5, 0, Math.PI * 2)
    ctx.fillStyle = isExternal ? '#6b7280' : hasEndpoint ? '#16a34a' : '#f97316'
    ctx.fill()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.fillStyle = isSelected ? '#1e293b' : '#475569'
    ctx.font = 'bold 11px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(node.name, node.x, node.y + 40)

    ctx.fillStyle = '#94a3b8'
    ctx.font = '9px monospace'
    ctx.fillText(node.address || getAutoIp(node.id), node.x, node.y + 52)
  }
  
  ctx.restore()
}

function canvasPointFromEvent(event: MouseEvent): { x: number; y: number } {
  const canvas = canvasRef.value as HTMLCanvasElement
  const rect = canvas.getBoundingClientRect()
  return {
    x: event.clientX - rect.left - pan.x,
    y: event.clientY - rect.top - pan.y,
  }
}

function nodeAtPosition(x: number, y: number) {
  return nodes.value.find((node) => Math.hypot(node.x - x, node.y - y) < 30) || null
}

function distanceToLineSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSq = dx * dx + dy * dy
  
  if (lengthSq === 0) return Math.hypot(px - x1, py - y1)
  
  let t = ((px - x1) * dx + (py - y1) * dy) / lengthSq
  t = Math.max(0, Math.min(1, t))
  
  const closestX = x1 + t * dx
  const closestY = y1 + t * dy
  
  return Math.hypot(px - closestX, py - closestY)
}

function linkAtPosition(x: number, y: number) {
  for (const link of links.value) {
    const nodeA = nodes.value.find((n) => n.id === link.a)
    const nodeB = nodes.value.find((n) => n.id === link.b)
    if (!nodeA || !nodeB) continue
    
    if (distanceToLineSegment(x, y, nodeA.x, nodeA.y, nodeB.x, nodeB.y) < 10) {
      return link
    }
  }
  return null
}

function onCanvasMouseDown(event: MouseEvent): void {
  const { x, y } = canvasPointFromEvent(event)
  mousePos.x = x
  mousePos.y = y
  const node = nodeAtPosition(x, y)

  if (!node) {
    const link = linkAtPosition(x, y)
    if (event.button === 2) return; 
    
    
    if (link && globalSettings.usePsk) {
      // Prompt for setting/changing the link's PSK
      const newPsk = window.prompt('Set preshared key (leave empty to remove):', link.psk || '')
      if (newPsk !== null) {
        link.psk = newPsk.trim() || null
      }
    } else {
      isPanning.value = true
    }

    selectedNodeId.value = null
    draw()
    return
  }

  if (event.shiftKey) {
    linkingNodeId.value = node.id
  } else {
    draggingNodeId.value = node.id
    selectNode(node.id)
  }

  draw()
}

function onWindowMouseMove(event: MouseEvent): void {
  if (!canvasRef.value) {
    return
  }

  if (isPanning.value) {
    pan.x += event.movementX
    pan.y += event.movementY
    
    const { x, y } = canvasPointFromEvent(event)
    mousePos.x = x
    mousePos.y = y
    
    draw()
    return
  }

  const { x, y } = canvasPointFromEvent(event)
  mousePos.x = x
  mousePos.y = y

  if (draggingNodeId.value) {
    const draggingNode = nodes.value.find((node) => node.id === draggingNodeId.value)
    if (draggingNode) {
      draggingNode.x = x
      draggingNode.y = y
      draw()
    }
    return
  }

  if (linkingNodeId.value) {
    draw()
  }
}

function onWindowMouseUp(): void {
  isPanning.value = false

  if (linkingNodeId.value) {
    const target = nodeAtPosition(mousePos.x, mousePos.y)
    if (target && target.id !== linkingNodeId.value) {
      const exists = links.value.some(
        (link) =>
          (link.a === linkingNodeId.value && link.b === target.id) ||
          (link.b === linkingNodeId.value && link.a === target.id),
      )

      if (!exists) {
        links.value.push({
          a: linkingNodeId.value,
          b: target.id,
          psk: globalSettings.usePsk ? generatePsk() : null,
        })
        showToast('Peering Established')
      }
    }
  }

  draggingNodeId.value = null
  linkingNodeId.value = null
  draw()
}

function onCanvasContextMenu(event: MouseEvent) {
  event.preventDefault()
  const point = canvasPointFromEvent(event)
  
  // Check if a node was right-clicked
  const node = nodeAtPosition(point.x, point.y)
  if (node) {
    nodes.value = nodes.value.filter((item) => item.id !== node.id)
    links.value = links.value.filter((link) => link.a !== node.id && link.b !== node.id)
    if (selectedNodeId.value === node.id) {
      selectedNodeId.value = null
    }
    saveData()
    draw()
    return
  }
  
  // Check if a link was right-clicked
  const link = linkAtPosition(point.x, point.y)
  if (link) {    
    // Remove this link
    links.value = links.value.filter((l) => l !== link)
    saveData()
    draw()
    showToast('Link deleted')
    return
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Shift') {
    isShiftDown.value = true
  }
}

function onKeyUp(event: KeyboardEvent): void {
  if (event.key === 'Shift') {
    isShiftDown.value = false
    draw()
  }
}

function onWheel(event: WheelEvent): void {
  pan.x -= event.deltaX
  pan.y -= event.deltaY
  
  const { x, y } = canvasPointFromEvent(event as MouseEvent)
  mousePos.x = x
  mousePos.y = y
  
  draw()
}

watch(
  [
    nodes,
    links,
    () => globalSettings.subnet,
    () => globalSettings.dns,
    () => globalSettings.keepalive,
    () => globalSettings.usePsk,
    () => globalSettings.resolveDnsLookup,
    () => globalSettings.commandEnableIpForwarding,
    () => globalSettings.commandAppendNftRules,
    () => globalSettings.commandRunWgQuick,
  ],
  saveData,
  { deep: true },
)

watch(
  () => selectedNode.value?.endpoint,
  (endpoint) => {
    if (!endpoint || !globalSettings.resolveDnsLookup) {
      return
    }

    const { host } = parseEndpoint(endpoint)
    if (!host) {
      return
    }

    resolveHostname(host)
  },
)

watch(
  () => globalSettings.resolveDnsLookup,
  (enabled) => {
    if (!enabled) {
      return
    }

    const endpoint = selectedNode.value?.endpoint
    if (!endpoint) {
      return
    }

    const { host } = parseEndpoint(endpoint)
    if (host) {
      resolveHostname(host)
    }
  },
)

watch([nodes, links, selectedNodeId], () => {
  nextTick(draw)
}, { deep: true })

onMounted(() => {
  loadData()
  savedSchemas.value = loadSavedSchemas()

  if (nodes.value.length === 0) {
    addNode()
  }

  resizeCanvas()
  window.addEventListener('resize', resizeCanvas)
  window.addEventListener('mousemove', onWindowMouseMove)
  window.addEventListener('mouseup', onWindowMouseUp)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
})

onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  window.removeEventListener('resize', resizeCanvas)
  window.removeEventListener('mousemove', onWindowMouseMove)
  window.removeEventListener('mouseup', onWindowMouseUp)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
})
</script>

<template>
  <div class="flex min-h-screen max-h-screen flex-col overflow-hidden bg-slate-50 text-slate-900">
    <HeaderBar
      @add-node="addNode"
      @apply-preset="applyPreset"
      @export-data="exportEncryptedData"
      @fully-connect="fullyConnectNodes"
      @import-data="triggerImportData"
      @minimal-connect="minimalConnectNodes"
      @clear-links="clearAllLinks"
      @open-schema-library="showSchemaLibrary = true"
      @toggle-global="toggleGlobalSettings"
      @reset-data="resetAllData"
    />

    <input
      ref="importFileRef"
      type="file"
      accept=".json,.wgae,application/json"
      class="hidden"
      @change="importFromFile"
    />

    <main class="relative flex flex-1 overflow-hidden">
      <div ref="containerRef" class="relative flex-1 w-full overflow-hidden bg-slate-100">
        <canvas
          ref="canvasRef"
          tabindex="0"
          class="h-full w-full touch-none outline-none position-absolute"
          @mousedown="onCanvasMouseDown"
          @contextmenu="onCanvasContextMenu"
          @wheel.prevent="onWheel"
        ></canvas>

        <div class="pointer-events-none absolute bottom-6 left-6 hidden gap-4 lg:flex">
          <div class="rounded-lg border border-slate-200 bg-white/90 p-3 text-[10px] leading-relaxed text-slate-500 shadow-sm backdrop-blur">
            <p class="mb-1 font-bold text-slate-700">CONTROLS</p>
            <p><b>Drag Space:</b> Pan graph</p>
            <p><b>Scroll:</b> Pan graph</p>
            <p><b>Drag Node:</b> Move node</p>
            <p><b>Shift + Drag:</b> Create Peer link</p>
            <p><b>Click:</b> Configure Node</p>
            <p><b>Right Click:</b> Delete node/link</p>
          </div>
          <div class="rounded-lg border border-slate-200 bg-white/90 p-3 text-[10px] leading-relaxed text-slate-500 shadow-sm backdrop-blur">
            <p class="mb-1 font-bold text-slate-700">LEGEND</p>
            <div class="flex items-center gap-2"><div class="h-0.5 w-3 bg-slate-400"></div> Peer Connection</div>
            <div class="flex items-center gap-2"><div class="h-0.5 w-3 bg-red-500"></div> No Public Endpoints (NAT Issue)</div>
            <div class="mt-1 flex items-center gap-2"><div class="h-2 w-2 rounded-full bg-green-600"></div> Node has endpoint</div>
            <div class="flex items-center gap-2"><div class="h-2 w-2 rounded-full bg-orange-500"></div> Node has no endpoint</div>
          </div>
        </div>
      </div>

      <div class="absolute inset-0 pointer-events-none overflow-hidden">
        <GlobalSettingsPanel
          :open="showGlobalPanel"
          :settings="globalSettings"
          class="absolute inset-y-12 right-0 h-auto max-h-[calc(100vh-3rem)] pointer-events-auto md:w-80 rounded-l-lg border border-slate-200 bg-white shadow-lg"
          @close="showGlobalPanel = false"
          @update="updateGlobalSetting"
        />

        <NodeConfigPanel
          v-if="selectedNode"
          :node="selectedNode"
          :config-text="selectedNodeConfig"
          :nft-config-text="nftablesConfigText"
          :sysctl-config-text="sysctlConfigText"
          :needs-forwarding="nodeNeedsForwarding"
          :resolved-dns="resolvedDns"
          class="absolute inset-y-12 right-0 h-auto max-h-[calc(100vh-3rem)] pointer-events-auto md:w-[450px] rounded-l-lg border border-slate-200 bg-white shadow-lg"
          @close="closeNodePanel"
          @regenerate-keys="regenerateNodeKeys"
          @update-field="updateSelectedNodeField"
          @download-config="downloadConfig"
          @copy-config="copyConfig"
          @copy-linux-command="copyLinuxCommand"
        />

        <SchemaManagerModal
          :open="showSchemaLibrary"
          :schemas="savedSchemas"
          @close="showSchemaLibrary = false"
          @save-schema="saveNamedSchema"
          @load-schema="loadNamedSchema"
          @delete-schema="deleteNamedSchema"
        />

        <PasswordPromptModal
          :open="passwordDialog.open"
          :title="passwordDialog.title"
          :description="passwordDialog.description"
          :confirm-label="passwordDialog.confirmLabel"
          :require-confirmation="passwordDialog.requireConfirmation"
          :min-length="passwordDialog.minLength"
          @close="onPasswordDialogClose"
          @submit="onPasswordDialogSubmit"
        />
      </div>
    </main>

    <ToastNotification :message="toast.message" :visible="toast.visible" />
  </div>
</template>
