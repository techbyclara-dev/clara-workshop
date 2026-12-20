// MeshCore Traffic Simulator
// Generates synthetic mesh traffic with realistic RSSI/SNR, collisions, and repeats.
// Fictional nodes on an abstract grid map produce structured packet objects directly,
// bypassing the encode/decode cycle for reliable simulation.

import {
  ROUTE_TYPE_FLOOD,
  ROUTE_TYPE_DIRECT,
  PAYLOAD_TYPE_ADVERT,
  PAYLOAD_TYPE_TXT_MSG,
  PAYLOAD_TYPE_ACK,
  PAYLOAD_TYPE_REQ,
  PAYLOAD_TYPE_RESPONSE,
  PAYLOAD_TYPE_CONTROL,
  PAYLOAD_VERSION_1,
  PAYLOAD_NAMES,
  ROUTE_NAMES
} from './constants.js';

class SimNode {
  constructor(id, x, y, name) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.name = name;
    this.lastSeen = 0;
    this.advertInterval = 30 + Math.random() * 30; // 30-60s
    this.nextAdvert = this.advertInterval;
    this.neighbors = [];
  }
}

export class MeshSimulator {
  constructor() {
    this.nodes = [];
    this.packetQueue = [];
    this.packetCallback = null;
    this.time = 0;
    this.floodId = 0;
    this._initNodes();
  }

  // Register callback for generated packets
  onPacket(callback) {
    this.packetCallback = callback;
  }

  _initNodes() {
    // Create 8 fictional nodes on abstract grid
    const positions = [
      [10, 10], [30, 15], [50, 10], [70, 20],
      [15, 40], [40, 35], [65, 45], [50, 60]
    ];
    const names = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel'];

    for (let i = 0; i < positions.length; i++) {
      const node = new SimNode(i, positions[i][0], positions[i][1], names[i]);
      this.nodes.push(node);
    }

    // Build neighbor graph based on distance
    for (let i = 0; i < this.nodes.length; i++) {
      for (let j = i + 1; j < this.nodes.length; j++) {
        const dist = this._distance(this.nodes[i], this.nodes[j]);
        if (dist < 35) {
          this.nodes[i].neighbors.push(j);
          this.nodes[j].neighbors.push(i);
        }
      }
    }
  }

  _distance(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // Advance simulation by dt seconds, generate traffic
  tick(dt) {
    this.time += dt;
    const newPackets = [];

    // Check for advert timers
    for (const node of this.nodes) {
      node.nextAdvert -= dt;
      if (node.nextAdvert <= 0) {
        newPackets.push(this._generateAdvert(node));
        node.nextAdvert = node.advertInterval;
      }
    }

    // Random text messages
    if (Math.random() < 0.05 * dt) {
      newPackets.push(this._generateTextMessage());
    }

    // Random requests/responses
    if (Math.random() < 0.02 * dt) {
      newPackets.push(this._generateRequest());
    }

    // Process queued packets (flood propagation)
    while (this.packetQueue.length > 0) {
      const item = this.packetQueue.shift();
      item.delay -= dt;
      if (item.delay <= 0) {
        newPackets.push(item.packet);
        // Propagate flood to neighbors
        if (item.packet.routeType === ROUTE_TYPE_FLOOD && item.hopCount < 5) {
          this._propagateFlood(item.nodeId, item.packet, item.hopCount + 1);
        }
      } else {
        this.packetQueue.push(item);
      }
    }

    // Deliver packets to callback
    for (const pkt of newPackets) {
      if (this.packetCallback) {
        this.packetCallback(pkt);
      }
    }

    return newPackets;
  }

  _generateAdvert(node) {
    const payload = {
      type: PAYLOAD_TYPE_ADVERT,
      version: PAYLOAD_VERSION_1,
      data: {
        publicKey: this._randomBytes(32),
        timestamp: Math.floor(this.time),
        signature: this._randomBytes(64),
        appdata: {
          flags: 0x81, // has name, is chat node
          name: node.name
        }
      }
    };

    return {
      routeType: ROUTE_TYPE_FLOOD,
      payloadType: payload.type,
      version: payload.version,
      path: [],
      payload: payload.data,
      routeName: ROUTE_NAMES[ROUTE_TYPE_FLOOD],
      payloadName: PAYLOAD_NAMES[payload.type],
      hopCount: 0,
      node: node.id,
      rssi: this._calcRssi(node, 0),
      snr: this._calcSnr(node, 0)
    };
  }

  _generateTextMessage() {
    const src = Math.floor(Math.random() * this.nodes.length);
    const dst = Math.floor(Math.random() * this.nodes.length);
    if (src === dst) return null;

    const payload = {
      type: PAYLOAD_TYPE_TXT_MSG,
      version: PAYLOAD_VERSION_1,
      data: {
        timestamp: Math.floor(this.time),
        txtType: 0,
        attempt: 0,
        message: `Hello from ${this.nodes[src].name}`
      }
    };

    return {
      routeType: ROUTE_TYPE_FLOOD,
      payloadType: payload.type,
      version: payload.version,
      path: [],
      payload: payload.data,
      routeName: ROUTE_NAMES[ROUTE_TYPE_FLOOD],
      payloadName: PAYLOAD_NAMES[payload.type],
      hopCount: 0,
      node: src,
      rssi: this._calcRssi(this.nodes[src], 0),
      snr: this._calcSnr(this.nodes[src], 0)
    };
  }

  _generateRequest() {
    const src = Math.floor(Math.random() * this.nodes.length);
    const payload = {
      type: PAYLOAD_TYPE_REQ,
      version: PAYLOAD_VERSION_1,
      data: {
        timestamp: Math.floor(this.time),
        reqType: 1, // get stats
        data: new Uint8Array(0)
      }
    };

    return {
      routeType: ROUTE_TYPE_FLOOD,
      payloadType: payload.type,
      version: payload.version,
      path: [],
      payload: payload.data,
      routeName: ROUTE_NAMES[ROUTE_TYPE_FLOOD],
      payloadName: PAYLOAD_NAMES[payload.type],
      hopCount: 0,
      node: src,
      rssi: this._calcRssi(this.nodes[src], 0),
      snr: this._calcSnr(this.nodes[src], 0)
    };
  }

  _propagateFlood(nodeId, packet, hopCount) {
    const node = this.nodes[nodeId];
    for (const neighborId of node.neighbors) {
      // Add propagation delay based on distance
      const dist = this._distance(node, this.nodes[neighborId]);
      const delay = 0.1 + (dist / 100);

      this.packetQueue.push({
        packet: {
          routeType: packet.routeType,
          payloadType: packet.payloadType,
          version: packet.version,
          path: [...packet.path, nodeId],
          payload: packet.payload,
          routeName: packet.routeName,
          payloadName: packet.payloadName,
          hopCount: hopCount,
          node: neighborId,
          rssi: this._calcRssi(node, dist),
          snr: this._calcSnr(node, dist)
        },
        nodeId: neighborId,
        delay: delay,
        hopCount: hopCount
      });
    }
  }

  _calcRssi(sourceNode, distance) {
    // Path loss model: -40dBm at 0m, -2.5dB per 10m
    const pathLoss = 40 + (distance / 10) * 2.5;
    return Math.round(-100 + pathLoss + (Math.random() * 6 - 3));
  }

  _calcSnr(sourceNode, distance) {
    // SNR degrades with distance
    const baseSnr = 10;
    const degradation = (distance / 100) * 8;
    return Math.round((baseSnr - degradation + (Math.random() * 4 - 2)) * 4); // x4 scaling
  }

  _randomBytes(length) {
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
    return bytes;
  }
}

let _simulator = null;
export function getSimulator() {
  if (!_simulator) {
    _simulator = new MeshSimulator();
  }
  return _simulator;
}
