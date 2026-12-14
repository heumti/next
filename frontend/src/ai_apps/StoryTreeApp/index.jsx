import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Columns2,
  FilePlus2,
  GitBranch,
  Layers,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getServiceImageUrl } from '../../components/ServiceIconCard';
import { callStoryTree } from './api';
import AiGenerationProgress from './AiGenerationProgress';
import AutoStoryStageView from './AutoStoryStageView';
import DraftInputStep from './DraftInputStep';
import NodeEditorPanel from './NodeEditorPanel';
import ReferenceInfoPanel from './ReferenceInfoPanel';
import SideBySideEditor from './SideBySideEditor';
import StoryExportModal from './StoryExportModal';
import StoryTreeView from './StoryTreeView';

export default function StoryTreeApp({ service }) {
  const slug = service.slug;

  const [projects, setProjects] = useState([]);
  const [settingsPanelOpen, setSettingsPanelOpen] = useState(false);
  const [activeProject, setActiveProject] = useState(null);
  const [baseSentences, setBaseSentences] = useState([]);
  const [roundItems, setRoundItems] = useState([]);
  const [references, setReferences] = useState([]);
  const [autoExpansion, setAutoExpansion] = useState(null);
  const [usedSentenceCount, setUsedSentenceCount] = useState(0);
  const [roundSummary, setRoundSummary] = useState(null);
  const [commitMessage, setCommitMessage] = useState('');
  const [nodes, setNodes] = useState([]);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [viewMode, setViewMode] = useState('auto-story');
  const [showDraftForm, setShowDraftForm] = useState(true);
  const [draftResetKey, setDraftResetKey] = useState(0);
  const [completedNotice, setCompletedNotice] = useState('');
  const [showExportModal, setShowExportModal] = useState(false);
  const [loadingInit, setLoadingInit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [activeAi, setActiveAi] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [fatalError, setFatalError] = useState(null);

  const refreshProjects = useCallback(async () => {
    const res = await callStoryTree(slug, 'list_projects');
    const list = res.projects || [];
    setProjects(list);
    if (res.active_ai) {
      setActiveAi(res.active_ai);
    }
    return list;
  }, [slug]);

  const applyFullProjectState = useCallback((res, preserveSelectionId = null) => {
    if (res.active_ai) {
      setActiveAi(res.active_ai);
    }
    setActiveProject(res.project);
    setBaseSentences(res.base_sentences || []);
    setRoundItems(res.round_items || []);
    setReferences(res.references || []);
    setAutoExpansion(res.auto_expansion || null);
    setUsedSentenceCount(res.used_sentence_count || 0);
    const nextNodes = res.nodes || [];
    setNodes(nextNodes);
    if (res.active_node_id && nextNodes.some((n) => n.node_id === res.active_node_id)) {
      setSelectedNodeId(res.active_node_id);
    } else if (
      preserveSelectionId &&
      nextNodes.some((n) => n.node_id === preserveSelectionId)
    ) {
      setSelectedNodeId(preserveSelectionId);
    } else {
      setSelectedNodeId(nextNodes[0]?.node_id ?? null);
    }
  }, []);

  const loadProject = useCallback(
    async (projectId) => {
      setBusy(true);
      setErrorMsg('');
      setCompletedNotice('');
      setRoundSummary(null);
      setCommitMessage('');
      try {
        const res = await callStoryTree(slug, 'get_project', {
          project_id: projectId,
        });
        applyFullProjectState(res);
        setShowDraftForm(false);
      } catch (err) {
        setErrorMsg(
          err.response?.data?.detail || '프로젝트를 불러오지 못했습니다.'
        );
      } finally {
        setBusy(false);
      }
    },
    [slug, applyFullProjectState]
  );

  useEffect(() => {
    let active = true;
    setLoadingInit(true);
    refreshProjects()
      .then((list) => {
        if (!active) return;
        if (list.length > 0) {
          return loadProject(list[0].project_id);
        }
        setShowDraftForm(true);
      })
      .catch((err) => {
        if (!active) return;
        const status = err.response?.status;
        if (!status || status >= 500) {
          setFatalError(
            new Error(
              err.response?.data?.detail ||
                `AI 서비스(${slug}) 게이트웨이 연결 오류`
            )
          );
          return;
        }
        setErrorMsg(
          err.response?.data?.detail || '스토리 목록 초기화 중 오류가 발생했습니다.'
        );
      })
      .finally(() => {
        if (active) setLoadingInit(false);
      });
    return () => {
      active = false;
    };
  }, [slug, refreshProjects, loadProject]);

  useEffect(() => {
    const onSettingsUpdated = () => {
      refreshProjects().catch(() => {});
    };
    window.addEventListener('ai-settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('ai-settings-updated', onSettingsUpdated);
  }, [refreshProjects]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.node_id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  );

  if (fatalError) {
    throw fatalError;
  }

  const applyProjectUpdate = (res) => {
    applyFullProjectState(res, selectedNodeId);
    refreshProjects().catch(() => {});
  };

  const handleProjectCreated = (res, initialViewMode = null) => {
    setCompletedNotice('');
    setRoundSummary(null);
    setCommitMessage('');
    applyFullProjectState(res);
    if (initialViewMode) {
      setViewMode(initialViewMode);
    }
    setShowDraftForm(false);
    refreshProjects().catch(() => {});
  };

  const handleCompleteAndReset = (completedTitle) => {
    setActiveProject(null);
    setBaseSentences([]);
    setRoundItems([]);
    setReferences([]);
    setAutoExpansion(null);
    setUsedSentenceCount(0);
    setRoundSummary(null);
    setCommitMessage('');
    setNodes([]);
    setSelectedNodeId(null);
    setViewMode('auto-story');
    setShowExportModal(false);
    setErrorMsg('');
    setDraftResetKey((k) => k + 1);
    setShowDraftForm(true);
    setCompletedNotice(
      `'${completedTitle}' 스토리의 그림과 글이 저장되었으며, 새 스토리를 시작할 수 있도록 초기화되었습니다.`
    );
    refreshProjects().catch(() => {});
  };

  const handleDeleteCurrentProject = async () => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await callStoryTree(slug, 'delete_project', {
        project_id: activeProject.project_id,
      });
      const remaining = await refreshProjects();
      if (remaining.length > 0) {
        await loadProject(remaining[0].project_id);
      } else {
        setActiveProject(null);
        setBaseSentences([]);
        setRoundItems([]);
        setReferences([]);
        setAutoExpansion(null);
        setUsedSentenceCount(0);
        setNodes([]);
        setSelectedNodeId(null);
        setShowDraftForm(true);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '프로젝트 삭제에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  // --- Reference Info Handlers ---
  const handleAddReference = async ({ category, title, content }) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'add_reference', {
        project_id: activeProject.project_id,
        category,
        title,
        content,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '관련 정보 추가에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleReference = async (referenceId, isEnabled) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'toggle_reference', {
        project_id: activeProject.project_id,
        reference_id: referenceId,
        is_enabled: isEnabled,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '관련 정보 상태 변경에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReference = async (referenceId) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'delete_reference', {
        project_id: activeProject.project_id,
        reference_id: referenceId,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '관련 정보 삭제에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  // --- Auto 3-Stage Story Expansion & Illustration Handlers ---
  const handleRunAutoExpand = async ({
    location_info,
    time_info,
    related_info,
    target_stages = 3,
    generate_image = true,
  }) => {
    if (!activeProject) return;
    setBusy(true);
    setBusyLabel(
      `AI가 ${target_stages}단계 스토리 자동 확장 및 삽화를 생성하는 중입니다...`
    );
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'auto_expand_story', {
        project_id: activeProject.project_id,
        location_info,
        time_info,
        related_info,
        target_stages,
        generate_image,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail ||
          '자동 3단계 확장 및 삽화 생성에 실패했습니다.'
      );
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const handleRegenerateStoryImage = async ({
    expansion_id,
    custom_image_prompt,
  }) => {
    if (!activeProject) return;
    setBusy(true);
    setBusyLabel('AI가 영문 번역 후 삽화를 다시 그리는 중입니다...');
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'regenerate_story_image', {
        project_id: activeProject.project_id,
        expansion_id: expansion_id || undefined,
        custom_image_prompt: custom_image_prompt || undefined,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '삽화 다시 생성에 실패했습니다.'
      );
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const handleApplyAutoExpansionToBase = async (expansionId) => {
    if (!activeProject) return false;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'apply_auto_expansion_to_base', {
        project_id: activeProject.project_id,
        expansion_id: expansionId || undefined,
      });
      applyProjectUpdate(res);
      return true;
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '확장 결과 기본 문서 반영에 실패했습니다.'
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  // --- Side-by-Side Round Handlers ---
  const handleRequestRoundExpand = async (
    userPrompt,
    extraContext,
    sentenceNotes
  ) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    setCommitMessage('');
    try {
      const cleanedNotes = {};
      if (sentenceNotes && typeof sentenceNotes === 'object') {
        Object.entries(sentenceNotes).forEach(([k, v]) => {
          if (typeof v === 'string' && v.trim()) {
            cleanedNotes[String(k)] = v.trim();
          }
        });
      }
      const res = await callStoryTree(slug, 'request_round_expand', {
        project_id: activeProject.project_id,
        user_prompt: userPrompt || undefined,
        extra_context: extraContext || undefined,
        sentence_notes:
          Object.keys(cleanedNotes).length > 0 ? cleanedNotes : undefined,
      });
      setRoundSummary(res.round_summary || null);
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '문장 분리 및 확장 요청에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReExpandRoundItem = async (itemId, extraContext) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 're_expand_round_item', {
        project_id: activeProject.project_id,
        item_id: itemId,
        extra_context: extraContext,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail ||
          '관련 정보를 반영한 개별 문장 재확장에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateRoundItem = async (itemId, options) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'update_round_item', {
        project_id: activeProject.project_id,
        item_id: itemId,
        ...options,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '항목 선택 변경에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCommitRound = async () => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'commit_round', {
        project_id: activeProject.project_id,
      });
      setRoundSummary(null);
      setCommitMessage(
        `라운드 ${res.committed_round_number} 최종 확정 내용이 왼쪽 기본 문서(${res.committed_sentence_count}개 문장)에 반영되었습니다. 다시 [문장 분리 후 AI 확장 요청]을 눌러 새 문장들을 추가 확장할 수 있습니다.`
      );
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '최종 확정 반영에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  // --- Tree View Handlers ---
  const handleExpandAll = async () => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'expand_all', {
        project_id: activeProject.project_id,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '일괄 확장에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleKeepNode = async (nodeId, keep) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'keep_node', {
        project_id: activeProject.project_id,
        node_id: nodeId,
        keep,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '상태 변경에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleExpandNode = async (
    nodeId,
    userPrompt,
    splitSentences = false,
    extraContext = ''
  ) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'expand_node', {
        project_id: activeProject.project_id,
        node_id: nodeId,
        user_prompt: userPrompt || undefined,
        split_sentences: splitSentences,
        extra_context: extraContext || undefined,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '문장 확장에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleSplitNodeToSentences = async (nodeId, autoExpand = false) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'split_node_to_sentences', {
        project_id: activeProject.project_id,
        node_id: nodeId,
        auto_expand: autoExpand,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '문장 단위 분리에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleModifyNode = async (nodeId, options) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'modify_node', {
        project_id: activeProject.project_id,
        node_id: nodeId,
        ...options,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '노드 변경에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleModifyAndExpandNode = async (
    nodeId,
    userPrompt,
    splitSentences = false,
    extraContext = ''
  ) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'modify_and_expand_node', {
        project_id: activeProject.project_id,
        node_id: nodeId,
        user_prompt: userPrompt,
        split_sentences: splitSentences,
        extra_context: extraContext || undefined,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '변경 후 확장에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteNode = async (nodeId) => {
    if (!activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await callStoryTree(slug, 'delete_node', {
        project_id: activeProject.project_id,
        node_id: nodeId,
      });
      applyProjectUpdate(res);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '노드 삭제에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="story-tree-app">
      {/* 앱 상단 컨트롤 바 */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={getServiceImageUrl(service.slug)}
              alt="스토리북 스튜디오"
              data-testid="storybook-service-icon"
              className="w-14 h-14 rounded-xl object-cover ring-1 ring-violet-200 shadow-xs shrink-0"
            />
            <div>
              <h1
                data-testid="storybook-service-title"
                className="text-xl sm:text-2xl font-bold text-slate-900"
              >
                스토리북 스튜디오
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                초안 문장 확장 · 트리 편집 · 삽화 생성까지 한 번에 만드는 스토리북
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {projects.length > 0 && (
              <select
                value={activeProject?.project_id || ''}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  if (id) loadProject(id);
                }}
                aria-label="저장된 스토리 프로젝트 선택"
                data-testid="story-project-select"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 max-w-[220px]"
              >
                {!activeProject && (
                  <option value="">저장된 스토리 선택 ({projects.length})</option>
                )}
                {projects.map((p) => (
                  <option key={p.project_id} value={p.project_id}>
                    {p.title} ({p.node_count}노드)
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => {
                setCompletedNotice('');
                setDraftResetKey((k) => k + 1);
                setShowDraftForm(true);
              }}
              data-testid="story-new-project-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>새 스토리</span>
            </button>

            {activeProject && !showDraftForm && (
              <>
                <button
                  type="button"
                  onClick={() => setShowExportModal(true)}
                  data-testid="story-compile-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>통합 미리보기 &amp; 저장</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDeleteCurrentProject}
                  data-testid="story-delete-project-btn"
                  title="현재 프로젝트 삭제"
                  className="inline-flex items-center rounded-lg border border-red-200 bg-white p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setSettingsPanelOpen((prev) => !prev)}
              data-testid="storybook-settings-toggle-btn"
              aria-expanded={settingsPanelOpen}
              aria-label="모델 및 저장 설정 정보"
              title="모델 및 저장 설정 정보 보기"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
                settingsPanelOpen
                  ? 'border-violet-600 bg-violet-600 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Settings className="w-3.5 h-3.5" aria-hidden="true" />
              <span>설정</span>
            </button>
          </div>
        </div>

        {settingsPanelOpen && (
          <div
            data-testid="storybook-settings-panel"
            className="mt-3.5 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 flex flex-wrap items-center gap-2"
          >
            <div className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2.5 py-1 text-xs font-semibold text-violet-700">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Storybook Studio · 독립 DB(story_tree.db)</span>
            </div>
            {activeAi && (
              <div
                data-testid="storybook-active-ai-badge"
                className="inline-flex flex-wrap items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-mono text-slate-700"
              >
                <Sparkles className="w-3.5 h-3.5 text-violet-600" aria-hidden="true" />
                <span>
                  스토리: {(activeAi.provider || 'openai').toUpperCase()} ·{' '}
                  <strong>{activeAi.story_model}</strong>
                  {' / '}
                  삽화: {(activeAi.image_provider || activeAi.provider || 'openai').toUpperCase()} ·{' '}
                  <strong>{activeAi.image_model}</strong>
                </span>
              </div>
            )}
          </div>
        )}

        {/* 보기 모드 전환 탭 (3단계 자동 확장·삽화 <-> 좌/우 1:1 문장 대응 편집 <-> 트리 계보 보기) */}
        {activeProject && !showDraftForm && (
          <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setViewMode('auto-story')}
              data-testid="view-mode-auto-story"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'auto-story'
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>3단계 자동 확장 · 삽화 스토리</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('side-by-side')}
              data-testid="view-mode-side-by-side"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'side-by-side'
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>좌/우 문장 대응 확장 편집</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              data-testid="view-mode-tree"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'tree'
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
              <span>트리(Tree) 계보 보기</span>
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700"
          >
            {errorMsg}
          </div>
        )}

        {completedNotice && (
          <div
            role="status"
            data-testid="story-completed-banner"
            className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{completedNotice}</span>
          </div>
        )}
      </div>

      {loadingInit ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">
          스토리 트리 작업 공간을 불러오는 중...
        </div>
      ) : showDraftForm || !activeProject ? (
        <DraftInputStep
          key={draftResetKey}
          slug={slug}
          onProjectCreated={handleProjectCreated}
          onCancel={() => setShowDraftForm(false)}
          hasExistingProjects={Boolean(activeProject)}
        />
      ) : (
        <>
          <ReferenceInfoPanel
            references={references}
            busy={busy}
            onAddReference={handleAddReference}
            onToggleReference={handleToggleReference}
            onDeleteReference={handleDeleteReference}
          />

          {viewMode === 'auto-story' ? (
            <AutoStoryStageView
              project={activeProject}
              autoExpansion={autoExpansion}
              activeAi={activeAi}
              busy={busy}
              busyLabel={busyLabel}
              onRunAutoExpand={handleRunAutoExpand}
              onRegenerateImage={handleRegenerateStoryImage}
              onApplyToBase={handleApplyAutoExpansionToBase}
              onCompleteAndReset={handleCompleteAndReset}
            />
          ) : (
            <>
              {busy && (
                <AiGenerationProgress
                  title={busyLabel || 'AI 생성 요청이 진행 중입니다...'}
                  description="AI 모델이 요청하신 스토리 작업을 처리하고 있습니다."
                />
              )}
              {viewMode === 'side-by-side' ? (
            <SideBySideEditor
              project={activeProject}
              baseSentences={baseSentences}
              roundItems={roundItems}
              usedSentenceCount={usedSentenceCount}
              roundSummary={roundSummary}
              commitMessage={commitMessage}
              busy={busy}
              onRequestRoundExpand={handleRequestRoundExpand}
              onUpdateRoundItem={handleUpdateRoundItem}
              onReExpandRoundItem={handleReExpandRoundItem}
              onCommitRound={handleCommitRound}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5">
                <StoryTreeView
                  nodes={nodes}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={setSelectedNodeId}
                  onExpandAll={handleExpandAll}
                  busy={busy}
                />
              </div>
              <div className="lg:col-span-7">
                <NodeEditorPanel
                  nodes={nodes}
                  selectedNode={selectedNode}
                  busy={busy}
                  onKeep={handleKeepNode}
                  onExpand={handleExpandNode}
                  onSplitToSentences={handleSplitNodeToSentences}
                  onModify={handleModifyNode}
                  onModifyAndExpand={handleModifyAndExpandNode}
                  onDelete={handleDeleteNode}
                  onSelectNode={setSelectedNodeId}
                />
              </div>
            </div>
          )}
            </>
          )}
        </>
      )}

      {showExportModal && activeProject && (
        <StoryExportModal
          slug={slug}
          projectId={activeProject.project_id}
          onClose={() => setShowExportModal(false)}
        />
      )}
    </div>
  );
}
