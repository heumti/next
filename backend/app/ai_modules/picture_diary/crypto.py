import hashlib
import hmac
import json
import secrets
from typing import Any

MAGIC_HEADER = b"PDR1"
SALT_LEN = 16
NONCE_LEN = 16
TAG_LEN = 32


class DiaryDecryptionError(ValueError):
    """Raised when the diary cannot be decrypted with the provided password or data is corrupted."""


def derive_symmetric_key(password: str) -> bytes:
    """Derive a 256-bit symmetric key by hashing the user's password with SHA-256."""
    raw = (password or "").encode("utf-8")
    if not raw:
        raise ValueError("암호화용 사용자 암호를 입력해 주세요.")
    return hashlib.sha256(raw).digest()


def _expand_subkeys(sym_key: bytes, salt: bytes) -> tuple[bytes, bytes]:
    enc_key = hashlib.sha256(sym_key + b":enc:" + salt).digest()
    mac_key = hashlib.sha256(sym_key + b":mac:" + salt).digest()
    return enc_key, mac_key


def _ctr_xor(data: bytes, enc_key: bytes, nonce: bytes) -> bytes:
    out = bytearray(len(data))
    block_size = 32
    total = len(data)
    counter = 0
    pos = 0
    while pos < total:
        stream = hashlib.sha256(enc_key + nonce + counter.to_bytes(8, "big")).digest()
        end = min(total, pos + block_size)
        for i in range(end - pos):
            out[pos + i] = data[pos + i] ^ stream[i]
        pos = end
        counter += 1
    return bytes(out)


def encrypt_diary_payload(payload: dict[str, Any], password: str) -> bytes:
    """Encrypt diary JSON payload using a SHA-256 hash-derived symmetric key + HMAC-SHA256 authentication."""
    sym_key = derive_symmetric_key(password)
    salt = secrets.token_bytes(SALT_LEN)
    nonce = secrets.token_bytes(NONCE_LEN)
    enc_key, mac_key = _expand_subkeys(sym_key, salt)

    plaintext = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    ciphertext = _ctr_xor(plaintext, enc_key, nonce)
    auth_input = MAGIC_HEADER + salt + nonce + ciphertext
    tag = hmac.new(mac_key, auth_input, hashlib.sha256).digest()
    return MAGIC_HEADER + salt + nonce + tag + ciphertext


def decrypt_diary_payload(raw_bytes: bytes, password: str) -> dict[str, Any]:
    """Verify HMAC tag and decrypt a local `.diary.enc` file with the user's password."""
    min_len = len(MAGIC_HEADER) + SALT_LEN + NONCE_LEN + TAG_LEN
    if not raw_bytes or len(raw_bytes) < min_len:
        raise DiaryDecryptionError("암호화된 일기 파일 형식이 손상되었습니다.")
    if raw_bytes[:4] != MAGIC_HEADER:
        raise DiaryDecryptionError("지원하지 않는 일기 파일 헤더입니다.")

    try:
        sym_key = derive_symmetric_key(password)
    except ValueError as exc:
        raise DiaryDecryptionError(str(exc)) from exc

    offset = len(MAGIC_HEADER)
    salt = raw_bytes[offset : offset + SALT_LEN]
    offset += SALT_LEN
    nonce = raw_bytes[offset : offset + NONCE_LEN]
    offset += NONCE_LEN
    tag = raw_bytes[offset : offset + TAG_LEN]
    ciphertext = raw_bytes[offset + TAG_LEN :]

    enc_key, mac_key = _expand_subkeys(sym_key, salt)
    expected_tag = hmac.new(mac_key, MAGIC_HEADER + salt + nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(expected_tag, tag):
        raise DiaryDecryptionError("사용자 암호가 일치하지 않아 일기를 복호화할 수 없습니다.")

    plaintext = _ctr_xor(ciphertext, enc_key, nonce)
    try:
        parsed = json.loads(plaintext.decode("utf-8"))
    except Exception as exc:
        raise DiaryDecryptionError("복호화된 일기 데이터를 해석할 수 없습니다.") from exc
    if not isinstance(parsed, dict):
        raise DiaryDecryptionError("일기 데이터 형식이 올바르지 않습니다.")
    return parsed
