// Browser-side encryption for 그림일기 `.diary.enc` files (format "PDR1").
// Byte-compatible with the files the backend used to write, so existing diaries still open:
//   file      = "PDR1" + salt(16) + nonce(16) + tag(32) + ciphertext
//   sym_key   = SHA-256(password utf-8)
//   enc_key   = SHA-256(sym_key + ":enc:" + salt),  mac_key = SHA-256(sym_key + ":mac:" + salt)
//   keystream = SHA-256(enc_key + nonce + counter(8 bytes, big-endian)) per 32-byte block, XOR-ed
//   tag       = HMAC-SHA256(mac_key, "PDR1" + salt + nonce + ciphertext)
//   plaintext = UTF-8 JSON of the diary payload
// Pure synchronous JS (no WebCrypto), so it runs the same in the browser and in Node tests.

const MAGIC = new Uint8Array([0x50, 0x44, 0x52, 0x31]); // "PDR1"
const SALT_LEN = 16;
const NONCE_LEN = 16;
const TAG_LEN = 32;
const HEADER_LEN = MAGIC.length + SALT_LEN + NONCE_LEN + TAG_LEN;

export class DiaryDecryptionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DiaryDecryptionError';
  }
}

// ---------------------------------------------------------------- SHA-256

const K = Uint32Array.from([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const IV = Uint32Array.from([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);
const W = new Uint32Array(64);

function compress(H, data, offset) {
  for (let i = 0; i < 16; i++) {
    const j = offset + i * 4;
    W[i] = (data[j] << 24) | (data[j + 1] << 16) | (data[j + 2] << 8) | data[j + 3];
  }
  for (let i = 16; i < 64; i++) {
    const w15 = W[i - 15];
    const w2 = W[i - 2];
    const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
    const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
  }
  let a = H[0];
  let b = H[1];
  let c = H[2];
  let d = H[3];
  let e = H[4];
  let f = H[5];
  let g = H[6];
  let h = H[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + S1 + ch + K[i] + W[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) | 0;
  }
  H[0] = (H[0] + a) | 0;
  H[1] = (H[1] + b) | 0;
  H[2] = (H[2] + c) | 0;
  H[3] = (H[3] + d) | 0;
  H[4] = (H[4] + e) | 0;
  H[5] = (H[5] + f) | 0;
  H[6] = (H[6] + g) | 0;
  H[7] = (H[7] + h) | 0;
}

function stateToBytes(H, out = new Uint8Array(32)) {
  for (let i = 0; i < 8; i++) {
    out[i * 4] = H[i] >>> 24;
    out[i * 4 + 1] = (H[i] >>> 16) & 0xff;
    out[i * 4 + 2] = (H[i] >>> 8) & 0xff;
    out[i * 4 + 3] = H[i] & 0xff;
  }
  return out;
}

class Sha256 {
  constructor() {
    this.h = Uint32Array.from(IV);
    this.buf = new Uint8Array(64);
    this.bufLen = 0;
    this.total = 0;
  }

  update(data) {
    const len = data.length;
    let pos = 0;
    this.total += len;
    if (this.bufLen > 0) {
      const take = Math.min(64 - this.bufLen, len);
      this.buf.set(data.subarray(0, take), this.bufLen);
      this.bufLen += take;
      pos = take;
      if (this.bufLen === 64) {
        compress(this.h, this.buf, 0);
        this.bufLen = 0;
      }
    }
    while (pos + 64 <= len) {
      compress(this.h, data, pos);
      pos += 64;
    }
    if (pos < len) {
      this.buf.set(data.subarray(pos), 0);
      this.bufLen = len - pos;
    }
    return this;
  }

  digest() {
    const tailLen = this.bufLen + 9 <= 64 ? 64 : 128;
    const tail = new Uint8Array(tailLen);
    tail.set(this.buf.subarray(0, this.bufLen), 0);
    tail[this.bufLen] = 0x80;
    const bits = this.total * 8;
    const hi = Math.floor(bits / 0x100000000);
    const lo = bits >>> 0;
    tail[tailLen - 8] = hi >>> 24;
    tail[tailLen - 7] = (hi >>> 16) & 0xff;
    tail[tailLen - 6] = (hi >>> 8) & 0xff;
    tail[tailLen - 5] = hi & 0xff;
    tail[tailLen - 4] = lo >>> 24;
    tail[tailLen - 3] = (lo >>> 16) & 0xff;
    tail[tailLen - 2] = (lo >>> 8) & 0xff;
    tail[tailLen - 1] = lo & 0xff;
    for (let off = 0; off < tailLen; off += 64) compress(this.h, tail, off);
    return stateToBytes(this.h);
  }
}

export function sha256(...parts) {
  const hasher = new Sha256();
  parts.forEach((p) => hasher.update(p));
  return hasher.digest();
}

export function hmacSha256(key, ...parts) {
  const block = new Uint8Array(64);
  block.set(key.length > 64 ? sha256(key) : key, 0);
  const ipad = block.map((b) => b ^ 0x36);
  const opad = block.map((b) => b ^ 0x5c);
  const inner = new Sha256().update(ipad);
  parts.forEach((p) => inner.update(p));
  return sha256(opad, inner.digest());
}

// ---------------------------------------------------------------- PDR1

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function concatBytes(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  parts.forEach((p) => {
    out.set(p, off);
    off += p.length;
  });
  return out;
}

function randomBytes(len) {
  const out = new Uint8Array(len);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function deriveSymmetricKey(password) {
  const raw = encoder.encode(password || '');
  if (raw.length === 0) throw new Error('암호화용 사용자 암호를 입력해 주세요.');
  return sha256(raw);
}

function expandSubkeys(symKey, salt) {
  return {
    encKey: sha256(symKey, encoder.encode(':enc:'), salt),
    macKey: sha256(symKey, encoder.encode(':mac:'), salt),
  };
}

// Keystream block = SHA-256 of a fixed 56-byte message (enc_key 32 + nonce 16 + counter 8):
// always two compression blocks, so the padded buffer is prepared once and reused.
function ctrXor(data, encKey, nonce) {
  const out = new Uint8Array(data.length);
  const msg = new Uint8Array(128);
  msg.set(encKey, 0);
  msg.set(nonce, 32);
  msg[56] = 0x80;
  msg[126] = 0x01; // message length = 448 bits = 0x01c0
  msg[127] = 0xc0;
  const H = new Uint32Array(8);
  const stream = new Uint8Array(32);
  for (let pos = 0, counter = 0; pos < data.length; pos += 32, counter++) {
    const hi = Math.floor(counter / 0x100000000);
    const lo = counter >>> 0;
    msg[48] = hi >>> 24;
    msg[49] = (hi >>> 16) & 0xff;
    msg[50] = (hi >>> 8) & 0xff;
    msg[51] = hi & 0xff;
    msg[52] = lo >>> 24;
    msg[53] = (lo >>> 16) & 0xff;
    msg[54] = (lo >>> 8) & 0xff;
    msg[55] = lo & 0xff;
    H.set(IV);
    compress(H, msg, 0);
    compress(H, msg, 64);
    stateToBytes(H, stream);
    const end = Math.min(data.length, pos + 32);
    for (let i = pos; i < end; i++) out[i] = data[i] ^ stream[i - pos];
  }
  return out;
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Encrypts a diary payload object into `.diary.enc` bytes. */
export function encryptDiaryPayload(payload, password) {
  const symKey = deriveSymmetricKey(password);
  const salt = randomBytes(SALT_LEN);
  const nonce = randomBytes(NONCE_LEN);
  const { encKey, macKey } = expandSubkeys(symKey, salt);
  const plaintext = encoder.encode(JSON.stringify(payload));
  const ciphertext = ctrXor(plaintext, encKey, nonce);
  const tag = hmacSha256(macKey, MAGIC, salt, nonce, ciphertext);
  return concatBytes(MAGIC, salt, nonce, tag, ciphertext);
}

/** Verifies and decrypts `.diary.enc` bytes; throws DiaryDecryptionError on a wrong password or damage. */
export function decryptDiaryPayload(rawBytes, password) {
  const raw = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes || []);
  if (raw.length < HEADER_LEN) throw new DiaryDecryptionError('암호화된 일기 파일 형식이 손상되었습니다.');
  if (!sameBytes(raw.subarray(0, 4), MAGIC)) {
    throw new DiaryDecryptionError('지원하지 않는 일기 파일 헤더입니다.');
  }
  let symKey;
  try {
    symKey = deriveSymmetricKey(password);
  } catch (err) {
    throw new DiaryDecryptionError(err.message);
  }
  let off = MAGIC.length;
  const salt = raw.subarray(off, off + SALT_LEN);
  off += SALT_LEN;
  const nonce = raw.subarray(off, off + NONCE_LEN);
  off += NONCE_LEN;
  const tag = raw.subarray(off, off + TAG_LEN);
  const ciphertext = raw.subarray(off + TAG_LEN);

  const { encKey, macKey } = expandSubkeys(symKey, salt);
  if (!sameBytes(hmacSha256(macKey, MAGIC, salt, nonce, ciphertext), tag)) {
    throw new DiaryDecryptionError('사용자 암호가 일치하지 않아 일기를 복호화할 수 없습니다.');
  }
  let parsed;
  try {
    parsed = JSON.parse(decoder.decode(ctrXor(ciphertext, encKey, nonce)));
  } catch {
    throw new DiaryDecryptionError('복호화된 일기 데이터를 해석할 수 없습니다.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new DiaryDecryptionError('일기 데이터 형식이 올바르지 않습니다.');
  }
  return parsed;
}

export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
