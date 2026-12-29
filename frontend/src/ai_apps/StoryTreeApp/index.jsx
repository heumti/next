import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  X,
} from 'lucide-react';
import { getServiceImageUrl } from '../../components/ServiceIconCard';
import { callStoryTree } from './api';
import AiGenerationProgress from './AiGenerationProgress';
import AutoStoryStageView, { exportStorybookHtml } from './AutoStoryStageView';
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
  const [savedModalOpen, setSavedModalOpen] = useState(false);
  const [loadingInit, setLoadingInit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [imageGenerating, setImageGenerating] = useState(false);
  const [imageErrorMsg, setImageErrorMsg] = useState('');
  const activeImageReqRef = useRef(0);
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
      activeImageReqRef.current += 1;
      setImageGenerating(false);
      setImageErrorMsg('');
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

  const runStoryImageGeneration = useCallback(
    async (projectId, expansionId, customImagePrompt = undefined) => {
      if (!projectId) return;
      const reqId = activeImageReqRef.current + 1;
      activeImageReqRef.current = reqId;
      setImageGenerating(true);
      setImageErrorMsg('');
      try {
        const res = await callStoryTree(slug, 'regenerate_story_image', {
          project_id: projectId,
          expansion_id: expansionId || undefined,
          custom_image_prompt: customImagePrompt || undefined,
        });
        if (activeImageReqRef.current !== reqId) return;
        applyFullProjectState(res, selectedNodeId);
        refreshProjects().catch(() => {});
      } catch (err) {
        if (activeImageReqRef.current !== reqId) return;
        const detail = err.response?.data?.detail;
        setImageErrorMsg(
          typeof detail === 'string'
            ? detail
            : '삽화 생성에 실패했습니다. 확장된 스토리는 아래에서 그대로 확인할 수 있으며, [그림 다시 그리기]로 재시도할 수 있습니다.'
        );
      } finally {
        if (activeImageReqRef.current === reqId) {
          setImageGenerating(false);
        }
      }
    },
    [slug, applyFullProjectState, selectedNodeId, refreshProjects]
  );

  const handleProjectCreated = (res, initialViewMode = null, options = {}) => {
    setCompletedNotice('');
    setRoundSummary(null);
    setCommitMessage('');
    setImageErrorMsg('');
    applyFullProjectState(res);
    if (initialViewMode) {
      setViewMode(initialViewMode);
    }
    setShowDraftForm(false);
    refreshProjects().catch(() => {});
    if (
      options?.autoGenerateImage &&
      res?.project?.project_id &&
      res?.auto_expansion?.expansion_id
    ) {
      runStoryImageGeneration(
        res.project.project_id,
        res.auto_expansion.expansion_id
      );
    }
  };

  const handleSaveHtmlAndReset = async () => {
    if (!activeProject) return;
    exportStorybookHtml(activeProject, autoExpansion, baseSentences);
    if (autoExpansion?.expansion_id) {
      const saved = await handleApplyAutoExpansionToBase(autoExpansion.expansion_id);
      if (saved === false) return;
    }
    handleCompleteAndReset(activeProject.title);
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
    activeImageReqRef.current += 1;
    setImageGenerating(false);
    setImageErrorMsg('');
    setDraftResetKey((k) => k + 1);
    setShowDraftForm(true);
    setCompletedNotice(
      `'${completedTitle}'의 글과 그림이 DB에 저장되고 종료되었습니다. 상단 [저장된 내용 보기] 버튼에서 언제든 다시 확인할 수 있습니다.`
    );
    refreshProjects().catch(() => {});
  };

  const handleOpenSavedModal = async () => {
    setSavedModalOpen(true);
    try {
      await refreshProjects();
    } catch {
      // Keep cached list if refresh fails
    }
  };

  const handleDeleteSavedProject = async (projectId) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await callStoryTree(slug, 'delete_project', { project_id: projectId });
      const remaining = await refreshProjects();
      if (activeProject?.project_id === projectId) {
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
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '저장된 스토리 삭제에 실패했습니다.');
    } finally {
      setBusy(false);
    }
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
      `AI가 ${target_stages}단계 스토리를 자동 확장하는 중입니다...`
    );
    setErrorMsg('');
    setImageErrorMsg('');
    let expandedRes = null;
    try {
      expandedRes = await callStoryTree(slug, 'auto_expand_story', {
        project_id: activeProject.project_id,
        location_info,
        time_info,
        related_info,
        target_stages,
        generate_image: false,
      });
      applyProjectUpdate(expandedRes);
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail ||
          '자동 3단계 스토리 확장에 실패했습니다.'
      );
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
    if (generate_image && expandedRes?.auto_expansion?.expansion_id) {
      runStoryImageGeneration(
        activeProject.project_id,
        expandedRes.auto_expansion.expansion_id
      );
    }
  };

  const handleRegenerateStoryImage = async ({
    expansion_id,
    custom_image_prompt,
  }) => {
    if (!activeProject) return;
    setErrorMsg('');
    await runStoryImageGeneration(
      activeProject.project_id,
      expansion_id,
      custom_image_prompt
    );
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
              alt="스토리북"
              data-testid="storybook-service-icon"
              className="w-14 h-14 rounded-xl object-cover ring-1 ring-violet-200 shadow-xs shrink-0"
            />
            <div>
              <h1
                data-testid="storybook-service-title"
                className="text-xl sm:text-2xl font-bold text-slate-900"
              >
                스토리북
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                글 확장과 삽화 삽입까지 한 번에 만드는 스토리북
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenSavedModal}
              data-testid="story-view-saved-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-bold text-violet-700 hover:bg-violet-100 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>저장된 내용 보기{projects.length > 0 ? ` (${projects.length})` : ''}</span>
            </button>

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

            {activeProject && !showDraftForm && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveHtmlAndReset}
                  data-testid="story-compile-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>저장 (html)</span>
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
        />
      ) : (
        <AutoStoryStageView
          project={activeProject}
          autoExpansion={autoExpansion}
          busy={busy}
          busyLabel={busyLabel}
          imageGenerating={imageGenerating}
          imageErrorMsg={imageErrorMsg}
          onRegenerateImage={handleRegenerateStoryImage}
          onApplyToBase={handleApplyAutoExpansionToBase}
          onCompleteAndReset={handleCompleteAndReset}
        />
      )}

      {showExportModal && activeProject && (
        <StoryExportModal
          slug={slug}
          projectId={activeProject.project_id}
          onClose={() => setShowExportModal(false)}
        />
      )}

      {savedModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="저장된 스토리 내용 보기"
          data-testid="story-saved-modal"
          onClick={() => setSavedModalOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[80vh] rounded-2xl bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-violet-600" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">저장된 스토리 목록</h2>
                  <p className="text-xs text-slate-500">
                    DB(story_tree.db)에 저장된 글과 그림을 다시 열어 확인하거나 삭제할 수 있습니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSavedModalOpen(false)}
                aria-label="닫기"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2.5">
              {projects.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">
                  아직 DB에 저장된 스토리가 없습니다.
                </p>
              ) : (
                projects.map((p) => {
                  const isCurrent = activeProject?.project_id === p.project_id && !showDraftForm;
                  return (
                    <div
                      key={p.project_id}
                      data-testid={`story-saved-item-${p.project_id}`}
                      className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 ${
                        isCurrent
                          ? 'border-violet-400 bg-violet-50/70'
                          : 'border-slate-200 bg-white hover:border-violet-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{p.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {p.node_count}노드
                          {p.updated_at ? ` · ${new Date(p.updated_at).toLocaleString('ko-KR')}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          data-testid={`story-saved-open-${p.project_id}`}
                          onClick={async () => {
                            await loadProject(p.project_id);
                            setSavedModalOpen(false);
                          }}
                          className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                        >
                          열어보기
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          data-testid={`story-saved-delete-${p.project_id}`}
                          onClick={() => handleDeleteSavedProject(p.project_id)}
                          aria-label={`${p.title} 삭제`}
                          className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSavedModalOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
