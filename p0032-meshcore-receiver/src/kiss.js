// MeshCore KISS frame parser and builder
// Handles FEND/FESC byte stuffing, streaming reassembly, and frame parsing
// API: KissParser class with onFrame(callback) for frame completion

import {
    KISS_FEND, KISS_FESC, KISS_TFEND, KISS_TFESC,
    KISS_CMD_DATA, KISS_CMD_SETHARDWARE, KISS_CMD_RETURN,
    KISS_RESP_OK, KISS_RESP_ERROR, KISS_RESP_TXDONE, KISS_RESP_RXMETA,
    KISS_ERR_INVALID_LENGTH, KISS_ERR_INVALID_PARAM, KISS_ERR_NO_CALLBACK,
    KISS_ERR_MAC_FAILED, KISS_ERR_UNKNOWN_CMD, KISS_ERR_ENCRYPT_FAILED,
    KISS_ERR_TX_BUSY,
    MC_GET_IDENTITY, MC_GET_RANDOM, MC_VERIFY_SIGNATURE, MC_SIGN_DATA,
    MC_ENCRYPT_DATA, MC_DECRYPT_DATA, MC_KEY_EXCHANGE, MC_HASH,
    MC_SET_RADIO, MC_SET_TX_POWER, MC_GET_RADIO, MC_GET_TX_POWER,
    MC_GET_CURRENT_RSSI, MC_IS_CHANNEL_BUSY, MC_GET_AIRTIME, MC_GET_NOISE_FLOOR,
    MC_GET_VERSION, MC_GET_STATS, MC_GET_BATTERY, MC_GET_MCU_TEMP,
    MC_GET_SENSORS, MC_GET_DEVICE_NAME, MC_PING, MC_REBOOT,
    MC_SET_SIGNAL_REPORT, MC_GET_SIGNAL_REPORT,
    MC_RESP_IDENTITY, MC_RESP_RANDOM, MC_RESP_VERIFY, MC_RESP_SIGNATURE,
    MC_RESP_ENCRYPTED, MC_RESP_DECRYPTED, MC_RESP_SHARED_SECRET, MC_RESP_HASH,
    MC_RESP_RADIO, MC_RESP_TXPOWER, MC_RESP_CURRENT_RSSI, MC_RESP_CHANNEL_BUSY,
    MC_RESP_AIRTIME, MC_RESP_NOISE_FLOOR, MC_RESP_VERSION, MC_RESP_STATS,
    MC_RESP_BATTERY, MC_RESP_MCU_TEMP, MC_RESP_SENSORS, MC_RESP_DEVICE_NAME,
    MC_RESP_PONG, MC_RESP_SIGNAL_REPORT,
    STATS_TYPE_CORE, STATS_TYPE_RADIO, STATS_TYPE_PACKETS
} from './constants.js';

/**
 * Build a KISS frame with proper byte stuffing
 * @param {number} type - Frame type byte
 * @param {Uint8Array} data - Frame data
 * @returns {Uint8Array} Complete KISS frame
 */
export function buildFrame(type, data) {
    const result = [KISS_FEND, type];
    for (let i = 0; i < data.length; i++) {
        if (data[i] === KISS_FEND) {
            result.push(KISS_FESC, KISS_TFEND);
        } else if (data[i] === KISS_FESC) {
            result.push(KISS_FESC, KISS_TFESC);
        } else {
            result.push(data[i]);
        }
    }
    result.push(KISS_FEND);
    return new Uint8Array(result);
}

/**
 * Build a data frame for packet transmission
 * @param {Uint8Array} packet - Raw MeshCore packet
 * @returns {Uint8Array} KISS data frame
 */
export function buildDataFrame(packet) {
    return buildFrame(KISS_CMD_DATA, packet);
}

/**
 * Build a SetHardware frame for MeshCore commands
 * @param {number} subCommand - MeshCore sub-command
 * @param {Uint8Array} data - Command data
 * @returns {Uint8Array} KISS SetHardware frame
 */
export function buildSetHardwareFrame(subCommand, data) {
    const payload = new Uint8Array(data.length + 1);
    payload[0] = subCommand;
    payload.set(data, 1);
    return buildFrame(KISS_CMD_SETHARDWARE, payload);
}

/**
 * Parse a complete KISS frame (must start and end with FEND)
 * @param {Uint8Array} bytes - Complete frame bytes
 * @returns {{type: number, data: Uint8Array}} Parsed frame
 */
export function parseFrame(bytes) {
    if (bytes.length < 3 || bytes[0] !== KISS_FEND || bytes[bytes.length - 1] !== KISS_FEND) {
        throw new Error('Invalid KISS frame: missing FEND delimiters');
    }

    const type = bytes[1];
    const data = [];
    let i = 2;
    while (i < bytes.length - 1) {
        if (bytes[i] === KISS_FESC) {
            if (i + 1 >= bytes.length - 1) {
                throw new Error('Invalid KISS frame: incomplete escape sequence');
            }
            if (bytes[i + 1] === KISS_TFEND) {
                data.push(KISS_FEND);
            } else if (bytes[i + 1] === KISS_TFESC) {
                data.push(KISS_FESC);
            } else {
                throw new Error('Invalid KISS frame: unknown escape sequence');
            }
            i += 2;
        } else {
            data.push(bytes[i]);
            i++;
        }
    }

    return { type, data: new Uint8Array(data) };
}

/**
 * Streaming KISS parser that handles split and merged frames
 * Feed bytes incrementally; frames are emitted via onFrame callback
 */
export class KissParser {
    constructor() {
        this.buffer = [];
        this.inFrame = false;
        this.frameType = null;
        this.frameData = [];
        this.escaped = false;
        this._frameCallback = null;
    }

    /**
     * Register callback for complete frames
     * @param {function} callback - Called with {type, data} for each complete frame
     */
    onFrame(callback) {
        this._frameCallback = callback;
    }

    /**
     * Feed bytes to the parser
     * @param {Uint8Array} bytes - Input bytes
     */
    parse(bytes) {
        for (let i = 0; i < bytes.length; i++) {
            this._processByte(bytes[i]);
        }
    }

    _processByte(byte) {
        if (!this.inFrame) {
            if (byte === KISS_FEND) {
                this.inFrame = true;
                this.frameType = null;
                this.frameData = [];
                this.escaped = false;
            }
            return;
        }

        if (this.escaped) {
            this.escaped = false;
            if (byte === KISS_TFEND) {
                this.frameData.push(KISS_FEND);
            } else if (byte === KISS_TFESC) {
                this.frameData.push(KISS_FESC);
            } else {
                // Invalid escape sequence - reset
                this.inFrame = false;
            }
            return;
        }

        if (byte === KISS_FESC) {
            this.escaped = true;
            return;
        }

        if (byte === KISS_FEND) {
            // Frame complete
            if (this.frameType !== null && this._frameCallback) {
                this._frameCallback({
                    type: this.frameType,
                    data: new Uint8Array(this.frameData)
                });
            }
            this.inFrame = false;
            return;
        }

        if (this.frameType === null) {
            this.frameType = byte;
        } else {
            this.frameData.push(byte);
        }
    }
}

/**
 * Parse SetHardware response frame
 * @param {object} frame - Parsed KISS frame
 * @returns {object} Decoded response
 */
export function parseSetHardwareResponse(frame) {
    if (frame.type !== KISS_CMD_SETHARDWARE || frame.data.length < 1) {
        throw new Error('Invalid SetHardware response');
    }

    const subCommand = frame.data[0];
    const data = frame.data.slice(1);

    switch (subCommand) {
        case MC_RESP_IDENTITY:
            return { type: 'identity', publicKey: data };
        case MC_RESP_RANDOM:
            return { type: 'random', data };
        case MC_RESP_VERIFY:
            return { type: 'verify', valid: data[0] === 1 };
        case MC_RESP_SIGNATURE:
            return { type: 'signature', signature: data };
        case MC_RESP_ENCRYPTED:
            return { type: 'encrypted', mac: data.slice(0, 2), ciphertext: data.slice(2) };
        case MC_RESP_DECRYPTED:
            return { type: 'decrypted', plaintext: data };
        case MC_RESP_SHARED_SECRET:
            return { type: 'sharedSecret', sharedSecret: data };
        case MC_RESP_HASH:
            return { type: 'hash', hash: data };
        case MC_RESP_RADIO:
            return parseRadioConfig(data);
        case MC_RESP_TXPOWER:
            return { type: 'txPower', power: data[0] };
        case MC_RESP_CURRENT_RSSI:
            return { type: 'currentRssi', rssi: data[0] };
        case MC_RESP_CHANNEL_BUSY:
            return { type: 'channelBusy', busy: data[0] === 1 };
        case MC_RESP_AIRTIME:
            return { type: 'airtime', ms: readU32(data, 0) };
        case MC_RESP_NOISE_FLOOR:
            return { type: 'noiseFloor', dbm: readI16(data, 0) };
        case MC_RESP_VERSION:
            return { type: 'version', version: data[0] };
        case MC_RESP_STATS:
            return parseStatsFrame(data);
        case MC_RESP_BATTERY:
            return { type: 'battery', mv: readU16(data, 0) };
        case MC_RESP_MCU_TEMP:
            return { type: 'mcuTemp', temp: readI16(data, 0) / 10.0 };
        case MC_RESP_SENSORS:
            return { type: 'sensors', data };
        case MC_RESP_DEVICE_NAME:
            return { type: 'deviceName', name: new TextDecoder().decode(data) };
        case MC_RESP_PONG:
            return { type: 'pong' };
        case MC_RESP_SIGNAL_REPORT:
            return { type: 'signalReport', enabled: data[0] === 1 };
        case KISS_RESP_OK:
            return { type: 'ok' };
        case KISS_RESP_ERROR:
            return { type: 'error', code: data[0] };
        case KISS_RESP_TXDONE:
            return { type: 'txDone', success: data[0] === 1 };
        case KISS_RESP_RXMETA:
            return { type: 'rxMeta', snr: data[0] / 4.0, rssi: data[1] };
        default:
            return { type: 'unknown', subCommand, data };
    }
}

/**
 * Parse any response frame
 * @param {object} frame - Parsed KISS frame
 * @returns {object} Decoded response
 */
export function parseResponseFrame(frame) {
    if (frame.type === KISS_CMD_SETHARDWARE) {
        return parseSetHardwareResponse(frame);
    }
    return { type: 'data', data: frame.data };
}

/**
 * Parse stats frame data
 * @param {Uint8Array} data - Stats frame payload
 * @returns {object} Decoded stats
 */
export function parseStatsFrame(data) {
    if (data.length < 2) {
        throw new Error('Stats frame too short');
    }

    const statsType = data[1];
    switch (statsType) {
        case STATS_TYPE_CORE:
            return parseStatsCore(data);
        case STATS_TYPE_RADIO:
            return parseStatsRadio(data);
        case STATS_TYPE_PACKETS:
            return parseStatsPackets(data);
        default:
            throw new Error('Unknown stats type: ' + statsType);
    }
}

/**
 * Parse core stats (11 bytes)
 * @param {Uint8Array} data - Core stats frame
 * @returns {object} Core stats
 */
export function parseStatsCore(data) {
    if (data.length < 11) {
        throw new Error('Core stats frame too short');
    }
    return {
        type: 'core',
        battery_mv: readU16(data, 2),
        uptime_secs: readU32(data, 4),
        errors: readU16(data, 8),
        queue_len: data[10]
    };
}

/**
 * Parse radio stats (14 bytes)
 * @param {Uint8Array} data - Radio stats frame
 * @returns {object} Radio stats
 */
export function parseStatsRadio(data) {
    if (data.length < 14) {
        throw new Error('Radio stats frame too short');
    }
    return {
        type: 'radio',
        noise_floor: readI16(data, 2),
        last_rssi: data[4],
        last_snr: data[5] / 4.0,
        tx_air_secs: readU32(data, 6),
        rx_air_secs: readU32(data, 10)
    };
}

/**
 * Parse packet stats (26 or 30 bytes)
 * @param {Uint8Array} data - Packet stats frame
 * @returns {object} Packet stats
 */
export function parseStatsPackets(data) {
    if (data.length < 26) {
        throw new Error('Packet stats frame too short');
    }
    const result = {
        type: 'packets',
        recv: readU32(data, 2),
        sent: readU32(data, 6),
        flood_tx: readU32(data, 10),
        direct_tx: readU32(data, 14),
        flood_rx: readU32(data, 18),
        direct_rx: readU32(data, 22)
    };
    if (data.length >= 30) {
        result.recv_errors = readU32(data, 26);
    }
    return result;
}

/**
 * Build GetStats command
 * @param {number} subType - Stats sub-type (0=core, 1=radio, 2=packets)
 * @returns {Uint8Array} Command bytes
 */
export function buildGetStatsCommand(subType) {
    return new Uint8Array([MC_GET_STATS, subType]);
}

/**
 * Build SetRadio command data
 * @param {number} frequency - Frequency in Hz
 * @param {number} bandwidth - Bandwidth in Hz
 * @param {number} spreadingFactor - Spreading factor (5-12)
 * @param {number} codingRate - Coding rate (5-8)
 * @returns {Uint8Array} Command data
 */
export function buildSetRadioData(frequency, bandwidth, spreadingFactor, codingRate) {
    const data = new Uint8Array(10);
    writeU32(data, 0, frequency);
    writeU32(data, 4, bandwidth);
    data[8] = spreadingFactor;
    data[9] = codingRate;
    return data;
}

/**
 * Build SetTxPower command data
 * @param {number} powerDbm - Transmit power in dBm
 * @returns {Uint8Array} Command data
 */
export function buildSetTxPowerData(powerDbm) {
    return new Uint8Array([powerDbm]);
}

/**
 * Build GetRandom command data
 * @param {number} length - Number of random bytes (1-64)
 * @returns {Uint8Array} Command data
 */
export function buildGetRandomData(length) {
    return new Uint8Array([length]);
}

/**
 * Build GetSensors command data
 * @param {number} permissions - Permission bitmask
 * @returns {Uint8Array} Command data
 */
export function buildGetSensorsData(permissions) {
    return new Uint8Array([permissions]);
}

/**
 * Build SetSignalReport command data
 * @param {boolean} enable - Enable or disable signal reports
 * @returns {Uint8Array} Command data
 */
export function buildSetSignalReportData(enable) {
    return new Uint8Array([enable ? 1 : 0]);
}

/**
 * Parse SetHardware response data
 * @param {number} subCommand - Response sub-command
 * @param {Uint8Array} data - Response data
 * @returns {object} Parsed response
 */
export function parseSetHardwareResponseData(subCommand, data) {
    switch (subCommand) {
        case MC_RESP_IDENTITY:
            return { type: 'identity', publicKey: data };
        case MC_RESP_RANDOM:
            return { type: 'random', data };
        case MC_RESP_VERIFY:
            return { type: 'verify', valid: data[0] === 1 };
        case MC_RESP_SIGNATURE:
            return { type: 'signature', signature: data };
        case MC_RESP_ENCRYPTED:
            return { type: 'encrypted', mac: data.slice(0, 2), ciphertext: data.slice(2) };
        case MC_RESP_DECRYPTED:
            return { type: 'decrypted', plaintext: data };
        case MC_RESP_SHARED_SECRET:
            return { type: 'sharedSecret', sharedSecret: data };
        case MC_RESP_HASH:
            return { type: 'hash', hash: data };
        case MC_RESP_RADIO:
            return parseRadioConfig(data);
        case MC_RESP_TXPOWER:
            return { type: 'txPower', power: data[0] };
        case MC_RESP_CURRENT_RSSI:
            return { type: 'currentRssi', rssi: data[0] };
        case MC_RESP_CHANNEL_BUSY:
            return { type: 'channelBusy', busy: data[0] === 1 };
        case MC_RESP_AIRTIME:
            return { type: 'airtime', ms: readU32(data, 0) };
        case MC_RESP_NOISE_FLOOR:
            return { type: 'noiseFloor', dbm: readI16(data, 0) };
        case MC_RESP_VERSION:
            return { type: 'version', version: data[0] };
        case MC_RESP_STATS:
            return parseStatsFrame(data);
        case MC_RESP_BATTERY:
            return { type: 'battery', mv: readU16(data, 0) };
        case MC_RESP_MCU_TEMP:
            return { type: 'mcuTemp', temp: readI16(data, 0) / 10.0 };
        case MC_RESP_SENSORS:
            return { type: 'sensors', data };
        case MC_RESP_DEVICE_NAME:
            return { type: 'deviceName', name: new TextDecoder().decode(data) };
        case MC_RESP_PONG:
            return { type: 'pong' };
        case MC_RESP_SIGNAL_REPORT:
            return { type: 'signalReport', enabled: data[0] === 1 };
        case KISS_RESP_OK:
            return { type: 'ok' };
        case KISS_RESP_ERROR:
            return { type: 'error', code: data[0] };
        case KISS_RESP_TXDONE:
            return { type: 'txDone', success: data[0] === 1 };
        case KISS_RESP_RXMETA:
            return { type: 'rxMeta', snr: data[0] / 4.0, rssi: data[1] };
        default:
            return { type: 'unknown', subCommand, data };
    }
}

function parseRadioConfig(data) {
    if (data.length < 10) {
        throw new Error('Radio config data too short');
    }
    return {
        type: 'radio',
        frequency: readU32(data, 0),
        bandwidth: readU32(data, 4),
        spreadingFactor: data[8],
        codingRate: data[9]
    };
}

function readU16(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32(bytes, offset) {
    return (bytes[offset] | (bytes[offset + 1] << 8) |
            (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function readI16(bytes, offset) {
    const val = readU16(bytes, offset);
    return val > 32767 ? val - 65536 : val;
}

function writeU32(bytes, offset, value) {
    bytes[offset] = value & 0xFF;
    bytes[offset + 1] = (value >> 8) & 0xFF;
    bytes[offset + 2] = (value >> 16) & 0xFF;
    bytes[offset + 3] = (value >> 24) & 0xFF;
}
