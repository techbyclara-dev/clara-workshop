// MeshCore protocol constants
// Byte-exact values from MeshCore firmware v1.12.0+ documentation

// Header field masks and shifts
export const HEADER_ROUTE_MASK = 0x03;
export const HEADER_PAYLOAD_MASK = 0x3C;
export const HEADER_VERSION_MASK = 0xC0;
export const HEADER_ROUTE_SHIFT = 0;
export const HEADER_PAYLOAD_SHIFT = 2;
export const HEADER_VERSION_SHIFT = 6;

// Route types (bits 0-1 of header)
export const ROUTE_TYPE_TRANSPORT_FLOOD = 0x00;
export const ROUTE_TYPE_FLOOD = 0x01;
export const ROUTE_TYPE_DIRECT = 0x02;
export const ROUTE_TYPE_TRANSPORT_DIRECT = 0x03;

export const ROUTE_NAMES = {
    [ROUTE_TYPE_TRANSPORT_FLOOD]: "Transport Flood",
    [ROUTE_TYPE_FLOOD]: "Flood",
    [ROUTE_TYPE_DIRECT]: "Direct",
    [ROUTE_TYPE_TRANSPORT_DIRECT]: "Transport Direct"
};

// Payload types (bits 2-5 of header)
export const PAYLOAD_TYPE_REQ = 0x00;
export const PAYLOAD_TYPE_RESPONSE = 0x01;
export const PAYLOAD_TYPE_TXT_MSG = 0x02;
export const PAYLOAD_TYPE_ACK = 0x03;
export const PAYLOAD_TYPE_ADVERT = 0x04;
export const PAYLOAD_TYPE_GRP_TXT = 0x05;
export const PAYLOAD_TYPE_GRP_DATA = 0x06;
export const PAYLOAD_TYPE_ANON_REQ = 0x07;
export const PAYLOAD_TYPE_PATH = 0x08;
export const PAYLOAD_TYPE_TRACE = 0x09;
export const PAYLOAD_TYPE_MULTIPART = 0x0A;
export const PAYLOAD_TYPE_CONTROL = 0x0B;
export const PAYLOAD_TYPE_RAW_CUSTOM = 0x0F;

export const PAYLOAD_NAMES = {
    [PAYLOAD_TYPE_REQ]: "REQ",
    [PAYLOAD_TYPE_RESPONSE]: "RESPONSE",
    [PAYLOAD_TYPE_TXT_MSG]: "TXT_MSG",
    [PAYLOAD_TYPE_ACK]: "ACK",
    [PAYLOAD_TYPE_ADVERT]: "ADVERT",
    [PAYLOAD_TYPE_GRP_TXT]: "GRP_TXT",
    [PAYLOAD_TYPE_GRP_DATA]: "GRP_DATA",
    [PAYLOAD_TYPE_ANON_REQ]: "ANON_REQ",
    [PAYLOAD_TYPE_PATH]: "PATH",
    [PAYLOAD_TYPE_TRACE]: "TRACE",
    [PAYLOAD_TYPE_MULTIPART]: "MULTIPART",
    [PAYLOAD_TYPE_CONTROL]: "CONTROL",
    [PAYLOAD_TYPE_RAW_CUSTOM]: "RAW_CUSTOM"
};

// Payload versions (bits 6-7 of header)
export const PAYLOAD_VERSION_1 = 0x00;
export const PAYLOAD_VERSION_2 = 0x01;
export const PAYLOAD_VERSION_3 = 0x02;
export const PAYLOAD_VERSION_4 = 0x03;

// Path encoding
export const PATH_HASH_SIZE_MASK = 0xC0;
export const PATH_HOP_COUNT_MASK = 0x3F;
export const PATH_HASH_SIZE_SHIFT = 6;
export const PATH_HASH_SIZE_1 = 0x00;
export const PATH_HASH_SIZE_2 = 0x01;
export const PATH_HASH_SIZE_3 = 0x02;
export const MAX_PATH_SIZE = 64;
export const MAX_PACKET_PAYLOAD = 184;
export const MAX_TRANS_UNIT = 255;

// KISS protocol constants
export const KISS_FEND = 0xC0;
export const KISS_FESC = 0xDB;
export const KISS_TFEND = 0xDC;
export const KISS_TFESC = 0xDD;

// KISS command types
export const KISS_CMD_DATA = 0x00;
export const KISS_CMD_TXDELAY = 0x01;
export const KISS_CMD_PERSISTENCE = 0x02;
export const KISS_CMD_SLOTTIME = 0x03;
export const KISS_CMD_TXTAIL = 0x04;
export const KISS_CMD_FULLDUPLEX = 0x05;
export const KISS_CMD_SETHARDWARE = 0x06;
export const KISS_CMD_RETURN = 0xFF;

// KISS response types
export const KISS_RESP_OK = 0xF0;
export const KISS_RESP_ERROR = 0xF1;
export const KISS_RESP_TXDONE = 0xF8;
export const KISS_RESP_RXMETA = 0xF9;

// KISS error codes
export const KISS_ERR_INVALID_LENGTH = 0x01;
export const KISS_ERR_INVALID_PARAM = 0x02;
export const KISS_ERR_NO_CALLBACK = 0x03;
export const KISS_ERR_MAC_FAILED = 0x04;
export const KISS_ERR_UNKNOWN_CMD = 0x05;
export const KISS_ERR_ENCRYPT_FAILED = 0x06;
export const KISS_ERR_TX_BUSY = 0x07;

// MeshCore SetHardware sub-commands
export const MC_GET_IDENTITY = 0x01;
export const MC_GET_RANDOM = 0x02;
export const MC_VERIFY_SIGNATURE = 0x03;
export const MC_SIGN_DATA = 0x04;
export const MC_ENCRYPT_DATA = 0x05;
export const MC_DECRYPT_DATA = 0x06;
export const MC_KEY_EXCHANGE = 0x07;
export const MC_HASH = 0x08;
export const MC_SET_RADIO = 0x09;
export const MC_SET_TX_POWER = 0x0A;
export const MC_GET_RADIO = 0x0B;
export const MC_GET_TX_POWER = 0x0C;
export const MC_GET_CURRENT_RSSI = 0x0D;
export const MC_IS_CHANNEL_BUSY = 0x0E;
export const MC_GET_AIRTIME = 0x0F;
export const MC_GET_NOISE_FLOOR = 0x10;
export const MC_GET_VERSION = 0x11;
export const MC_GET_STATS = 0x12;
export const MC_GET_BATTERY = 0x13;
export const MC_GET_MCU_TEMP = 0x14;
export const MC_GET_SENSORS = 0x15;
export const MC_GET_DEVICE_NAME = 0x16;
export const MC_PING = 0x17;
export const MC_REBOOT = 0x18;
export const MC_SET_SIGNAL_REPORT = 0x19;
export const MC_GET_SIGNAL_REPORT = 0x1A;

// MeshCore response codes (command | 0x80)
export const MC_RESP_IDENTITY = 0x81;
export const MC_RESP_RANDOM = 0x82;
export const MC_RESP_VERIFY = 0x83;
export const MC_RESP_SIGNATURE = 0x84;
export const MC_RESP_ENCRYPTED = 0x85;
export const MC_RESP_DECRYPTED = 0x86;
export const MC_RESP_SHARED_SECRET = 0x87;
export const MC_RESP_HASH = 0x88;
export const MC_RESP_RADIO = 0x8B;
export const MC_RESP_TXPOWER = 0x8C;
export const MC_RESP_CURRENT_RSSI = 0x8D;
export const MC_RESP_CHANNEL_BUSY = 0x8E;
export const MC_RESP_AIRTIME = 0x8F;
export const MC_RESP_NOISE_FLOOR = 0x90;
export const MC_RESP_VERSION = 0x91;
export const MC_RESP_STATS = 0x92;
export const MC_RESP_BATTERY = 0x93;
export const MC_RESP_MCU_TEMP = 0x94;
export const MC_RESP_SENSORS = 0x95;
export const MC_RESP_DEVICE_NAME = 0x96;
export const MC_RESP_PONG = 0x97;
export const MC_RESP_SIGNAL_REPORT = 0x9A;

// Generic KISS responses
export const MC_RESP_OK = 0xF0;
export const MC_RESP_ERROR = 0xF1;
export const MC_RESP_TXDONE = 0xF8;
export const MC_RESP_RXMETA = 0xF9;

// Error codes
export const MC_ERR_INVALID_LENGTH = 0x01;
export const MC_ERR_INVALID_PARAM = 0x02;
export const MC_ERR_NO_CALLBACK = 0x03;
export const MC_ERR_MAC_FAILED = 0x04;
export const MC_ERR_UNKNOWN_CMD = 0x05;
export const MC_ERR_ENCRYPT_FAILED = 0x06;
export const MC_ERR_TX_BUSY = 0x07;

// Stats sub-types
export const STATS_TYPE_CORE = 0;
export const STATS_TYPE_RADIO = 1;
export const STATS_TYPE_PACKETS = 2;

// Radio presets for airtime calculator
// Format: { name, frequency, bandwidth, spreadingFactor, codingRate, preambleSymbols }
export const RADIO_PRESETS = [
    { name: "SF7BW125", frequency: 868100000, bandwidth: 125000, spreadingFactor: 7, codingRate: 5, preambleSymbols: 8 },
    { name: "SF8BW125", frequency: 868100000, bandwidth: 125000, spreadingFactor: 8, codingRate: 5, preambleSymbols: 8 },
    { name: "SF9BW125", frequency: 868100000, bandwidth: 125000, spreadingFactor: 9, codingRate: 5, preambleSymbols: 8 },
    { name: "SF10BW125", frequency: 868100000, bandwidth: 125000, spreadingFactor: 10, codingRate: 5, preambleSymbols: 8 },
    { name: "SF11BW125", frequency: 868100000, bandwidth: 125000, spreadingFactor: 11, codingRate: 5, preambleSymbols: 8 },
    { name: "SF12BW125", frequency: 868100000, bandwidth: 125000, spreadingFactor: 12, codingRate: 5, preambleSymbols: 8 },
    { name: "SF7BW250", frequency: 868100000, bandwidth: 250000, spreadingFactor: 7, codingRate: 5, preambleSymbols: 8 },
    { name: "SF8BW250", frequency: 868100000, bandwidth: 250000, spreadingFactor: 8, codingRate: 5, preambleSymbols: 8 },
    { name: "SF9BW250", frequency: 868100000, bandwidth: 250000, spreadingFactor: 9, codingRate: 5, preambleSymbols: 8 },
    { name: "SF10BW250", frequency: 868100000, bandwidth: 250000, spreadingFactor: 10, codingRate: 5, preambleSymbols: 8 },
    { name: "SF7BW500", frequency: 868100000, bandwidth: 500000, spreadingFactor: 7, codingRate: 5, preambleSymbols: 8 },
    { name: "SF8BW500", frequency: 868100000, bandwidth: 500000, spreadingFactor: 8, codingRate: 5, preambleSymbols: 8 },
    { name: "SF9BW500", frequency: 868100000, bandwidth: 500000, spreadingFactor: 9, codingRate: 5, preambleSymbols: 8 },
    { name: "SF10BW500", frequency: 868100000, bandwidth: 500000, spreadingFactor: 10, codingRate: 5, preambleSymbols: 8 }
];
