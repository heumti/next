import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Sparkles,
} from 'lucide-react';

const ACTION_BADGE_STYLES = {
  원본: 'bg-slate-100 text-slate-700 border-slate-200',
  '문장 분리': 'bg-teal-50 text-teal-700 border-teal-200',
  확장: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  변경: 'bg-amber-50 text-amber-700 border-amber-200',
  '변경 후 확장': 'bg-violet-50 text-violet-700 border-violet-200',
};

const STATUS_BADGE_STYLES = {
  대기: 'bg-slate-100 text-slate-600',
  생성됨: 'bg-sky-50 text-sky-700',
  '유지 확정': 'bg-emerald-100 text-emerald-800 font-semibold',
};

function TreeNodeItem({
  node,
  childrenMap,
  selectedNodeId,
  onSelectNode,
  collapsedIds,
  onToggleCollapse,
  depth = 0,
}) {
  const children = childrenMap.get(node.node_id) || [];
  const hasChildren = children.length > 0;
  const isCollapsed = collapsedIds.has(node.node_id);
  const isSelected = selectedNodeId === node.node_id;

  const actionCls =
    ACTION_BADGE_STYLES[node.action_type] ||
    'bg-slate-100 text-slate-700 border-slate-200';
  const statusCls = STATUS_BADGE_STYLES[node.status] || 'bg-slate-100 text-slate-600';

  return (
    <div className="select-none">
      <div
        className={`group flex items-start gap-2 rounded-xl border p-3 transition-all cursor-pointer ${
          isSelected
            ? 'border-violet-500 bg-violet-50/70 shadow-sm ring-1 ring-violet-300'
            : node.status === '유지 확정'
            ? 'border-emerald-200 bg-emerald-50/30 hover:border-emerald-300'
            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
        }`}
        onClick={() => onSelectNode(node.node_id)}
        data-testid={`story-node-${node.node_id}`}
        data-action-type={node.action_type}
        data-status={node.status}
      >
        <div className="pt-0.5 shrink-0">
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCollapse(node.node_id);
              }}
              aria-label={isCollapsed ? '하위 노드 펼치기' : '하위 노드 접기'}
              className="p-0.5 rounded hover:bg-slate-200/70 text-slate-500"
            >
              {isCollapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          ) : (
            <span className="inline-flex w-5 h-5 items-center justify-center text-slate-300">
              •
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <span className="inline-flex items-center rounded bg-slate-200/70 px-1 py-0.5 text-[9px] font-mono font-semibold text-slate-600">
              L{depth + 1}
            </span>
            <span
              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${actionCls}`}
            >
              {node.action_type}
            </span>
            <span
              className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] ${statusCls}`}
            >
              {node.status === '유지 확정' && (
                <CheckCircle2 className="w-2.5 h-2.5" aria-hidden="true" />
              )}
              {node.status}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              #{node.node_id}
            </span>
          </div>

          <div className="text-xs font-bold text-slate-900 truncate">
            {node.title}
          </div>
          <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5 leading-relaxed">
            {node.story_text}
          </p>
        </div>
      </div>

      {hasChildren && !isCollapsed && (
        <div className="ml-5 pl-3 mt-2 space-y-2 border-l-2 border-slate-200">
          {children.map((child) => (
            <TreeNodeItem
              key={child.node_id}
              node={child}
              childrenMap={childrenMap}
              selectedNodeId={selectedNodeId}
              onSelectNode={onSelectNode}
              collapsedIds={collapsedIds}
              onToggleCollapse={onToggleCollapse}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function StoryTreeView({
  nodes,
  selectedNodeId,
  onSelectNode,
  onExpandAll,
  busy,
}) {
  const [collapsedIds, setCollapsedIds] = useState(() => new Set());

  const { roots, childrenMap } = useMemo(() => {
    const map = new Map();
    const rootList = [];
    for (const n of nodes) {
      if (n.parent_id == null) {
        rootList.push(n);
      } else {
        if (!map.has(n.parent_id)) map.set(n.parent_id, []);
        map.get(n.parent_id).push(n);
      }
    }
    return { roots: rootList, childrenMap: map };
  }, [nodes]);

  const toggleCollapse = (nodeId) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const keptCount = nodes.filter((n) => n.status === '유지 확정').length;

  return (
    <div
      className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 flex flex-col"
      data-testid="story-tree-view"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <GitBranch className="w-4 h-4 text-violet-600" aria-hidden="true" />
            <span>이야기 파생 트리 ({nodes.length}개 노드)</span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            유지 확정 {keptCount}개 · 노드를 선택하여 확장·변경·삭제하세요.
          </p>
        </div>

        <button
          type="button"
          disabled={busy || roots.length === 0}
          onClick={onExpandAll}
          data-testid="story-expand-all-btn"
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>1차 일괄 확장</span>
        </button>
      </div>

      {roots.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">
          표시할 스토리 노드가 없습니다.
        </div>
      ) : (
        <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
          {roots.map((root) => (
            <TreeNodeItem
              key={root.node_id}
              node={root}
              childrenMap={childrenMap}
              selectedNodeId={selectedNodeId}
              onSelectNode={onSelectNode}
              collapsedIds={collapsedIds}
              onToggleCollapse={toggleCollapse}
            />
          ))}
        </div>
      )}
    </div>
  );
}
