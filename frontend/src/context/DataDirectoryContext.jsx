import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  clearRootHandle,
  ensureSubdirectories,
  hasReadWritePermission,
  isDirectoryPickerSupported,
  loadRootHandle,
  pickRootDirectory,
  saveRootHandle,
} from '../storage/dataDirectory';
import {
  exportVirtualDirectoryBackup,
  importVirtualDirectoryBackup,
  makeVirtualDirHandle,
} from '../storage/virtualDirectory';

// status: 'loading' | 'unsupported' | 'unset' | 'needs-permission' | 'ready'
const DataDirectoryContext = createContext(null);

export function DataDirectoryProvider({ children }) {
  const { user } = useAuth();
  const supported = useMemo(() => isDirectoryPickerSupported(), []);
  const userKey = user?.username || (user?.id ? String(user.id) : 'guest');
  const [handle, setHandle] = useState(null);
  const [isVirtual, setIsVirtual] = useState(false);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      // Mobile / browsers without showDirectoryPicker: automatically bind a per-user IndexedDB folder
      if (!supported) {
        try {
          const virtualRoot = makeVirtualDirHandle(userKey);
          await ensureSubdirectories(virtualRoot);
          if (!alive) return;
          setHandle(virtualRoot);
          setIsVirtual(true);
          setError('');
          setStatus('ready');
        } catch (err) {
          if (!alive) return;
          setIsVirtual(false);
          setError(err?.message || '기기 내부 저장소를 초기화하지 못했습니다.');
          setStatus('unsupported');
        }
        return;
      }

      setIsVirtual(false);
      const saved = await loadRootHandle();
      if (!alive) return;
      if (!saved) {
        setHandle(null);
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
  }, [supported, userKey]);

  const pick = useCallback(async () => {
    setError('');
    if (!supported) {
      return false;
    }
    try {
      const picked = await pickRootDirectory();
      if (!picked) return false;
      await ensureSubdirectories(picked);
      await saveRootHandle(picked);
      setHandle(picked);
      setIsVirtual(false);
      setStatus('ready');
      return true;
    } catch (err) {
      setError(`폴더를 설정하지 못했습니다: ${err?.message || err}`);
      return false;
    }
  }, [supported]);

  const requestPermission = useCallback(async () => {
    setError('');
    if (isVirtual) return true;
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
  }, [handle, isVirtual]);

  const clear = useCallback(async () => {
    if (isVirtual) return;
    await clearRootHandle();
    setHandle(null);
    setError('');
    setStatus(supported ? 'unset' : 'unsupported');
  }, [supported, isVirtual]);

  const exportBackup = useCallback(async () => {
    if (!isVirtual) return null;
    return exportVirtualDirectoryBackup(userKey);
  }, [isVirtual, userKey]);

  const importBackup = useCallback(
    async (backupObj) => {
      if (!isVirtual) {
        throw new Error('가져오기는 기기 내부 저장소 모드에서만 지원됩니다.');
      }
      const count = await importVirtualDirectoryBackup(userKey, backupObj);
      return count;
    },
    [isVirtual, userKey]
  );

  /** Directory handle of a sub folder (diary / bookclub); created when missing. Requires status 'ready'. */
  const getSubdir = useCallback(
    async (name) => {
      if (!handle || status !== 'ready') throw new Error('상단 [설정] → [폴더 설정]에서 데이터 폴더를 먼저 설정해 주세요.');
      return handle.getDirectoryHandle(name, { create: true });
    },
    [handle, status]
  );

  const value = useMemo(
    () => ({
      supported,
      isVirtual,
      status,
      isReady: status === 'ready',
      folderName: handle?.name || '',
      rootHandle: status === 'ready' ? handle : null,
      error,
      pick,
      requestPermission,
      clear,
      getSubdir,
      exportBackup,
      importBackup,
    }),
    [
      supported,
      isVirtual,
      status,
      handle,
      error,
      pick,
      requestPermission,
      clear,
      getSubdir,
      exportBackup,
      importBackup,
    ]
  );

  return <DataDirectoryContext.Provider value={value}>{children}</DataDirectoryContext.Provider>;
}

export function useDataDirectory() {
  const ctx = useContext(DataDirectoryContext);
  if (!ctx) throw new Error('useDataDirectory must be used inside <DataDirectoryProvider>');
  return ctx;
}
