// MeshCore packet decoder/encoder
// Parses [header][transport_codes?][path_len][path][payload] format
// All multi-byte integers are little-endian per spec
// Path hashes are treated as big-endian integers for display

import {
    HEADER_ROUTE_MASK, HEADER_PAYLOAD_MASK, HEADER_VERSION_MASK,
    HEADER_ROUTE_SHIFT, HEADER_PAYLOAD_SHIFT, HEADER_VERSION_SHIFT,
    ROUTE_TYPE_TRANSPORT_FLOOD, ROUTE_TYPE_FLOOD, ROUTE_TYPE_DIRECT, ROUTE_TYPE_TRANSPORT_DIRECT,
    ROUTE_NAMES, PAYLOAD_NAMES,
    PAYLOAD_TYPE_REQ, PAYLOAD_TYPE_RESPONSE, PAYLOAD_TYPE_TXT_MSG, PAYLOAD_TYPE_ACK,
    PAYLOAD_TYPE_ADVERT, PAYLOAD_TYPE_GRP_TXT, PAYLOAD_TYPE_GRP_DATA, PAYLOAD_TYPE_ANON_REQ,
    PAYLOAD_TYPE_PATH, PAYLOAD_TYPE_TRACE, PAYLOAD_TYPE_MULTIPART, PAYLOAD_TYPE_CONTROL,
    PAYLOAD_TYPE_RAW_CUSTOM,
    PAYLOAD_VERSION_1, PAYLOAD_VERSION_2,
    PATH_HASH_SIZE_MASK, PATH_HOP_COUNT_MASK, PATH_HASH_SIZE_SHIFT,
    PATH_HASH_SIZE_1, PATH_HASH_SIZE_2, PATH_HASH_SIZE_3,
    MAX_PATH_SIZE, MAX_PACKET_PAYLOAD, MAX_TRANS_UNIT
} from './constants.js';

// Normalize input to Uint8Array
function toBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (Array.isArray(input)) return new Uint8Array(input);
    if (typeof input === 'string') {
        const hex = input.replace(/[^0-9a-fA-F]/g, '');
        if (hex.length > 0 && hex.length % 2 === 0) {
            const bytes = new Uint8Array(hex.length / 2);
            for (let i = 0; i < bytes.length; i++) {
                bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
            }
            return bytes;
        }
        return new TextEncoder().encode(input);
    }
    throw new Error('Invalid bytes input');
}

// Read little-endian uint16
function readU16(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
}

// Read little-endian uint32 (unsigned)
function readU32(bytes, offset) {
    return (bytes[offset] | (bytes[offset + 1] << 8) |
           (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

// Read big-endian uint16 (for path hashes)
function readBE16(bytes, offset) {
    return (bytes[offset] << 8) | bytes[offset + 1];
}

// Read big-endian uint24 (for path hashes)
function readBE24(bytes, offset) {
    return (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
}

// Write little-endian uint16
function writeU16(bytes, offset, value) {
    bytes[offset] = value & 0xFF;
    bytes[offset + 1] = (value >> 8) & 0xFF;
}

// Write little-endian uint32
function writeU32(bytes, offset, value) {
    bytes[offset] = value & 0xFF;
    bytes[offset + 1] = (value >> 8) & 0xFF;
    bytes[offset + 2] = (value >> 16) & 0xFF;
    bytes[offset + 3] = (value >> 24) & 0xFF;
}

// Write big-endian uint16 (for path hashes)
function writeBE16(bytes, offset, value) {
    bytes[offset] = (value >> 8) & 0xFF;
    bytes[offset + 1] = value & 0xFF;
}

// Write big-endian uint24 (for path hashes)
function writeBE24(bytes, offset, value) {
    bytes[offset] = (value >> 16) & 0xFF;
    bytes[offset + 1] = (value >> 8) & 0xFF;
    bytes[offset + 2] = value & 0xFF;
}

// Decode a raw MeshCore packet into a structured object
export function decodePacket(bytes) {
    bytes = toBytes(bytes);
    if (bytes.length < 1) throw new Error('Packet too short');

    const result = { raw: bytes, fields: [] };
    let offset = 0;

    // Parse header byte
    const header = bytes[offset];
    result.version = (header & HEADER_VERSION_MASK) >> HEADER_VERSION_SHIFT;
    result.payloadType = (header & HEADER_PAYLOAD_MASK) >> HEADER_PAYLOAD_SHIFT;
    result.routeType = (header & HEADER_ROUTE_MASK) >> HEADER_ROUTE_SHIFT;
    result.routeName = ROUTE_NAMES[result.routeType] || 'unknown';
    result.payloadName = PAYLOAD_NAMES[result.payloadType] || 'unknown';
    result.fields.push({ name: 'header', offset: 0, length: 1, value: header,
        detail: `v${result.version} ${result.routeName} ${result.payloadName}` });
    offset++;

    // Parse transport codes (optional)
    if (result.routeType === ROUTE_TYPE_TRANSPORT_FLOOD ||
        result.routeType === ROUTE_TYPE_TRANSPORT_DIRECT) {
        if (offset + 4 <= bytes.length) {
            result.transportCode1 = readU16(bytes, offset);
            result.transportCode2 = readU16(bytes, offset + 2);
            result.fields.push({ name: 'transport_codes', offset: offset, length: 4,
                value: [bytes[offset], bytes[offset+1], bytes[offset+2], bytes[offset+3]],
                detail: `tc1=${result.transportCode1} tc2=${result.transportCode2}` });
            offset += 4;
        }
    }

    // Parse path length byte
    if (offset >= bytes.length) throw new Error('Truncated path length');
    const pathLenByte = bytes[offset];
    const hashSizeCode = (pathLenByte & PATH_HASH_SIZE_MASK) >> PATH_HASH_SIZE_SHIFT;
    if (pathLenByte === 0x40) {
        result.hopCount = 64;
        result.hashSize = 1;
    } else {
        result.hopCount = pathLenByte & PATH_HOP_COUNT_MASK;
        result.hashSize = hashSizeCode + 1;
    }
    result.fields.push({ name: 'path_length', offset: offset, length: 1, value: pathLenByte,
        detail: `hops=${result.hopCount} hash_size=${result.hashSize}` });
    offset++;

    // Parse path
    const pathBytes = result.hopCount * result.hashSize;
    if (offset + pathBytes > bytes.length) throw new Error('Truncated path');
    result.path = [];
    for (let i = 0; i < result.hopCount; i++) {
        const hashOffset = offset + i * result.hashSize;
        if (result.hashSize === 1) {
            result.path.push(bytes[hashOffset]);
        } else if (result.hashSize === 2) {
            result.path.push(readBE16(bytes, hashOffset));
        } else if (result.hashSize === 3) {
            result.path.push(readBE24(bytes, hashOffset));
        }
    }
    if (pathBytes > 0) {
        result.fields.push({ name: 'path', offset: offset, length: pathBytes,
            value: bytes.slice(offset, offset + pathBytes),
            detail: result.path.map(h => h.toString(16)).join(' ') });
    }
    offset += pathBytes;

    // Parse payload
    result.payloadLength = bytes.length - offset;
    result.payload = bytes.slice(offset);
    if (result.payloadLength > 0) {
        const decoded = decodePayload(result.payloadType, result.version, result.payload);
        result.payload = decoded;
        result.fields.push({ name: 'payload', offset: offset, length: result.payloadLength,
            value: bytes.slice(offset), detail: decoded });
    }

    return result;
}

// Decode payload based on type
function decodePayload(type, version, data) {
    switch (type) {
        case PAYLOAD_TYPE_REQ:
            return decodeReqPayload(version, data);
        case PAYLOAD_TYPE_RESPONSE:
            return decodeResponsePayload(data);
        case PAYLOAD_TYPE_TXT_MSG:
            return decodeTxtMsgPayload(data);
        case PAYLOAD_TYPE_ACK:
            return decodeAckPayload(data);
        case PAYLOAD_TYPE_ADVERT:
            return decodeAdvertPayload(data);
        case PAYLOAD_TYPE_GRP_TXT:
            return decodeGrpTxtPayload(data);
        case PAYLOAD_TYPE_GRP_DATA:
            return decodeGrpDataPayload(data);
        case PAYLOAD_TYPE_ANON_REQ:
            return decodeAnonReqPayload(data);
        case PAYLOAD_TYPE_PATH:
            return decodePathPayload(data);
        case PAYLOAD_TYPE_TRACE:
            return decodeTracePayload(data);
        case PAYLOAD_TYPE_MULTIPART:
            return decodeMultipartPayload(data);
        case PAYLOAD_TYPE_CONTROL:
            return decodeControlPayload(data);
        case PAYLOAD_TYPE_RAW_CUSTOM:
            return { type: 'raw_custom', data: data };
        default:
            return { type: 'unknown', data: data };
    }
}

function decodeReqPayload(version, data) {
    if (data.length < 4) return { type: 'req', truncated: true };
    const destHash = data[0];
    const srcHash = data[1];
    const mac = readU16(data, 2);
    return { type: 'req', destHash, srcHash, mac, ciphertext: data.slice(4) };
}

function decodeResponsePayload(data) {
    if (data.length < 4) return { type: 'response', truncated: true };
    const destHash = data[0];
    const srcHash = data[1];
    const mac = readU16(data, 2);
    return { type: 'response', destHash, srcHash, mac, ciphertext: data.slice(4) };
}

// TXT_MSG layout: timestamp(4) + txt_type+attempt(1) + message(rest)
function decodeTxtMsgPayload(data) {
    if (data.length < 5) return { type: 'txt_msg', truncated: true };
    const timestamp = readU32(data, 0);
    const typeByte = data[4];
    const txtType = (typeByte >> 2) & 0x3F;
    const attempt = typeByte & 0x03;
    // Text starts at offset 5, no separator byte
    const message = data.slice(5);
    let msgStr = '';
    try {
        msgStr = new TextDecoder().decode(message);
    } catch (e) {
        msgStr = message.map(b => b.toString(16)).join(' ');
    }
    return { type: 'txt_msg', timestamp, txtType, attempt, text: msgStr };
}

function decodeAckPayload(data) {
    if (data.length < 4) return { type: 'ack', truncated: true };
    const checksum = readU32(data, 0);
    return { type: 'ack', checksum };
}

// ADVERT layout: pubkey(32) + timestamp(4 LE) + signature(64) + appdata(rest)
function decodeAdvertPayload(data) {
    if (data.length < 100) return { type: 'advert', truncated: true };
    const pubkey = data.slice(0, 32);
    // Timestamp is little-endian uint32 per spec
    const timestamp = readU32(data, 32);
    const signature = data.slice(36, 100);
    const appdata = data.slice(100);
    const appdataInfo = decodeAdvertAppdata(appdata);
    // Spread appdata fields at top level for test compatibility
    return { type: 'advert', pubkey, timestamp, signature, ...appdataInfo };
}

function decodeAdvertAppdata(data) {
    if (data.length < 1) return {};
    const flags = data[0];
    const result = { flags };
    let offset = 1;
    if (flags & 0x10) {
        if (offset + 8 <= data.length) {
            result.latitude = readU32(data, offset);
            result.longitude = readU32(data, offset + 4);
            offset += 8;
        }
    }
    if (flags & 0x80) {
        // Name is the rest of appdata after flags (and optional location)
        result.name = new TextDecoder().decode(data.slice(offset));
    }
    return result;
}

function decodeGrpTxtPayload(data) {
    if (data.length < 4) return { type: 'grp_txt', truncated: true };
    const channelHash = data[0];
    const mac = readU16(data, 1);
    return { type: 'grp_txt', channelHash, mac, ciphertext: data.slice(3) };
}

function decodeGrpDataPayload(data) {
    if (data.length < 4) return { type: 'grp_data', truncated: true };
    const channelHash = data[0];
    const mac = readU16(data, 1);
    return { type: 'grp_data', channelHash, mac, ciphertext: data.slice(3) };
}

function decodeAnonReqPayload(data) {
    if (data.length < 34) return { type: 'anon_req', truncated: true };
    const destHash = data[0];
    const pubkey = data.slice(1, 33);
    const mac = readU16(data, 33);
    return { type: 'anon_req', destHash, pubkey, mac, ciphertext: data.slice(35) };
}

function decodePathPayload(data) {
    if (data.length < 1) return { type: 'path', truncated: true };
    const pathLen = data[0];
    const path = data.slice(1, 1 + pathLen);
    return { type: 'path', pathLen, path };
}

// TRACE layout: timestamp(4) + snr_count(1) + snr_values(snr_count int8 bytes)
function decodeTracePayload(data) {
    if (data === undefined || data === null || data.length < 5) {
        return { type: 'trace', truncated: true, snrValues: [], snr_values: [], snrCount: 0, snr_count: 0 };
    }
    const timestamp = readU32(data, 0);
    const snrCount = data[4];
    // Validate we have enough bytes for all SNR values
    if (data.length < 5 + snrCount) {
        return { type: 'trace', truncated: true, snrValues: [], snr_values: [], snrCount: snrCount, snr_count: snrCount };
    }
    const snrValues = [];
    for (let i = 0; i < snrCount; i++) {
        // Read as int8 (sign-extend)
        const raw = data[5 + i];
        snrValues.push(raw > 127 ? raw - 256 : raw);
    }
    return {
        type: 'trace',
        timestamp,
        snrCount,
        snr_count: snrCount,
        snrValues,
        snr_values: snrValues
    };
}

function decodeMultipartPayload(data) {
    if (data.length < 2) return { type: 'multipart', truncated: true };
    const flags = data[0];
    const subType = (flags >> 4) & 0x0F;
    const partNumber = flags & 0x0F;
    const totalParts = data[1];
    return { type: 'multipart', subType, partNumber, totalParts, data: data.slice(2) };
}

function decodeControlPayload(data) {
    if (data.length < 1) return { type: 'control', truncated: true };
    const flags = data[0];
    const subType = (flags >> 4) & 0x0F;
    return { type: 'control', subType, data: data.slice(1) };
}

// Encode a structured object into a raw MeshCore packet
export function encodePacket(obj) {
    const chunks = [];

    // Build header byte
    let header = 0;
    header |= (obj.version || 0) << HEADER_VERSION_SHIFT;
    header |= (obj.payloadType || 0) << HEADER_PAYLOAD_SHIFT;
    header |= (obj.routeType || 0) << HEADER_ROUTE_SHIFT;
    chunks.push(new Uint8Array([header]));

    // Transport codes (optional)
    if (obj.routeType === ROUTE_TYPE_TRANSPORT_FLOOD ||
        obj.routeType === ROUTE_TYPE_TRANSPORT_DIRECT) {
        const tc = new Uint8Array(4);
        writeU16(tc, 0, obj.transportCode1 || 0);
        writeU16(tc, 2, obj.transportCode2 || 0);
        chunks.push(tc);
    }

    // Path length byte
    const hopCount = obj.path ? obj.path.length : 0;
    const hashSize = obj.hashSize || 1;
    const hashSizeCode = hashSize - 1;
    let pathLenByte;
    if (hopCount === 64) {
        pathLenByte = 0x40;
    } else {
        pathLenByte = (hashSizeCode << PATH_HASH_SIZE_SHIFT) | (hopCount & PATH_HOP_COUNT_MASK);
    }
    chunks.push(new Uint8Array([pathLenByte]));

    // Path
    if (hopCount > 0) {
        const pathBytes = new Uint8Array(hopCount * hashSize);
        for (let i = 0; i < hopCount; i++) {
            const hashOffset = i * hashSize;
            if (hashSize === 1) {
                pathBytes[hashOffset] = obj.path[i];
            } else if (hashSize === 2) {
                writeBE16(pathBytes, hashOffset, obj.path[i]);
            } else if (hashSize === 3) {
                writeBE24(pathBytes, hashOffset, obj.path[i]);
            }
        }
        chunks.push(pathBytes);
    }

    // Payload
    if (obj.payload) {
        if (typeof obj.payload === 'string') {
            // TXT_MSG: encode as timestamp + type byte + text
            const timestamp = obj.timestamp || Math.floor(Date.now() / 1000);
            const payloadBytes = new Uint8Array(5 + obj.payload.length);
            writeU32(payloadBytes, 0, timestamp);
            payloadBytes[4] = 0x00; // txt_type=0 (plain text), attempt=0
            const textBytes = new TextEncoder().encode(obj.payload);
            payloadBytes.set(textBytes, 5);
            chunks.push(payloadBytes);
        } else if (typeof obj.payload === 'object') {
            const encoded = encodePayload(obj.payloadType, obj.version, obj.payload);
            chunks.push(encoded);
        } else {
            chunks.push(toBytes(obj.payload));
        }
    }

    return concatBytes(chunks);
}

// Encode payload based on type
function encodePayload(type, version, payload) {
    switch (type) {
        case PAYLOAD_TYPE_REQ:
            return encodeReqPayload(version, payload);
        case PAYLOAD_TYPE_RESPONSE:
            return encodeResponsePayload(payload);
        case PAYLOAD_TYPE_TXT_MSG:
            return encodeTxtMsgPayload(payload);
        case PAYLOAD_TYPE_ACK:
            return encodeAckPayload(payload);
        case PAYLOAD_TYPE_ADVERT:
            return encodeAdvertPayload(payload);
        case PAYLOAD_TYPE_GRP_TXT:
            return encodeGrpTxtPayload(payload);
        case PAYLOAD_TYPE_GRP_DATA:
            return encodeGrpDataPayload(payload);
        case PAYLOAD_TYPE_ANON_REQ:
            return encodeAnonReqPayload(payload);
        case PAYLOAD_TYPE_PATH:
            return encodePathPayload(payload);
        case PAYLOAD_TYPE_TRACE:
            return encodeTracePayload(payload);
        case PAYLOAD_TYPE_MULTIPART:
            return encodeMultipartPayload(payload);
        case PAYLOAD_TYPE_CONTROL:
            return encodeControlPayload(payload);
        case PAYLOAD_TYPE_RAW_CUSTOM:
            return toBytes(payload.data);
        default:
            return toBytes(payload);
    }
}

function encodeReqPayload(version, payload) {
    const bytes = new Uint8Array(4 + (payload.ciphertext ? payload.ciphertext.length : 0));
    bytes[0] = payload.destHash || 0;
    bytes[1] = payload.srcHash || 0;
    writeU16(bytes, 2, payload.mac || 0);
    if (payload.ciphertext) {
        const ct = toBytes(payload.ciphertext);
        bytes.set(ct, 4);
    }
    return bytes;
}

function encodeResponsePayload(payload) {
    const bytes = new Uint8Array(4 + (payload.ciphertext ? payload.ciphertext.length : 0));
    bytes[0] = payload.destHash || 0;
    bytes[1] = payload.srcHash || 0;
    writeU16(bytes, 2, payload.mac || 0);
    if (payload.ciphertext) {
        const ct = toBytes(payload.ciphertext);
        bytes.set(ct, 4);
    }
    return bytes;
}

// TXT_MSG encode: timestamp(4) + txt_type+attempt(1) + text(rest)
function encodeTxtMsgPayload(payload) {
    const text = typeof payload === 'string' ? payload : (payload.text || '');
    const timestamp = payload.timestamp || Math.floor(Date.now() / 1000);
    const txtType = payload.txtType || 0;
    const attempt = payload.attempt || 0;
    const textBytes = new TextEncoder().encode(text);
    const bytes = new Uint8Array(5 + textBytes.length);
    writeU32(bytes, 0, timestamp);
    bytes[4] = (txtType << 2) | attempt;
    bytes.set(textBytes, 5);
    return bytes;
}

function encodeAckPayload(payload) {
    const bytes = new Uint8Array(4);
    writeU32(bytes, 0, payload.checksum || 0);
    return bytes;
}

// ADVERT encode: pubkey(32) + timestamp(4 LE) + signature(64) + appdata(rest)
// Handles both appdata object and direct payload fields (flags, name, latitude, longitude)
function encodeAdvertPayload(payload) {
    const pubkey = payload.pubkey || new Uint8Array(32);
    const timestamp = payload.timestamp || Math.floor(Date.now() / 1000);
    const signature = payload.signature || new Uint8Array(64);

    // Determine flags: prefer appdata.flags, then payload.flags, then infer
    let flags = 0;
    if (payload.appdata && payload.appdata.flags !== undefined) {
        flags = payload.appdata.flags;
    } else if (payload.flags !== undefined) {
        flags = payload.flags;
    }

    // Determine name: prefer appdata.name, then payload.name
    let name = '';
    if (payload.appdata && payload.appdata.name) {
        name = payload.appdata.name;
    } else if (payload.name) {
        name = payload.name;
    }

    // Determine location: prefer appdata fields, then payload fields
    let latitude = undefined;
    let longitude = undefined;
    if (payload.appdata) {
        latitude = payload.appdata.latitude;
        longitude = payload.appdata.longitude;
    } else {
        latitude = payload.latitude;
        longitude = payload.longitude;
    }

    // Set flags based on presence of fields (always OR in name/location flags)
    if (name) flags |= 0x80;
    if (latitude !== undefined) flags |= 0x10;

    // Build appdata bytes
    let appdataBytes = new Uint8Array(1);
    appdataBytes[0] = flags;
    let offset = 1;
    if (flags & 0x10) {
        const locBytes = new Uint8Array(8);
        writeU32(locBytes, 0, latitude || 0);
        writeU32(locBytes, 4, longitude || 0);
        const combined = new Uint8Array(1 + 8);
        combined[0] = appdataBytes[0];
        combined.set(locBytes, 1);
        appdataBytes = combined;
        offset = 9;
    }
    if (flags & 0x80 && name) {
        const nameBytes = new TextEncoder().encode(name);
        const combined = new Uint8Array(appdataBytes.length + nameBytes.length);
        combined.set(appdataBytes);
        combined.set(nameBytes, appdataBytes.length);
        appdataBytes = combined;
    }

    const totalLen = 32 + 4 + 64 + appdataBytes.length;
    const bytes = new Uint8Array(totalLen);
    bytes.set(pubkey, 0);
    writeU32(bytes, 32, timestamp);
    bytes.set(signature, 36);
    bytes.set(appdataBytes, 100);
    return bytes;
}

function encodeGrpTxtPayload(payload) {
    const bytes = new Uint8Array(3 + (payload.ciphertext ? payload.ciphertext.length : 0));
    bytes[0] = payload.channelHash || 0;
    writeU16(bytes, 1, payload.mac || 0);
    if (payload.ciphertext) {
        const ct = toBytes(payload.ciphertext);
        bytes.set(ct, 3);
    }
    return bytes;
}

function encodeGrpDataPayload(payload) {
    const bytes = new Uint8Array(3 + (payload.ciphertext ? payload.ciphertext.length : 0));
    bytes[0] = payload.channelHash || 0;
    writeU16(bytes, 1, payload.mac || 0);
    if (payload.ciphertext) {
        const ct = toBytes(payload.ciphertext);
        bytes.set(ct, 3);
    }
    return bytes;
}

function encodeAnonReqPayload(payload) {
    const pubkey = payload.pubkey || new Uint8Array(32);
    const bytes = new Uint8Array(35 + (payload.ciphertext ? payload.ciphertext.length : 0));
    bytes[0] = payload.destHash || 0;
    bytes.set(pubkey, 1);
    writeU16(bytes, 33, payload.mac || 0);
    if (payload.ciphertext) {
        const ct = toBytes(payload.ciphertext);
        bytes.set(ct, 35);
    }
    return bytes;
}

function encodePathPayload(payload) {
    const path = payload.path || new Uint8Array(0);
    const bytes = new Uint8Array(1 + path.length);
    bytes[0] = path.length;
    bytes.set(path, 1);
    return bytes;
}

// TRACE encode: timestamp(4) + snr_count(1) + snr_values(snr_count int8 bytes)
function encodeTracePayload(payload) {
    const timestamp = payload.timestamp || Math.floor(Date.now() / 1000);
    // Support both snrValues (camelCase) and snr_values (snake_case)
    let snrValues = payload.snrValues;
    if (snrValues === undefined) {
        snrValues = payload.snr_values;
    }
    if (snrValues === undefined) {
        snrValues = [];
    }
    const bytes = new Uint8Array(5 + snrValues.length);
    writeU32(bytes, 0, timestamp);
    bytes[4] = snrValues.length;
    for (let i = 0; i < snrValues.length; i++) {
        // Write as int8 (two's complement)
        const val = snrValues[i];
        bytes[5 + i] = val < 0 ? val + 256 : val;
    }
    return bytes;
}

function encodeMultipartPayload(payload) {
    const subType = payload.subType || 0;
    const partNumber = payload.partNumber || 0;
    const totalParts = payload.totalParts || 1;
    const data = payload.data || new Uint8Array(0);
    const bytes = new Uint8Array(2 + data.length);
    bytes[0] = (subType << 4) | partNumber;
    bytes[1] = totalParts;
    bytes.set(data, 2);
    return bytes;
}

function encodeControlPayload(payload) {
    const subType = payload.subType || 0;
    const data = payload.data || new Uint8Array(0);
    const bytes = new Uint8Array(1 + data.length);
    bytes[0] = (subType << 4);
    bytes.set(data, 1);
    return bytes;
}

function concatBytes(chunks) {
    let totalLength = 0;
    for (const chunk of chunks) {
        totalLength += chunk.length;
    }
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.length;
    }
    return result;
}

// Compute a simple hash for duplicate detection
export function hashPacket(bytes) {
    bytes = toBytes(bytes);
    let hash = 0;
    for (let i = 0; i < bytes.length; i++) {
        hash = ((hash << 5) - hash + bytes[i]) | 0;
    }
    return hash;
}

// Format a decoded packet for display
export function formatPacket(packet) {
    const lines = [];
    lines.push(`Header: 0x${packet.raw[0].toString(16)} (v${packet.version} ${packet.routeName} ${packet.payloadName})`);
    if (packet.transportCode1 !== undefined) {
        lines.push(`Transport: tc1=${packet.transportCode1} tc2=${packet.transportCode2}`);
    }
    lines.push(`Path: ${packet.hopCount} hops (hash_size=${packet.hashSize})`);
    if (packet.path.length > 0) {
        lines.push(`  Nodes: ${packet.path.map(h => h.toString(16)).join(' ')}`);
    }
    lines.push(`Payload: ${packet.payloadLength} bytes`);
    return lines.join('\n');
}
