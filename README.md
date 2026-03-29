# Wireguard Designer

Wireguard Designer is a tool for designing and deploying multi-nodes Wireguard networks without any additional dependancies or backend. It is a static website that can be run locally or deployed to any static hosting provider.

The tool is designed to be simple and intuitive. You draw you network, set the IP of your node(s) and the tool will generate the keys, wireguard configuration files, nftables rules and sysctl configuration for you, ready to copy and deploy in a single command.

> Disclaimer: Always review the generated configuration files before deploying them to your nodes. Do not copy and paste the generated configuration files without understanding them. The tool is designed to be simple and intuitive, but it is not a replacement for understanding how Wireguard works and how to secure your network.

![Wireguard Designer](./docs/full_screenshot.png)

## Features

- Draw your network with a simple and intuitive interface.
- Generate Wireguard configuration files for each node in your network.
- Generate nftables rules for each "server" node in your network.
- Generate sysctl configuration for each "server" node in your network.
- Generate a QR code for each "client" node in your network.
- Export your network an encrypted JSON file that can be imported later or shared with others (password protected).

> Warning: The private keys are stored unencrypted in the browser's local storage while the design is open. If you want to remove them, just create a blank project (using the templates) after exporting.

## Network Design

The network design is based on a simple graph structure, where each node represents a Wireguard node and each edge represents a Wireguard peer connection between two nodes.

The tool will generate a wireguard configuration so that the nodes can communicate with any other node in the network, as well as the necessary nftables rules and sysctl configuration for the "server" nodes to allow the traffic to flow through the network.

There is no ACL or routing configuration, the goals is to generate a simple "full mesh" network where all nodes can communicate with each other, and the user can then modify the generated configuration files to add any additional configuration they may need. However if you have strict firewall rules between two sites, only allowing traffic from specific IPs, you can connect just the allowed nodes together, and the tool will route the traffic through the connected nodes.

## Run locally

The tool is a static website so you can use https://wireguard-designer.liteapp.fr.

If you wish to run it locally you can use the following commands:

```bash
git clone https://github.com/LiteApplication/wireguard-architect.git
cd wireguard-architect
npm install
npm run dev
```

The tool will be available at the address shown in the terminal.

