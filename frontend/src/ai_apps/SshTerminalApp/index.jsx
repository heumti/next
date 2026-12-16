import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Download,
  ExternalLink,
  Filter,
  Loader2,
  Plug,
  Save,
  Send,
  Settings,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import DataDirectoryNotice from '../../components/DataDirectoryNotice';
import { getServiceImageUrl } from '../../components/ServiceIconCard';
import { useDataDirectory } from '../../context/DataDirectoryContext';
import { SSHLOG_SUBDIR } from '../../storage/dataDirectory';
import AnsiTerminalOutput from './ansiRenderer';
import { callSshTerminal } from './api';

const UI_PREFS_STORAGE_KEY = 'ssh_terminal_ui_prefs_v1';
const DEFAULT_FONT_SIZE = 22; // 1.2x of 18px
const DEFAULT_TERM_HEIGHT = 900;
const DEFAULT_SCREEN_WIDTH = 'full'; // 'standard' | 'wide' | 'full'

function loadUiPrefs() {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function downloadText(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function SshTerminalApp({ service }) {
  const slug = service.slug;
  const [searchParams] = useSearchParams();
  const isTerminalWindow = searchParams.get('mode') === 'terminal';
  const dataDir = useDataDirectory();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [providerInfo, setProviderInfo] = useState({ provider: 'openai', model: '' });
  const [paramikoAvailable, setParamikoAvailable] = useState(true);

  // Display settings (persisted in localStorage)
  const initialPrefs = loadUiPrefs();
  const [fontSize, setFontSize] = useState(() => {
    const v = Number(initialPrefs?.fontSize);
    return Number.isFinite(v) && v >= 12 && v <= 36 ? v : DEFAULT_FONT_SIZE;
  });
  const [screenWidth, setScreenWidth] = useState(() =>
    ['standard', 'wide', 'full'].includes(initialPrefs?.screenWidth)
      ? initialPrefs.screenWidth
      : DEFAULT_SCREEN_WIDTH
  );
  const [termHeight, setTermHeight] = useState(() => {
    const v = Number(initialPrefs?.termHeight);
    return Number.isFinite(v) && v >= 480 && v <= 1400 ? v : DEFAULT_TERM_HEIGHT;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        UI_PREFS_STORAGE_KEY,
        JSON.stringify({ fontSize, screenWidth, termHeight })
      );
    } catch {
      // ignore storage errors
    }
  }, [fontSize, screenWidth, termHeight]);

  const widthClass =
    screenWidth === 'standard'
      ? 'max-w-7xl mx-auto'
      : screenWidth === 'wide'
        ? 'max-w-[1600px] mx-auto'
        : 'w-full';

  const [profiles, setProfiles] = useState([]);
  const [selectedProfileId, setSelectedProfileId] = useState('');

  // Connection form (password is session-only, never persisted in DB)
  const [name, setName] = useState('서버 A');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('22');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [trustNewHostKey, setTrustNewHostKey] = useState(true);

  // Remote-stream logging & filtering
  const [loggingEnabled, setLoggingEnabled] = useState(false);
  const [logMode, setLogMode] = useState('all'); // 'all' | 'filter' | 'trigger'
  const [filterPattern, setFilterPattern] = useState('');
  const [filterCommand, setFilterCommand] = useState('');
  const [filterDescription, setFilterDescription] = useState('');
  const [triggerBufferLines, setTriggerBufferLines] = useState(200);
  const [triggerOutputScreen, setTriggerOutputScreen] = useState(true);
  const [triggerSaveDisk, setTriggerSaveDisk] = useState(true);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [filterPromptInput, setFilterPromptInput] = useState('');
  const [generatedFilter, setGeneratedFilter] = useState(null); // { regex, command, explanation }
  const [filterGenerating, setFilterGenerating] = useState(false);
  const [logFiles, setLogFiles] = useState([]);

  // Live terminal state
  const [termState, setTermState] = useState({
    connected: false,
    status: '준비',
    output: '',
    logging_enabled: false,
    log_mode: 'all',
    filter_pattern: '',
    matched_lines: 0,
    filtered_out_lines: 0,
    total_logged_lines: 0,
    filter_hit_count: 0,
    trigger_hit_count: 0,
    trigger_buffer_lines: 200,
    trigger_output_screen: true,
    trigger_save_disk: true,
    memory_buffered_lines: 0,
    log_filename: null,
  });
  const [cmdInput, setCmdInput] = useState('');
  const [inputMode, setInputMode] = useState('line'); // 'line' | 'single'
  const [lastKeyLabel, setLastKeyLabel] = useState('');
  const [localSavedFile, setLocalSavedFile] = useState('');
  const termEndRef = useRef(null);
  const logCursorRef = useRef(0);
  const logFilenameRef = useRef('');
  const writeQueueRef = useRef(Promise.resolve());

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const loadInit = useCallback(async () => {
    try {
      const res = await callSshTerminal(slug, 'init');
      setProfiles(res?.profiles || []);
      if (res?.terminal) {
        setTermState(res.terminal);
        setLoggingEnabled(Boolean(res.terminal.logging_enabled));
        setLogMode(res.terminal.log_mode || 'all');
        if (res.terminal.filter_pattern) setFilterPattern(res.terminal.filter_pattern);
        if (res.terminal.trigger_buffer_lines) setTriggerBufferLines(res.terminal.trigger_buffer_lines);
        if (typeof res.terminal.trigger_output_screen === 'boolean') {
          setTriggerOutputScreen(res.terminal.trigger_output_screen);
        }
        if (typeof res.terminal.trigger_save_disk === 'boolean') {
          setTriggerSaveDisk(res.terminal.trigger_save_disk);
        }
      }
      setLogFiles(res?.log_files || []);
      setParamikoAvailable(Boolean(res?.paramiko_available));
      if (res?.provider || res?.model) {
        setProviderInfo({ provider: res.provider || 'openai', model: res.model || '' });
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '초기 정보를 불러오지 못했습니다.');
    }
  }, [slug]);

  useEffect(() => {
    loadInit();
  }, [loadInit]);

  useEffect(() => {
    const onSettingsUpdated = () => loadInit();
    window.addEventListener('ai-settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('ai-settings-updated', onSettingsUpdated);
  }, [loadInit]);

  const appendToLocalSshLog = useCallback(
    (filename, delta) => {
      if (!dataDir.isReady || !filename || !delta) return;
      writeQueueRef.current = writeQueueRef.current
        .then(async () => {
          const sshDir = await dataDir.getSubdir(SSHLOG_SUBDIR);
          const fh = await sshDir.getFileHandle(filename, { create: true });
          const existing = await fh.getFile();
          const writable = await fh.createWritable({ keepExistingData: true });
          await writable.seek(existing.size);
          await writable.write(delta);
          await writable.close();
          setLocalSavedFile(`${dataDir.folderName}/${SSHLOG_SUBDIR}/${filename}`);
        })
        .catch(() => {
          // Non-fatal: user can still manually save or download
        });
    },
    [dataDir]
  );

  const syncLogDeltaFromTerminal = useCallback(
    (terminal) => {
      if (!terminal) return;
      const fname = terminal.log_filename || '';
      if (typeof terminal.next_log_cursor === 'number') {
        logCursorRef.current = terminal.next_log_cursor;
      }
      if (Array.isArray(terminal.log_entries) && terminal.log_entries.length > 0) {
        for (const entry of terminal.log_entries) {
          if (entry?.filename && entry?.delta) {
            logFilenameRef.current = entry.filename;
            appendToLocalSshLog(entry.filename, entry.delta);
          }
        }
      } else if (fname && terminal.log_delta) {
        logFilenameRef.current = fname;
        appendToLocalSshLog(fname, terminal.log_delta);
      }
    },
    [appendToLocalSshLog]
  );

  // Poll live SSH output while connected
  useEffect(() => {
    if (!termState.connected) return undefined;
    const intervalMs = inputMode === 'single' ? 400 : 800;
    const timer = setInterval(async () => {
      try {
        const res = await callSshTerminal(slug, 'term_poll', {
          log_cursor: logCursorRef.current,
        });
        if (res?.terminal) {
          setTermState(res.terminal);
          syncLogDeltaFromTerminal(res.terminal);
        }
        if (res?.log_files) setLogFiles(res.log_files);
      } catch {
        // ignore transient poll errors
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [slug, termState.connected, inputMode, syncLogDeltaFromTerminal]);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [termState.output]);

  const handleSelectProfile = (idStr) => {
    setSelectedProfileId(idStr);
    const p = profiles.find((item) => String(item.id) === String(idStr));
    if (!p) return;
    setName(p.name);
    setHost(p.host);
    setPort(String(p.port));
    setUsername(p.username);
    setPassword('');
    setLoggingEnabled(Boolean(p.logging_enabled));
    setLogMode(p.log_mode || 'all');
    if (p.filter_pattern) setFilterPattern(p.filter_pattern);
  };

  const handleSaveProfile = async () => {
    setErrorMsg('');
    setNoticeMsg('');
    setBusy(true);
    try {
      const res = await callSshTerminal(slug, 'save_profile', {
        name,
        host,
        port: Number(port) || 22,
        username,
        logging_enabled: loggingEnabled,
        log_mode: logMode,
        filter_pattern: filterPattern,
      });
      setProfiles(res?.profiles || []);
      if (res?.saved?.id) setSelectedProfileId(String(res.saved.id));
      setNoticeMsg('프로필을 저장했습니다. (비밀번호는 보안을 위해 DB에 저장되지 않습니다)');
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '프로필 저장에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProfile = async () => {
    if (!selectedProfileId) return;
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callSshTerminal(slug, 'delete_profile', {
        profile_id: Number(selectedProfileId),
      });
      setProfiles(res?.profiles || []);
      setSelectedProfileId('');
      setNoticeMsg('선택한 프로필을 삭제했습니다.');
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '프로필 삭제에 실패했습니다.');
    }
  };

  const openTerminalPopup = () => {
    return window.open(
      `/apps/${slug}?mode=terminal`,
      `ssh_terminal_${slug}`,
      'width=1440,height=960,resizable=yes,scrollbars=yes'
    );
  };

  const handleConnect = async () => {
    setErrorMsg('');
    setNoticeMsg('');
    if (!host.trim() || !username.trim() || !password) {
      setErrorMsg('IP(Host), ID(Username), 비밀번호를 모두 입력한 뒤 [터미널 접속]을 눌러 주세요.');
      return;
    }
    setBusy(true);
    // Open popup synchronously inside click handler so browser never blocks it
    const popupWin = !isTerminalWindow
      ? window.open('', `ssh_terminal_${slug}`, 'width=1440,height=960,resizable=yes,scrollbars=yes')
      : null;
    try {
      const res = await callSshTerminal(slug, 'term_connect', {
        host,
        port: Number(port) || 22,
        username,
        password,
        trust_new_host_key: trustNewHostKey,
        logging_enabled: loggingEnabled,
        log_mode: logMode,
        filter_pattern: filterPattern,
      });
      if (res?.terminal) {
        setTermState(res.terminal);
        logCursorRef.current = 0;
        logFilenameRef.current = res.terminal.log_filename || '';
      }
      if (res?.log_files) setLogFiles(res.log_files);
      if (popupWin && !popupWin.closed) {
        popupWin.location.href = `/apps/${slug}?mode=terminal`;
        popupWin.focus();
        setNoticeMsg('SSH 터미널에 접속하여 새 터미널 창을 열었습니다.');
      } else {
        setNoticeMsg('SSH 터미널에 접속했습니다.');
      }
    } catch (err) {
      if (popupWin && !popupWin.closed) popupWin.close();
      setErrorMsg(err.response?.data?.detail || 'SSH 접속에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callSshTerminal(slug, 'term_disconnect', {
        log_cursor: logCursorRef.current,
      });
      if (res?.terminal) {
        setTermState(res.terminal);
        syncLogDeltaFromTerminal(res.terminal);
      }
      if (res?.log_files) setLogFiles(res.log_files);
      setNoticeMsg('SSH 연결을 종료했습니다.');
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '연결 종료 중 오류가 발생했습니다.');
    }
  };

  const handleSendCmd = async (e) => {
    e.preventDefault();
    if (!termState.connected) return;
    setErrorMsg('');
    const cmd = cmdInput;
    setCmdInput('');
    try {
      const res = await callSshTerminal(slug, 'term_send', { command: cmd });
      if (res?.terminal) setTermState(res.terminal);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '명령 전송에 실패했습니다.');
    }
  };

  const handleSendRawKey = async (rawData, label) => {
    if (!termState.connected) return;
    setErrorMsg('');
    setLastKeyLabel(label);
    try {
      const res = await callSshTerminal(slug, 'term_send', { raw_data: rawData });
      if (res?.terminal) setTermState(res.terminal);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '키 전송에 실패했습니다.');
    }
  };

  const handleSingleKeyDown = (e) => {
    if (!termState.connected) return;
    if (e.isComposing || e.key === 'Process') return;

    const specialMap = {
      Enter: ['\r', 'Enter'],
      Backspace: ['\x7f', 'Backspace'],
      Tab: ['\t', 'Tab'],
      Escape: ['\x1b', 'Esc'],
      ArrowUp: ['\x1b[A', '↑'],
      ArrowDown: ['\x1b[B', '↓'],
      ArrowRight: ['\x1b[C', '→'],
      ArrowLeft: ['\x1b[D', '←'],
    };

    if (e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase();
      const ctrlMap = {
        c: ['\x03', 'Ctrl+C'],
        d: ['\x04', 'Ctrl+D'],
        z: ['\x1a', 'Ctrl+Z'],
        l: ['\x0c', 'Ctrl+L'],
      };
      if (ctrlMap[k]) {
        e.preventDefault();
        handleSendRawKey(ctrlMap[k][0], ctrlMap[k][1]);
      }
      return;
    }

    if (specialMap[e.key]) {
      e.preventDefault();
      handleSendRawKey(specialMap[e.key][0], specialMap[e.key][1]);
      return;
    }

    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      handleSendRawKey(e.key, e.key === ' ' ? 'Space' : e.key);
    }
  };

  const handleCtrlC = async () => {
    if (!termState.connected) return;
    try {
      const res = await callSshTerminal(slug, 'term_send', { raw_ctrl_c: true });
      if (res?.terminal) setTermState(res.terminal);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Ctrl+C 전송에 실패했습니다.');
    }
  };

  const handleClearScreen = async () => {
    try {
      const res = await callSshTerminal(slug, 'term_clear');
      if (res?.terminal) setTermState(res.terminal);
    } catch {
      // ignore
    }
  };

  const applyLoggingConfig = async (
    nextEnabled,
    nextMode,
    nextPattern,
    opts = {}
  ) => {
    setErrorMsg('');
    const bufLines = Number(opts.triggerBufferLines ?? triggerBufferLines) || 200;
    const outScreen = opts.triggerOutputScreen ?? triggerOutputScreen;
    const saveDisk = opts.triggerSaveDisk ?? triggerSaveDisk;
    try {
      const res = await callSshTerminal(slug, 'update_logging', {
        logging_enabled: nextEnabled,
        log_mode: nextMode,
        filter_pattern: nextPattern,
        trigger_buffer_lines: bufLines,
        trigger_output_screen: outScreen,
        trigger_save_disk: saveDisk,
      });
      if (res?.terminal) setTermState(res.terminal);
      if (res?.log_files) setLogFiles(res.log_files);
      setNoticeMsg(
        nextEnabled
          ? nextMode === 'trigger'
            ? `트리거 메모리 로깅 적용됨 (최근 ${bufLines}줄 메모리 보관, 평소 디스크 미저장 · 조건 발생 시 출력${saveDisk ? '/저장' : ''})`
            : nextMode === 'filter'
              ? `원격 수신 필터 보기 적용됨 (패턴: ${nextPattern}) — 일치 항목과 로그인 셸만 화면에 표시되며, 전체 수신 데이터는 로그 파일에 저장됩니다.`
              : '전체 보기 로깅이 활성화되었습니다. 전체 수신 데이터가 로그 파일에 저장됩니다.'
          : '로깅을 중지했습니다.'
      );
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '로깅/필터 설정 적용에 실패했습니다.');
    }
  };

  const handleOpenFilterModal = () => {
    setErrorMsg('');
    setFilterPromptInput(filterDescription || '');
    setGeneratedFilter(
      filterPattern
        ? {
            regex: filterPattern,
            command: filterCommand || `grep -E '${filterPattern}'`,
            explanation: filterDescription ? `조건: ${filterDescription}` : '',
          }
        : null
    );
    setFilterModalOpen(true);
  };

  const handleGenerateAiFilter = async () => {
    setErrorMsg('');
    if (!filterPromptInput.trim()) {
      setErrorMsg('필터 조건 또는 예시를 입력해 주세요.');
      return;
    }
    setFilterGenerating(true);
    try {
      const res = await callSshTerminal(slug, 'generate_filter', {
        description: filterPromptInput,
      });
      setGeneratedFilter({
        regex: res?.regex || '',
        command: res?.command || '',
        explanation: res?.explanation || '',
      });
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'AI 필터 명령 생성에 실패했습니다.');
    } finally {
      setFilterGenerating(false);
    }
  };

  const handleApplyGeneratedFilter = async () => {
    if (!generatedFilter?.regex?.trim()) {
      setErrorMsg('먼저 [AI 필터 생성]으로 필터 명령을 만들어 주세요.');
      return;
    }
    const nextRegex = generatedFilter.regex.trim();
    const nextCmd = generatedFilter.command?.trim() || `grep -E '${nextRegex}'`;
    const targetMode = logMode === 'trigger' ? 'trigger' : 'filter';
    setFilterPattern(nextRegex);
    setFilterCommand(nextCmd);
    setFilterDescription(filterPromptInput.trim());
    setLogMode(targetMode);
    setLoggingEnabled(true);
    setFilterModalOpen(false);
    await applyLoggingConfig(true, targetMode, nextRegex);
  };

  const handleDownloadLog = async (filename = null) => {
    setErrorMsg('');
    if (!dataDir.isReady) {
      setErrorMsg('로그는 상단 [폴더 설정]으로 지정된 로컬 폴더의 sshlog/ 디렉터리에서만 저장됩니다. 먼저 폴더를 설정·허용해 주세요.');
      return;
    }
    try {
      const res = await callSshTerminal(slug, 'download_log', filename ? { filename } : {});
      if (res?.filename) {
        const sshDir = await dataDir.getSubdir(SSHLOG_SUBDIR);
        const fh = await sshDir.getFileHandle(res.filename, { create: true });
        const writable = await fh.createWritable();
        await writable.write(res.content || '');
        await writable.close();
        const savedPath = `${dataDir.folderName}/${SSHLOG_SUBDIR}/${res.filename}`;
        setLocalSavedFile(savedPath);
        setNoticeMsg(`설정한 폴더(${savedPath})에 전체 로그를 저장했습니다.`);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '로그 파일 저장에 실패했습니다.');
    }
  };

  // Dedicated popup window view (?mode=terminal): only connected terminal & post-connection settings
  const showSetupView = !isTerminalWindow;
  const showTerminalPanel = isTerminalWindow;

  return (
    <div className={`space-y-4 ${isTerminalWindow ? widthClass : 'w-full'}`} data-testid="ssh-terminal-app">
      {/* 상단 헤더 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200 shadow-sm px-5 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={getServiceImageUrl(slug)}
            alt={service.name}
            className="w-9 h-9 rounded-xl object-cover ring-1 ring-slate-200 shrink-0"
          />
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
              {service.name} {isTerminalWindow ? '— 실시간 터미널' : '— 접속 설정'}
            </h2>
          </div>
          {isTerminalWindow && (
            <span
              className={`ml-2 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                termState.connected
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {termState.status}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isTerminalWindow && (
            <button
              type="button"
              disabled={!termState.connected}
              onClick={handleDisconnect}
              data-testid="ssh-disconnect-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 px-3 py-1.5 text-xs font-bold text-rose-700 disabled:opacity-40"
            >
              <Square className="w-3.5 h-3.5" />
              <span>연결 해제</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            data-testid="ssh-settings-toggle"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
            <span>설정</span>
          </button>
        </div>
      </div>

      {settingsOpen && (
        <div
          data-testid="ssh-settings-panel"
          className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-xs text-slate-700 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
            <div>
              <span className="font-bold text-slate-900">AI 모델:</span>{' '}
              <span className="font-mono">
                {providerInfo.provider} / {providerInfo.model || 'default'}
              </span>{' '}
              (상단 헤더의 <strong>Model 설정</strong>에서 변경 가능)
            </div>
            <div>
              <span className="font-bold text-slate-900">SSH 엔진(paramiko):</span>{' '}
              {paramikoAvailable ? (
                <span className="text-emerald-700 font-semibold">사용 가능</span>
              ) : (
                <span className="text-rose-600 font-semibold">미설치 (pip install paramiko 필요)</span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            {/* 폰트 크기 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">터미널 폰트 크기</span>
                <span className="font-mono font-bold text-emerald-700">{fontSize}px</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFontSize((v) => Math.max(12, v - 1))}
                  className="rounded border border-slate-300 bg-white hover:bg-slate-100 px-2 py-0.5 font-bold"
                >
                  -
                </button>
                <input
                  type="range"
                  min={12}
                  max={36}
                  step={1}
                  value={fontSize}
                  data-testid="ssh-font-size-slider"
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="flex-1 accent-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => setFontSize((v) => Math.min(36, v + 1))}
                  className="rounded border border-slate-300 bg-white hover:bg-slate-100 px-2 py-0.5 font-bold"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => setFontSize(DEFAULT_FONT_SIZE)}
                  className="rounded border border-slate-300 bg-white hover:bg-slate-100 px-2 py-0.5 text-[11px]"
                >
                  기본({DEFAULT_FONT_SIZE})
                </button>
              </div>
            </div>

            {/* 화면 가로 크기 */}
            <div className="space-y-1.5">
              <span className="block font-bold text-slate-900">화면 가로 크기</span>
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                {[
                  { id: 'standard', label: '보통 (1280px)' },
                  { id: 'wide', label: '넓게 (1600px)' },
                  { id: 'full', label: '전체 화면 (100%)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`ssh-width-${opt.id}`}
                    onClick={() => setScreenWidth(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      screenWidth === opt.id
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 터미널 세로 높이 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">터미널 세로 높이</span>
                <span className="font-mono font-bold text-emerald-700">{termHeight}px</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={480}
                  max={1400}
                  step={40}
                  value={termHeight}
                  data-testid="ssh-term-height-slider"
                  onChange={(e) => setTermHeight(Number(e.target.value))}
                  className="flex-1 accent-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => setTermHeight(DEFAULT_TERM_HEIGHT)}
                  className="rounded border border-slate-300 bg-white hover:bg-slate-100 px-2 py-0.5 text-[11px]"
                >
                  기본({DEFAULT_TERM_HEIGHT})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-700"
        >
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-800">
          {noticeMsg}
        </div>
      )}

      {/* 기존 창: 접속 정보 및 프로필 설정 바 */}
      {showSetupView && (
        <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedProfileId}
              onChange={(e) => handleSelectProfile(e.target.value)}
              data-testid="ssh-profile-select"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="">저장된 프로필 선택...</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.username}@{p.host}:{p.port})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="프로필명"
              className="w-32 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
            />
            <input
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              data-testid="ssh-host-input"
              placeholder="IP 또는 호스트 (예: 192.168.0.10)"
              className="flex-1 min-w-[180px] rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900"
            />
            <input
              type="number"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              placeholder="Port"
              className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900"
            />
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              data-testid="ssh-username-input"
              placeholder="ID (Username)"
              className="w-36 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="ssh-password-input"
              placeholder="Password (세션 전용)"
              className="w-40 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleConnect}
              data-testid="ssh-connect-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plug className="w-3.5 h-3.5" />}
              <span>터미널 접속 (새 창)</span>
            </button>
            {termState.connected && (
              <>
                <button
                  type="button"
                  onClick={openTerminalPopup}
                  data-testid="ssh-reopen-popup-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>열린 터미널 창 보기</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  data-testid="ssh-disconnect-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 px-3 py-2 text-xs font-bold text-rose-700"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>연결 해제</span>
                </button>
              </>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveProfile}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <Save className="w-3.5 h-3.5" />
              <span>프로필 저장</span>
            </button>
            {selectedProfileId && (
              <button
                type="button"
                onClick={handleDeleteProfile}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-600"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>삭제</span>
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 ml-1">
              <input
                type="checkbox"
                checked={trustNewHostKey}
                onChange={(e) => setTrustNewHostKey(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              <span>최초 접속 호스트 키 허용</span>
            </label>
            <span className="text-xs font-semibold text-slate-600 ml-auto">
              상태: <span className={termState.connected ? 'text-emerald-700' : 'text-slate-500'}>{termState.status}</span>
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            접속 정보를 입력하고 <strong>[터미널 접속 (새 창)]</strong>을 누르면 별도의 터미널 창이 열리며, 새 창에서 로깅·필터·입력 모드·폰트/화면 크기를 설정할 수 있습니다.
          </p>
        </section>
      )}

      {/* 새 창(?mode=terminal): 접속 이후 실시간 터미널 + 필터 로깅 + 입력 모드 */}
      {showTerminalPanel && (
        <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3">
          {/* Logging & Filter 설정 바 */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={loggingEnabled}
                  data-testid="ssh-logging-enable"
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setLoggingEnabled(checked);
                    if (termState.connected) {
                      applyLoggingConfig(checked, logMode, filterPattern);
                    }
                  }}
                  className="rounded border-slate-300 text-emerald-600"
                />
                <span>Logging Enable</span>
              </label>

              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  data-testid="ssh-mode-all"
                  onClick={() => {
                    setLoggingEnabled(true);
                    setLogMode('all');
                    if (termState.connected) applyLoggingConfig(true, 'all', filterPattern);
                  }}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    loggingEnabled && logMode === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  전체 보기
                </button>
                <button
                  type="button"
                  data-testid="ssh-mode-filter"
                  onClick={() => {
                    setLoggingEnabled(true);
                    setLogMode('filter');
                    if (filterPattern.trim()) {
                      if (termState.connected) applyLoggingConfig(true, 'filter', filterPattern);
                    } else {
                      handleOpenFilterModal();
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                    loggingEnabled && logMode === 'filter'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Filter className="w-3 h-3" />
                  <span>Filter 보기</span>
                </button>
                <button
                  type="button"
                  data-testid="ssh-mode-trigger"
                  onClick={() => {
                    setLoggingEnabled(true);
                    setLogMode('trigger');
                    if (filterPattern.trim()) {
                      if (termState.connected) applyLoggingConfig(true, 'trigger', filterPattern);
                    } else {
                      handleOpenFilterModal();
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                    loggingEnabled && logMode === 'trigger'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>트리거 로깅 (메모리)</span>
                </button>
              </div>

              {loggingEnabled && (
                <>

                  {(logMode === 'filter' || logMode === 'trigger') && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleOpenFilterModal}
                        data-testid="ssh-filter-setup-btn"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>필터 설정</span>
                      </button>
                      {filterPattern ? (
                        <span
                          data-testid="ssh-active-filter-badge"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 font-mono text-xs text-emerald-800"
                        >
                          <span className="font-sans font-semibold text-slate-500">
                            {logMode === 'trigger' ? '트리거 조건:' : '적용 명령:'}
                          </span>
                          <span>{filterCommand || `grep -E '${filterPattern}'`}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-amber-700 font-medium">
                          [필터 설정]을 눌러 조건을 입력하면 AI가 필터 명령을 자동 생성합니다.
                        </span>
                      )}
                      <span
                        data-testid="ssh-filter-hit-count"
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800"
                      >
                        {logMode === 'trigger'
                          ? `필터(트리거) 동작: ${termState.trigger_hit_count ?? 0}회 · 메모리 ${termState.memory_buffered_lines ?? 0}/${termState.trigger_buffer_lines ?? triggerBufferLines}줄`
                          : `필터 동작: ${termState.filter_hit_count ?? termState.matched_lines ?? 0}회 (숨김 ${termState.filtered_out_lines ?? 0}줄)`}
                      </span>
                    </div>
                  )}
                </>
              )}

              <div className="flex items-center gap-2 ml-auto">
                {termState.log_filename && (
                  <button
                    type="button"
                    onClick={() => handleDownloadLog(termState.log_filename)}
                    data-testid="ssh-download-current-log"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      전체 로그 저장 ({termState.total_logged_lines}줄
                      {termState.log_mode === 'filter' ? ` · 숨김 ${termState.filtered_out_lines}줄` : ''})
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearScreen}
                  className="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600"
                >
                  화면 지우기
                </button>
              </div>
            </div>

            {loggingEnabled && logMode === 'trigger' && (
              <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-200 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <span>메모리 보관 크기:</span>
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    step={10}
                    value={triggerBufferLines}
                    data-testid="ssh-trigger-lines-input"
                    onChange={(e) => setTriggerBufferLines(Number(e.target.value) || 1)}
                    className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900"
                  />
                  <span>줄 (Line)</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={triggerOutputScreen}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setTriggerOutputScreen(next);
                      if (termState.connected && filterPattern.trim()) {
                        applyLoggingConfig(true, 'trigger', filterPattern, { triggerOutputScreen: next });
                      }
                    }}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>트리거 발생 시 화면 출력</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={triggerSaveDisk}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setTriggerSaveDisk(next);
                      if (termState.connected && filterPattern.trim()) {
                        applyLoggingConfig(true, 'trigger', filterPattern, { triggerSaveDisk: next });
                      }
                    }}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>트리거 발생 시 파일 저장 (sshlog)</span>
                </label>
                <button
                  type="button"
                  disabled={!filterPattern.trim()}
                  onClick={() => applyLoggingConfig(true, 'trigger', filterPattern)}
                  data-testid="ssh-trigger-apply-btn"
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1 text-xs font-bold text-white disabled:opacity-40"
                >
                  버퍼 설정 적용
                </button>
              </div>
            )}

            {loggingEnabled && (logMode !== 'trigger' || triggerSaveDisk) && !dataDir.isReady && (
              <DataDirectoryNotice
                subdir={SSHLOG_SUBDIR}
                appLabel="SSH 터미널 로그"
                testIdPrefix="ssh-log"
              />
            )}

            {loggingEnabled && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                <span>
                  {logMode === 'trigger'
                    ? `평소에는 디스크에 저장하지 않고 최근 ${triggerBufferLines}줄을 메모리에만 보관하다가, 트리거 로그가 발생하면 설정에 따라 메모리 로그를 출력${triggerSaveDisk ? '·파일 저장' : ''}합니다.`
                    : logMode === 'filter'
                      ? '원격(Remote) 수신 데이터를 출력 전 실시간 필터링해 일치 항목과 로그인 셸만 화면에 표시하며, 수신 데이터 전체가 설정 폴더의 sshlog/에 1MB 단위(줄 단위 분할)로 자동 저장됩니다.'
                      : '원격(Remote)에서 수신되는 모든 데이터를 화면에 출력하면서 설정 폴더의 sshlog/에 1MB 단위(줄 단위 분할)로 자동 저장합니다.'}
                  {localSavedFile && (
                    <span className="ml-2 font-mono font-semibold text-emerald-700">
                      (저장 위치: {localSavedFile})
                    </span>
                  )}
                </span>
                {logFiles.length > 0 && (
                  <div className="inline-flex items-center gap-1.5">
                    <span className="font-semibold text-slate-700">저장된 로그:</span>
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) handleDownloadLog(e.target.value);
                        e.target.value = '';
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                    >
                      <option value="">파일 선택하여 다운로드 ({logFiles.length})</option>
                      {logFiles.map((f) => (
                        <option key={f.filename} value={f.filename}>
                          {f.filename} ({f.size_bytes}B)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 터미널 출력 영역 */}
          <pre
            data-testid="ssh-terminal-output"
            style={{ fontSize: `${fontSize}px`, height: `${termHeight}px` }}
            className="rounded-xl bg-slate-950 text-slate-200 font-mono leading-relaxed p-5 resize-y overflow-y-auto whitespace-pre-wrap break-all"
          >
            {termState.output ? (
              <AnsiTerminalOutput text={termState.output} />
            ) : (
              '상단에서 IP, ID, 비밀번호를 입력하고 [터미널 접속]을 누르세요.\nLogging Enable → Filter 보기를 켜면 원격 수신 데이터 중 일치 항목만 화면에 출력되고 나머지는 파일로 저장됩니다.'
            )}
            <span ref={termEndRef} />
          </pre>

          {/* 입력 모드 전환 + 원격 명령 입력 영역 (한줄 입력 / Single Key 선택) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  data-testid="ssh-input-mode-line"
                  onClick={() => setInputMode('line')}
                  className={`rounded-md px-3 py-1 transition-colors ${
                    inputMode === 'line' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  한줄 입력
                </button>
                <button
                  type="button"
                  data-testid="ssh-input-mode-single"
                  onClick={() => setInputMode('single')}
                  className={`rounded-md px-3 py-1 transition-colors ${
                    inputMode === 'single' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  Single Key 모드
                </button>
              </div>
              <span className="text-[11px] text-slate-500">
                {inputMode === 'single'
                  ? `키를 누르는 즉시 원격 셸로 전송됩니다.${lastKeyLabel ? ` (최근 전송: ${lastKeyLabel})` : ''}`
                  : '명령어 한 줄을 입력한 뒤 Enter 또는 [전송]을 누르면 실행됩니다.'}
              </span>
            </div>

            {inputMode === 'line' ? (
              <form onSubmit={handleSendCmd} className="flex items-center gap-2">
                <input
                  type="text"
                  value={cmdInput}
                  onChange={(e) => setCmdInput(e.target.value)}
                  disabled={!termState.connected}
                  data-testid="ssh-cmd-input"
                  style={{ fontSize: `${fontSize}px` }}
                  placeholder="원격 명령 입력 후 Enter (예: uname -a, tail -f /var/log/syslog)"
                  className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 font-mono text-slate-900 disabled:bg-slate-100"
                />
                <button
                  type="button"
                  disabled={!termState.connected}
                  onClick={handleCtrlC}
                  className="rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3.5 py-3 text-xs font-bold text-amber-900 disabled:opacity-40"
                >
                  Ctrl+C
                </button>
                <button
                  type="submit"
                  disabled={!termState.connected}
                  data-testid="ssh-cmd-send-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>전송</span>
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value=""
                  readOnly
                  onKeyDown={handleSingleKeyDown}
                  disabled={!termState.connected}
                  data-testid="ssh-single-key-input"
                  placeholder={
                    termState.connected
                      ? '여기를 클릭한 뒤 키를 누르면 즉시 1키씩 원격으로 전송됩니다 (Enter, Tab, Esc, 방향키, Ctrl+C 지원)'
                      : '터미널에 먼저 접속해 주세요.'
                  }
                  className="flex-1 min-w-[260px] rounded-xl border-2 border-emerald-400 bg-emerald-50/40 px-4 py-2.5 font-mono text-[16px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:border-slate-300 disabled:bg-slate-100"
                />
                {[
                  { label: 'Enter', raw: '\r' },
                  { label: 'Tab', raw: '\t' },
                  { label: 'Esc', raw: '\x1b' },
                  { label: 'Ctrl+C', raw: '\x03' },
                  { label: 'Ctrl+D', raw: '\x04' },
                ].map((k) => (
                  <button
                    key={k.label}
                    type="button"
                    disabled={!termState.connected}
                    onClick={() => handleSendRawKey(k.raw, k.label)}
                    className="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-40"
                  >
                    {k.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* AI 필터 설정 모달 */}
      {filterModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setFilterModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            data-testid="ssh-filter-modal"
            className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                <span>AI 필터 설정</span>
              </h3>
              <button
                type="button"
                onClick={() => setFilterModalOpen(false)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
              >
                닫기
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                화면에 출력할 조건(예시)을 자연어로 입력해 주세요
              </label>
              <textarea
                rows={3}
                value={filterPromptInput}
                onChange={(e) => setFilterPromptInput(e.target.value)}
                data-testid="ssh-filter-prompt-input"
                placeholder="예) #으로 시작하고, VISUAL 글자가 있는 Line만 출력"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={filterGenerating || !filterPromptInput.trim()}
                onClick={handleGenerateAiFilter}
                data-testid="ssh-filter-ai-generate-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {filterGenerating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>AI 필터 명령 생성</span>
              </button>
              <span className="text-[11px] text-slate-500">
                모델: {providerInfo.provider} / {providerInfo.model || 'default'}
              </span>
            </div>

            {generatedFilter && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2.5">
                <div>
                  <div className="text-[11px] font-bold text-emerald-900">생성된 필터 명령</div>
                  <div
                    data-testid="ssh-generated-filter-command"
                    className="mt-1 rounded-lg bg-slate-950 text-emerald-300 font-mono text-xs px-3 py-2 break-all"
                  >
                    {generatedFilter.command}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-bold text-slate-700">적용 정규식 (필요 시 직접 수정 가능)</div>
                  <input
                    type="text"
                    value={generatedFilter.regex}
                    onChange={(e) =>
                      setGeneratedFilter((prev) => ({
                        ...prev,
                        regex: e.target.value,
                        command: `grep -E '${e.target.value}'`,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900"
                  />
                </div>
                {generatedFilter.explanation && (
                  <p className="text-xs text-slate-700">{generatedFilter.explanation}</p>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setFilterModalOpen(false)}
                className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                취소
              </button>
              <button
                type="button"
                disabled={!generatedFilter?.regex?.trim()}
                onClick={handleApplyGeneratedFilter}
                data-testid="ssh-filter-modal-apply-btn"
                className="rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                필터 적용
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
