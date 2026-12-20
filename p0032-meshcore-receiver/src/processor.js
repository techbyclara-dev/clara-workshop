// MeshCore Receiver Console - Packet Processor
// Sits between the packet decoder and the GUI. Handles duplicate detection,
// node table maintenance, route graph construction, message threading,
// and signal history tracking.

import { hashPacket } from './packet.js';
import {
    PAYLOAD_TYPE_ADVERT, PAYLOAD_TYPE_TXT_MSG, PAYLOAD_TYPE_REQ,
    PAYLOAD_TYPE_RESPONSE, PAYLOAD_TYPE_ACK, PAYLOAD_TYPE_TRACE,
    PAYLOAD_TYPE_PATH, PAYLOAD_TYPE_GRP_TXT, PAYLOAD_TYPE_GRP_DATA,
    PAYLOAD_TYPE_ANON_REQ, PAYLOAD_TYPE_MULTIPART, PAYLOAD_TYPE_CONTROL,
    PAYLOAD_TYPE_RAW_CUSTOM,
    ROUTE_TYPE_FLOOD, ROUTE_TYPE_DIRECT,
    ROUTE_TYPE_TRANSPORT_FLOOD, ROUTE_TYPE_TRANSPORT_DIRECT
} from './constants.js';

/**
 * Maximum number of signal samples to retain.
 */
const MAX_SIGNAL_HISTORY = 1000;

/**
 * Maximum number of recent packets to retain for the feed.
 */
const MAX_PACKET_HISTORY = 500;

/**
 * Maximum duplicate cache entries (LRU eviction).
 */
const MAX_DUPLICATE_CACHE = 10000;

/**
 * Time window for duplicate detection (milliseconds).
 */
const DUPLICATE_WINDOW_MS = 60000;

/**
 * Processed packet event emitted to GUI subscribers.
 */
export class PacketEvent {
    constructor(packet, metadata, isDuplicate) {
        this.packet = packet;
        this.metadata = metadata;
        this.isDuplicate = isDuplicate;
        this.timestamp = Date.now();
    }
}

/**
 * Node information tracked in the node table.
 */
export class NodeInfo {
    constructor(hash) {
        this.hash = hash;
        this.name = null;
        this.type = null;
        this.firstSeen = Date.now();
        this.lastSeen = Date.now();
        this.rssiHistory = [];
        this.snrHistory = [];
        this.hopCounts = [];
        this.advertCount = 0;
        this.messageCount = 0;
        this.lastRssi = null;
        this.lastSnr = null;
        this.location = null;
    }

    updateFromAdvert(advert, rssi, snr) {
        this.lastSeen = Date.now();
        this.advertCount++;

        if (advert.appdata) {
            if (advert.appdata.name) {
                this.name = advert.appdata.name;
            }
            if (advert.appdata.flags & 0x01) this.type = 'chat';
            else if (advert.appdata.flags & 0x02) this.type = 'repeater';
            else if (advert.appdata.flags & 0x03) this.type = 'room';
            else if (advert.appdata.flags & 0x04) this.type = 'sensor';

            if (advert.appdata.latitude !== undefined) {
                this.location = {
                    lat: advert.appdata.latitude,
                    lon: advert.appdata.longitude
                };
            }
        }

        this.recordSignal(rssi, snr);
    }

    recordSignal(rssi, snr) {
        if (rssi !== null) {
            this.lastRssi = rssi;
            this.rssiHistory.push({ time: Date.now(), value: rssi });
            if (this.rssiHistory.length > 100) {
                this.rssiHistory.shift();
            }
        }
        if (snr !== null) {
            this.lastSnr = snr;
            this.snrHistory.push({ time: Date.now(), value: snr });
            if (this.snrHistory.length > 100) {
                this.snrHistory.shift();
            }
        }
    }

    recordHopCount(hops) {
        this.hopCounts.push(hops);
        if (this.hopCounts.length > 50) {
            this.hopCounts.shift();
        }
    }
}

/**
 * Route edge in the mesh graph.
 */
export class RouteEdge {
    constructor(src, dst) {
        this.src = src;
        this.dst = dst;
        this.observedAt = Date.now();
        this.count = 1;
    }

    observe() {
        this.observedAt = Date.now();
        this.count++;
    }
}

/**
 * Message thread grouping related TXT_MSG packets.
 */
export class MessageThread {
    constructor(id) {
        this.id = id;
        this.messages = [];
        this.participants = new Set();
        this.lastActivity = Date.now();
    }

    addMessage(packet, metadata) {
        this.messages.push({ packet, metadata, time: Date.now() });
        this.lastActivity = Date.now();

        if (packet.payloadDecoded && packet.payloadDecoded.text) {
            // Extract sender from path or payload
            if (packet.path.length > 0) {
                this.participants.add(packet.path[0]);
            }
        }

        // Keep thread bounded
        if (this.messages.length > 100) {
            this.messages.shift();
        }
    }
}

/**
 * Main packet processor.
 *
 * Receives decoded packets with metadata, performs duplicate detection,
 * maintains the node table, builds the route graph, and emits events
 * to GUI subscribers.
 */
export class Processor {
    constructor() {
        this.nodes = new Map();
        this.packets = [];
        this.duplicateCache = new Map();
        this.routeGraph = new Map();
        this.messageThreads = new Map();
        this.signalHistory = [];
        this.subscribers = [];

        this.stats = {
            received: 0,
            duplicates: 0,
            floods: 0,
            direct: 0,
            adverts: 0,
            messages: 0,
            errors: 0
        };
    }

    /**
     * Subscribe to processed packet events.
     * @param {function} callback - Called with PacketEvent objects
     * @returns {function} Unsubscribe function
     */
    subscribe(callback) {
        this.subscribers.push(callback);
        return () => {
            const idx = this.subscribers.indexOf(callback);
            if (idx >= 0) {
                this.subscribers.splice(idx, 1);
            }
        };
    }

    /**
     * Process a decoded packet with receive metadata.
     * @param {object} packet - Decoded packet from decodePacket()
     * @param {object} metadata - {rssi, snr, time, txNode, rxNode}
     * @returns {PacketEvent} The processed event
     */
    processPacket(packet, metadata = {}) {
        const now = Date.now();
        const rssi = metadata.rssi ?? null;
        const snr = metadata.snr ?? null;

        this.stats.received++;

        // Duplicate detection
        const packetHash = hashPacket(packet.raw);
        const isDuplicate = this._checkDuplicate(packetHash, now);

        if (isDuplicate) {
            this.stats.duplicates++;
        }

        // Route type tracking
        if (packet.routeType === ROUTE_TYPE_FLOOD ||
            packet.routeType === ROUTE_TYPE_TRANSPORT_FLOOD) {
            this.stats.floods++;
        } else if (packet.routeType === ROUTE_TYPE_DIRECT ||
            packet.routeType === ROUTE_TYPE_TRANSPORT_DIRECT) {
            this.stats.direct++;
        }

        // Update route graph from path
        this._updateRouteGraph(packet);

        // Process by payload type
        switch (packet.payloadType) {
            case PAYLOAD_TYPE_ADVERT:
                this._processAdvert(packet, rssi, snr);
                break;
            case PAYLOAD_TYPE_TXT_MSG:
            case PAYLOAD_TYPE_GRP_TXT:
                this._processMessage(packet, metadata);
                break;
            case PAYLOAD_TYPE_TRACE:
                this._processTrace(packet);
                break;
            case PAYLOAD_TYPE_PATH:
                this._processPath(packet);
                break;
        }

        // Record signal data
        if (rssi !== null || snr !== null) {
            this.signalHistory.push({
                time: now,
                rssi,
                snr,
                packetHash
            });
            if (this.signalHistory.length > MAX_SIGNAL_HISTORY) {
                this.signalHistory.shift();
            }
        }

        // Retain packet in history
        this.packets.push({ packet, metadata, time: now });
        if (this.packets.length > MAX_PACKET_HISTORY) {
            this.packets.shift();
        }

        // Emit event
        const event = new PacketEvent(packet, metadata, isDuplicate);
        for (const subscriber of this.subscribers) {
            try {
                subscriber(event);
            } catch (e) {
                this.stats.errors++;
            }
        }

        return event;
    }

    /**
     * Check if a packet is a duplicate within the time window.
     */
    _checkDuplicate(hash, now) {
        const entry = this.duplicateCache.get(hash);
        if (entry && (now - entry.time) < DUPLICATE_WINDOW_MS) {
            entry.count++;
            return true;
        }

        // Evict old entries if cache is full
        if (this.duplicateCache.size >= MAX_DUPLICATE_CACHE) {
            this._evictDuplicateCache(now);
        }

        this.duplicateCache.set(hash, { time: now, count: 1 });
        return false;
    }

    /**
     * Evict oldest duplicate cache entries.
     */
    _evictDuplicateCache(now) {
        let evicted = 0;
        for (const [hash, entry] of this.duplicateCache) {
            if ((now - entry.time) > DUPLICATE_WINDOW_MS) {
                this.duplicateCache.delete(hash);
                evicted++;
                if (evicted >= 100) break;
            }
        }
    }

    /**
     * Update route graph from packet path.
     */
    _updateRouteGraph(packet) {
        if (packet.path.length < 2) return;

        // Path is [src, hop1, hop2, ..., dst]
        for (let i = 0; i < packet.path.length - 1; i++) {
            const src = packet.path[i];
            const dst = packet.path[i + 1];

            const edgeKey = `${src}->${dst}`;
            const edge = this.routeGraph.get(edgeKey);
            if (edge) {
                edge.observe();
            } else {
                this.routeGraph.set(edgeKey, new RouteEdge(src, dst));
            }
        }
    }

    /**
     * Process ADVERT payload - update node table.
     */
    _processAdvert(packet, rssi, snr) {
        this.stats.adverts++;

        const advert = packet.payloadDecoded;
        if (!advert) return;

        const nodeHash = advert.nodeHash;
        let node = this.nodes.get(nodeHash);

        if (!node) {
            node = new NodeInfo(nodeHash);
            this.nodes.set(nodeHash, node);
        }

        node.updateFromAdvert(advert, rssi, snr);

        // Record hop count if path is available
        if (packet.hopCount > 0) {
            node.recordHopCount(packet.hopCount);
        }
    }

    /**
     * Process text message - add to message thread.
     */
    _processMessage(packet, metadata) {
        this.stats.messages++;

        // Determine thread ID from destination or channel
        let threadId;
        if (packet.payloadType === PAYLOAD_TYPE_GRP_TXT) {
            threadId = `grp-${packet.payloadDecoded.channelHash}`;
        } else if (packet.path.length > 0) {
            threadId = `msg-${packet.path[packet.path.length - 1]}`;
        } else {
            threadId = `msg-unknown`;
        }

        let thread = this.messageThreads.get(threadId);
        if (!thread) {
            thread = new MessageThread(threadId);
            this.messageThreads.set(threadId, thread);
        }

        thread.addMessage(packet, metadata);

        // Update node message count
        if (packet.path.length > 0) {
            const srcHash = packet.path[0];
            const node = this.nodes.get(srcHash);
            if (node) {
                node.messageCount++;
                node.lastSeen = Date.now();
            }
        }
    }

    /**
     * Process TRACE payload - record path with SNR data.
     */
    _processTrace(packet) {
        // TRACE packets collect SNR at each hop
        // The path in the packet represents the trace route
        if (packet.path.length > 0) {
            for (const hopHash of packet.path) {
                const node = this.nodes.get(hopHash);
                if (node) {
                    node.lastSeen = Date.now();
                }
            }
        }
    }

    /**
     * Process PATH payload - returned path information.
     */
    _processPath(packet) {
        const pathPayload = packet.payloadDecoded;
        if (!pathPayload || !pathPayload.path) return;

        // Update route graph with returned path
        const path = pathPayload.path;
        for (let i = 0; i < path.length - 1; i++) {
            const src = path[i];
            const dst = path[i + 1];
            const edgeKey = `${src}->${dst}`;
            const edge = this.routeGraph.get(edgeKey);
            if (edge) {
                edge.observe();
            } else {
                this.routeGraph.set(edgeKey, new RouteEdge(src, dst));
            }
        }
    }

    /**
     * Get node info by hash.
     * @param {number} hash - Node hash
     * @returns {NodeInfo|null}
     */
    getNode(hash) {
        return this.nodes.get(hash) || null;
    }

    /**
     * Get all nodes.
     * @returns {NodeInfo[]}
     */
    getNodes() {
        return Array.from(this.nodes.values());
    }

    /**
     * Get node table data for GUI display.
     * Returns array of objects with display-ready fields.
     * @returns {Array<{hash, name, type, lastSeen, lastRssi, lastSnr, advertCount, messageCount, rssiHistory}>}
     */
    getNodeTable() {
        return Array.from(this.nodes.values()).map(node => ({
            hash: node.hash,
            name: node.name,
            type: node.type,
            firstSeen: node.firstSeen,
            lastSeen: node.lastSeen,
            lastRssi: node.lastRssi,
            lastSnr: node.lastSnr,
            advertCount: node.advertCount,
            messageCount: node.messageCount,
            rssiHistory: node.rssiHistory,
            snrHistory: node.snrHistory,
            hopCounts: node.hopCounts,
            location: node.location
        }));
    }

    /**
     * Get node count.
     * @returns {number}
     */
    getNodeCount() {
        return this.nodes.size;
    }

    /**
     * Get recent packets for the feed.
     * @param {number} limit - Maximum packets to return
     * @returns {Array<{packet, metadata, time}>}
     */
    getRecentPackets(limit = 100) {
        const start = Math.max(0, this.packets.length - limit);
        return this.packets.slice(start);
    }

    /**
     * Get signal history.
     * @param {number} limit - Maximum samples to return
     * @returns {Array<{time, rssi, snr, packetHash}>}
     */
    getSignalHistory(limit = 1000) {
        const start = Math.max(0, this.signalHistory.length - limit);
        return this.signalHistory.slice(start);
    }

    /**
     * Get route graph edges.
     * @returns {RouteEdge[]}
     */
    getRouteEdges() {
        return Array.from(this.routeGraph.values());
    }

    /**
     * Get message threads.
     * @returns {MessageThread[]}
     */
    getMessageThreads() {
        return Array.from(this.messageThreads.values());
    }

    /**
     * Get processor statistics.
     * @returns {object}
     */
    getStats() {
        return { ...this.stats };
    }

    /**
     * Reset all processor state.
     */
    reset() {
        this.nodes.clear();
        this.packets = [];
        this.duplicateCache.clear();
        this.routeGraph.clear();
        this.messageThreads.clear();
        this.signalHistory = [];
        this.stats = {
            received: 0,
            duplicates: 0,
            floods: 0,
            direct: 0,
            adverts: 0,
            messages: 0,
            errors: 0
        };
    }
}
