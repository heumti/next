// Pure Visitor-Local PC Storage Engine for Reading Club (app-10).
// ALL book metadata, split chapter .txt files, summaries, discussion transcripts,
// and embedding vectors live EXCLUSIVELY inside the web visitor's own local PC folder
// selected via the browser File Explorer (window.showDirectoryPicker).
// ZERO data is persisted on the backend host.

const IDB_NAME = 'reading_club_visitor_fs_v2';
const IDB_STORE = 'handles';
const HANDLE_KEY = 'visitor_local_root_handle';

const TOKEN_RE = /[0-9A-Za-z가-힣]{2,}/g;

export function isClientDirectoryPickerSupported() {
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
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveDirectoryHandle(handle) {
  try {
    const db = await openHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal if browser blocks IndexedDB structured cloning (e.g. mocked handle in tests)
  }
}

export async function loadSavedDirectoryHandle() {
  try {
    const db = await openHandleDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(HANDLE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle || null;
  } catch {
    return null;
  }
}

export async function clearSavedDirectoryHandle() {
  try {
    const db = await openHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function checkDirectoryPermission(handle, requestIfNeeded = false) {
  if (!handle) return false;
  if (typeof handle.queryPermission !== 'function') return true;
  try {
    const opts = { mode: 'readwrite' };
    const current = await handle.queryPermission(opts);
    if (current === 'granted') return true;
    if (requestIfNeeded && typeof handle.requestPermission === 'function') {
      const next = await handle.requestPermission(opts);
      return next === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}

export async function pickClientLocalDirectory() {
  if (!isClientDirectoryPickerSupported()) {
    return { supported: false, cancelled: false, handle: null, name: '' };
  }
  try {
    const handle = await window.showDirectoryPicker({
      id: 'reading-club-visitor-local-dir',
      mode: 'readwrite',
    });
    await saveDirectoryHandle(handle);
    return { supported: true, cancelled: false, handle, name: handle.name || 'Local Folder' };
  } catch (err) {
    if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) {
      return { supported: true, cancelled: true, handle: null, name: '' };
    }
    throw err;
  }
}

function randomHexId(len = 12) {
  const arr = new Uint8Array(Math.ceil(len / 2));
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i += 1) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, len);
}

function sanitizeFolderSegment(name, fallback = 'book') {
  const cleaned = String(name || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned || fallback;
}

async function writeTextFile(dirHandle, filename, content) {
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

async function readTextFile(dirHandle, filename) {
  try {
    const fileHandle = await dirHandle.getFileHandle(filename, { create: false });
    const file = await fileHandle.getFile();
    return await file.text();
  } catch {
    return '';
  }
}

async function readJsonFile(dirHandle, filename, fallback = null) {
  const raw = await readTextFile(dirHandle, filename);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function normalizeBookObject(meta, folderName, memoryCount = 0) {
  const chapters = Array.isArray(meta?.chapters) ? meta.chapters : [];
  return {
    book_id: meta.book_id || randomHexId(12),
    folder_name: folderName,
    title: meta.title || 'Untitled Book',
    author: meta.author || '',
    source_mode: meta.source_mode || 'knowledge',
    source_filename: meta.source_filename || '',
    language_mode: meta.language_mode || 'en',
    excluded_sections: Array.isArray(meta.excluded_sections) ? meta.excluded_sections : [],
    initial_scan_bytes: Number(meta.initial_scan_bytes || 0),
    total_bytes: Number(meta.total_bytes || 0),
    chapter_count: chapters.length,
    completed_chapters: chapters.filter((c) => c.status === 'completed').length,
    discussion_memory_count: memoryCount,
    chapters: chapters.map((c) => ({
      chapter_index: Number(c.chapter_index || 1),
      title: c.title || `Chapter ${c.chapter_index || 1}`,
      filename: c.filename || `ch_${String(c.chapter_index || 1).padStart(3, '0')}.txt`,
      byte_size: Number(c.byte_size || 0),
      summary: c.summary || '',
      status: c.status || 'not_started',
      has_been_discussed: Boolean(c.has_been_discussed),
    })),
    created_at: meta.created_at || new Date().toISOString(),
    updated_at: meta.updated_at || meta.created_at || new Date().toISOString(),
  };
}

export async function listBooksFromLocalDirectory(rootHandle) {
  if (!rootHandle) return [];
  const books = [];
  for await (const entry of rootHandle.values()) {
    if (!entry || entry.kind !== 'directory') continue;
    const meta = await readJsonFile(entry, 'book_meta.json', null);
    if (!meta || !meta.book_id) continue;
    const disc = await readJsonFile(entry, 'discussions.json', { messages: [], memories: [] });
    const memCount = Array.isArray(disc?.memories) ? disc.memories.length : 0;
    books.push(normalizeBookObject(meta, entry.name, memCount));
  }
  books.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  return books;
}

export async function createBookInLocalDirectory(rootHandle, analyzed) {
  if (!rootHandle) throw new Error('로컬 저장 폴더가 연결되지 않았습니다.');
  const bookId = randomHexId(12);
  const safeTitle = sanitizeFolderSegment(analyzed.title, 'book');
  const folderName = `${safeTitle}_${bookId}`;
  const nowIso = new Date().toISOString();

  const bookDir = await rootHandle.getDirectoryHandle(folderName, { create: true });
  const rawChapters = Array.isArray(analyzed.chapters) ? analyzed.chapters : [];

  const chapterMetas = [];
  let chaptersDir = null;
  for (const ch of rawChapters) {
    const chIdx = Number(ch.chapter_index || chapterMetas.length + 1);
    const filename = `ch_${String(chIdx).padStart(3, '0')}.txt`;
    const text = typeof ch.text === 'string' ? ch.text : '';
    if (text) {
      if (!chaptersDir) {
        chaptersDir = await bookDir.getDirectoryHandle('chapters', { create: true });
      }
      await writeTextFile(chaptersDir, filename, text);
    }
    chapterMetas.push({
      chapter_index: chIdx,
      title: ch.title || `Chapter ${chIdx}`,
      filename,
      byte_size: Number(ch.byte_size || new TextEncoder().encode(text).length),
      summary: ch.summary || '',
      status: 'not_started',
      has_been_discussed: false,
    });
  }

  const meta = {
    book_id: bookId,
    title: analyzed.title || 'Untitled Book',
    author: analyzed.author || '',
    source_mode: analyzed.source_mode || 'knowledge',
    source_filename: analyzed.source_filename || '',
    language_mode: analyzed.language_mode || 'en',
    excluded_sections: Array.isArray(analyzed.excluded_sections) ? analyzed.excluded_sections : [],
    initial_scan_bytes: Number(analyzed.initial_scan_bytes || 0),
    total_bytes: Number(analyzed.total_bytes || 0),
    chapters: chapterMetas,
    created_at: nowIso,
    updated_at: nowIso,
  };

  await writeTextFile(bookDir, 'book_meta.json', JSON.stringify(meta, null, 2));
  await writeTextFile(
    bookDir,
    'discussions.json',
    JSON.stringify(
      {
        book_id: bookId,
        messages: [],
        memories: [],
        chapter_states: {},
        updated_at: nowIso,
      },
      null,
      2
    )
  );

  return normalizeBookObject(meta, folderName, 0);
}

export async function saveBookMetaToLocalDirectory(rootHandle, book) {
  if (!rootHandle || !book?.folder_name) return book;
  const bookDir = await rootHandle.getDirectoryHandle(book.folder_name, { create: true });
  const nowIso = new Date().toISOString();
  const meta = {
    book_id: book.book_id,
    title: book.title,
    author: book.author || '',
    source_mode: book.source_mode || 'knowledge',
    source_filename: book.source_filename || '',
    language_mode: book.language_mode || 'en',
    excluded_sections: book.excluded_sections || [],
    initial_scan_bytes: book.initial_scan_bytes || 0,
    total_bytes: book.total_bytes || 0,
    chapters: (book.chapters || []).map((c) => ({
      chapter_index: c.chapter_index,
      title: c.title,
      filename: c.filename || `ch_${String(c.chapter_index).padStart(3, '0')}.txt`,
      byte_size: c.byte_size || 0,
      summary: c.summary || '',
      status: c.status || 'not_started',
      has_been_discussed: Boolean(c.has_been_discussed),
    })),
    created_at: book.created_at || nowIso,
    updated_at: nowIso,
  };
  await writeTextFile(bookDir, 'book_meta.json', JSON.stringify(meta, null, 2));
  return normalizeBookObject(meta, book.folder_name, book.discussion_memory_count || 0);
}

export async function readChapterTextFromLocalDirectory(rootHandle, folderName, chapterIndex) {
  if (!rootHandle || !folderName) return '';
  try {
    const bookDir = await rootHandle.getDirectoryHandle(folderName, { create: false });
    const chaptersDir = await bookDir.getDirectoryHandle('chapters', { create: false });
    const filename = `ch_${String(chapterIndex).padStart(3, '0')}.txt`;
    return await readTextFile(chaptersDir, filename);
  } catch {
    return '';
  }
}

export async function loadDiscussionsFromLocalDirectory(rootHandle, folderName) {
  const empty = { messages: [], memories: [], chapter_states: {} };
  if (!rootHandle || !folderName) return empty;
  try {
    const bookDir = await rootHandle.getDirectoryHandle(folderName, { create: false });
    const data = await readJsonFile(bookDir, 'discussions.json', null);
    if (!data || typeof data !== 'object') return empty;
    return {
      book_id: data.book_id || '',
      messages: Array.isArray(data.messages) ? data.messages : [],
      memories: Array.isArray(data.memories) ? data.memories : [],
      chapter_states:
        data.chapter_states && typeof data.chapter_states === 'object' ? data.chapter_states : {},
      updated_at: data.updated_at || '',
    };
  } catch {
    return empty;
  }
}

export async function saveDiscussionsToLocalDirectory(rootHandle, folderName, discData) {
  if (!rootHandle || !folderName) return;
  const bookDir = await rootHandle.getDirectoryHandle(folderName, { create: true });
  const payload = {
    book_id: discData.book_id || '',
    messages: Array.isArray(discData.messages) ? discData.messages : [],
    memories: Array.isArray(discData.memories) ? discData.memories : [],
    chapter_states:
      discData.chapter_states && typeof discData.chapter_states === 'object'
        ? discData.chapter_states
        : {},
    updated_at: new Date().toISOString(),
  };
  await writeTextFile(bookDir, 'discussions.json', JSON.stringify(payload, null, 2));
}

export async function deleteBookFromLocalDirectory(rootHandle, folderName) {
  if (!rootHandle || !folderName) return;
  await rootHandle.removeEntry(folderName, { recursive: true });
}

export function extractRelevantExcerptFromText(chapterText, queryText, maxChars = 1600) {
  const text = String(chapterText || '').trim();
  const query = String(queryText || '').trim();
  if (!text || !query) return { excerpt: '', matched_tokens: 0 };

  const queryTokens = new Set((query.match(TOKEN_RE) || []).map((t) => t.toLowerCase()));
  if (queryTokens.size === 0) return { excerpt: '', matched_tokens: 0 };

  const paragraphs = text
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return { excerpt: '', matched_tokens: 0 };

  const scored = [];
  paragraphs.forEach((para, idx) => {
    const paraTokens = new Set((para.match(TOKEN_RE) || []).map((t) => t.toLowerCase()));
    let overlap = 0;
    for (const tok of queryTokens) {
      if (paraTokens.has(tok)) overlap += 1;
    }
    if (overlap > 0) scored.push({ overlap, idx, para });
  });

  if (scored.length === 0) return { excerpt: '', matched_tokens: 0 };

  scored.sort((a, b) => b.overlap - a.overlap || a.idx - b.idx);
  const chosen = [];
  let totalLen = 0;
  const bestOverlap = scored[0].overlap;
  for (const item of scored.slice(0, 4)) {
    if (totalLen + item.para.length > maxChars && chosen.length > 0) break;
    chosen.push(item);
    totalLen += item.para.length + 2;
  }
  chosen.sort((a, b) => a.idx - b.idx);
  return {
    excerpt: chosen.map((c) => c.para).join('\n\n').slice(0, maxChars),
    matched_tokens: bestOverlap,
  };
}

export async function downloadBookBackupJson(rootHandle, book) {
  if (!rootHandle || !book) return;
  const disc = await loadDiscussionsFromLocalDirectory(rootHandle, book.folder_name);
  const chapters = [];
  for (const ch of book.chapters || []) {
    const text = await readChapterTextFromLocalDirectory(
      rootHandle,
      book.folder_name,
      ch.chapter_index
    );
    chapters.push({ ...ch, text });
  }
  const bundle = { book, chapters, discussions: disc, exported_at: new Date().toISOString() };
  const blob = new Blob([JSON.stringify(bundle, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFolderSegment(book.title, 'book')}_${book.book_id}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
