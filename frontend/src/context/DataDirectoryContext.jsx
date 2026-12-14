import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  clearRootHandle,
  ensureSubdirectories,
  hasReadWritePermission,
  isDirectoryPickerSupported,
  loadRootHandle,
  pickRootDirectory,
  saveRootHandle,
} from '../storage/dataDirectory';

// status: 'loading' | 'unsupported' | 'unset' | 'needs-permission' | 'ready'
const DataDirectoryContext = createContext(null);

export function DataDirectoryProvider({ children }) {
  const supported = useMemo(() => isDirectoryPickerSupported(), []);
  const [handle, setHandle] = useState(null);
  const [status, setStatus] = useState(supported ? 'loading' : 'unsupported');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supported) return undefined;
    let alive = true;
    (async () => {
      const saved = await loadRootHandle();
      if (!alive) return;
      if (!saved) {
        setStatus('unset');
        return;
      }
      setHandle(saved);
      const granted = await hasReadWritePermission(saved, false);
      if (!alive) return;
      setStatus(granted ? 'ready' : 'needs-permission');
    })();
    return () => {
      alive = false;
    };
  }, [supported]);

  const pick = useCallback(async () => {
    setError('');
    if (!supported) {
      setError('이 브라우저는 로컬 폴더 선택을 지원하지 않습니다. Chrome 또는 Edge에서 이용해 주세요.');
      return false;
    }
    try {
      const picked = await pickRootDirectory();
      if (!picked) return false;
      await ensureSubdirectories(picked);
      await saveRootHandle(picked);
      setHandle(picked);
      setStatus('ready');
      return true;
    } catch (err) {
      setError(`폴더를 설정하지 못했습니다: ${err?.message || err}`);
      return false;
    }
  }, [supported]);

  const requestPermission = useCallback(async () => {
    setError('');
    if (!handle) return false;
    const granted = await hasReadWritePermission(handle, true);
    if (granted) {
      try {
        await ensureSubdirectories(handle);
      } catch (err) {
        setError(`하위 폴더를 만들지 못했습니다: ${err?.message || err}`);
        return false;
      }
      setStatus('ready');
      return true;
    }
    setError('폴더 접근 권한이 거부되었습니다. 다시 허용하거나 폴더를 새로 선택해 주세요.');
    return false;
  }, [handle]);

  const clear = useCallback(async () => {
    await clearRootHandle();
    setHandle(null);
    setError('');
    setStatus(supported ? 'unset' : 'unsupported');
  }, [supported]);

  /** Directory handle of a sub folder (diary / bookclub); created when missing. Requires status 'ready'. */
  const getSubdir = useCallback(
    async (name) => {
      if (!handle || status !== 'ready') throw new Error('상단 [폴더 설정]에서 데이터 폴더를 먼저 설정해 주세요.');
      return handle.getDirectoryHandle(name, { create: true });
    },
    [handle, status]
  );

  const value = useMemo(
    () => ({
      supported,
      status,
      isReady: status === 'ready',
      folderName: handle?.name || '',
      rootHandle: status === 'ready' ? handle : null,
      error,
      pick,
      requestPermission,
      clear,
      getSubdir,
    }),
    [supported, status, handle, error, pick, requestPermission, clear, getSubdir]
  );

  return <DataDirectoryContext.Provider value={value}>{children}</DataDirectoryContext.Provider>;
}

export function useDataDirectory() {
  const ctx = useContext(DataDirectoryContext);
  if (!ctx) throw new Error('useDataDirectory must be used inside <DataDirectoryProvider>');
  return ctx;
}
