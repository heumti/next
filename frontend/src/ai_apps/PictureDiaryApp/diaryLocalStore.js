// 그림일기 local storage in the visitor's own PC folder: <main-screen data folder>/diary
//   <diary>/YYYY/MM/{entry_id}.diary.enc        encrypted diary + illustration (PDR1, see diaryCrypto.js)
//   <diary>/YYYY/MM/{entry_id}.embeddings.json  plain paragraph embedding vectors
// The backend only runs the AI parts (embeddings, illustration); all files are read and written here.

import { DiaryDecryptionError, bytesToHex, decryptDiaryPayload, encryptDiaryPayload, sha256 } from './diaryCrypto.js';

const YEAR_RE = /^\d{4}$/;
const MONTH_RE = /^\d{2}$/;
const EMB_SUFFIX = '.embeddings.json';
const ENC_SUFFIX = '.diary.enc';

export function splitDiaryParagraphs(text) {
  const raw = (text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!raw) return [];
  const blankParts = raw
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (blankParts.length >= 2) return blankParts;
  const lines = raw
    .split('\n')
    .map((ln) => ln.trim())
    .filter(Boolean);
  return lines.length ? lines : [raw];
}

async function* iterSubdirs(dirHandle, nameRe) {
  for await (const [name, handle] of dirHandle.entries()) {
    if (handle.kind === 'directory' && nameRe.test(name)) yield [name, handle];
  }
}

/** Reads every `*.embeddings.json` under YYYY/MM (newest first). Unencrypted, so no password needed. */
export async function listDiaryRecords(diaryDir) {
  const records = [];
  for await (const [year, yearDir] of iterSubdirs(diaryDir, YEAR_RE)) {
    for await (const [month, monthDir] of iterSubdirs(yearDir, MONTH_RE)) {
      for await (const [name, fileHandle] of monthDir.entries()) {
        if (fileHandle.kind !== 'file' || !name.endsWith(EMB_SUFFIX)) continue;
        let emb;
        try {
          emb = JSON.parse(await (await fileHandle.getFile()).text());
        } catch {
          continue;
        }
        const entryId = String(emb.entry_id || name.slice(0, -EMB_SUFFIX.length));
        const entryDate = String(emb.entry_date || '');
        records.push({
          entry_id: entryId,
          entry_date: entryDate,
          year: entryDate.length >= 4 ? entryDate.slice(0, 4) : year,
          month: entryDate.length >= 7 ? entryDate.slice(5, 7) : month,
          weather: String(emb.weather || ''),
          embedding_provider: emb.embedding_provider || '',
          embedding_model: emb.embedding_model || '',
          paragraphs: Array.isArray(emb.paragraphs) ? emb.paragraphs : [],
          relative_dir: `${year}/${month}`,
          enc_file_name: `${entryId}${ENC_SUFFIX}`,
          monthDir,
        });
      }
    }
  }
  records.sort((a, b) =>
    a.entry_date === b.entry_date ? b.entry_id.localeCompare(a.entry_id) : b.entry_date.localeCompare(a.entry_date)
  );
  return records;
}

// Decryption cache: file identity (path + lastModified + size) -> { passwordKeyHex -> payload | null }
const decryptCache = new Map();

function passwordCacheKey(password) {
  return bytesToHex(sha256(new TextEncoder().encode(`pdr1-cache:${password}`)));
}

/** Decrypts a record's `.diary.enc`; returns null when the password does not match or the file is missing. */
export async function tryDecryptRecord(record, password) {
  if (!(password || '').trim()) return null;
  let file;
  try {
    file = await (await record.monthDir.getFileHandle(record.enc_file_name)).getFile();
  } catch {
    return null;
  }
  const fileKey = `${record.relative_dir}/${record.enc_file_name}|${file.lastModified}|${file.size}`;
  const pwKey = passwordCacheKey(password);
  let perPassword = decryptCache.get(fileKey);
  if (perPassword?.has(pwKey)) return perPassword.get(pwKey);
  let result = null;
  try {
    result = decryptDiaryPayload(new Uint8Array(await file.arrayBuffer()), password);
  } catch (err) {
    if (!(err instanceof DiaryDecryptionError)) throw err;
  }
  if (!perPassword) {
    perPassword = new Map();
    decryptCache.set(fileKey, perPassword);
  }
  perPassword.set(pwKey, result);
  return result;
}

/** Splits records into the ones this password opens ([record, decrypted] pairs) and a hidden count. */
export async function unlockRecords(records, password) {
  if (!(password || '').trim()) return { unlocked: [], hiddenCount: records.length };
  const unlocked = [];
  let hiddenCount = 0;
  for (const rec of records) {
    const dec = await tryDecryptRecord(rec, password);
    if (dec) unlocked.push([rec, dec]);
    else hiddenCount += 1;
  }
  return { unlocked, hiddenCount };
}

export function toEntrySummary(rec, dec) {
  const title = String(dec.title || '').trim();
  return {
    entry_id: rec.entry_id,
    entry_date: rec.entry_date,
    year: rec.year,
    month: rec.month,
    weather: rec.weather,
    title: title || `${rec.entry_date} 그림일기`,
    preview: String(dec.content || '').trim().replace(/\n/g, ' ').slice(0, 90),
    image_url: dec.image_url,
    paragraph_count: rec.paragraphs.length,
    embedding_provider: rec.embedding_provider,
    embedding_model: rec.embedding_model,
    locked: false,
  };
}

/** Full diary object for the editor / viewer. */
export function toDiaryDetail(rec, dec) {
  const paras = rec.paragraphs || [];
  return {
    ...dec,
    year: rec.year,
    month: rec.month,
    paragraph_count: paras.length,
    embedding_dims: paras[0]?.vector?.length || 0,
    embedding_provider: rec.embedding_provider,
    embedding_model: rec.embedding_model,
    relative_dir: rec.relative_dir,
    encrypted_file_path: `${rec.relative_dir}/${rec.enc_file_name}`,
  };
}

async function writeFile(dirHandle, name, data) {
  const fh = await dirHandle.getFileHandle(name, { create: true });
  const writable = await fh.createWritable();
  await writable.write(data);
  await writable.close();
}

/** Encrypts and writes one diary plus its plain embeddings file under YYYY/MM. */
export async function saveDiaryFiles(diaryDir, { diaryPayload, embeddingsPayload, password }) {
  const entryId = diaryPayload.entry_id;
  const entryDate = diaryPayload.entry_date;
  const year = entryDate.slice(0, 4);
  const month = entryDate.slice(5, 7);
  const yearDir = await diaryDir.getDirectoryHandle(year, { create: true });
  const monthDir = await yearDir.getDirectoryHandle(month, { create: true });
  await writeFile(monthDir, `${entryId}${ENC_SUFFIX}`, encryptDiaryPayload(diaryPayload, password));
  await writeFile(monthDir, `${entryId}${EMB_SUFFIX}`, JSON.stringify(embeddingsPayload, null, 2));
  return `${year}/${month}`;
}

/** Deletes a record's two files (used when an edited diary moved to another YYYY/MM folder). */
export async function removeDiaryFiles(record) {
  for (const name of [record.enc_file_name, `${record.entry_id}${EMB_SUFFIX}`]) {
    try {
      await record.monthDir.removeEntry(name);
    } catch {
      // already gone
    }
  }
}

export function cosineSimilarity(a, b) {
  if (!a?.length || !b?.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na <= 1e-12 || nb <= 1e-12) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * Ranks diaries the password opens by paragraph-level cosine similarity to the text being written.
 * `unlocked` is the [record, decrypted] list from unlockRecords.
 */
export function rankSimilarDiaries({
  queryVectors,
  queryParagraphs,
  unlocked,
  excludeEntryId = null,
  activeParagraphIndex = null,
  topK = 6,
  minScore = 0.08,
}) {
  if (!queryVectors?.length || !unlocked?.length) return [];
  const activeIdx =
    Number.isInteger(activeParagraphIndex) && activeParagraphIndex >= 0 && activeParagraphIndex < queryVectors.length
      ? activeParagraphIndex
      : queryVectors.length - 1;

  const scored = [];
  unlocked.forEach(([rec, dec]) => {
    if (excludeEntryId && rec.entry_id === excludeEntryId) return;
    if (!rec.paragraphs.length) return;
    let best = -1;
    let bestQ = 0;
    let bestS = 0;
    let activeBest = -1;
    queryVectors.forEach((qv, qi) => {
      rec.paragraphs.forEach((sp) => {
        const sim = cosineSimilarity(qv, sp.vector || []);
        if (qi === activeIdx && sim > activeBest) activeBest = sim;
        if (sim > best) {
          best = sim;
          bestQ = qi;
          bestS = Number(sp.index || 0);
        }
      });
    });
    if (best < minScore) return;
    scored.push({ rec, dec, best, activeBest: Math.max(0, activeBest), bestQ, bestS });
  });

  scored.sort((x, y) => {
    const rx = x.best * 0.8 + x.activeBest * 0.2;
    const ry = y.best * 0.8 + y.activeBest * 0.2;
    return ry - rx || y.best - x.best;
  });

  return scored.slice(0, topK).map(({ rec, dec, best, bestQ, bestS }) => {
    const storedParas = splitDiaryParagraphs(String(dec.content || ''));
    const excerpt = (storedParas[bestS] ?? storedParas[0] ?? '').slice(0, 140);
    const similarity = Math.round(best * 10000) / 10000;
    return {
      ...toEntrySummary(rec, dec),
      matched_excerpt: excerpt,
      matched_paragraph_index: bestS,
      matched_query_index: bestQ,
      matched_query_preview: (queryParagraphs?.[bestQ] || '').slice(0, 60),
      similarity,
      similarity_percent: Math.round(similarity * 1000) / 10,
    };
  });
}
