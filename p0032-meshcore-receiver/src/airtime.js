// MeshCore Receiver Console - LoRa Airtime Calculator
// Implements the Semtech LoRa airtime formula for estimating transmission
// duration, duty cycle, and channel utilization. Supports all radio presets
// defined in constants.js.
//
// Formula reference: Semtech LoRa Modem Design Guide (UM1000)
//
// T_sym = 2^SF / BW
// T_payload = T_sym * (8 + max(PL + 12 - 4*SF, 0) * CR + 20) / 4  [explicit header]
// T_payload = T_sym * (8 + max(PL + 12 - 4*SF, 0) * CR) / 4      [implicit header]
// T_preamble = T_sym * (preamble_length + 4.25)
// T_total = T_preamble + T_payload

import { RADIO_PRESETS } from './constants.js';

/**
 * Calculate LoRa symbol time in seconds.
 * @param {number} spreadingFactor - Spreading factor (5-12)
 * @param {number} bandwidth - Bandwidth in Hz
 * @returns {number} Symbol time in seconds
 */
export function symbolTime(spreadingFactor, bandwidth) {
    if (spreadingFactor < 5 || spreadingFactor > 12) {
        throw new Error(`Invalid spreading factor: ${spreadingFactor} (must be 5-12)`);
    }
    if (bandwidth <= 0) {
        throw new Error(`Invalid bandwidth: ${bandwidth} Hz`);
    }
    return Math.pow(2, spreadingFactor) / bandwidth;
}

/**
 * Calculate LoRa payload airtime in seconds.
 * @param {number} spreadingFactor - Spreading factor (5-12)
 * @param {number} bandwidth - Bandwidth in Hz
 * @param {number} codingRate - Coding rate (5-8, representing 4/5 to 4/8)
 * @param {number} payloadBytes - Payload length in bytes
 * @param {boolean} implicitHeader - Use implicit header mode
 * @returns {number} Payload airtime in seconds
 */
export function payloadAirtime(spreadingFactor, bandwidth, codingRate, payloadBytes, implicitHeader = false) {
    if (codingRate < 5 || codingRate > 8) {
        throw new Error(`Invalid coding rate: ${codingRate} (must be 5-8)`);
    }
    if (payloadBytes < 0 || payloadBytes > 255) {
        throw new Error(`Invalid payload length: ${payloadBytes} bytes`);
    }

    const tSym = symbolTime(spreadingFactor, bandwidth);

    // Number of symbols for payload
    // Formula: ceil((8 + max(PL + 12 - 4*SF, 0) * CR + 20) / 4) for explicit header
    //          ceil((8 + max(PL + 12 - 4*SF, 0) * CR) / 4) for implicit header
    const numerator = 8 + Math.max(payloadBytes + 12 - 4 * spreadingFactor, 0) * codingRate;
    const explicitHeaderBits = implicitHeader ? 0 : 20;
    const numSymbols = Math.ceil((numerator + explicitHeaderBits) / 4);

    return tSym * numSymbols;
}

/**
 * Calculate LoRa preamble airtime in seconds.
 * @param {number} spreadingFactor - Spreading factor (5-12)
 * @param {number} bandwidth - Bandwidth in Hz
 * @param {number} preambleSymbols - Number of preamble symbols (default 8)
 * @returns {number} Preamble airtime in seconds
 */
export function preambleAirtime(spreadingFactor, bandwidth, preambleSymbols = 8) {
    const tSym = symbolTime(spreadingFactor, bandwidth);
    // Preamble includes 4.25 symbols of sync word
    return tSym * (preambleSymbols + 4.25);
}

/**
 * Calculate total LoRa transmission airtime in seconds.
 * @param {object} params - Transmission parameters
 * @param {number} params.spreadingFactor - Spreading factor (5-12)
 * @param {number} params.bandwidth - Bandwidth in Hz
 * @param {number} params.codingRate - Coding rate (5-8)
 * @param {number} params.payloadBytes - Payload length in bytes
 * @param {number} [params.preambleSymbols=8] - Preamble symbol count
 * @param {boolean} [params.implicitHeader=false] - Implicit header mode
 * @param {boolean} [params.crcEnabled=true] - CRC enabled
 * @returns {number} Total airtime in seconds
 */
export function calculateAirtime(params) {
    const {
        spreadingFactor,
        bandwidth,
        codingRate,
        payloadBytes,
        preambleSymbols = 8,
        implicitHeader = false,
        crcEnabled = true
    } = params;

    let total = preambleAirtime(spreadingFactor, bandwidth, preambleSymbols);
    total += payloadAirtime(spreadingFactor, bandwidth, codingRate, payloadBytes, implicitHeader);

    // CRC adds 2 bytes to payload
    if (crcEnabled) {
        // Recalculate payload airtime with CRC bytes
        total = preambleAirtime(spreadingFactor, bandwidth, preambleSymbols);
        total += payloadAirtime(spreadingFactor, bandwidth, codingRate, payloadBytes + 2, implicitHeader);
    }

    return total;
}

/**
 * Calculate airtime for a MeshCore packet using a radio preset.
 * @param {object} preset - Radio preset from RADIO_PRESETS
 * @param {number} payloadBytes - Payload length in bytes
 * @returns {number} Airtime in seconds
 */
export function airtimeForPreset(preset, payloadBytes) {
    return calculateAirtime({
        spreadingFactor: preset.spreadingFactor,
        bandwidth: preset.bandwidth,
        codingRate: preset.codingRate,
        payloadBytes: payloadBytes,
        preambleSymbols: preset.preambleLength,
        implicitHeader: preset.headerType === 0,
        crcEnabled: preset.crcEnabled
    });
}

/**
 * Calculate duty cycle percentage for a transmission.
 * @param {number} airtimeSeconds - Transmission duration in seconds
 * @param {number} periodSeconds - Time period in seconds (default 1s)
 * @returns {number} Duty cycle as percentage (0-100)
 */
export function dutyCycle(airtimeSeconds, periodSeconds = 1) {
    if (periodSeconds <= 0) {
        throw new Error('Period must be positive');
    }
    return (airtimeSeconds / periodSeconds) * 100;
}

/**
 * Estimate channel utilization from traffic statistics.
 * @param {object} stats - Traffic statistics
 * @param {number} stats.totalAirtime - Total transmission time in seconds
 * @param {number} stats.period - Observation period in seconds
 * @returns {number} Channel utilization as percentage (0-100)
 */
export function channelUtilization(stats) {
    if (stats.period <= 0) {
        throw new Error('Period must be positive');
    }
    return (stats.totalAirtime / stats.period) * 100;
}

/**
 * Get airtime estimates for all radio presets at a given payload size.
 * @param {number} payloadBytes - Payload length in bytes
 * @returns {Array<{name: string, airtime: number, dutyCycle: number}>}
 */
export function airtimeComparison(payloadBytes) {
    return RADIO_PRESETS.map(preset => {
        const airtime = airtimeForPreset(preset, payloadBytes);
        return {
            name: preset.name,
            airtime: airtime,
            airtimeMs: airtime * 1000,
            dutyCycle: dutyCycle(airtime)
        };
    });
}

/**
 * Format airtime for display.
 * @param {number} seconds - Airtime in seconds
 * @returns {string} Formatted string
 */
export function formatAirtime(seconds) {
    if (seconds < 0.001) {
        return `${Math.round(seconds * 1000000)} μs`;
    } else if (seconds < 1) {
        return `${Math.round(seconds * 1000)} ms`;
    } else {
        return `${seconds.toFixed(2)} s`;
    }
}
