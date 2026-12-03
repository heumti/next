import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  GitFork,
  ListTree,
  Pencil,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';

export default function NodeEditorPanel({
  nodes,
  selectedNode,
  busy,
  onKeep,
  onExpand,
  onSplitToSentences,
  onModify,
  onModifyAndExpand,
  onDelete,
  onSelectNode,
}) {
  const [activeTab, setActiveTab] = useState('expand');
  const [expandPrompt, setExpandPrompt] = useState('');
  const [expandExtraContext, setExpandExtraContext] = useState('');
  const [expandAutoSplit, setExpandAutoSplit] = useState(false);
  const [modifyMode, setModifyMode] = useState('manual');
  const [manualTitle, setManualTitle] = useState('');
  const [manualText, setManualText] = useState('');
  const [aiModifyPrompt, setAiModifyPrompt] = useState('');
  const [branchPrompt, setBranchPrompt] = useState('');
  const [branchExtraContext, setBranchExtraContext] = useState('');
  const [branchAutoSplit, setBranchAutoSplit] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (selectedNode) {
      setManualTitle(selectedNode.title || '');
      setManualText(selectedNode.story_text || '');
      setLocalError('');
    }
  }, [selectedNode?.node_id, selectedNode?.updated_at]);

  const lineage = useMemo(() => {
    if (!selectedNode) return [];
    const byId = new Map(nodes.map((n) => [n.node_id, n]));
    const chain = [];
    let cur = selectedNode;
    const seen = new Set();
    while (cur && !seen.has(cur.node_id)) {
      seen.add(cur.node_id);
      chain.push(cur);
      cur = cur.parent_id != null ? byId.get(cur.parent_id) : null;
    }
    return chain.reverse();
  }, [nodes, selectedNode]);

  if (!selectedNode) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-8 text-center text-sm text-slate-500">
        좌측 트리에서 편집할 이야기 노드를 선택해 주세요.
      </div>
    );
  }

  const isKept = selectedNode.status === '유지 확정';

  const handleSubmitExpand = async (e) => {
    e.preventDefault();
    setLocalError('');
    await onExpand(
      selectedNode.node_id,
      expandPrompt,
      expandAutoSplit,
      expandExtraContext
    );
    setExpandPrompt('');
    setExpandExtraContext('');
  };

  const handleSubmitModify = async (e) => {
    e.preventDefault();
    setLocalError('');
    if (modifyMode === 'manual') {
      if (!manualText.trim()) {
        setLocalError('이야기 본문을 입력해 주세요.');
        return;
      }
      await onModify(selectedNode.node_id, {
        mode: 'manual',
        title: manualTitle,
        story_text: manualText,
      });
    } else {
      if (!aiModifyPrompt.trim()) {
        setLocalError('AI 재작성에 반영할 변경 지시사항을 입력해 주세요.');
        return;
      }
      await onModify(selectedNode.node_id, {
        mode: 'ai',
        user_prompt: aiModifyPrompt,
      });
      setAiModifyPrompt('');
    }
  };

  const handleSubmitModifyAndExpand = async (e) => {
    e.preventDefault();
    setLocalError('');
    if (!branchPrompt.trim()) {
      setLocalError('방향 전환 및 확장에 반영할 지시사항(프롬프트/키워드)을 입력해 주세요.');
      return;
    }
    await onModifyAndExpand(
      selectedNode.node_id,
      branchPrompt,
      branchAutoSplit,
      branchExtraContext
    );
    setBranchPrompt('');
    setBranchExtraContext('');
  };

  return (
    <div
      className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-5"
      data-testid="story-node-editor"
    >
      {/* 파생 계보 Breadcrumb */}
      <div
        className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5"
        data-testid="story-lineage-breadcrumb"
      >
        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1">
          파생 계보 (Lineage)
        </div>
        <div className="flex flex-wrap items-center gap-1 text-xs">
          {lineage.map((item, idx) => (
            <span key={item.node_id} className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelectNode(item.node_id)}
                className={`rounded px-1.5 py-0.5 transition-colors ${
                  item.node_id === selectedNode.node_id
                    ? 'bg-violet-100 text-violet-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                [{item.action_type}] {item.title}
              </button>
              {idx < lineage.length - 1 && (
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              )}
            </span>
          ))}
        </div>
      </div>

      {/* 선택 노드 정보 및 본문 */}
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="rounded-md bg-slate-900 text-white px-2 py-0.5 text-[11px] font-semibold">
                {selectedNode.action_type}
              </span>
              <span
                data-testid="selected-node-status"
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                  isKept
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-sky-50 text-sky-700'
                }`}
              >
                {selectedNode.status}
              </span>
              <span className="text-xs text-slate-400 font-mono">
                node_id: {selectedNode.node_id} / parent_id:{' '}
                {selectedNode.parent_id ?? 'ROOT'}
              </span>
            </div>
            <h3
              className="text-lg font-bold text-slate-900"
              data-testid="selected-node-title"
            >
              {selectedNode.title}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onKeep(selectedNode.node_id, !isKept)}
              data-testid="action-keep-btn"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                isKept
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isKept ? '유지 확정됨 (해제)' : '유지 (Keep)'}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onDelete(selectedNode.node_id)}
              data-testid="action-delete-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>삭제</span>
            </button>
          </div>
        </div>

        {selectedNode.user_prompt && (
          <div
            className="mb-3 rounded-lg bg-amber-50/70 border border-amber-200 px-3 py-1.5 text-xs text-amber-900"
            data-testid="selected-node-prompt"
          >
            <span className="font-semibold">적용된 요청사항:</span>{' '}
            {selectedNode.user_prompt}
          </div>
        )}

        <div
          data-testid="selected-node-story-text"
          className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed min-h-[120px]"
        >
          {selectedNode.story_text}
        </div>

        {/* 문장 단위 반복 확장 바 */}
        <div
          data-testid="sentence-loop-bar"
          className="mt-3 rounded-xl border border-teal-200 bg-teal-50/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="min-w-[200px]">
            <div className="text-xs font-bold text-teal-900 flex items-center gap-1.5">
              <ListTree className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              <span>문장 단위 반복 확장 (재귀 분해)</span>
            </div>
            <p className="text-[11px] text-teal-800/80 mt-0.5">
              현재 본문을 문장별 하위 노드로 나눈 뒤, 원하는 문장을 다시 확장하는 작업을 반복할 수 있습니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onSplitToSentences(selectedNode.node_id, false)}
              data-testid="action-split-sentences-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100/70 disabled:opacity-50"
            >
              <ListTree className="w-3.5 h-3.5" aria-hidden="true" />
              <span>문장 단위로 분리</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSplitToSentences(selectedNode.node_id, true)}
              data-testid="action-split-and-expand-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>문장 분리 + 일괄 재확장</span>
            </button>
          </div>
        </div>
      </div>

      {/* 노드 편집 액션 탭 (확장 / 변경하기 / 변경하여 확장) */}
      <div className="border-t border-slate-200 pt-4">
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab('expand');
              setLocalError('');
            }}
            data-testid="tab-expand"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'expand'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>확장 (문장 늘리기)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('modify');
              setLocalError('');
            }}
            data-testid="tab-modify"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'modify'
                ? 'bg-amber-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            <span>변경하기 (수정/재작성)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('modify-expand');
              setLocalError('');
            }}
            data-testid="tab-modify-expand"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'modify-expand'
                ? 'bg-violet-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <GitFork className="w-3.5 h-3.5" aria-hidden="true" />
            <span>변경하여 확장 (새 분기)</span>
          </button>
        </div>

        {localError && (
          <div
            role="alert"
            className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {localError}
          </div>
        )}

        {activeTab === 'expand' && (
          <form onSubmit={handleSubmitExpand} className="space-y-3">
            <p className="text-xs text-slate-500">
              현재 노드의 이야기를 유지하면서 세부 묘사, 대사, 다음 전개를 덧붙여 <strong>하위 자식 노드</strong>를 추가합니다.
            </p>
            <input
              type="text"
              value={expandPrompt}
              onChange={(e) => setExpandPrompt(e.target.value)}
              placeholder="(선택) 확장 방향 힌트 예: 긴장감 있는 대화와 주변 바람 소리 묘사 추가"
              data-testid="expand-prompt-input"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
            <textarea
              rows={2}
              value={expandExtraContext}
              onChange={(e) => setExpandExtraContext(e.target.value)}
              placeholder="(선택) 이 문장 확장에 추가할 관련 정보 (인물 설정, 배경 지식, 사건 단서 등)"
              data-testid="expand-extra-context-input"
              className="w-full rounded-lg border border-amber-300 bg-amber-50/30 px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
            />
            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={expandAutoSplit}
                onChange={(e) => setExpandAutoSplit(e.target.checked)}
                data-testid="expand-auto-split-checkbox"
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>확장 완료 후 결과를 자동으로 문장 단위 하위 노드로 분리 (반복 확장 준비)</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              data-testid="action-expand-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{busy ? 'AI 확장 중...' : '하위 노드로 문장 늘리기'}</span>
            </button>
          </form>
        )}

        {activeTab === 'modify' && (
          <form onSubmit={handleSubmitModify} className="space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModifyMode('manual')}
                data-testid="modify-mode-manual"
                className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                  modifyMode === 'manual'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                직접 편집
              </button>
              <button
                type="button"
                onClick={() => setModifyMode('ai')}
                data-testid="modify-mode-ai"
                className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                  modifyMode === 'ai'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                AI 재작성
              </button>
            </div>

            {modifyMode === 'manual' ? (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="한 줄 요약"
                  data-testid="modify-manual-title"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
                />
                <textarea
                  rows={4}
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  data-testid="modify-manual-text"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 leading-relaxed focus:border-amber-500 focus:outline-none"
                />
              </div>
            ) : (
              <textarea
                rows={3}
                value={aiModifyPrompt}
                onChange={(e) => setAiModifyPrompt(e.target.value)}
                placeholder="예: 어둡고 미스터리한 분위기로 톤을 바꾸고, 주인공이 두려움을 느끼는 내면 독백을 넣어줘"
                data-testid="modify-ai-prompt"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
              />
            )}

            <button
              type="submit"
              disabled={busy}
              data-testid="action-modify-submit-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {busy
                  ? '반영 중...'
                  : modifyMode === 'manual'
                  ? '직접 수정 저장'
                  : 'AI로 현재 노드 재작성'}
              </span>
            </button>
          </form>
        )}

        {activeTab === 'modify-expand' && (
          <form onSubmit={handleSubmitModifyAndExpand} className="space-y-3">
            <p className="text-xs text-slate-500">
              원하는 변경 지시사항(프롬프트/키워드)을 반영해 방향을 바꾸면서 더 긴 이야기로 확장한 <strong>새 자식 분기 노드</strong>를 생성합니다.
            </p>
            <textarea
              rows={3}
              value={branchPrompt}
              onChange={(e) => setBranchPrompt(e.target.value)}
              placeholder="예: 반전 전개 — 사실 등대 지기는 미래에서 온 민수 자신이었고, 숨겨진 비밀 편지를 건넨다"
              data-testid="modify-expand-prompt-input"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
            />
            <textarea
              rows={2}
              value={branchExtraContext}
              onChange={(e) => setBranchExtraContext(e.target.value)}
              placeholder="(선택) 분기 확장에 추가할 관련 정보 (세계관 규칙, 숨겨진 과거 사실 등)"
              data-testid="modify-expand-extra-context-input"
              className="w-full rounded-lg border border-amber-300 bg-amber-50/30 px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
            />
            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={branchAutoSplit}
                onChange={(e) => setBranchAutoSplit(e.target.checked)}
                data-testid="modify-expand-auto-split-checkbox"
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>변경 확장 후 결과를 자동으로 문장 단위 하위 노드로 분리</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              data-testid="action-modify-expand-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
            >
              <GitFork className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{busy ? '분기 확장 중...' : '변경 반영하여 새 노드로 확장'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
