import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  GitMerge,
  ListTodo,
  Loader2,
  MapPin,
  Pencil,
  Phone,
  Save,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import { getServiceImageUrl } from '../../components/ServiceIconCard';
import { callSmartScheduler } from './api';
import { STATUS_ORDER, getStatusStyle } from './statusStyles';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const SAMPLE_MEMOS = [
  {
    label: '시작예정 예시',
    text: '내일 오후 3시에 마케팅팀과 신규 캠페인 킥오프 회의 시작 예정. 발표 슬라이드 사전 공유 필요.',
  },
  {
    label: '진행중 예시',
    text: '오늘 오후 6시까지 분기 실적 보고서 작성 중. 매출 차트 검수 후 팀장님께 제출해야 함.',
  },
  {
    label: '지연중 예시',
    text: '2026-12-01 오후 2시 마감 서버 보안 점검 지연 중. 로그 검토 후 즉시 보고 필요.',
  },
  {
    label: '미완료 종료 예시',
    text: '2026-12-05 오후 4시 외부 파트너 제안 미팅 일정 취소로 미완료 종료.',
  },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function buildMonthGrid(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < startWeekday; i += 1) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(`${year}-${pad2(monthIndex + 1)}-${pad2(d)}`);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

function parseYearMonth(dateStr) {
  const parts = String(dateStr || '').split('-');
  if (parts.length === 3) {
    const y = Number(parts[0]);
    const m = Number(parts[1]) - 1;
    if (y >= 2000 && m >= 0 && m <= 11) {
      return { year: y, month: m };
    }
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

export default function SmartSchedulerApp({ service }) {
  const slug = service.slug;

  const [items, setItems] = useState([]);
  const [datesSummary, setDatesSummary] = useState({});
  const [similarGroups, setSimilarGroups] = useState([]);
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergingGroupId, setMergingGroupId] = useState(null);
  const [mergeDrafts, setMergeDrafts] = useState({});
  const [settingsPanelOpen, setSettingsPanelOpen] = useState(false);
  const [todayKst, setTodayKst] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [calView, setCalView] = useState(() => parseYearMonth(new Date().toISOString().slice(0, 10)));
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('전체');
  const [providerInfo, setProviderInfo] = useState({ provider: 'openai', model: '' });

  const [memoInput, setMemoInput] = useState('');
  const [loadingInit, setLoadingInit] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  // Editable schedule date/time & memo text fields in the detail panel
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [isEditingMemo, setIsEditingMemo] = useState(false);
  const [editMemoText, setEditMemoText] = useState('');

  // Kakao local place search state in the detail panel
  const [placeSearchQuery, setPlaceSearchQuery] = useState('');
  const [placeSearchResults, setPlaceSearchResults] = useState([]);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [placeErrorMsg, setPlaceErrorMsg] = useState('');
  const [placeNoticeMsg, setPlaceNoticeMsg] = useState('');

  const applyListResponse = useCallback((res, focusItem = null) => {
    const nextItems = res?.items || [];
    const nextGroups = Array.isArray(res?.similar_groups) ? res.similar_groups : [];
    setItems(nextItems);
    setDatesSummary(res?.dates_summary || {});
    setSimilarGroups(nextGroups);
    setMergeDrafts((prev) => {
      const updated = {};
      nextGroups.forEach((g) => {
        updated[g.group_id] = prev[g.group_id] || {
          primaryId: g.suggested_primary_id,
          selectedIds: (g.items || []).map((it) => it.id),
          title: g.suggested_title || '',
          targetDate: g.suggested_date || '',
          targetTime: g.suggested_time || '',
          status: g.suggested_status || '시작전',
          memoText: g.suggested_memo || '',
        };
      });
      return updated;
    });
    if (nextGroups.length === 0) {
      setMergeModalOpen(false);
    }
    if (res?.today_kst) {
      setTodayKst(res.today_kst);
    }
    if (res?.provider || res?.model) {
      setProviderInfo({
        provider: res.provider || 'openai',
        model: res.model || '',
      });
    }
    if (focusItem) {
      setSelectedItemId(focusItem.id);
      setSelectedDate(focusItem.target_date);
      setCalView(parseYearMonth(focusItem.target_date));
    }
  }, []);

  const loadItems = useCallback(async () => {
    setLoadingInit(true);
    setErrorMsg('');
    try {
      const res = await callSmartScheduler(slug, 'list_items');
      applyListResponse(res);
      const today = res?.today_kst || new Date().toISOString().slice(0, 10);
      setSelectedDate(today);
      setCalView(parseYearMonth(today));
      if (res?.items?.length > 0) {
        setSelectedItemId(res.items[0].id);
      }
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '일정 목록을 불러오지 못했습니다.'
      );
    } finally {
      setLoadingInit(false);
    }
  }, [slug, applyListResponse]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  useEffect(() => {
    const onSettingsUpdated = () => {
      loadItems();
    };
    window.addEventListener('ai-settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('ai-settings-updated', onSettingsUpdated);
  }, [loadItems]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedItemId) || null,
    [items, selectedItemId]
  );

  useEffect(() => {
    if (selectedItem) {
      setEditDate(selectedItem.target_date);
      setEditTime(selectedItem.target_time);
      setEditMemoText(selectedItem.memo_text);
      setIsEditingMemo(false);
      setPlaceSearchQuery(selectedItem.place_name || selectedItem.todo_title || '');
      setPlaceSearchResults([]);
      setPlaceErrorMsg('');
      setPlaceNoticeMsg('');
    } else {
      setEditDate('');
      setEditTime('');
      setEditMemoText('');
      setIsEditingMemo(false);
      setPlaceSearchQuery('');
      setPlaceSearchResults([]);
      setPlaceErrorMsg('');
      setPlaceNoticeMsg('');
    }
  }, [selectedItem]);

  const handleAnalyzeAndAdd = async (e) => {
    e.preventDefault();
    const trimmed = memoInput.trim();
    if (!trimmed || analyzing) return;

    setAnalyzing(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callSmartScheduler(slug, 'create_from_memo', {
        memo_text: trimmed,
      });
      const created = res?.created;
      applyListResponse(res, created);
      setMemoInput('');
      if (res?.place_error) {
        setErrorMsg(res.place_error);
        setPlaceErrorMsg(res.place_error);
      }
      if (created) {
        const hasMatch = (res?.similar_groups || []).some((g) =>
          (g.items || []).some((it) => it.id === created.id)
        );
        const placeNote = created.place_name
          ? created.place_phone
            ? ` (매장: ${created.place_name} · ${created.place_phone})`
            : ` (매장: ${created.place_name})`
          : '';
        setNoticeMsg(
          hasMatch
            ? `${created.target_date} ${created.target_time} 일정이 등록되었으나, 기존 일정과 동일하거나 유사한 일정이 발견되었습니다. 상단의 [확인 및 하나로 합치기]에서 병합할 수 있습니다.${placeNote}`
            : `AI가 메모를 분석해 ${created.target_date} ${created.target_time} (${created.status}) 일정으로 자동 등록했습니다.${placeNote}`
        );
      }
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '메모 AI 분석 및 일정 등록에 실패했습니다.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUpdateMergeDraft = (groupId, patch) => {
    setMergeDrafts((prev) => ({
      ...prev,
      [groupId]: { ...(prev[groupId] || {}), ...patch },
    }));
  };

  const handleSelectMergePrimary = (group, item) => {
    handleUpdateMergeDraft(group.group_id, {
      primaryId: item.id,
      title: item.todo_title,
      targetDate: item.target_date,
      targetTime: item.target_time,
      status: item.status,
    });
  };

  const handleToggleMergeItem = (group, itemId) => {
    const cur = mergeDrafts[group.group_id];
    if (!cur) return;
    const exists = cur.selectedIds.includes(itemId);
    let nextIds = exists
      ? cur.selectedIds.filter((id) => id !== itemId)
      : [...cur.selectedIds, itemId];
    if (nextIds.length < 2) return;
    const nextPrimary = nextIds.includes(cur.primaryId) ? cur.primaryId : nextIds[0];
    const selectedObjs = (group.items || []).filter((it) => nextIds.includes(it.id));
    const uniqueMemos = [];
    selectedObjs.forEach((it) => {
      const m = String(it.memo_text || '').trim();
      if (m && !uniqueMemos.includes(m)) uniqueMemos.push(m);
    });
    handleUpdateMergeDraft(group.group_id, {
      selectedIds: nextIds,
      primaryId: nextPrimary,
      memoText: uniqueMemos.join('\n---\n').slice(0, 2000),
    });
  };

  const handleMergeGroup = async (group) => {
    const draft = mergeDrafts[group.group_id];
    if (!draft || draft.selectedIds.length < 2 || mergingGroupId) return;
    setMergingGroupId(group.group_id);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callSmartScheduler(slug, 'merge_items', {
        item_ids: draft.selectedIds,
        primary_id: draft.primaryId,
        todo_title: draft.title.trim() || undefined,
        target_date: draft.targetDate || undefined,
        target_time: draft.targetTime || undefined,
        status: draft.status || undefined,
        memo_text: draft.memoText.trim() || undefined,
      });
      const merged = res?.merged;
      applyListResponse(res, merged);
      setNoticeMsg(
        `유사 일정 ${draft.selectedIds.length}건을 '${merged?.todo_title || draft.title}' 일정 하나로 합쳤습니다.`
      );
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '일정 병합에 실패했습니다.');
    } finally {
      setMergingGroupId(null);
    }
  };

  const handleUpdateStatus = async (itemId, nextStatus) => {
    setUpdating(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callSmartScheduler(slug, 'update_item', {
        item_id: itemId,
        status: nextStatus,
      });
      applyListResponse(res, res?.updated);
      setNoticeMsg(
        `진행 상태가 '${getStatusStyle(nextStatus).label}'(으)로 변경되었습니다.`
      );
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '상태 변경에 실패했습니다.');
    } finally {
      setUpdating(false);
    }
  };

  const handleSaveMemoText = async (e) => {
    e.preventDefault();
    const trimmed = editMemoText.trim();
    if (!selectedItem || !trimmed || updating) return;
    setUpdating(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callSmartScheduler(slug, 'update_item', {
        item_id: selectedItem.id,
        memo_text: trimmed,
        reanalyze: true,
      });
      const updated = res?.updated;
      applyListResponse(res, updated);
      setIsEditingMemo(false);
      if (res?.place_error) {
        setErrorMsg(res.place_error);
        setPlaceErrorMsg(res.place_error);
      }
      if (updated) {
        setNoticeMsg(
          `메모 변경이 저장되었으며 스케줄러 일정이 ${updated.target_date} ${updated.target_time} (${getStatusStyle(updated.status).label})로 자동 업데이트되었습니다.`
        );
      }
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '메모 변경 저장 및 일정 업데이트에 실패했습니다.'
      );
    } finally {
      setUpdating(false);
    }
  };

  const handleSaveScheduleTime = async (e) => {
    e.preventDefault();
    if (!selectedItem || updating) return;
    setUpdating(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callSmartScheduler(slug, 'update_item', {
        item_id: selectedItem.id,
        target_date: editDate,
        target_time: editTime,
      });
      applyListResponse(res, res?.updated);
      setNoticeMsg(`목표 시각이 ${editDate} ${editTime}(으)로 수정되었습니다.`);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '목표 시각 수정에 실패했습니다.');
    } finally {
      setUpdating(false);
    }
  };

  const handleSearchKakaoPlace = async (e) => {
    e.preventDefault();
    const q = placeSearchQuery.trim();
    if (!q || searchingPlace) return;
    setSearchingPlace(true);
    setErrorMsg('');
    setNoticeMsg('');
    setPlaceErrorMsg('');
    setPlaceNoticeMsg('');
    try {
      const res = await callSmartScheduler(slug, 'search_place', { query: q });
      const places = Array.isArray(res?.places) ? res.places : [];
      setPlaceSearchResults(places);
      if (res?.error) {
        setErrorMsg(res.error);
        setPlaceErrorMsg(res.error);
      } else if (places.length === 0) {
        const msg = `'${q}'에 대한 카카오 로컬 검색 결과가 없습니다.`;
        setNoticeMsg(msg);
        setPlaceNoticeMsg(msg);
      }
    } catch (err) {
      const msg = err.response?.data?.detail || '카카오 매장 검색에 실패했습니다.';
      setErrorMsg(msg);
      setPlaceErrorMsg(msg);
    } finally {
      setSearchingPlace(false);
    }
  };

  const handleApplyPlaceToItem = async (place) => {
    if (!selectedItem || updating) return;
    setUpdating(true);
    setErrorMsg('');
    setNoticeMsg('');
    setPlaceErrorMsg('');
    setPlaceNoticeMsg('');
    try {
      const res = await callSmartScheduler(slug, 'update_item', {
        item_id: selectedItem.id,
        place_name: place.name || '',
        place_phone: place.phone || '',
        place_address: place.address || '',
        place_category: place.category || '',
        place_link: place.link || '',
      });
      applyListResponse(res, res?.updated);
      setPlaceSearchResults([]);
      const msg = place.phone
        ? `매장 정보(${place.name} · ${place.phone})가 일정에 저장되었습니다.`
        : `매장 정보(${place.name})가 일정에 저장되었습니다.`;
      setNoticeMsg(msg);
      setPlaceNoticeMsg(msg);
    } catch (err) {
      const msg = err.response?.data?.detail || '매장 정보 저장에 실패했습니다.';
      setErrorMsg(msg);
      setPlaceErrorMsg(msg);
    } finally {
      setUpdating(false);
    }
  };

  const handleDeleteItem = async (itemId) => {
    setUpdating(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callSmartScheduler(slug, 'delete_item', {
        item_id: itemId,
      });
      applyListResponse(res);
      if (selectedItemId === itemId) {
        setSelectedItemId(res?.items?.[0]?.id ?? null);
      }
      setNoticeMsg('선택한 일정 메모가 삭제되었습니다.');
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '일정 삭제에 실패했습니다.');
    } finally {
      setUpdating(false);
    }
  };

  const handleSelectItem = (item) => {
    setSelectedItemId(item.id);
    setSelectedDate(item.target_date);
    setCalView(parseYearMonth(item.target_date));
  };

  const monthCells = useMemo(
    () => buildMonthGrid(calView.year, calView.month),
    [calView.year, calView.month]
  );

  const itemsForSelectedDate = useMemo(
    () => items.filter((it) => it.target_date === selectedDate),
    [items, selectedDate]
  );

  const filteredMemos = useMemo(() => {
    if (statusFilter === '전체') return items;
    return items.filter((it) => it.status === statusFilter);
  }, [items, statusFilter]);

  const statusCounts = useMemo(() => {
    const counts = {
      전체: items.length,
      시작전: 0,
      진행중: 0,
      시작예정: 0,
      지연중: 0,
      미완료종료: 0,
      완료: 0,
    };
    items.forEach((it) => {
      if (counts[it.status] !== undefined) counts[it.status] += 1;
    });
    return counts;
  }, [items]);

  const delayedItems = useMemo(
    () => items.filter((it) => it.status === '지연중'),
    [items]
  );

  const incompleteClosedItems = useMemo(
    () => items.filter((it) => it.status === '미완료종료'),
    [items]
  );

  const scheduledDates = useMemo(
    () => Object.keys(datesSummary).sort(),
    [datesSummary]
  );

  const shiftMonth = (delta) => {
    setCalView((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  return (
    <div className="space-y-6" data-testid="smart-scheduler-app">
      {/* 1. 상단 헤더 */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src={getServiceImageUrl(service.slug)}
              alt="스케줄러"
              data-testid="scheduler-service-icon"
              className="w-14 h-14 rounded-xl object-cover ring-1 ring-cyan-200 shadow-xs shrink-0"
            />
            <h1
              data-testid="scheduler-service-title"
              className="text-xl sm:text-2xl font-bold text-slate-900 truncate"
            >
              스케줄러
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setSettingsPanelOpen((prev) => !prev)}
            data-testid="scheduler-settings-toggle-btn"
            aria-expanded={settingsPanelOpen}
            aria-label="모델 설정 정보"
            title="모델 설정 정보 보기"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-bold shrink-0 transition-colors ${
              settingsPanelOpen
                ? 'border-cyan-600 bg-cyan-600 text-white shadow-xs'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
            <span>설정</span>
          </button>
        </div>

        {settingsPanelOpen && (
          <div
            data-testid="scheduler-settings-panel"
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 flex flex-wrap items-center gap-2 text-xs"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-50 border border-cyan-200 px-3 py-1 font-semibold text-cyan-800">
              <CalendarIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Smart Scheduler · 독립 DB(smart_scheduler.db)</span>
            </span>
            {providerInfo.model && (
              <span
                data-testid="scheduler-model-badge"
                className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 font-mono text-slate-700"
              >
                <Sparkles className="w-3.5 h-3.5 text-cyan-600" aria-hidden="true" />
                <span>
                  {providerInfo.provider.toUpperCase()} · {providerInfo.model}
                </span>
              </span>
            )}
          </div>
        )}

        {similarGroups.length > 0 && (
          <div
            data-testid="scheduler-similar-banner"
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm text-amber-900">
              <GitMerge className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
              <span>
                동일하거나 유사한 일정 그룹 <strong>{similarGroups.length}건</strong>이 감지되었습니다.
                내용을 확인하고 하나로 합칠 수 있습니다.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMergeModalOpen(true)}
              data-testid="scheduler-open-merge-modal-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-colors shrink-0"
            >
              <GitMerge className="w-3.5 h-3.5" aria-hidden="true" />
              <span>확인 및 하나로 합치기</span>
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700"
          >
            {errorMsg}
          </div>
        )}

        {noticeMsg && (
          <div
            role="status"
            data-testid="scheduler-notice-banner"
            className="rounded-lg border border-cyan-200 bg-cyan-50 px-3.5 py-2 text-xs font-medium text-cyan-900 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-cyan-600 shrink-0" aria-hidden="true" />
            <span>{noticeMsg}</span>
          </div>
        )}
      </div>

      {/* 2. 향후 일정 메모 입력 및 LLM 자동 분석 등록 폼 */}
      <form
        onSubmit={handleAnalyzeAndAdd}
        className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-cyan-600" aria-hidden="true" />
            <span>향후 일정 메모 입력</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">빠른 예시:</span>
          {SAMPLE_MEMOS.map((sample, idx) => (
            <button
              key={sample.label}
              type="button"
              disabled={analyzing}
              onClick={() => setMemoInput(sample.text)}
              data-testid={`scheduler-sample-btn-${idx}`}
              className="rounded-full border border-cyan-200 bg-cyan-50/70 px-3 py-1 text-xs font-medium text-cyan-800 hover:bg-cyan-100 disabled:opacity-50"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          value={memoInput}
          onChange={(e) => setMemoInput(e.target.value)}
          disabled={analyzing}
          maxLength={2000}
          placeholder="예: 내일 오후 3시에 팀 기획안 리뷰 미팅 시작 예정. 발표 자료 최종 검토 필요."
          data-testid="scheduler-memo-input"
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 leading-relaxed focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-200"
        />

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400">
            {memoInput.length} / 2000자
          </span>
          <button
            type="submit"
            disabled={analyzing || !memoInput.trim()}
            data-testid="scheduler-analyze-btn"
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-cyan-700 disabled:opacity-50 transition-colors shadow-sm"
          >
            {analyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {analyzing ? 'AI가 메모를 분석하는 중...' : 'AI 분석 및 스케줄러 자동 등록'}
            </span>
          </button>
        </div>
      </form>

      {/* 3. 지연중 · 미완료 종료 별도 현황 패널 */}
      {!loadingInit && (
        <section
          data-testid="scheduler-attention-panel"
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          {/* 지연중인 일정 카드 */}
          <div
            data-testid="delayed-items-card"
            className="rounded-2xl bg-rose-50/60 border border-rose-200 shadow-sm p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-rose-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600" aria-hidden="true" />
                <span>지연중인 일정 (목표 시각 경과 / 지연)</span>
              </h2>
              <span
                data-testid="delayed-items-count"
                className="rounded-full bg-rose-100 border border-rose-300 px-2.5 py-0.5 text-xs font-bold text-rose-800"
              >
                {delayedItems.length}건
              </span>
            </div>
            {delayedItems.length === 0 ? (
              <p className="text-xs text-rose-700/70">
                현재 지연중인 일정이 없습니다.
              </p>
            ) : (
              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {delayedItems.map((item) => (
                  <div
                    key={item.id}
                    data-testid={`delayed-item-${item.id}`}
                    className={`rounded-xl border border-rose-200 bg-white p-3 flex flex-wrap items-center justify-between gap-2 ${
                      item.id === selectedItemId ? 'ring-2 ring-rose-400' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="font-mono text-[11px] font-semibold text-rose-700">
                        {item.target_date} · {item.target_time}
                      </div>
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {item.todo_title}
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => handleUpdateStatus(item.id, '완료')}
                        data-testid={`delayed-mark-done-${item.id}`}
                        className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        완료
                      </button>
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => handleUpdateStatus(item.id, '미완료종료')}
                        data-testid={`delayed-mark-incomplete-${item.id}`}
                        className="rounded-md bg-purple-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-purple-700 disabled:opacity-50"
                      >
                        미완료 종료
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 미완료 종료 일정 카드 */}
          <div
            data-testid="incomplete-closed-items-card"
            className="rounded-2xl bg-purple-50/60 border border-purple-200 shadow-sm p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-purple-900 flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-purple-600" aria-hidden="true" />
                <span>미완료 상태로 종료된 일정</span>
              </h2>
              <span
                data-testid="incomplete-closed-items-count"
                className="rounded-full bg-purple-100 border border-purple-300 px-2.5 py-0.5 text-xs font-bold text-purple-800"
              >
                {incompleteClosedItems.length}건
              </span>
            </div>
            {incompleteClosedItems.length === 0 ? (
              <p className="text-xs text-purple-700/70">
                미완료 상태로 종료된 일정이 없습니다.
              </p>
            ) : (
              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {incompleteClosedItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    data-testid={`incomplete-closed-item-${item.id}`}
                    className={`w-full text-left rounded-xl border border-purple-200 bg-white p-3 hover:border-purple-400 transition-all ${
                      item.id === selectedItemId ? 'ring-2 ring-purple-400' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-purple-700">
                        {item.target_date} · {item.target_time}
                      </span>
                      <span className="rounded-full bg-purple-100 border border-purple-300 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                        미완료 종료
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 mt-1 truncate">
                      {item.todo_title}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 4. 메인 작업 영역: 날짜별 캘린더 스케줄러 + 선택된 날짜 시간표 */}
      {loadingInit ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">
          일정 스케줄러 데이터를 불러오는 중...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* 왼쪽(7칸): 월간 캘린더 스케줄러 */}
            <section
              data-testid="scheduler-calendar"
              className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-cyan-600" aria-hidden="true" />
                  <span>
                    {calView.year}년 {calView.month + 1}월 스케줄러
                  </span>
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    aria-label="이전 달"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(todayKst);
                      setCalView(parseYearMonth(todayKst));
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    오늘
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    aria-label="다음 달"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* 요일 헤더 */}
              <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500">
                {WEEKDAYS.map((wd, idx) => (
                  <div
                    key={wd}
                    className={
                      idx === 0
                        ? 'text-rose-500 py-1'
                        : idx === 6
                        ? 'text-blue-500 py-1'
                        : 'py-1'
                    }
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* 날짜 그리드 */}
              <div className="grid grid-cols-7 gap-1.5">
                {monthCells.map((dateStr, idx) => {
                  if (!dateStr) {
                    return <div key={`empty-${idx}`} className="min-h-[68px]" />;
                  }
                  const dayNum = Number(dateStr.slice(-2));
                  const summary = datesSummary[dateStr];
                  const isSelected = dateStr === selectedDate;
                  const isToday = dateStr === todayKst;
                  const activeStatuses = summary
                    ? STATUS_ORDER.filter((st) => (summary.statuses?.[st] || 0) > 0)
                    : [];

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      onClick={() => setSelectedDate(dateStr)}
                      data-testid={`calendar-day-${dateStr}`}
                      className={`min-h-[68px] rounded-xl border p-2 text-left flex flex-col justify-between transition-all ${
                        isSelected
                          ? 'border-cyan-500 bg-cyan-50/80 ring-2 ring-cyan-200'
                          : summary
                          ? 'border-slate-200 bg-slate-50/70 hover:border-cyan-300'
                          : 'border-slate-100 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-xs font-bold ${
                            isToday
                              ? 'rounded-full bg-cyan-600 text-white px-1.5 py-0.5'
                              : 'text-slate-800'
                          }`}
                        >
                          {dayNum}
                        </span>
                        {summary && (
                          <span className="text-[11px] font-bold text-cyan-700">
                            {summary.total}건
                          </span>
                        )}
                      </div>

                      {activeStatuses.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {activeStatuses.map((st) => (
                            <span
                              key={st}
                              title={`${st} ${summary.statuses[st]}건`}
                              className={`w-2.5 h-2.5 rounded-full ${getStatusStyle(st).dotClass}`}
                            />
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* 일정이 등록된 날짜 바로가기 칩 */}
              {scheduledDates.length > 0 && (
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-500 mr-1">
                    일정 있는 날짜:
                  </span>
                  {scheduledDates.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setSelectedDate(d);
                        setCalView(parseYearMonth(d));
                      }}
                      data-testid={`jump-date-${d}`}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium border transition-colors ${
                        d === selectedDate
                          ? 'bg-cyan-600 text-white border-cyan-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {d} ({datesSummary[d]?.total || 0})
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* 오른쪽(5칸): 선택된 날짜의 시간순 할일 타임라인 */}
            <section
              data-testid="scheduler-day-agenda"
              className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h2
                    data-testid="agenda-selected-date"
                    className="text-base font-bold text-slate-900 flex items-center gap-2"
                  >
                    <Clock className="w-4 h-4 text-cyan-600" aria-hidden="true" />
                    <span>{selectedDate} 일정표</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    항목을 클릭하면 AI 분석 상세 내용을 확인할 수 있습니다.
                  </p>
                </div>
                <span className="rounded-full bg-cyan-50 border border-cyan-200 px-2.5 py-0.5 text-xs font-bold text-cyan-800">
                  {itemsForSelectedDate.length}건
                </span>
              </div>

              {itemsForSelectedDate.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-10 px-4 text-center text-xs text-slate-400">
                  {selectedDate}에 등록된 일정이 없습니다.
                  <br />
                  위 입력창에 메모를 입력하거나 달력에서 일정이 있는 날짜를 선택해 주세요.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {itemsForSelectedDate.map((item) => {
                    const stStyle = getStatusStyle(item.status);
                    const isActive = item.id === selectedItemId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectItem(item)}
                        data-testid={`agenda-item-${item.id}`}
                        data-status={item.status}
                        className={`w-full text-left rounded-xl border p-3.5 transition-all ${stStyle.cardClass} ${
                          isActive ? 'ring-2 ring-cyan-400 shadow-md' : 'hover:shadow-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-900">
                            <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                            <span>{item.target_time}</span>
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${stStyle.badgeClass}`}
                          >
                            {stStyle.label}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-slate-900">
                          {item.todo_title}
                        </div>
                        {item.place_name && (
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-emerald-700">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{item.place_name}</span>
                            </span>
                            {item.place_phone && (
                              <span className="inline-flex items-center gap-1 font-mono text-emerald-800">
                                <Phone className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>{item.place_phone}</span>
                              </span>
                            )}
                          </div>
                        )}
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                          {item.todo_summary || item.memo_text}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* 4. 하단: 전체 메모 목록(상태 색상 구분) + 클릭 시 AI 상세 분석 패널 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* 왼쪽(6칸): 메모별 목록 및 상태 필터 */}
            <section
              data-testid="memo-list-section"
              className="lg:col-span-6 rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ListTodo className="w-4 h-4 text-cyan-600" aria-hidden="true" />
                  <span>메모별 전체 목록</span>
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {['전체', ...STATUS_ORDER].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setStatusFilter(f)}
                      data-testid={`memo-filter-${f}`}
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold border transition-colors ${
                        statusFilter === f
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {f === '전체' ? '전체' : getStatusStyle(f).label} ({statusCounts[f]})
                    </button>
                  ))}
                </div>
              </div>

              {filteredMemos.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                  표시할 일정 메모가 없습니다.
                </div>
              ) : (
                <div data-testid="memo-list" className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                  {filteredMemos.map((item) => {
                    const stStyle = getStatusStyle(item.status);
                    const isActive = item.id === selectedItemId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectItem(item)}
                        data-testid={`memo-card-${item.id}`}
                        data-status={item.status}
                        className={`w-full text-left rounded-xl border p-3.5 transition-all ${stStyle.cardClass} ${
                          isActive ? 'ring-2 ring-cyan-400 shadow-md' : 'hover:shadow-sm'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <span className="font-mono text-xs font-semibold text-slate-700">
                            {item.target_date} · {item.target_time}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${stStyle.badgeClass}`}
                          >
                            {stStyle.label}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-slate-900">
                          {item.todo_title}
                        </div>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                          {item.memo_text}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 오른쪽(6칸): 클릭한 메모의 AI 분석 상세 내용 패널 */}
            <section
              data-testid="memo-detail-panel"
              className="lg:col-span-6 rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-cyan-600" aria-hidden="true" />
                  <span>선택한 메모 · AI 분석 상세</span>
                </h2>
                {selectedItem && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => handleDeleteItem(selectedItem.id)}
                    data-testid="detail-delete-btn"
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>삭제</span>
                  </button>
                )}
              </div>

              {!selectedItem ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-xs text-slate-400">
                  스케줄러 일정이나 메모 카드를 클릭하면
                  <br />
                  AI가 분석한 목표 시각·진행 상태·할일 상세 내용을 확인할 수 있습니다.
                </div>
              ) : (
                <div className="space-y-4">
                  {/* 핵심 할일 + 현재 상태 배지 */}
                  <div
                    className={`rounded-xl border p-4 ${getStatusStyle(selectedItem.status).cardClass}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <span
                        data-testid="detail-target-datetime"
                        className="font-mono text-xs font-bold text-slate-800"
                      >
                        목표 시각: {selectedItem.target_date} {selectedItem.target_time}
                      </span>
                      <span
                        data-testid="detail-current-status"
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${getStatusStyle(selectedItem.status).badgeClass}`}
                      >
                        {getStatusStyle(selectedItem.status).label}
                      </span>
                    </div>
                    <h3
                      data-testid="detail-todo-title"
                      className="text-base font-bold text-slate-900"
                    >
                      {selectedItem.todo_title}
                    </h3>
                    {selectedItem.todo_summary && (
                      <p className="text-xs text-slate-700 mt-1">
                        {selectedItem.todo_summary}
                      </p>
                    )}
                  </div>

                  {/* 진행 상태 변경 버튼 (시작전 / 진행중 / 시작예정 / 완료) */}
                  <div>
                    <div className="text-xs font-bold text-slate-700 mb-2">
                      진행 사항 변경 (색상 자동 반영)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {STATUS_ORDER.map((st) => {
                        const style = getStatusStyle(st);
                        const active = selectedItem.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={updating || active}
                            onClick={() => handleUpdateStatus(selectedItem.id, st)}
                            data-testid={`detail-status-btn-${st}`}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                              active
                                ? style.activeBtnClass
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {style.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 원문 메모 (수정 및 스케줄 자동 업데이트 지원) */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-700">입력 원문 메모</div>
                      {!isEditingMemo && (
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => {
                            setEditMemoText(selectedItem.memo_text);
                            setIsEditingMemo(true);
                          }}
                          data-testid="detail-edit-memo-btn"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>메모 수정</span>
                        </button>
                      )}
                    </div>

                    {isEditingMemo ? (
                      <form onSubmit={handleSaveMemoText} className="space-y-2.5">
                        <textarea
                          rows={3}
                          value={editMemoText}
                          onChange={(e) => setEditMemoText(e.target.value)}
                          disabled={updating}
                          maxLength={2000}
                          data-testid="detail-memo-textarea"
                          className="w-full rounded-lg border border-cyan-400 bg-white px-3 py-2 text-sm text-slate-900 leading-relaxed focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-200"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            저장 완료 시 변경된 메모를 AI가 재분석해 스케줄러 날짜·시각·상태·할일을 자동 업데이트합니다.
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={updating}
                              onClick={() => {
                                setEditMemoText(selectedItem.memo_text);
                                setIsEditingMemo(false);
                              }}
                              data-testid="detail-cancel-memo-btn"
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            >
                              취소
                            </button>
                            <button
                              type="submit"
                              disabled={updating || !editMemoText.trim()}
                              data-testid="detail-save-memo-btn"
                              className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
                            >
                              {updating ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>{updating ? '재분석 및 저장 중...' : '변경 저장 완료'}</span>
                            </button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <p
                        data-testid="detail-memo-text"
                        className="text-sm text-slate-800 whitespace-pre-line leading-relaxed"
                      >
                        {selectedItem.memo_text}
                      </p>
                    )}
                  </div>

                  {/* AI 상세 분석 내용 */}
                  <div className="rounded-xl border border-cyan-100 bg-cyan-50/40 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-cyan-900">
                        AI 상세 분석 결과
                      </span>
                      {selectedItem.model && (
                        <span className="font-mono text-[11px] text-cyan-700">
                          {selectedItem.provider.toUpperCase()} · {selectedItem.model}
                        </span>
                      )}
                    </div>
                    <p
                      data-testid="detail-analysis-content"
                      className="text-xs text-slate-800 whitespace-pre-line leading-relaxed"
                    >
                      {selectedItem.analysis_detail}
                    </p>
                  </div>

                  {/* 예약 매장 · 전화번호 (카카오 로컬 검색 + 지도/플레이스 링크) */}
                  <div
                    data-testid="detail-place-panel"
                    className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-900 inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                        <span>예약 매장 · 전화번호</span>
                      </span>
                      {(selectedItem.place_name || placeSearchQuery.trim()) && (() => {
                        const mapQuery = (selectedItem.place_name || placeSearchQuery).trim();
                        const encodedQuery = encodeURIComponent(mapQuery);
                        const kakaoUrl =
                          selectedItem.place_link || `https://map.kakao.com/?q=${encodedQuery}`;
                        const naverMapUrl = `https://map.naver.com/p/search/${encodedQuery}`;
                        const naverPlaceUrl = `https://m.place.naver.com/place/list?query=${encodedQuery}`;
                        return (
                          <div
                            data-testid="detail-place-external-links"
                            className="flex flex-wrap items-center gap-1.5"
                          >
                            <a
                              href={kakaoUrl}
                              target="_blank"
                              rel="noreferrer"
                              data-testid="detail-link-kakao-map"
                              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                            >
                              <span>카카오맵</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                            <a
                              href={naverMapUrl}
                              target="_blank"
                              rel="noreferrer"
                              data-testid="detail-link-naver-map"
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              <span>네이버 지도</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                            <a
                              href={naverPlaceUrl}
                              target="_blank"
                              rel="noreferrer"
                              data-testid="detail-link-naver-place"
                              className="inline-flex items-center gap-1 rounded-md border border-green-300 bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-800 hover:bg-green-100"
                            >
                              <span>네이버 플레이스</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          </div>
                        );
                      })()}
                    </div>

                    {selectedItem.place_name ? (
                      <div className="rounded-lg border border-emerald-200 bg-white p-2.5 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            data-testid="detail-place-name"
                            className="font-bold text-slate-900"
                          >
                            {selectedItem.place_name}
                          </span>
                          {selectedItem.place_category && (
                            <span className="text-[11px] text-slate-500">
                              {selectedItem.place_category}
                            </span>
                          )}
                        </div>
                        {selectedItem.place_phone ? (
                          <div className="flex items-center gap-1.5 text-emerald-700 font-semibold">
                            <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <a
                              href={`tel:${selectedItem.place_phone}`}
                              data-testid="detail-place-phone"
                              className="font-mono hover:underline"
                            >
                              {selectedItem.place_phone}
                            </a>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500">
                            등록된 전화번호 정보가 없습니다.
                          </div>
                        )}
                        {selectedItem.place_address && (
                          <div className="text-[11px] text-slate-600">
                            {selectedItem.place_address}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        연결된 매장 정보가 없습니다. 아래에서 매장명을 카카오로 검색해 전화번호를 바로 추가할 수 있습니다.
                      </p>
                    )}

                    <form onSubmit={handleSearchKakaoPlace} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={placeSearchQuery}
                        onChange={(e) => setPlaceSearchQuery(e.target.value)}
                        placeholder="예: 정초손만두 인계본점"
                        data-testid="detail-place-search-input"
                        className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={searchingPlace || !placeSearchQuery.trim()}
                        data-testid="detail-place-search-btn"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 shrink-0"
                      >
                        {searchingPlace ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Search className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>카카오 검색</span>
                      </button>
                    </form>

                    {placeErrorMsg && (
                      <div
                        role="alert"
                        data-testid="detail-place-error"
                        className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] font-medium text-red-700"
                      >
                        {placeErrorMsg}
                      </div>
                    )}

                    {placeNoticeMsg && !placeErrorMsg && (
                      <div
                        data-testid="detail-place-notice"
                        className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-emerald-800"
                      >
                        {placeNoticeMsg}
                      </div>
                    )}

                    {placeSearchResults.length > 0 && (
                      <div
                        data-testid="detail-place-results"
                        className="space-y-1.5 max-h-44 overflow-y-auto pt-1"
                      >
                        {placeSearchResults.map((place, idx) => (
                          <button
                            key={`${place.name}-${idx}`}
                            type="button"
                            disabled={updating}
                            onClick={() => handleApplyPlaceToItem(place)}
                            className="w-full text-left rounded-lg border border-slate-200 bg-white px-2.5 py-2 hover:border-emerald-400 hover:bg-emerald-50/50 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {place.name}
                              </span>
                              <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                                선택 적용
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-600">
                              {place.phone && (
                                <span className="font-mono font-semibold text-emerald-700">
                                  {place.phone}
                                </span>
                              )}
                              {place.address && <span className="truncate">{place.address}</span>}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 목표 날짜/시각 직접 보정 */}
                  <form
                    onSubmit={handleSaveScheduleTime}
                    className="rounded-xl border border-slate-200 p-3.5 space-y-2.5"
                  >
                    <div className="text-xs font-bold text-slate-700">
                      스케줄러 목표 날짜·시각 수정
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        data-testid="detail-edit-date"
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                      />
                      <input
                        type="time"
                        value={editTime}
                        onChange={(e) => setEditTime(e.target.value)}
                        data-testid="detail-edit-time"
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                      />
                      <button
                        type="submit"
                        disabled={updating}
                        data-testid="detail-save-time-btn"
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>시각 저장</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* 동일·유사 일정 확인 및 병합 모달 */}
      {mergeModalOpen && similarGroups.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="동일·유사 일정 확인 및 병합"
          data-testid="scheduler-merge-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMergeModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-3xl max-h-[86vh] rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-amber-50 border-b border-amber-200">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-amber-600 text-white inline-flex items-center justify-center shrink-0">
                  <GitMerge className="w-5 h-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    동일·유사 일정 확인 및 하나로 합치기 ({similarGroups.length}개 그룹)
                  </h2>
                  <p className="text-xs text-slate-600">
                    기준 일정을 선택하고 합쳐질 제목·시각·메모를 확인한 뒤 하나로 병합하세요.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMergeModalOpen(false)}
                data-testid="scheduler-close-merge-modal-btn"
                aria-label="닫기"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-800"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {similarGroups.map((group) => {
                const draft = mergeDrafts[group.group_id] || {
                  primaryId: group.suggested_primary_id,
                  selectedIds: (group.items || []).map((it) => it.id),
                  title: group.suggested_title || '',
                  targetDate: group.suggested_date || '',
                  targetTime: group.suggested_time || '',
                  status: group.suggested_status || '시작전',
                  memoText: group.suggested_memo || '',
                };
                const isMerging = mergingGroupId === group.group_id;

                return (
                  <div
                    key={group.group_id}
                    data-testid={`merge-group-${group.group_id}`}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                          유사도 {group.similarity_percent}%
                        </span>
                        <span className="text-xs font-semibold text-slate-700">{group.reason}</span>
                      </div>
                      <span className="text-xs text-slate-500">
                        {draft.selectedIds.length} / {group.items.length}건 병합 선택
                      </span>
                    </div>

                    {/* 후보 일정 목록 */}
                    <div className="space-y-2">
                      {group.items.map((item) => {
                        const checked = draft.selectedIds.includes(item.id);
                        const isPrimary = draft.primaryId === item.id;
                        const st = getStatusStyle(item.status);
                        return (
                          <div
                            key={item.id}
                            className={`rounded-xl border p-3 transition-colors ${
                              checked
                                ? isPrimary
                                  ? 'border-cyan-400 bg-cyan-50/70'
                                  : 'border-slate-300 bg-white'
                                : 'border-slate-200 bg-slate-100/60 opacity-60'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <label className="flex items-start gap-2.5 cursor-pointer min-w-0 flex-1">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={checked && draft.selectedIds.length <= 2}
                                  onChange={() => handleToggleMergeItem(group, item.id)}
                                  className="mt-1 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                                />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-sm font-bold text-slate-900">
                                      {item.todo_title}
                                    </span>
                                    <span
                                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.badgeClass}`}
                                    >
                                      {st.label}
                                    </span>
                                    <span className="text-xs text-slate-500 font-mono">
                                      {item.target_date} {item.target_time}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap">
                                    {item.memo_text}
                                  </p>
                                </div>
                              </label>
                              {checked && (
                                <button
                                  type="button"
                                  onClick={() => handleSelectMergePrimary(group, item)}
                                  className={`rounded-lg px-2.5 py-1 text-xs font-bold shrink-0 ${
                                    isPrimary
                                      ? 'bg-cyan-600 text-white'
                                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  {isPrimary ? '기준 일정' : '기준으로 선택'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* 병합 결과 편집 */}
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                      <div className="text-xs font-bold text-slate-700">합쳐질 최종 일정 내용</div>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <input
                          type="text"
                          value={draft.title}
                          onChange={(e) =>
                            handleUpdateMergeDraft(group.group_id, { title: e.target.value })
                          }
                          placeholder="통합 일정 제목"
                          className="sm:col-span-6 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-900"
                        />
                        <input
                          type="date"
                          value={draft.targetDate}
                          onChange={(e) =>
                            handleUpdateMergeDraft(group.group_id, { targetDate: e.target.value })
                          }
                          className="sm:col-span-3 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                        />
                        <input
                          type="time"
                          value={draft.targetTime}
                          onChange={(e) =>
                            handleUpdateMergeDraft(group.group_id, { targetTime: e.target.value })
                          }
                          className="sm:col-span-3 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                        />
                      </div>
                      <textarea
                        rows={3}
                        value={draft.memoText}
                        onChange={(e) =>
                          handleUpdateMergeDraft(group.group_id, { memoText: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 leading-relaxed"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={isMerging || draft.selectedIds.length < 2}
                          onClick={() => handleMergeGroup(group)}
                          data-testid={`merge-confirm-btn-${group.group_id}`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                        >
                          {isMerging ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <GitMerge className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>선택한 {draft.selectedIds.length}개 일정 하나로 합치기</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
