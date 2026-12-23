// Per-user IndexedDB virtual filesystem implementing the File System Access API subset
// used by diaryLocalStore, readingClubLocalStore, and SSH logs on mobile/unsupported browsers.
// Every user gets an isolated root namespace (`user_${userKey}`), and export/import is scoped
// to the same device (`next_device_id_v1`).

const VFS_DB_PREFIX = 'next_virtual_fs_v1_';
const VFS_STORE = 'entries';
const DEVICE_ID_KEY = 'next_device_id_v1';

export function getOrCreateDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'local_device';
  }
}

function sanitizeUserKey(raw) {
  return String(raw || 'guest')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_') || 'guest';
}

function openUserVfsDb(userKey) {
  const safeKey = sanitizeUserKey(userKey);
  const dbName = `${VFS_DB_PREFIX}${safeKey}`;
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('이 브라우저에서는 IndexedDB 저장소를 사용할 수 없습니다.'));
      return;
    }
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(VFS_STORE)) {
        db.createObjectStore(VFS_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('가상 저장소를 열지 못했습니다.'));
  });
}

async function vfsOp(userKey, mode, run) {
  const db = await openUserVfsDb(userKey);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(VFS_STORE, mode);
      const store = tx.objectStore(VFS_STORE);
      const req = run(store);
      tx.oncomplete = () => resolve(req?.result ?? null);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function joinPath(parent, child) {
  const cleanChild = String(child || '').trim();
  return parent ? `${parent}/${cleanChild}` : cleanChild;
}

function baseName(path) {
  const parts = String(path || '').split('/');
  return parts[parts.length - 1] || '';
}

function makeNotFoundError(name) {
  return new DOMException(`Not found: ${name}`, 'NotFoundError');
}

function makeVirtualFileHandle(userKey, path) {
  const name = baseName(path);
  return {
    kind: 'file',
    name,
    async queryPermission() {
      return 'granted';
    },
    async requestPermission() {
      return 'granted';
    },
    async getFile() {
      const rec = await vfsOp(userKey, 'readonly', (s) => s.get(path));
      if (!rec || rec.kind !== 'file') {
        throw makeNotFoundError(name);
      }
      const bytes = rec.content instanceof Uint8Array ? rec.content : new Uint8Array(rec.content || []);
      return new File([bytes], name, { lastModified: rec.lastModified || Date.now() });
    },
    async createWritable() {
      const chunks = [];
      return {
        async write(chunk) {
          if (chunk instanceof Uint8Array) {
            chunks.push(chunk);
          } else if (chunk instanceof ArrayBuffer) {
            chunks.push(new Uint8Array(chunk));
          } else if (ArrayBuffer.isView(chunk)) {
            chunks.push(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
          } else if (chunk instanceof Blob) {
            chunks.push(new Uint8Array(await chunk.arrayBuffer()));
          } else if (typeof chunk === 'string') {
            chunks.push(new TextEncoder().encode(chunk));
          } else if (chunk && typeof chunk === 'object' && chunk.type === 'write') {
            const data = chunk.data;
            if (typeof data === 'string') {
              chunks.push(new TextEncoder().encode(data));
            } else if (data instanceof Blob) {
              chunks.push(new Uint8Array(await data.arrayBuffer()));
            } else if (data instanceof ArrayBuffer) {
              chunks.push(new Uint8Array(data));
            }
          }
        },
        async close() {
          const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
          const merged = new Uint8Array(total);
          let offset = 0;
          for (const c of chunks) {
            merged.set(c, offset);
            offset += c.byteLength;
          }
          await vfsOp(userKey, 'readwrite', (s) =>
            s.put(
              {
                kind: 'file',
                name,
                content: merged,
                lastModified: Date.now(),
              },
              path
            )
          );
        },
      };
    },
  };
}

async function listDirectChildren(userKey, dirPath) {
  const allKeys = (await vfsOp(userKey, 'readonly', (s) => s.getAllKeys())) || [];
  const prefix = dirPath ? `${dirPath}/` : '';
  const childPaths = [];
  for (const key of allKeys) {
    const k = String(key);
    if (!k) continue;
    if (prefix && !k.startsWith(prefix)) continue;
    const rest = prefix ? k.slice(prefix.length) : k;
    if (!rest || rest.includes('/')) continue;
    childPaths.push(k);
  }
  const handles = [];
  for (const cp of childPaths) {
    const rec = await vfsOp(userKey, 'readonly', (s) => s.get(cp));
    if (!rec) continue;
    if (rec.kind === 'directory') {
      handles.push(makeVirtualDirHandle(userKey, cp));
    } else if (rec.kind === 'file') {
      handles.push(makeVirtualFileHandle(userKey, cp));
    }
  }
  return handles;
}

export function makeVirtualDirHandle(userKey, dirPath = '') {
  const safeKey = sanitizeUserKey(userKey);
  const name = dirPath ? baseName(dirPath) : `기기 저장소 (${safeKey})`;
  return {
    kind: 'directory',
    name,
    isVirtual: true,
    userKey: safeKey,
    async queryPermission() {
      return 'granted';
    },
    async requestPermission() {
      return 'granted';
    },
    async getDirectoryHandle(childName, opts = {}) {
      const childPath = joinPath(dirPath, childName);
      const existing = await vfsOp(safeKey, 'readonly', (s) => s.get(childPath));
      if (existing && existing.kind === 'directory') {
        return makeVirtualDirHandle(safeKey, childPath);
      }
      if (!opts.create) {
        throw makeNotFoundError(childName);
      }
      await vfsOp(safeKey, 'readwrite', (s) =>
        s.put({ kind: 'directory', name: childName, lastModified: Date.now() }, childPath)
      );
      return makeVirtualDirHandle(safeKey, childPath);
    },
    async getFileHandle(childName, opts = {}) {
      const childPath = joinPath(dirPath, childName);
      const existing = await vfsOp(safeKey, 'readonly', (s) => s.get(childPath));
      if (existing && existing.kind === 'file') {
        return makeVirtualFileHandle(safeKey, childPath);
      }
      if (!opts.create) {
        throw makeNotFoundError(childName);
      }
      await vfsOp(safeKey, 'readwrite', (s) =>
        s.put(
          { kind: 'file', name: childName, content: new Uint8Array(), lastModified: Date.now() },
          childPath
        )
      );
      return makeVirtualFileHandle(safeKey, childPath);
    },
    async removeEntry(childName, opts = {}) {
      const childPath = joinPath(dirPath, childName);
      if (opts.recursive) {
        const allKeys = (await vfsOp(safeKey, 'readonly', (s) => s.getAllKeys())) || [];
        const prefix = `${childPath}/`;
        const db = await openUserVfsDb(safeKey);
        try {
          await new Promise((resolve, reject) => {
            const tx = db.transaction(VFS_STORE, 'readwrite');
            const store = tx.objectStore(VFS_STORE);
            store.delete(childPath);
            for (const k of allKeys) {
              if (String(k).startsWith(prefix)) store.delete(k);
            }
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
        } finally {
          db.close();
        }
      } else {
        await vfsOp(safeKey, 'readwrite', (s) => s.delete(childPath));
      }
    },
    async *values() {
      const children = await listDirectChildren(safeKey, dirPath);
      for (const h of children) yield h;
    },
    async *entries() {
      const children = await listDirectChildren(safeKey, dirPath);
      for (const h of children) yield [h.name, h];
    },
    [Symbol.asyncIterator]() {
      return this.entries();
    },
  };
}

function uint8ToBase64(bytes) {
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function exportVirtualDirectoryBackup(userKey) {
  const safeKey = sanitizeUserKey(userKey);
  const allKeys = (await vfsOp(safeKey, 'readonly', (s) => s.getAllKeys())) || [];
  const files = {};
  for (const key of allKeys) {
    const path = String(key);
    const rec = await vfsOp(safeKey, 'readonly', (s) => s.get(path));
    if (rec && rec.kind === 'file') {
      const bytes = rec.content instanceof Uint8Array ? rec.content : new Uint8Array(rec.content || []);
      files[path] = {
        content: uint8ToBase64(bytes),
        lastModified: rec.lastModified || Date.now(),
      };
    }
  }
  return {
    version: 1,
    deviceId: getOrCreateDeviceId(),
    userKey: safeKey,
    exportedAt: new Date().toISOString(),
    files,
  };
}

export async function importVirtualDirectoryBackup(userKey, backupObj) {
  const safeKey = sanitizeUserKey(userKey);
  if (!backupObj || backupObj.version !== 1 || typeof backupObj.files !== 'object') {
    throw new Error('유효하지 않은 백업 파일 형식입니다.');
  }
  const currentDeviceId = getOrCreateDeviceId();
  if (backupObj.deviceId && backupObj.deviceId !== currentDeviceId) {
    throw new Error('내보내기/가져오기는 동일한 기기에서만 사용할 수 있습니다.');
  }
  if (backupObj.userKey && backupObj.userKey !== safeKey) {
    throw new Error('다른 사용자의 백업 파일은 가져올 수 없습니다.');
  }

  let restoredCount = 0;
  for (const [path, meta] of Object.entries(backupObj.files)) {
    const parts = path.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    // Ensure parent directories exist
    let acc = '';
    for (let i = 0; i < parts.length - 1; i++) {
      acc = joinPath(acc, parts[i]);
      await vfsOp(safeKey, 'readwrite', (s) =>
        s.put({ kind: 'directory', name: parts[i], lastModified: Date.now() }, acc)
      );
    }
    const filePath = joinPath(acc, parts[parts.length - 1]);
    const bytes = base64ToUint8(meta.content || '');
    await vfsOp(safeKey, 'readwrite', (s) =>
      s.put(
        {
          kind: 'file',
          name: parts[parts.length - 1],
          content: bytes,
          lastModified: meta.lastModified || Date.now(),
        },
        filePath
      )
    );
    restoredCount += 1;
  }
  return restoredCount;
}
