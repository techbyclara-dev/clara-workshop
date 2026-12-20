// MeshCore Receiver Console - Main Application
// Wires together the protocol engine, simulator, and GUI panels.
// Handles packet feed rendering, hex inspector, mesh map, node table,
// signal waterfall, playback controls, and hardware design tab.

import { decodePacket, encodePacket, hashPacket } from './packet.js';
import { buildDataFrame, parseFrame } from './kiss.js';
import { MeshSimulator } from './simulator.js';
import { Processor } from './processor.js';
import { formatAirtime } from './airtime.js';
import {
    ROUTE_TYPE_FLOOD, ROUTE_TYPE_DIRECT,
    ROUTE_TYPE_TRANSPORT_FLOOD, ROUTE_TYPE_TRANSPORT_DIRECT,
    PAYLOAD_TYPE_REQ, PAYLOAD_TYPE_RESPONSE, PAYLOAD_TYPE_TXT_MSG,
    PAYLOAD_TYPE_ACK, PAYLOAD_TYPE_ADVERT, PAYLOAD_TYPE_GRP_TXT,
    PAYLOAD_TYPE_GRP_DATA, PAYLOAD_TYPE_ANON_REQ, PAYLOAD_TYPE_PATH,
    PAYLOAD_TYPE_TRACE, PAYLOAD_TYPE_MULTIPART, PAYLOAD_TYPE_CONTROL,
    PAYLOAD_TYPE_RAW_CUSTOM, PAYLOAD_VERSION_1,
    ROUTE_NAMES, PAYLOAD_NAMES
} from './constants.js';

// Application state
let simulator = null;
let processor = null;
let isPlaying = true;
let playbackSpeed = 1.0;
let lastFrameTime = 0;
let packetEvents = [];
let selectedPacket = null;
let activeTab = 'console';

// DOM elements (cached)
let packetFeedEl = null;
let meshCanvas = null;
let meshCtx = null;
let nodeTableEl = null;
let waterfallCanvas = null;
let waterfallCtx = null;
let utilCanvas = null;
let utilCtx = null;
let hexInspectorEl = null;
let hexContentEl = null;
let statusIndicator = null;
let statPacketsEl = null;
let statNodesEl = null;
let statFloodsEl = null;
let statDupesEl = null;
let hardwareCanvas = null;
let hardwareCtx = null;
let hardwarePanel = null;
let consolePanel = null;

// Filter state
let filterType = 'all';
let filterRoute = 'all';
let searchQuery = '';

function init() {
    // Cache DOM elements
    packetFeedEl = document.getElementById('packet-feed');
    meshCanvas = document.getElementById('mesh-canvas');
    meshCtx = meshCanvas.getContext('2d');
    nodeTableEl = document.getElementById('node-table');
    waterfallCanvas = document.getElementById('waterfall-canvas');
    waterfallCtx = waterfallCanvas.getContext('2d');
    utilCanvas = document.getElementById('util-canvas');
    utilCtx = utilCanvas.getContext('2d');
    hexInspectorEl = document.getElementById('hex-inspector');
    hexContentEl = document.getElementById('hex-content');
    statusIndicator = document.getElementById('status-indicator');
    statPacketsEl = document.getElementById('stat-packets');
    statNodesEl = document.getElementById('stat-nodes');
    statFloodsEl = document.getElementById('stat-floods');
    statDupesEl = document.getElementById('stat-dupes');
    hardwareCanvas = document.getElementById('hardware-canvas');
    hardwareCtx = hardwareCanvas.getContext('2d');
    hardwarePanel = document.getElementById('hardware-panel');
    consolePanel = document.getElementById('console-panel');

    // Initialize simulator and processor
    simulator = new MeshSimulator();
    processor = new Processor();

    // Subscribe to processed packets
    processor.onPacket((event) => {
        packetEvents.push(event);
        handleProcessedPacket(event);
    });

    // Wire up UI events
    wireEvents();

    // Draw hardware diagram
    drawHardwareDiagram();

    // Start animation loop
    requestAnimationFrame(animate);
}

function wireEvents() {
    // Tab switching
    document.getElementById('tab-console').addEventListener('click', () => switchTab('console'));
    document.getElementById('tab-hardware').addEventListener('click', () => switchTab('hardware'));

    // Playback controls
    document.getElementById('btn-play').addEventListener('click', () => {
        isPlaying = !isPlaying;
        statusIndicator.textContent = isPlaying ? '● LIVE' : '● PAUSED';
        statusIndicator.className = isPlaying ? 'status playing' : 'status paused';
    });

    document.getElementById('btn-step').addEventListener('click', () => {
        stepSimulation();
    });

    document.getElementById('speed-select').addEventListener('change', (e) => {
        playbackSpeed = parseFloat(e.target.value);
    });

    // Filters
    document.getElementById('filter-type').addEventListener('change', (e) => {
        filterType = e.target.value;
        renderPacketFeed();
    });

    document.getElementById('filter-route').addEventListener('change', (e) => {
        filterRoute = e.target.value;
        renderPacketFeed();
    });

    document.getElementById('search-input').addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase();
        renderPacketFeed();
    });

    // Hex inspector close
    document.getElementById('hex-close').addEventListener('click', () => {
        hexInspectorEl.style.display = 'none';
        selectedPacket = null;
    });

    // Resize canvases on window resize
    window.addEventListener('resize', resizeCanvases);
    resizeCanvases();
}

function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById('tab-' + tab).classList.add('active');

    if (tab === 'console') {
        consolePanel.style.display = 'block';
        hardwarePanel.style.display = 'none';
    } else {
        consolePanel.style.display = 'none';
        hardwarePanel.style.display = 'block';
        drawHardwareDiagram();
    }
}

function resizeCanvases() {
    const mapPanel = meshCanvas.parentElement;
    meshCanvas.width = mapPanel.clientWidth;
    meshCanvas.height = mapPanel.clientHeight;

    const signalPanel = waterfallCanvas.parentElement;
    waterfallCanvas.width = signalPanel.clientWidth;
    waterfallCanvas.height = 120;
    utilCanvas.width = signalPanel.clientWidth;
    utilCanvas.height = 60;

    const hwPanel = hardwareCanvas.parentElement;
    hardwareCanvas.width = hwPanel.clientWidth;
    hardwareCanvas.height = 300;
}

function animate(timestamp) {
    const dt = (timestamp - lastFrameTime) / 1000.0;
    lastFrameTime = timestamp;

    if (isPlaying && activeTab === 'console') {
        tickSimulation(dt * playbackSpeed);
    }

    // Render console panels
    if (activeTab === 'console') {
        drawMeshMap();
        drawWaterfall();
        drawUtilization();
        updateNodeTable();
    }

    requestAnimationFrame(animate);
}

function tickSimulation(dt) {
    // Generate simulated traffic
    const frames = simulator.tick(dt);

    // Process each KISS frame
    for (const frame of frames) {
        const parsed = parseFrame(frame);
        if (parsed && parsed.type === 0x00) {
            // Data frame - decode packet
            try {
                const packet = decodePacket(parsed.data);
                processor.processPacket(packet, {
                    rssi: simulator.lastRssi,
                    snr: simulator.lastSnr,
                    time: Date.now() / 1000.0
                });
            } catch (e) {
                console.warn('Failed to decode packet:', e.message);
            }
        }
    }
}

function stepSimulation() {
    tickSimulation(0.1);
    renderPacketFeed();
    updateStats();
}

function handleProcessedPacket(event) {
    renderPacketFeed();
    updateStats();
}

function updateStats() {
    const stats = processor.getStats();
    statPacketsEl.textContent = stats.totalPackets;
    statNodesEl.textContent = stats.nodeCount;
    statFloodsEl.textContent = stats.floodCount;
    statDupesEl.textContent = stats.duplicateCount;
}

function matchesFilters(event) {
    if (filterType !== 'all' && event.packet.payloadType !== parseInt(filterType)) {
        return false;
    }
    if (filterRoute !== 'all' && event.packet.routeType !== parseInt(filterRoute)) {
        return false;
    }
    if (searchQuery) {
        const searchable = formatPacketForSearch(event);
        if (!searchable.includes(searchQuery)) {
            return false;
        }
    }
    return true;
}

function formatPacketForSearch(event) {
    return `${event.packet.routeName} ${event.packet.payloadName} ${event.metadata.sender.toString(16)} ${event.packet.hopCount}`;
}

function renderPacketFeed() {
    // Clear feed
    packetFeedEl.innerHTML = '';

    // Show last 50 matching packets
    const recent = packetEvents.slice(-50).reverse();
    for (const event of recent) {
        if (!matchesFilters(event)) continue;

        const row = document.createElement('div');
        row.className = 'packet-row';
        // Click handler opens hex inspector for this packet
        row.addEventListener('click', () => showHexInspector(event));

        // Type badge
        const typeBadge = `<span class="badge type-${event.packet.payloadName.toLowerCase()}">${event.packet.payloadName}</span>`;

        // Route badge
        const routeBadge = `<span class="badge route-${event.packet.routeType === ROUTE_TYPE_FLOOD || event.packet.routeType === ROUTE_TYPE_TRANSPORT_FLOOD ? 'flood' : 'direct'}">${event.packet.routeName}</span>`;

        // Time
        const time = `<span class="time">T${event.metadata.time.toFixed(1)}</span>`;

        // Hops
        const hops = `<span class="hops">hops:${event.packet.hopCount}</span>`;

        // Size
        const size = `<span class="size">${event.packet.payload.length}B</span>`;

        // Signal
        const signal = `<span class="signal">RSSI:${event.metadata.rssi} SNR:${event.metadata.snr}</span>`;

        // Sender
        const nodeId = `<span class="node-id">${event.metadata.sender.toString(16)}</span>`;

        row.innerHTML = `${typeBadge} ${routeBadge} ${time} ${hops} ${size} ${signal} ${nodeId}`;
        packetFeedEl.appendChild(row);
    }
}

function showHexInspector(event) {
    selectedPacket = event;
    hexInspectorEl.style.display = 'flex';

    const packet = event.packet;
    const raw = packet.raw;

    // Build hex display with color-coded fields
    let hexHtml = '<div class="hex-bytes">';
    for (let i = 0; i < raw.length; i++) {
        const byte = raw[i];
        const field = getByteField(packet, i);
        hexHtml += `<span class="hex-byte field-${field}" title="${field}">${byte.toString(16).padStart(2, '0')}</span>`;
    }
    hexHtml += '</div>';

    // Build decoded tree with detailed field information
    let decodedHtml = '<div class="decoded-tree">';
    decodedHtml += `<div class="tree-node"><span class="tree-key">header</span>: ${packet.raw[0].toString(16)} (${packet.raw[0]})</div>`;
    decodedHtml += `<div class="tree-node"><span class="tree-key">routeType</span>: ${packet.routeType} (${packet.routeName})</div>`;
    decodedHtml += `<div class="tree-node"><span class="tree-key">payloadType</span>: ${packet.payloadType} (${packet.payloadName})</div>`;
    decodedHtml += `<div class="tree-node"><span class="tree-key">version</span>: ${packet.version}</div>`;
    decodedHtml += `<div class="tree-node"><span class="tree-key">hopCount</span>: ${packet.hopCount}</div>`;
    decodedHtml += `<div class="tree-node"><span class="tree-key">path</span>: [${packet.path.join(', ')}]</div>`;
    decodedHtml += `<div class="tree-node"><span class="tree-key">payload</span>: ${packet.payload.length} bytes</div>`;

    // Show transport codes if present
    if (packet.routeType === ROUTE_TYPE_TRANSPORT_FLOOD || packet.routeType === ROUTE_TYPE_TRANSPORT_DIRECT) {
        decodedHtml += `<div class="tree-node"><span class="tree-key">transportCodes</span>: present (4 bytes)</div>`;
    }

    // Show payload content for text messages
    if (packet.payloadType === PAYLOAD_TYPE_TXT_MSG && packet.payload.length > 0) {
        try {
            const text = new TextDecoder().decode(packet.payload);
            decodedHtml += `<div class="tree-node"><span class="tree-key">text</span>: ${escapeHtml(text)}</div>`;
        } catch (e) {
            decodedHtml += `<div class="tree-node"><span class="tree-key">text</span>: (binary)</div>`;
        }
    }

    decodedHtml += '</div>';

    hexContentEl.innerHTML = hexHtml + decodedHtml;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function getByteField(packet, index) {
    // Byte 0 is always the header
    if (index === 0) return 'header';

    // Check for transport codes (4 bytes) after header
    let offset = 1;
    if (packet.routeType === ROUTE_TYPE_TRANSPORT_FLOOD || packet.routeType === ROUTE_TYPE_TRANSPORT_DIRECT) {
        if (index >= 1 && index <= 4) return 'transport';
        offset = 5;
    }

    // Byte after header (or transport codes) is path length
    if (index === offset) return 'pathlen';

    // Path bytes follow path length
    const pathStart = offset + 1;
    const pathEnd = pathStart + packet.path.length - 1;
    if (index >= pathStart && index <= pathEnd) return 'path';

    // Everything else is payload
    return 'payload';
}

function updateNodeTable() {
    const nodes = processor.getNodeTable();
    nodeTableEl.innerHTML = '';

    for (const [hash, node] of nodes) {
        const row = document.createElement('div');
        row.className = 'node-row';
        row.innerHTML = `
            <span class="node-hash">${hash}</span>
            <span class="node-name">${node.name}</span>
            <span class="node-stats">${node.packetCount}pkts</span>
            <span class="node-signal">${generateSparkline(node.signalHistory)}</span>
        `;
        nodeTableEl.appendChild(row);
    }
}

function generateSparkline(history) {
    if (history.length < 2) return '<svg width="60" height="16" class="sparkline"></svg>';

    const width = 60;
    const height = 16;
    const min = -120;
    const max = -40;

    let path = '';
    for (let i = 0; i < history.length; i++) {
        const x = (i / (history.length - 1)) * width;
        const y = height - ((history[i] - min) / (max - min)) * height;
        path += (i === 0 ? 'M' : 'L') + `${x},${y}`;
    }

    return `<svg width="${width}" height="${height}" class="sparkline">
        <path d="${path}" fill="none" stroke="#4ecdc4" stroke-width="1"/>
    </svg>`;
}

function drawMeshMap() {
    meshCtx.clearRect(0, 0, meshCanvas.width, meshCanvas.height);

    const nodes = processor.getNodeTable();
    const edges = processor.getRouteEdges();

    // Draw edges
    for (const edge of edges) {
        const from = getNodePosition(edge.from);
        const to = getNodePosition(edge.to);
        if (from && to) {
            meshCtx.beginPath();
            meshCtx.moveTo(from.x, from.y);
            meshCtx.lineTo(to.x, to.y);
            meshCtx.strokeStyle = 'rgba(78, 205, 196, 0.3)';
            meshCtx.lineWidth = 1;
            meshCtx.stroke();
        }
    }

    // Draw nodes
    for (const [hash, node] of nodes) {
        const pos = getNodePosition(hash);
        if (pos) {
            meshCtx.beginPath();
            meshCtx.arc(pos.x, pos.y, 6, 0, Math.PI * 2);
            meshCtx.fillStyle = '#4ecdc4';
            meshCtx.fill();
            meshCtx.strokeStyle = '#fff';
            meshCtx.lineWidth = 1;
            meshCtx.stroke();
        }
    }
}

function getNodePosition(hash) {
    // Deterministic position based on hash
    const h = parseInt(hash, 16);
    const x = ((h * 7) % 100) / 100 * meshCanvas.width;
    const y = ((h * 13) % 100) / 100 * meshCanvas.height;
    return { x, y };
}

function drawWaterfall() {
    // Shift existing content left
    const imageData = waterfallCtx.getImageData(1, 0, waterfallCanvas.width - 1, waterfallCanvas.height);
    waterfallCtx.putImageData(imageData, 0, 0);

    // Draw new column based on recent signal data
    const recentSignals = processor.getRecentSignals();
    for (let y = 0; y < waterfallCanvas.height; y++) {
        const signalIndex = Math.floor((y / waterfallCanvas.height) * recentSignals.length);
        if (signalIndex < recentSignals.length) {
            const rssi = recentSignals[signalIndex].rssi;
            const intensity = Math.max(0, Math.min(255, (rssi + 120) * 3));
            waterfallCtx.fillStyle = `rgb(${intensity}, ${intensity * 0.5}, ${intensity * 0.2})`;
            waterfallCtx.fillRect(waterfallCanvas.width - 1, y, 1, 1);
        }
    }
}

function drawUtilization() {
    utilCtx.clearRect(0, 0, utilCanvas.width, utilCanvas.height);

    const utilization = processor.getChannelUtilization();
    const barWidth = utilCanvas.width / 60;

    for (let i = 0; i < 60; i++) {
        const value = utilization[i] || 0;
        const barHeight = value * utilCanvas.height;
        utilCtx.fillStyle = value > 0.8 ? '#e74c3c' : value > 0.5 ? '#f39c12' : '#2ecc71';
        utilCtx.fillRect(i * barWidth, utilCanvas.height - barHeight, barWidth - 1, barHeight);
    }
}

// Hardware design tab - block diagram and component descriptions
function drawHardwareDiagram() {
    const ctx = hardwareCtx;
    const w = hardwareCanvas.width;
    const h = hardwareCanvas.height;

    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, w, h);

    // Title
    ctx.fillStyle = '#e6edf3';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('MeshCore Receive-Only Node - Block Diagram', 20, 30);

    // Component boxes
    const boxes = [
        { x: 20, y: 60, w: 100, h: 60, label: 'Antenna\n868/915 MHz', color: '#4ecdc4' },
        { x: 140, y: 60, w: 100, h: 60, label: 'LNA\n+20dB gain', color: '#45b7d1' },
        { x: 260, y: 60, w: 100, h: 60, label: 'Bandpass\nFilter', color: '#96ceb4' },
        { x: 380, y: 60, w: 120, h: 60, label: 'SX1262\nLoRa RX', color: '#ffeaa7' },
        { x: 520, y: 60, w: 100, h: 60, label: 'SPI\nInterface', color: '#dfe6e9' },
        { x: 640, y: 60, w: 120, h: 60, label: 'STM32L0\nMCU', color: '#fd79a8' },
        { x: 780, y: 60, w: 100, h: 60, label: 'CP2102\nUSB-UART', color: '#a29bfe' },
        { x: 900, y: 60, w: 100, h: 60, label: 'USB\nSerial', color: '#636e72' }
    ];

    // Power rail
    const powerBox = { x: 20, y: 150, w: 980, h: 40, label: '3.3V Power Rail (LiPo battery → buck converter → LDO)', color: '#e17055' };

    // Draw power rail
    ctx.fillStyle = powerBox.color + '33';
    ctx.fillRect(powerBox.x, powerBox.y, powerBox.w, powerBox.h);
    ctx.strokeStyle = powerBox.color;
    ctx.lineWidth = 2;
    ctx.strokeRect(powerBox.x, powerBox.y, powerBox.w, powerBox.h);
    ctx.fillStyle = powerBox.color;
    ctx.font = '12px monospace';
    ctx.fillText(powerBox.label, powerBox.x + 10, powerBox.y + 25);

    // Draw component boxes
    for (const box of boxes) {
        ctx.fillStyle = box.color + '33';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.strokeStyle = box.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(box.x, box.y, box.w, box.h);

        // Label (handle multi-line)
        ctx.fillStyle = box.color;
        ctx.font = 'bold 11px monospace';
        const lines = box.label.split('\n');
        let y = box.y + 20;
        for (const line of lines) {
            ctx.fillText(line, box.x + 10, y);
            y += 14;
        }
    }

    // Draw signal flow arrows
    ctx.strokeStyle = '#e6edf3';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);

    for (let i = 0; i < boxes.length - 1; i++) {
        const from = boxes[i];
        const to = boxes[i + 1];
        const fromX = from.x + from.w;
        const toX = to.x;
        const y = from.y + from.h / 2;

        ctx.beginPath();
        ctx.moveTo(fromX, y);
        ctx.lineTo(toX, y);
        ctx.stroke();

        // Arrowhead
        ctx.beginPath();
        ctx.moveTo(toX - 5, y - 5);
        ctx.lineTo(toX, y);
        ctx.lineTo(toX - 5, y + 5);
        ctx.stroke();
    }
    ctx.setLineDash([]);

    // Power connections (vertical lines from power rail to each box)
    ctx.strokeStyle = '#e17055';
    ctx.lineWidth = 1;
    for (const box of boxes) {
        ctx.beginPath();
        ctx.moveTo(box.x + box.w / 2, box.y + box.h);
        ctx.lineTo(box.x + box.w / 2, powerBox.y);
        ctx.stroke();
    }

    // Component descriptions below diagram
    ctx.fillStyle = '#8b949e';
    ctx.font = '11px monospace';
    let descY = 210;
    const descriptions = [
        'ANTENNA: 868/915 MHz whip antenna, 50Ω impedance, +2dBi gain. Ground plane required for optimal performance.',
        'LNA: Low-noise amplifier (e.g., MAX2837) providing +20dB gain with <1dB noise figure. Boosts weak signals before filtering.',
        'BANDPASS FILTER: SAW filter centered on operating frequency (868 or 915 MHz), 1MHz bandwidth. Rejects out-of-band interference.',
        'SX1262: Semtech LoRa transceiver in receive-only mode. SF7-12, BW 62.5-500kHz, CR 4/5-4/8. Handles demodulation and CRC.',
        'SPI: 4-wire SPI interface (MOSI, MISO, SCK, CS) at 10MHz max. MCU reads RX FIFO and status registers.',
        'STM32L0: ARM Cortex-M0+ MCU at 32MHz. Runs MeshCore firmware, manages radio, builds KISS frames. 64KB Flash, 8KB RAM.',
        'CP2102: USB-to-UART bridge at 115200 baud, 8N1. Provides virtual COM port for console connection. 5V tolerant.',
        'POWER: 3.7V LiPo battery → buck converter (3.3V) → LDO for clean radio supply. Typical current: 15mA RX, 5mA idle.'
    ];

    for (const desc of descriptions) {
        ctx.fillText(desc, 20, descY);
        descY += 14;
    }
}

// Start the application
init();
