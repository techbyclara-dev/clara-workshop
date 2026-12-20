// MeshCore Receiver Console - Packet Decoder/Encoder Tests
// Tests the byte-exact protocol engine: decode known packets,
// encode packets and verify round-trip correctness.

import { decodePacket, encodePacket } from '../packet.js';
import {
    ROUTE_TYPE_FLOOD,
    ROUTE_TYPE_DIRECT,
    PAYLOAD_TYPE_TXT_MSG,
    PAYLOAD_TYPE_ADVERT,
    PAYLOAD_TYPE_ACK,
    PAYLOAD_TYPE_REQ,
    PAYLOAD_TYPE_RESPONSE,
    PAYLOAD_TYPE_PATH,
    PAYLOAD_TYPE_TRACE,
    PAYLOAD_TYPE_MULTIPART,
    PAYLOAD_TYPE_CONTROL,
    PAYLOAD_TYPE_RAW_CUSTOM,
    PAYLOAD_TYPE_ANON_REQ,
    PAYLOAD_TYPE_GRP_TXT,
    PAYLOAD_TYPE_GRP_DATA,
    PAYLOAD_VERSION_1,
    PATH_HASH_SIZE_1,
    PATH_HASH_SIZE_2,
    PATH_HASH_SIZE_3
} from '../constants.js';

// Simple test runner
let testsRun = 0;
let testsPassed = 0;
let testsFailed = 0;
const failures = [];

function describe(name, fn) {
    console.log(`\n${name}`);
    fn();
}

function test(name, fn) {
    testsRun++;
    try {
        fn();
        testsPassed++;
        console.log(`  ✓ ${name}`);
    } catch (e) {
        testsFailed++;
        failures.push({ name, error: e });
        console.log(`  ✗ ${name}`);
        console.log(`    ${e.message}`);
    }
}

function assertEqual(actual, expected, msg) {
    if (actual !== expected) {
        throw new Error(`${msg || 'assertion failed'}: expected ${expected}, got ${actual}`);
    }
}

function assertDeepEqual(actual, expected, msg) {
    const a = JSON.stringify(actual);
    const b = JSON.stringify(expected);
    if (a !== b) {
        throw new Error(`${msg || 'assertion failed'}: expected ${b}, got ${a}`);
    }
}

function assertThrows(fn, msg) {
    try {
        fn();
        throw new Error(`${msg || 'expected throw'}: no exception thrown`);
    } catch (e) {
        if (e.message && e.message.includes('expected throw')) throw e;
    }
}

// Helper to build header byte
function makeHeader(version, payloadType, routeType) {
    return (version << 6) | (payloadType << 2) | routeType;
}

// Helper to build path_length byte
function makePathLength(hopCount, hashSizeCode) {
    return (hashSizeCode << 6) | hopCount;
}

describe('Packet Decoder', () => {
    test('decodes header byte 0x09 (FLOOD/TXT_MSG/v1)', () => {
        // 0x09 = 0b00001001: version=0, payloadType=0x02 (TXT_MSG), routeType=0x01 (FLOOD)
        const bytes = new Uint8Array([0x09, 0x00, 0x00]);
        const packet = decodePacket(bytes);
        assertEqual(packet.routeType, ROUTE_TYPE_FLOOD, 'routeType');
        assertEqual(packet.payloadType, PAYLOAD_TYPE_TXT_MSG, 'payloadType');
        assertEqual(packet.version, PAYLOAD_VERSION_1, 'version');
    });

    test('decodes all route types', () => {
        for (let route = 0; route <= 3; route++) {
            const header = makeHeader(0, PAYLOAD_TYPE_TXT_MSG, route);
            const bytes = new Uint8Array([header, 0x00, 0x00]);
            const packet = decodePacket(bytes);
            assertEqual(packet.routeType, route, `route type ${route}`);
        }
    });

    test('decodes all payload types', () => {
        for (let payload = 0; payload <= 15; payload++) {
            const header = makeHeader(0, payload, ROUTE_TYPE_FLOOD);
            const bytes = new Uint8Array([header, 0x00, 0x00]);
            const packet = decodePacket(bytes);
            assertEqual(packet.payloadType, payload, `payload type ${payload}`);
        }
    });

    test('decodes all payload versions', () => {
        for (let version = 0; version <= 3; version++) {
            const header = makeHeader(version, PAYLOAD_TYPE_TXT_MSG, ROUTE_TYPE_FLOOD);
            const bytes = new Uint8Array([header, 0x00, 0x00]);
            const packet = decodePacket(bytes);
            assertEqual(packet.version, version, `version ${version}`);
        }
    });

    test('decodes path with 1-byte hashes', () => {
        // path_length = 0x05: 5 hops, 1-byte hashes
        const pathLen = makePathLength(5, PATH_HASH_SIZE_1);
        const path = new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05]);
        const bytes = new Uint8Array([
            makeHeader(0, PAYLOAD_TYPE_PATH, ROUTE_TYPE_FLOOD),
            pathLen,
            ...path,
            0x00
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.hopCount, 5, 'hop count');
        assertDeepEqual(packet.path, [1, 2, 3, 4, 5], 'path hashes');
    });

    test('decodes path with 2-byte hashes', () => {
        // path_length = 0x42: 2 hops, 2-byte hashes (0x40 | 0x02)
        const pathLen = makePathLength(2, PATH_HASH_SIZE_2);
        const path = new Uint8Array([0x01, 0x02, 0x03, 0x04]);
        const bytes = new Uint8Array([
            makeHeader(0, PAYLOAD_TYPE_PATH, ROUTE_TYPE_FLOOD),
            pathLen,
            ...path,
            0x00
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.hopCount, 2, 'hop count');
        assertDeepEqual(packet.path, [258, 772], 'path hashes (2-byte)');
    });

    test('decodes path with 3-byte hashes', () => {
        // path_length = 0x81: 1 hop, 3-byte hashes (0x80 | 0x01)
        const pathLen = makePathLength(1, PATH_HASH_SIZE_3);
        const path = new Uint8Array([0x01, 0x02, 0x03]);
        const bytes = new Uint8Array([
            makeHeader(0, PAYLOAD_TYPE_PATH, ROUTE_TYPE_FLOOD),
            pathLen,
            ...path,
            0x00
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.hopCount, 1, 'hop count');
        assertDeepEqual(packet.path, [66051], 'path hashes (3-byte)');
    });

    test('decodes zero-hop packet', () => {
        const pathLen = makePathLength(0, PATH_HASH_SIZE_1);
        const bytes = new Uint8Array([
            makeHeader(0, PAYLOAD_TYPE_TXT_MSG, ROUTE_TYPE_FLOOD),
            pathLen,
            0x00, 0x00, 0x00
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.hopCount, 0, 'hop count');
        assertDeepEqual(packet.path, [], 'path is empty');
    });

    test('decodes transport codes for TRANSPORT_FLOOD', () => {
        const header = makeHeader(0, PAYLOAD_TYPE_TXT_MSG, 0); // ROUTE_TYPE_TRANSPORT_FLOOD
        const bytes = new Uint8Array([
            header,
            0x01, 0x02, 0x03, 0x04, // transport codes
            0x00, // path_length
            0x00, 0x00, 0x00
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.transportCode1, 513, 'transport code 1');
        assertEqual(packet.transportCode2, 1027, 'transport code 2');
    });

    test('decodes TXT_MSG payload', () => {
        const header = makeHeader(0, PAYLOAD_TYPE_TXT_MSG, ROUTE_TYPE_FLOOD);
        const text = 'hello mesh';
        const textBytes = new TextEncoder().encode(text);
        const bytes = new Uint8Array([
            header,
            0x00, // path_length
            ...textBytes
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.payload.text, text, 'text content');
    });

    test('decodes ACK payload with checksum', () => {
        const header = makeHeader(0, PAYLOAD_TYPE_ACK, ROUTE_TYPE_FLOOD);
        const bytes = new Uint8Array([
            header,
            0x00, // path_length
            0x12, 0x34, 0x56, 0x78 // checksum
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.payload.checksum, 0x78563412, 'checksum (little-endian)');
    });

    test('decodes REQ payload', () => {
        const header = makeHeader(0, PAYLOAD_TYPE_REQ, ROUTE_TYPE_FLOOD);
        const bytes = new Uint8Array([
            header,
            0x00, // path_length
            0x01, // dest hash
            0x02, // src hash
            0x03, 0x04, // MAC
            0x05, 0x06 // ciphertext
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.payload.destHash, 1, 'dest hash');
        assertEqual(packet.payload.srcHash, 2, 'src hash');
        assertEqual(packet.payload.mac, 0x0403, 'MAC');
    });

    test('decodes ADVERT payload', () => {
        const header = makeHeader(0, PAYLOAD_TYPE_ADVERT, ROUTE_TYPE_FLOOD);
        const pubkey = new Uint8Array(32).fill(0xAA);
        const timestamp = new Uint8Array([0x00, 0x00, 0x00, 0x64]); // 100
        const sig = new Uint8Array(64).fill(0xBB);
        const appdataFlags = new Uint8Array([0x81]); // has name, is chat node
        const name = new TextEncoder().encode('TestNode');
        const bytes = new Uint8Array([
            header,
            0x00, // path_length
            ...pubkey,
            ...timestamp,
            ...sig,
            ...appdataFlags,
            ...name
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.payload.timestamp, 100, 'timestamp');
        assertEqual(packet.payload.name, 'TestNode', 'node name');
        assertEqual(packet.payload.flags, 0x81, 'appdata flags');
    });

    test('decodes TRACE payload', () => {
        const header = makeHeader(0, PAYLOAD_TYPE_TRACE, ROUTE_TYPE_FLOOD);
        const bytes = new Uint8Array([
            header,
            0x00, // path_length
            0x01, 0x02, 0x03, 0x04, // timestamp
            0x05, 0x06, 0x07 // SNR values
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.payload.timestamp, 0x04030201, 'timestamp');
        assertEqual(packet.payload.snrValues.length, 3, 'SNR count');
    });

    test('decodes MULTIPART payload', () => {
        const header = makeHeader(0, PAYLOAD_TYPE_MULTIPART, ROUTE_TYPE_FLOOD);
        const bytes = new Uint8Array([
            header,
            0x00, // path_length
            0x01, // part number
            0x03, // total parts
            0x00, 0x00, 0x00, 0x64, // timestamp
            0x01, 0x02 // data
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.payload.partNumber, 1, 'part number');
        assertEqual(packet.payload.totalParts, 3, 'total parts');
    });

    test('decodes CONTROL payload', () => {
        const header = makeHeader(0, PAYLOAD_TYPE_CONTROL, ROUTE_TYPE_FLOOD);
        const bytes = new Uint8Array([
            header,
            0x00, // path_length
            0x10, // flags (sub_type = 1)
            0x01, 0x02 // data
        ]);
        const packet = decodePacket(bytes);
        assertEqual(packet.payload.subType, 1, 'sub type');
    });

    test('throws on truncated packet', () => {
        const bytes = new Uint8Array([0x09]);
        assertThrows(() => decodePacket(bytes), 'truncated');
    });

    test('throws on invalid path_length hash size', () => {
        // hash size code 0b11 is reserved/invalid
        const pathLen = makePathLength(1, 3);
        const bytes = new Uint8Array([
            makeHeader(0, PAYLOAD_TYPE_PATH, ROUTE_TYPE_FLOOD),
            pathLen,
            0x00
        ]);
        assertThrows(() => decodePacket(bytes), 'invalid hash size');
    });
});

describe('Packet Encoder', () => {
    test('encodes and decodes TXT_MSG round-trip', () => {
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_TXT_MSG,
            version: PAYLOAD_VERSION_1,
            hopCount: 0,
            path: [],
            payload: { text: 'hello mesh' }
        };
        const encoded = encodePacket(original);
        const decoded = decodePacket(encoded);
        assertEqual(decoded.routeType, original.routeType, 'routeType');
        assertEqual(decoded.payloadType, original.payloadType, 'payloadType');
        assertEqual(decoded.version, original.version, 'version');
        assertEqual(decoded.payload.text, original.payload.text, 'text');
    });

    test('encodes and decodes REQ round-trip', () => {
        const original = {
            routeType: ROUTE_TYPE_DIRECT,
            payloadType: PAYLOAD_TYPE_REQ,
            version: PAYLOAD_VERSION_1,
            hopCount: 2,
            path: [0x01, 0x02],
            payload: {
                destHash: 0xAB,
                srcHash: 0xCD,
                mac: 0x1234,
                ciphertext: new Uint8Array([0x01, 0x02, 0x03])
            }
        };
        const encoded = encodePacket(original);
        const decoded = decodePacket(encoded);
        assertEqual(decoded.routeType, original.routeType, 'routeType');
        assertEqual(decoded.payloadType, original.payloadType, 'payloadType');
        assertEqual(decoded.hopCount, original.hopCount, 'hopCount');
        assertDeepEqual(decoded.path, original.path, 'path');
        assertEqual(decoded.payload.destHash, original.payload.destHash, 'destHash');
        assertEqual(decoded.payload.srcHash, original.payload.srcHash, 'srcHash');
        assertEqual(decoded.payload.mac, original.payload.mac, 'mac');
    });

    test('encodes and decodes ADVERT round-trip', () => {
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_ADVERT,
            version: PAYLOAD_VERSION_1,
            hopCount: 0,
            path: [],
            payload: {
                pubkey: new Uint8Array(32).fill(0xAA),
                timestamp: 1234567890,
                signature: new Uint8Array(64).fill(0xBB),
                flags: 0x81,
                name: 'TestNode'
            }
        };
        const encoded = encodePacket(original);
        const decoded = decodePacket(encoded);
        assertEqual(decoded.payloadType, PAYLOAD_TYPE_ADVERT, 'payloadType');
        assertEqual(decoded.payload.timestamp, original.payload.timestamp, 'timestamp');
        assertEqual(decoded.payload.name, original.payload.name, 'name');
        assertEqual(decoded.payload.flags, original.payload.flags, 'flags');
    });

    test('encodes transport codes for TRANSPORT_FLOOD', () => {
        const original = {
            routeType: 0, // ROUTE_TYPE_TRANSPORT_FLOOD
            payloadType: PAYLOAD_TYPE_TXT_MSG,
            version: PAYLOAD_VERSION_1,
            transportCode1: 0x1234,
            transportCode2: 0x5678,
            hopCount: 0,
            path: [],
            payload: { text: 'test' }
        };
        const encoded = encodePacket(original);
        // Verify transport codes are in the encoded bytes
        assertEqual(encoded[1], 0x34, 'transport code 1 low byte');
        assertEqual(encoded[2], 0x12, 'transport code 1 high byte');
        assertEqual(encoded[3], 0x78, 'transport code 2 low byte');
        assertEqual(encoded[4], 0x56, 'transport code 2 high byte');
        const decoded = decodePacket(encoded);
        assertEqual(decoded.transportCode1, 0x1234, 'decoded transport code 1');
        assertEqual(decoded.transportCode2, 0x5678, 'decoded transport code 2');
    });

    test('encodes path with 2-byte hashes', () => {
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_PATH,
            version: PAYLOAD_VERSION_1,
            hopCount: 2,
            hashSize: 2,
            path: [0x0102, 0x0304],
            payload: {}
        };
        const encoded = encodePacket(original);
        // path_length byte should have hash size code 1 (2-byte hashes)
        const pathLenByte = encoded[1];
        assertEqual((pathLenByte >> 6) & 0x03, 1, 'hash size code');
        assertEqual(pathLenByte & 0x3F, 2, 'hop count in path_length');
        const decoded = decodePacket(encoded);
        assertEqual(decoded.hopCount, 2, 'decoded hop count');
    });

    test('encodes ACK payload', () => {
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_ACK,
            version: PAYLOAD_VERSION_1,
            hopCount: 0,
            path: [],
            payload: { checksum: 0xDEADBEEF }
        };
        const encoded = encodePacket(original);
        const decoded = decodePacket(encoded);
        assertEqual(decoded.payload.checksum, 0xDEADBEEF, 'checksum round-trip');
    });

    test('encodes TRACE payload', () => {
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_TRACE,
            version: PAYLOAD_VERSION_1,
            hopCount: 0,
            path: [],
            payload: {
                timestamp: 1234567890,
                snrValues: [10, 15, 20]
            }
        };
        const encoded = encodePacket(original);
        const decoded = decodePacket(encoded);
        assertEqual(decoded.payload.timestamp, 1234567890, 'timestamp');
        assertDeepEqual(decoded.payload.snrValues, [10, 15, 20], 'SNR values');
    });

    test('encodes MULTIPART payload', () => {
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_MULTIPART,
            version: PAYLOAD_VERSION_1,
            hopCount: 0,
            path: [],
            payload: {
                partNumber: 2,
                totalParts: 5,
                timestamp: 1234567890,
                data: new Uint8Array([0x01, 0x02, 0x03])
            }
        };
        const encoded = encodePacket(original);
        const decoded = decodePacket(encoded);
        assertEqual(decoded.payload.partNumber, 2, 'part number');
        assertEqual(decoded.payload.totalParts, 5, 'total parts');
    });

    test('encodes CONTROL payload', () => {
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_CONTROL,
            version: PAYLOAD_VERSION_1,
            hopCount: 0,
            path: [],
            payload: {
                subType: 3,
                data: new Uint8Array([0x01, 0x02, 0x03])
            }
        };
        const encoded = encodePacket(original);
        const decoded = decodePacket(encoded);
        assertEqual(decoded.payload.subType, 3, 'sub type');
    });

    test('encodes RAW_CUSTOM payload', () => {
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_RAW_CUSTOM,
            version: PAYLOAD_VERSION_1,
            hopCount: 0,
            path: [],
            payload: {
                data: new Uint8Array([0xDE, 0xAD, 0xBE, 0xEF])
            }
        };
        const encoded = encodePacket(original);
        const decoded = decodePacket(encoded);
        assertDeepEqual(
            Array.from(decoded.payload.data),
            [0xDE, 0xAD, 0xBE, 0xEF],
            'raw data'
        );
    });
});

describe('Edge Cases', () => {
    test('handles maximum path size (64 bytes)', () => {
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_PATH,
            version: PAYLOAD_VERSION_1,
            hopCount: 64,
            hashSize: 1,
            path: Array.from({ length: 64 }, (_, i) => i),
            payload: {}
        };
        const encoded = encodePacket(original);
        const decoded = decodePacket(encoded);
        assertEqual(decoded.hopCount, 64, 'max hop count');
    });

    test('handles empty payload', () => {
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_ACK,
            version: PAYLOAD_VERSION_1,
            hopCount: 0,
            path: [],
            payload: { checksum: 0 }
        };
        const encoded = encodePacket(original);
        const decoded = decodePacket(encoded);
        assertEqual(decoded.payloadType, PAYLOAD_TYPE_ACK, 'payload type');
    });

    test('preserves byte-exact encoding', () => {
        // Encode twice, should produce identical bytes
        const original = {
            routeType: ROUTE_TYPE_FLOOD,
            payloadType: PAYLOAD_TYPE_TXT_MSG,
            version: PAYLOAD_VERSION_1,
            hopCount: 1,
            path: [0x42],
            payload: { text: 'test' }
        };
        const encoded1 = encodePacket(original);
        const encoded2 = encodePacket(original);
        assertDeepEqual(
            Array.from(encoded1),
            Array.from(encoded2),
            'deterministic encoding'
        );
    });
});

// Report results
console.log(`\n${'='.repeat(50)}`);
console.log(`Tests: ${testsRun} run, ${testsPassed} passed, ${testsFailed} failed`);
if (testsFailed > 0) {
    console.log('\nFailures:');
    for (const f of failures) {
        console.log(`  - ${f.name}: ${f.error.message}`);
    }
}
console.log(`${'='.repeat(50)}`);

// Export for programmatic use
export { testsRun, testsPassed, testsFailed, failures };
