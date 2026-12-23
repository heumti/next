// Shared local data folder (chosen once on the main screen) for apps that keep user data on the
// visitor's own PC via the File System Access API (Chrome / Edge):
//   <chosen folder>/diary     -> 그림일기 (app-09)
//   <chosen folder>/bookclub  -> 독서토론 (app-10)
//   <chosen folder>/sshlog    -> SSH 터미널 로그 (app-19)
// The folder handle is remembered in IndexedDB; nothing is stored on the backend host.

export const DIARY_SUBDIR = 'diary';
export const BOOKCLUB_SUBDIR = 'bookclub';
export const SSHLOG_SUBDIR = 'sshlog';
export const DATA_SUBDIRS = [DIARY_SUBDIR, BOOKCLUB_SUBDIR, SSHLOG_SUBDIR];

const IDB_NAME = 'portal_data_directory_v1';
const IDB_STORE = 'handles';
const ROOT_KEY = 'data_root_handle';

export function isDirectoryPickerSupported() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

function openHandleDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function idbRequest(mode, run) {
  const db = await openHandleDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, mode);
      const req = run(tx.objectStore(IDB_STORE));
      tx.oncomplete = () => resolve(req?.result ?? null);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveRootHandle(handle) {
  try {
    await idbRequest('readwrite', (store) => store.put(handle, ROOT_KEY));
  } catch {
    // Non-fatal (e.g. a mocked handle in tests cannot be structured-cloned)
  }
}

export async function loadRootHandle() {
  try {
    return (await idbRequest('readonly', (store) => store.get(ROOT_KEY))) || null;
  } catch {
    return null;
  }
}

export async function clearRootHandle() {
  try {
    await idbRequest('readwrite', (store) => store.delete(ROOT_KEY));
  } catch {
    // ignore
  }
}

export async function hasReadWritePermission(handle, requestIfNeeded = false) {
  if (!handle) return false;
  if (typeof handle.queryPermission !== 'function') return true;
  try {
    const opts = { mode: 'readwrite' };
    if ((await handle.queryPermission(opts)) === 'granted') return true;
    if (requestIfNeeded && typeof handle.requestPermission === 'function') {
      return (await handle.requestPermission(opts)) === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}

/** Opens the browser folder picker. Returns null when the user cancels. */
export async function pickRootDirectory() {
  try {
    return await window.showDirectoryPicker({ id: 'portal-data-root', mode: 'readwrite' });
  } catch (err) {
    if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) return null;
    throw err;
  }
}

export async function ensureSubdirectories(rootHandle) {
  for (const name of DATA_SUBDIRS) {
    await rootHandle.getDirectoryHandle(name, { create: true });
  }
}
