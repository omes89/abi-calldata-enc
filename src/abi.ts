export type AbiParameter = { name: string; type: string };

export type AbiFunction = { type: "function"; name: string; inputs: AbiParameter[] };

export class AbiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AbiError";
  }
}

const MASK = (1n << 64n) - 1n;
const RATE = 136;
const MODULUS = 1n << 256n;
const WORD_HEX = 64;

const ROUND_CONSTANTS: bigint[] = [
  0x0000000000000001n,
  0x0000000000008082n,
  0x800000000000808an,
  0x8000000080008000n,
  0x000000000000808bn,
  0x0000000080000001n,
  0x8000000080008081n,
  0x8000000000008009n,
  0x000000000000008an,
  0x0000000000000088n,
  0x0000000080008009n,
  0x000000008000000an,
  0x000000008000808bn,
  0x800000000000008bn,
  0x8000000000008089n,
  0x8000000000008003n,
  0x8000000000008002n,
  0x8000000000000080n,
  0x000000000000800an,
  0x800000008000000an,
  0x8000000080008081n,
  0x8000000000008080n,
  0x0000000080000001n,
  0x8000000080008008n,
];

const ROTATION: number[][] = [
  [0, 36, 3, 41, 18],
  [1, 44, 10, 45, 2],
  [62, 6, 43, 15, 61],
  [28, 55, 25, 21, 56],
  [27, 20, 39, 8, 14],
];

function rotateLeft(value: bigint, shift: number): bigint {
  if (shift === 0) return value;
  const bits = BigInt(shift);
  return ((value << bits) | (value >> (64n - bits))) & MASK;
}

function permute(state: bigint[]): void {
  const columns = new Array<bigint>(5).fill(0n);
  const lanes = new Array<bigint>(25).fill(0n);
  for (let round = 0; round < 24; round += 1) {
    for (let x = 0; x < 5; x += 1) {
      columns[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
    }
    for (let x = 0; x < 5; x += 1) {
      const delta = columns[(x + 4) % 5] ^ rotateLeft(columns[(x + 1) % 5], 1);
      for (let y = 0; y < 5; y += 1) {
        state[x + 5 * y] ^= delta;
      }
    }
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) {
        lanes[y + 5 * ((2 * x + 3 * y) % 5)] = rotateLeft(state[x + 5 * y], ROTATION[x][y]);
      }
    }
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) {
        const index = x + 5 * y;
        const next = ((x + 1) % 5) + 5 * y;
        const last = ((x + 2) % 5) + 5 * y;
        state[index] = lanes[index] ^ (~lanes[next] & MASK & lanes[last]);
      }
    }
    state[0] ^= ROUND_CONSTANTS[round];
  }
}

export function keccak256(input: Uint8Array): Uint8Array {
  const state = new Array<bigint>(25).fill(0n);
  const blocks = Math.floor(input.length / RATE) + 1;
  const padded = new Uint8Array(blocks * RATE);
  padded.set(input);
  padded[input.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;
  for (let offset = 0; offset < padded.length; offset += RATE) {
    for (let lane = 0; lane < RATE / 8; lane += 1) {
      let value = 0n;
      for (let byte = 7; byte >= 0; byte -= 1) {
        value = (value << 8n) | BigInt(padded[offset + lane * 8 + byte]);
      }
      state[lane] ^= value;
    }
    permute(state);
  }
  const digest = new Uint8Array(32);
  for (let lane = 0; lane < 4; lane += 1) {
    let value = state[lane];
    for (let byte = 0; byte < 8; byte += 1) {
      digest[lane * 8 + byte] = Number(value & 0xffn);
      value >>= 8n;
    }
  }
  return digest;
}

export function toHex(bytes: Uint8Array): string {
  return "0x" + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function selectorOf(signature: string): string {
  return toHex(keccak256(new TextEncoder().encode(signature))).slice(0, 10);
}

export function signatureOf(fn: AbiFunction): string {
  return `${fn.name}(${fn.inputs.map((input) => input.type).join(",")})`;
}

export function parseAbi(source: string): AbiFunction[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new AbiError("ABI source is not valid JSON");
  }
  if (!Array.isArray(parsed)) throw new AbiError("ABI root must be an array");
  const functions: AbiFunction[] = [];
  for (const entry of parsed) {
    const record = entry as Record<string, unknown>;
    if (!record || record.type !== "function") continue;
    if (typeof record.name !== "string") throw new AbiError("function entry is missing a name");
    const raw = Array.isArray(record.inputs) ? record.inputs : [];
    const inputs = raw.map((item) => {
      const param = item as Record<string, unknown>;
      if (!param || typeof param.type !== "string") {
        throw new AbiError("ABI parameter is missing a type");
      }
      return { name: typeof param.name === "string" ? param.name : "", type: param.type };
    });
    functions.push({ type: "function", name: record.name, inputs });
  }
  if (functions.length === 0) throw new AbiError("ABI contains no function entries");
  return functions;
}

export function findFunction(functions: AbiFunction[], name: string): AbiFunction {
  const matches = functions.filter((fn) => fn.name === name);
  if (matches.length === 0) throw new AbiError(`function not found: ${name}`);
  if (matches.length > 1) throw new AbiError(`function name is overloaded: ${name}`);
  return matches[0];
}

type Chunk = { dynamic: boolean; data: string };

function word(value: bigint): string {
  const normalized = ((value % MODULUS) + MODULUS) % MODULUS;
  return normalized.toString(16).padStart(WORD_HEX, "0");
}

function packBytes(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex.padEnd(Math.ceil(hex.length / WORD_HEX) * WORD_HEX, "0");
}

function parseHexBytes(raw: string): Uint8Array {
  const body = raw.startsWith("0x") || raw.startsWith("0X") ? raw.slice(2) : raw;
  if (body.length % 2 !== 0 || /[^0-9a-fA-F]/.test(body)) {
    throw new AbiError(`invalid hex value: ${raw}`);
  }
  const bytes = new Uint8Array(body.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(body.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function parseList(raw: string, type: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AbiError(`array argument for ${type} must be JSON, got: ${raw}`);
  }
  if (!Array.isArray(parsed)) throw new AbiError(`array argument for ${type} must be a JSON array`);
  return parsed.map((item) => String(item));
}

function encodeSequence(chunks: Chunk[]): string {
  const headSize = chunks.length * 32;
  let head = "";
  let tail = "";
  for (const chunk of chunks) {
    if (chunk.dynamic) {
      head += word(BigInt(headSize + tail.length / 2));
      tail += chunk.data;
    } else {
      head += chunk.data;
    }
  }
  return head + tail;
}

function encodeValue(type: string, raw: string): Chunk {
  if (type.endsWith("[]")) {
    const base = type.slice(0, -2);
    if (base.endsWith("[]")) throw new AbiError(`nested array type is not supported: ${type}`);
    const items = parseList(raw, type);
    const encoded = items.map((item) => encodeValue(base, item));
    return { dynamic: true, data: word(BigInt(items.length)) + encodeSequence(encoded) };
  }
  if (type === "bytes" || type === "string") {
    const bytes = type === "bytes" ? parseHexBytes(raw) : new TextEncoder().encode(raw);
    return { dynamic: true, data: word(BigInt(bytes.length)) + packBytes(bytes) };
  }
  if (type === "bool") {
    const normalized = raw.trim().toLowerCase();
    if (normalized !== "true" && normalized !== "false") {
      throw new AbiError(`bool argument must be true or false, got: ${raw}`);
    }
    return { dynamic: false, data: word(normalized === "true" ? 1n : 0n) };
  }
  if (type === "address") {
    const trimmed = raw.trim();
    const body = trimmed.startsWith("0x") || trimmed.startsWith("0X") ? trimmed.slice(2) : trimmed;
    if (body.length !== 40 || /[^0-9a-fA-F]/.test(body)) {
      throw new AbiError(`invalid address: ${raw}`);
    }
    return { dynamic: false, data: body.toLowerCase().padStart(WORD_HEX, "0") };
  }
  const integerMatch = /^(u?)int(\d+)?$/.exec(type);
  if (integerMatch) {
    const signed = integerMatch[1] === "";
    const bits = integerMatch[2] === undefined ? 256 : Number(integerMatch[2]);
    return { dynamic: false, data: word(parseInteger(raw, signed, bits, type)) };
  }
  const fixedBytes = /^bytes(\d+)$/.exec(type);
  if (fixedBytes) {
    const size = Number(fixedBytes[1]);
    const bytes = parseHexBytes(raw);
    if (bytes.length !== size) {
      throw new AbiError(`${type} expects ${size} bytes, got ${bytes.length}`);
    }
    return { dynamic: false, data: packBytes(bytes) };
  }
  throw new AbiError(`unsupported type: ${type}`);
}

function parseInteger(raw: string, signed: boolean, bits: number, type: string): bigint {
  let value: bigint;
  try {
    value = BigInt(raw.trim());
  } catch {
    throw new AbiError(`invalid integer for ${type}: ${raw}`);
  }
  if (signed) {
    const bound = 1n << BigInt(bits - 1);
    if (value < -bound || value >= bound) throw new AbiError(`value out of range for ${type}: ${raw}`);
    return value < 0n ? MODULUS + value : value;
  }
  if (value < 0n || value >= 1n << BigInt(bits)) {
    throw new AbiError(`value out of range for ${type}: ${raw}`);
  }
  return value;
}

export function encodeCalldata(fn: AbiFunction, args: string[]): string {
  if (args.length !== fn.inputs.length) {
    throw new AbiError(`${signatureOf(fn)} expects ${fn.inputs.length} arguments, got ${args.length}`);
  }
  const chunks = fn.inputs.map((input, index) => encodeValue(input.type, args[index]));
  return selectorOf(signatureOf(fn)) + encodeSequence(chunks);
}
