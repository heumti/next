import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Ban,
  BookOpenText,
  Check,
  CheckCircle2,
  FileText,
  Pencil,
  Sparkles,
  StickyNote,
  Trash2,
  Wand2,
} from 'lucide-react';

function LeftRoundCard({ item, index, busy, onReExpandItem, onNoteDraftChange }) {
  const [noteDraft, setNoteDraft] = useState(item.note || '');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    setNoteDraft(item.note || '');
  }, [item.item_id, item.note]);

  const handleChange = (val) => {
    setNoteDraft(val);
    setLocalError('');
    onNoteDraftChange(index, val);
  };

  const handleReExpandWithNote = async () => {
    if (!noteDraft.trim()) {
      setLocalError('비고 내용을 입력한 뒤 재확장을 눌러 주세요.');
      return;
    }
    setLocalError('');
    await onReExpandItem(item.item_id, noteDraft.trim());
  };

  return (
    <div
      data-testid={`left-sentence-${index}`}
      className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
        item.choice === 'deleted'
          ? 'border-slate-200 bg-slate-100/70 opacity-60'
          : item.choice === 'keep_original'
          ? 'border-slate-400 bg-white shadow-sm'
          : 'border-slate-200 bg-slate-50/70'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="inline-flex items-center justify-center rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700">
            기존 문장 #{index + 1}
          </span>
          <div className="flex items-center gap-1.5">
            {item.note && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                <StickyNote className="w-2.5 h-2.5" aria-hidden="true" />
                <span>비고 반영됨</span>
              </span>
            )}
            {item.expansion_status === 'skipped' && (
              <span className="text-[10px] font-semibold text-amber-700">
                중복/확장 제한
              </span>
            )}
          </div>
        </div>
        <p
          className={`text-sm text-slate-800 leading-relaxed whitespace-pre-wrap ${
            item.choice === 'deleted' ? 'line-through' : ''
          }`}
        >
          {item.original_sentence}
        </p>
      </div>

      {/* 문장별 비고 (확장 참고 정보) */}
      <div className="pt-2.5 border-t border-slate-200/80 space-y-1.5 not-italic no-underline">
        <label
          htmlFor={`round-note-${index}`}
          className="flex items-center gap-1 text-[11px] font-semibold text-amber-800"
        >
          <StickyNote className="w-3 h-3" aria-hidden="true" />
          <span>비고 (이 문장 확장 시 참고 정보)</span>
        </label>
        <div className="flex items-center gap-1.5">
          <input
            id={`round-note-${index}`}
            type="text"
            value={noteDraft}
            onChange={(e) => handleChange(e.target.value)}
            placeholder="예: 해당 상자는 장난감 상자이고 크기가 크다"
            data-testid={`round-item-note-${index}`}
            className="flex-1 rounded-lg border border-amber-200 bg-amber-50/40 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            disabled={busy || !noteDraft.trim()}
            onClick={handleReExpandWithNote}
            data-testid={`round-item-note-reexpand-${index}`}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-40"
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            <span>비고로 재확장</span>
          </button>
        </div>
        {localError && (
          <div className="text-[11px] text-red-600">{localError}</div>
        )}
      </div>
    </div>
  );
}

function RightItemCard({ item, index, busy, onUpdateItem, onReExpandItem }) {
  const [editing, setEditing] = useState(false);
  const [reExpanding, setReExpanding] = useState(false);
  const [reExpandContext, setReExpandContext] = useState('');
  const [editMode, setEditMode] = useState('manual');
  const [draftText, setDraftText] = useState(
    item.modified_text || item.expanded_text || item.original_sentence
  );
  const [aiPrompt, setAiPrompt] = useState('');
  const [localError, setLocalError] = useState('');

  const isSkipped = item.expansion_status === 'skipped';
  const isDeleted = item.choice === 'deleted';

  const openModifyEditor = () => {
    setDraftText(
      item.modified_text || item.expanded_text || item.original_sentence
    );
    setLocalError('');
    setReExpanding(false);
    setEditing(true);
  };

  const openReExpandEditor = () => {
    setLocalError('');
    setEditing(false);
    setReExpandContext((prev) => prev || item.note || '');
    setReExpanding((prev) => !prev);
  };

  const handleSubmitReExpand = async () => {
    if (!reExpandContext.trim()) {
      setLocalError('이 문장 확장에 반영할 관련 정보를 입력해 주세요.');
      return;
    }
    setLocalError('');
    await onReExpandItem(item.item_id, reExpandContext.trim());
    setReExpandContext('');
    setReExpanding(false);
  };

  const handleSaveManual = async () => {
    if (!draftText.trim()) {
      setLocalError('수정할 문장 내용을 입력해 주세요.');
      return;
    }
    setLocalError('');
    await onUpdateItem(item.item_id, {
      choice: 'use_modified',
      mode: 'manual',
      modified_text: draftText.trim(),
    });
    setEditing(false);
  };

  const handleApplyAiModify = async () => {
    if (!aiPrompt.trim()) {
      setLocalError('AI 수정 지시사항을 입력해 주세요.');
      return;
    }
    setLocalError('');
    await onUpdateItem(item.item_id, {
      choice: 'use_modified',
      mode: 'ai',
      user_prompt: aiPrompt.trim(),
    });
    setAiPrompt('');
    setEditing(false);
  };

  return (
    <div
      data-testid={`right-item-${index}`}
      data-expansion-status={item.expansion_status}
      data-choice={item.choice}
      className={`rounded-xl border p-4 transition-all ${
        isDeleted
          ? 'border-slate-200 bg-slate-100/80 opacity-60'
          : item.choice === 'use_expanded'
          ? 'border-indigo-300 bg-indigo-50/40'
          : item.choice === 'use_modified'
          ? 'border-amber-300 bg-amber-50/40'
          : 'border-slate-200 bg-white'
      }`}
    >
      {/* 상태 헤더 */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {isSkipped ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              <Ban className="w-3 h-3" aria-hidden="true" />
              <span>확장 안 함 (중단)</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-100 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>AI 확장 완료</span>
            </span>
          )}

          <span className="rounded-md bg-slate-900 text-white px-2 py-0.5 text-[10px] font-semibold">
            {item.choice === 'keep_original'
              ? '선택: 기존 그대로'
              : item.choice === 'use_expanded'
              ? '선택: 확장 문장 이용'
              : item.choice === 'use_modified'
              ? '선택: 수정 문장 이용'
              : '선택: 제외됨'}
          </span>
        </div>
      </div>

      {/* 본문 영역 */}
      {isSkipped ? (
        <div
          data-testid={`skip-reason-${index}`}
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 flex items-start gap-2 mb-3"
        >
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold">중복·유사 또는 추가 확장 불가로 확장하지 않았습니다.</div>
            <div className="text-[11px] text-amber-800 mt-0.5">{item.skip_reason}</div>
          </div>
        </div>
      ) : (
        <div
          data-testid={`expanded-text-${index}`}
          className="rounded-lg border border-indigo-100 bg-white px-3.5 py-2.5 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap mb-3"
        >
          {item.expanded_text}
        </div>
      )}

      {item.choice === 'use_modified' && item.modified_text && !editing && (
        <div
          data-testid={`modified-text-${index}`}
          className="rounded-lg border border-amber-300 bg-amber-50/70 px-3.5 py-2.5 text-xs text-slate-900 leading-relaxed whitespace-pre-wrap mb-3"
        >
          <div className="text-[10px] font-bold text-amber-800 mb-1">
            최종 채택될 수정 본문:
          </div>
          {item.modified_text}
        </div>
      )}

      {/* 인라인 수정 에디터 */}
      {editing && (
        <div className="rounded-lg border border-amber-300 bg-white p-3 mb-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditMode('manual')}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                  editMode === 'manual'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                직접 수정
              </button>
              <button
                type="button"
                onClick={() => setEditMode('ai')}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                  editMode === 'ai'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                AI 재작성
              </button>
            </div>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="text-[11px] text-slate-500 hover:text-slate-700"
            >
              취소
            </button>
          </div>

          {localError && (
            <div className="text-[11px] text-red-600">{localError}</div>
          )}

          {editMode === 'manual' ? (
            <>
              <textarea
                rows={3}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                data-testid={`inline-modify-textarea-${index}`}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 leading-relaxed focus:border-amber-500 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveManual}
                  data-testid={`inline-modify-save-${index}`}
                  className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>수정 내용 적용</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="예: 긴박한 분위기로 바꾸고 대사를 추가해줘"
                data-testid={`inline-ai-prompt-${index}`}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleApplyAiModify}
                  data-testid={`inline-ai-apply-${index}`}
                  className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>AI 수정 적용</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* 문장별 관련 정보 추가 재확장 에디터 */}
      {reExpanding && (
        <div className="rounded-lg border border-teal-300 bg-teal-50/40 p-3 mb-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-teal-900">
              이 문장 전용 관련 정보 추가 후 재확장
            </span>
            <button
              type="button"
              onClick={() => setReExpanding(false)}
              className="text-[11px] text-slate-500 hover:text-slate-700"
            >
              닫기
            </button>
          </div>
          {localError && (
            <div className="text-[11px] text-red-600">{localError}</div>
          )}
          <textarea
            rows={2}
            value={reExpandContext}
            onChange={(e) => setReExpandContext(e.target.value)}
            placeholder="예: 이 등대는 1920년 폭풍 때 실종된 선장이 남긴 비밀 나침반이 숨겨진 장소다."
            data-testid={`inline-reexpand-context-${index}`}
            className="w-full rounded-md border border-teal-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={handleSubmitReExpand}
              data-testid={`inline-reexpand-submit-${index}`}
              className="inline-flex items-center gap-1 rounded-md bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              <BookOpenText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>관련 정보 반영하여 재확장</span>
            </button>
          </div>
        </div>
      )}

      {/* 항목별 3종 선택 + 관련 정보 재확장 + 제외 버튼 */}
      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/80">
        <button
          type="button"
          disabled={busy}
          onClick={() => onUpdateItem(item.item_id, { choice: 'keep_original' })}
          data-testid={`choice-keep-${index}`}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
            item.choice === 'keep_original'
              ? 'bg-slate-900 text-white'
              : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span>기존 그대로 이용</span>
        </button>

        <button
          type="button"
          disabled={busy || isSkipped}
          onClick={() => onUpdateItem(item.item_id, { choice: 'use_expanded' })}
          data-testid={`choice-expand-${index}`}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            item.choice === 'use_expanded'
              ? 'bg-indigo-600 text-white'
              : 'border border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100'
          }`}
        >
          <Sparkles className="w-3 h-3" aria-hidden="true" />
          <span>확장된 문장으로 이용</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={openModifyEditor}
          data-testid={`choice-modify-${index}`}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
            item.choice === 'use_modified'
              ? 'bg-amber-600 text-white'
              : 'border border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100'
          }`}
        >
          <Pencil className="w-3 h-3" aria-hidden="true" />
          <span>수정하여 이용</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={openReExpandEditor}
          data-testid={`choice-reexpand-${index}`}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
            reExpanding
              ? 'bg-teal-600 text-white'
              : 'border border-teal-200 bg-teal-50/70 text-teal-800 hover:bg-teal-100'
          }`}
        >
          <BookOpenText className="w-3 h-3" aria-hidden="true" />
          <span>관련 정보 추가 확장</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => onUpdateItem(item.item_id, { choice: 'deleted' })}
          data-testid={`choice-delete-${index}`}
          className={`ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors ${
            isDeleted
              ? 'bg-red-600 text-white'
              : 'border border-red-200 bg-white text-red-600 hover:bg-red-50'
          }`}
        >
          <Trash2 className="w-3 h-3" aria-hidden="true" />
          <span>{isDeleted ? '제외됨' : '제외'}</span>
        </button>
      </div>
    </div>
  );
}

export default function SideBySideEditor({
  project,
  baseSentences,
  roundItems,
  usedSentenceCount,
  roundSummary,
  commitMessage,
  busy,
  onRequestRoundExpand,
  onReExpandRoundItem,
  onUpdateRoundItem,
  onCommitRound,
}) {
  const [roundPrompt, setRoundPrompt] = useState('');
  const [roundExtraContext, setRoundExtraContext] = useState('');
  const [sentenceNotes, setSentenceNotes] = useState({});
  const [showFullDoc, setShowFullDoc] = useState(false);

  const hasActiveRound = roundItems.length > 0;

  useEffect(() => {
    if (!hasActiveRound) {
      setSentenceNotes({});
    } else {
      const synced = {};
      roundItems.forEach((it, idx) => {
        if (it.note) synced[String(idx)] = it.note;
      });
      setSentenceNotes(synced);
    }
  }, [project.project_id, project.source_text, hasActiveRound]);

  const handleSentenceNoteChange = (idx, value) => {
    setSentenceNotes((prev) => ({
      ...prev,
      [String(idx)]: value,
    }));
  };

  const handleRequestExpand = async (e) => {
    e.preventDefault();
    await onRequestRoundExpand(roundPrompt, roundExtraContext, sentenceNotes);
    setRoundPrompt('');
    setRoundExtraContext('');
  };

  return (
    <div className="space-y-5" data-testid="story-side-by-side-editor">
      {/* 상단 확장 요청 및 최종 확정 컨트롤 바 */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-violet-600" aria-hidden="true" />
              <span>좌/우 문장 대응 확장 편집기 · {project.title}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              왼쪽 기본 문서({baseSentences.length}개 문장)를 문장별로 분리해 오른쪽에 확장합니다. 이미 확장된 문장({usedSentenceCount}개) 및 동일·유사·확장 불가 문장은 자동으로 건너뜁니다.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowFullDoc((prev) => !prev)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {showFullDoc ? '기본 문서 원문 숨기기' : '현재 기본 문서 원문 보기'}
          </button>
        </div>

        {showFullDoc && (
          <div
            data-testid="base-document-full-text"
            className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed"
          >
            {project.source_text}
          </div>
        )}

        <form
          onSubmit={handleRequestExpand}
          className="space-y-2.5 pt-2 border-t border-slate-100"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={roundPrompt}
              onChange={(e) => setRoundPrompt(e.target.value)}
              placeholder="(선택) 확장 스타일·분위기 예: 감각적 배경 묘사와 인물 간 대화 중심"
              data-testid="round-expand-prompt"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
            />
            <input
              type="text"
              value={roundExtraContext}
              onChange={(e) => setRoundExtraContext(e.target.value)}
              placeholder="(선택) 이번 확장에 반영할 추가 관련 정보 예: 시대적 배경, 인물 관계, 핵심 단서"
              data-testid="round-extra-context-input"
              className="w-full rounded-lg border border-amber-300 bg-amber-50/30 px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="submit"
              disabled={busy || baseSentences.length === 0}
              data-testid="request-round-expand-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 transition-colors"
            >
              <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {busy
                  ? '문장 분석 및 확장 중...'
                  : hasActiveRound
                  ? '현재 기본 문서로 다시 확장 요청'
                  : '문장 분리 후 AI 확장 요청'}
              </span>
            </button>

            {hasActiveRound && (
              <button
                type="button"
                disabled={busy}
                onClick={onCommitRound}
                data-testid="commit-round-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>최종 확정 → 왼쪽 기본 문서 반영</span>
              </button>
            )}
          </div>
        </form>

        {roundSummary && hasActiveRound && (
          <div
            data-testid="round-expand-summary"
            className="rounded-lg bg-indigo-50 border border-indigo-200 px-3.5 py-2 text-xs text-indigo-900 flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              <strong>라운드 {roundSummary.round_number} 확장 완료:</strong> 전체{' '}
              {roundSummary.total_sentences}문장 중{' '}
              <strong>{roundSummary.expanded_count}개 확장</strong>,{' '}
              <strong>{roundSummary.skipped_count}개 확장 건너뜀</strong> (중복·유사·확장 불가)
            </span>
            <span className="text-[11px] text-indigo-700">
              각 항목을 선택한 뒤 [최종 확정 → 왼쪽 기본 문서 반영]을 클릭하세요.
            </span>
          </div>
        )}

        {commitMessage && !hasActiveRound && (
          <div
            role="status"
            data-testid="round-commit-banner"
            className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{commitMessage}</span>
          </div>
        )}
      </div>

      {/* 좌 / 우 1:1 컬럼 헤더 */}
      <div className="hidden lg:grid lg:grid-cols-2 gap-4 px-2">
        <div className="text-xs font-bold text-slate-600 uppercase tracking-wide flex items-center gap-1.5">
          <span>📄 왼쪽 · 기존 기본 문서 문장 ({hasActiveRound ? roundItems.length : baseSentences.length}개)</span>
        </div>
        <div className="text-xs font-bold text-indigo-700 uppercase tracking-wide flex items-center gap-1.5">
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          <span>✨ 오른쪽 · 대응하는 확장 / 수정 문장 (항목별 채택)</span>
        </div>
      </div>

      {/* 좌 / 우 1:1 대응 행 목록 */}
      <div className="space-y-3" data-testid="side-by-side-rows">
        {hasActiveRound
          ? roundItems.map((item, idx) => (
              <div
                key={item.item_id}
                data-testid={`pair-row-${idx}`}
                className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch"
              >
                {/* 왼쪽: 기존 문장 + 문장별 비고 */}
                <LeftRoundCard
                  item={item}
                  index={idx}
                  busy={busy}
                  onReExpandItem={onReExpandRoundItem}
                  onNoteDraftChange={handleSentenceNoteChange}
                />

                {/* 오른쪽: 대응 확장 및 선택 카드 */}
                <RightItemCard
                  item={item}
                  index={idx}
                  busy={busy}
                  onUpdateItem={onUpdateRoundItem}
                  onReExpandItem={onReExpandRoundItem}
                />
              </div>
            ))
          : baseSentences.map((sent, idx) => (
              <div
                key={`${idx}-${sent.text.slice(0, 16)}`}
                data-testid={`pair-row-${idx}`}
                className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch"
              >
                {/* 왼쪽: 현재 기본 문서 문장 + 확장 전 비고 입력 */}
                <div
                  data-testid={`left-sentence-${idx}`}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="inline-flex items-center justify-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        기본 문장 #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {sentenceNotes[String(idx)]?.trim() && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            <StickyNote className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>비고 입력됨</span>
                          </span>
                        )}
                        {sent.already_used && (
                          <span
                            data-testid={`left-used-badge-${idx}`}
                            className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600"
                          >
                            이미 확장됨 (재확장 제외)
                          </span>
                        )}
                        {sent.duplicate_in_doc && (
                          <span
                            data-testid={`left-dup-badge-${idx}`}
                            className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-700"
                          >
                            유사/중복 문장
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                      {sent.text}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 space-y-1">
                    <label
                      htmlFor={`pre-note-${idx}`}
                      className="flex items-center gap-1 text-[11px] font-semibold text-amber-800"
                    >
                      <StickyNote className="w-3 h-3" aria-hidden="true" />
                      <span>비고 (이 문장 확장 시 참고할 정보)</span>
                    </label>
                    <input
                      id={`pre-note-${idx}`}
                      type="text"
                      value={sentenceNotes[String(idx)] || ''}
                      onChange={(e) =>
                        handleSentenceNoteChange(idx, e.target.value)
                      }
                      placeholder="예: 해당 상자는 장난감 상자이고 크기가 크다"
                      data-testid={`sentence-note-${idx}`}
                      className="w-full rounded-lg border border-amber-200 bg-amber-50/40 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                {/* 오른쪽: 확장 대기 안내 */}
                <div
                  data-testid={`right-pending-${idx}`}
                  className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 flex items-center justify-center text-center text-xs text-slate-500"
                >
                  {sent.already_used
                    ? '이 문장은 이전 라운드에서 이미 확장되어 다음 확장 요청 시 중복 확장이 차단됩니다.'
                    : sent.duplicate_in_doc
                    ? '앞선 문장과 동일하거나 유사하여 다음 확장 요청 시 중복 확장이 차단됩니다.'
                    : '왼쪽 문장에 필요한 비고를 입력한 뒤, 상단의 [문장 분리 후 AI 확장 요청]을 클릭하면 비고를 반영해 확장됩니다.'}
                </div>
              </div>
            ))}
      </div>
    </div>
  );
}
