from datetime import datetime, timezone
import json
from typing import Any, Type

from fastapi import HTTPException, status
from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from app.ai_modules.story_tree.ai_engine import (
    auto_expand_story_stages,
    expand_single_sentence_guarded,
    find_similar_sentence,
    generate_expanded_story,
    generate_modified_and_expanded_story,
    generate_modified_story,
    generate_story_illustration,
    normalize_sentence,
    resolve_story_text_model,
    split_into_sentences,
    split_story_text,
    summarize_line,
)
from app.core.openai_client import get_openai_client
from app.ai_modules.story_tree.db import (
    StoryAutoExpansion,
    StoryNode,
    StoryProject,
    StoryReference,
    StoryRoundItem,
    StoryUsedSentence,
    get_story_tree_session,
)
from app.ai_modules.story_tree.schemas import (
    AddReferencePayload,
    ApplyAutoExpansionPayload,
    AutoExpandStoryPayload,
    CommitRoundPayload,
    CompileStoryPayload,
    CreateProjectPayload,
    DeleteNodePayload,
    DeleteReferencePayload,
    ExpandAllPayload,
    ExpandNodePayload,
    KeepNodePayload,
    ModifyAndExpandNodePayload,
    ModifyNodePayload,
    ProjectIdPayload,
    ReExpandRoundItemPayload,
    RegenerateStoryImagePayload,
    RequestRoundExpandPayload,
    SplitNodeToSentencesPayload,
    SplitTextPayload,
    ToggleReferencePayload,
    UpdateRoundItemPayload,
)


def _parse_payload(model_cls: Type[BaseModel], payload: dict[str, Any]):
    try:
        return model_cls(**payload)
    except ValidationError as exc:
        raise HTTPException(
            status_code=422,
            detail=exc.errors(),
        )


def _serialize_node(node: StoryNode) -> dict[str, Any]:
    return {
        "node_id": node.id,
        "project_id": node.project_id,
        "parent_id": node.parent_id,
        "sort_order": node.sort_order,
        "title": node.title,
        "story_text": node.story_text,
        "action_type": node.action_type,
        "user_prompt": node.user_prompt,
        "status": node.status,
        "created_at": node.created_at.isoformat() if node.created_at else None,
        "updated_at": node.updated_at.isoformat() if node.updated_at else None,
    }


def _serialize_project_summary(project: StoryProject, node_count: int) -> dict[str, Any]:
    return {
        "project_id": project.id,
        "title": project.title,
        "node_count": node_count,
        "created_at": project.created_at.isoformat() if project.created_at else None,
        "updated_at": project.updated_at.isoformat() if project.updated_at else None,
    }


def _get_owned_project(db: Session, project_id: int, user_id: int) -> StoryProject:
    project = (
        db.query(StoryProject)
        .filter(StoryProject.id == project_id, StoryProject.user_id == user_id)
        .first()
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="해당 스토리 프로젝트를 찾을 수 없습니다.",
        )
    return project


def _get_project_nodes(db: Session, project_id: int) -> list[StoryNode]:
    return (
        db.query(StoryNode)
        .filter(StoryNode.project_id == project_id)
        .order_by(StoryNode.sort_order.asc(), StoryNode.id.asc())
        .all()
    )


def _get_owned_node(db: Session, project_id: int, node_id: int) -> StoryNode:
    node = (
        db.query(StoryNode)
        .filter(StoryNode.id == node_id, StoryNode.project_id == project_id)
        .first()
    )
    if node is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="해당 스토리 노드를 찾을 수 없습니다.",
        )
    return node


def _build_lineage_context(nodes: list[StoryNode], target_node_id: int) -> list[str]:
    by_id = {n.id: n for n in nodes}
    chain: list[str] = []
    cur = by_id.get(target_node_id)
    visited: set[int] = set()
    while cur is not None and cur.id not in visited:
        visited.add(cur.id)
        chain.append(f"[{cur.action_type}] {cur.title}: {cur.story_text}")
        cur = by_id.get(cur.parent_id) if cur.parent_id is not None else None
    chain.reverse()
    return chain


def _next_child_sort_order(db: Session, project_id: int, parent_id: int) -> int:
    siblings = (
        db.query(StoryNode)
        .filter(StoryNode.project_id == project_id, StoryNode.parent_id == parent_id)
        .all()
    )
    if not siblings:
        return 0
    return max(s.sort_order for s in siblings) + 1


def _serialize_round_item(item: StoryRoundItem) -> dict[str, Any]:
    return {
        "item_id": item.id,
        "round_number": item.round_number,
        "sort_order": item.sort_order,
        "original_sentence": item.original_sentence,
        "expanded_text": item.expanded_text,
        "modified_text": item.modified_text,
        "expansion_status": item.expansion_status,
        "skip_reason": item.skip_reason,
        "choice": item.choice,
        "note": item.note,
        "user_prompt": item.user_prompt,
    }


def _get_used_sentences(db: Session, project_id: int) -> list[str]:
    rows = (
        db.query(StoryUsedSentence)
        .filter(StoryUsedSentence.project_id == project_id)
        .order_by(StoryUsedSentence.id.asc())
        .all()
    )
    return [r.sentence_text for r in rows]


def _record_used_sentence(db: Session, project_id: int, sentence_text: str) -> None:
    cleaned = (sentence_text or "").strip()
    norm = normalize_sentence(cleaned)
    if not norm:
        return
    exists = (
        db.query(StoryUsedSentence)
        .filter(
            StoryUsedSentence.project_id == project_id,
            StoryUsedSentence.normalized_text == norm,
        )
        .first()
    )
    if exists is None:
        db.add(
            StoryUsedSentence(
                project_id=project_id,
                sentence_text=cleaned,
                normalized_text=norm[:1000],
            )
        )


def _get_active_round_items(db: Session, project_id: int) -> list[StoryRoundItem]:
    return (
        db.query(StoryRoundItem)
        .filter(
            StoryRoundItem.project_id == project_id,
            StoryRoundItem.is_committed == 0,
        )
        .order_by(StoryRoundItem.sort_order.asc(), StoryRoundItem.id.asc())
        .all()
    )


def _next_round_number(db: Session, project_id: int) -> int:
    rows = (
        db.query(StoryRoundItem.round_number)
        .filter(
            StoryRoundItem.project_id == project_id,
            StoryRoundItem.is_committed == 1,
        )
        .all()
    )
    if not rows:
        return 1
    return max(r[0] for r in rows) + 1


def _serialize_reference(ref: StoryReference) -> dict[str, Any]:
    return {
        "reference_id": ref.id,
        "category": ref.category,
        "title": ref.title,
        "content": ref.content,
        "is_enabled": bool(ref.is_enabled),
        "created_at": ref.created_at.isoformat() if ref.created_at else None,
    }


def _get_project_references(db: Session, project_id: int) -> list[StoryReference]:
    return (
        db.query(StoryReference)
        .filter(StoryReference.project_id == project_id)
        .order_by(StoryReference.id.asc())
        .all()
    )


def _collect_reference_context(
    db: Session,
    project_id: int,
    extra_context: str | None = None,
) -> str:
    refs = _get_project_references(db, project_id)
    parts: list[str] = []
    if extra_context and extra_context.strip():
        parts.append(f"[추가 관련 정보] {extra_context.strip()}")
    for ref in refs:
        if ref.is_enabled:
            parts.append(f"[{ref.category}] {ref.title}: {ref.content.strip()}")
    return "\n".join(parts)


def _serialize_auto_expansion(exp: StoryAutoExpansion | None) -> dict[str, Any] | None:
    if exp is None:
        return None
    try:
        staged = json.loads(exp.staged_sentences_json or "[]")
    except Exception:
        staged = []
    return {
        "expansion_id": exp.id,
        "location_info": exp.location_info,
        "time_info": exp.time_info,
        "related_info": exp.related_info,
        "target_stages": exp.target_stages,
        "staged_sentences": staged,
        "removed_duplicates_count": exp.removed_duplicates_count,
        "image_url": exp.image_url,
        "image_prompt": exp.image_prompt,
        "image_model": exp.image_model,
        "image_provider": exp.image_provider,
        "image_fallback_notice": exp.image_fallback_notice,
        "created_at": exp.created_at.isoformat() if exp.created_at else None,
    }


def _get_latest_auto_expansion(
    db: Session, project_id: int
) -> StoryAutoExpansion | None:
    return (
        db.query(StoryAutoExpansion)
        .filter(StoryAutoExpansion.project_id == project_id)
        .order_by(StoryAutoExpansion.id.desc())
        .first()
    )


def _get_active_ai_info() -> dict[str, str]:
    client = get_openai_client()
    return {
        "provider": client.provider,
        "story_model": resolve_story_text_model(client),
        "image_provider": client.image_provider,
        "image_model": client.image_model,
    }


def _build_project_response(db: Session, project: StoryProject) -> dict[str, Any]:
    nodes = _get_project_nodes(db, project.id)
    used_sentences = _get_used_sentences(db, project.id)
    active_items = _get_active_round_items(db, project.id)
    refs = _get_project_references(db, project.id)
    latest_auto = _get_latest_auto_expansion(db, project.id)
    base_sents = split_into_sentences(project.source_text)

    seen_in_base: list[str] = []
    base_sentence_items = []
    for idx, sent in enumerate(base_sents):
        already_used = bool(find_similar_sentence(sent, used_sentences))
        duplicate_in_doc = bool(find_similar_sentence(sent, seen_in_base))
        seen_in_base.append(sent)
        base_sentence_items.append(
            {
                "index": idx,
                "text": sent,
                "already_used": already_used,
                "duplicate_in_doc": duplicate_in_doc,
            }
        )

    return {
        "project": {
            "project_id": project.id,
            "title": project.title,
            "source_text": project.source_text,
            "created_at": project.created_at.isoformat() if project.created_at else None,
            "updated_at": project.updated_at.isoformat() if project.updated_at else None,
        },
        "base_sentences": base_sentence_items,
        "round_items": [_serialize_round_item(it) for it in active_items],
        "references": [_serialize_reference(r) for r in refs],
        "auto_expansion": _serialize_auto_expansion(latest_auto),
        "used_sentence_count": len(used_sentences),
        "nodes": [_serialize_node(n) for n in nodes],
        "active_ai": _get_active_ai_info(),
    }


def _collect_subtree_ids(nodes: list[StoryNode], root_id: int) -> list[int]:
    children_map: dict[int, list[int]] = {}
    for n in nodes:
        if n.parent_id is not None:
            children_map.setdefault(n.parent_id, []).append(n.id)

    result: list[int] = []
    stack = [root_id]
    while stack:
        cur = stack.pop()
        result.append(cur)
        stack.extend(children_map.get(cur, []))
    return result


def _compile_project_story(nodes: list[StoryNode], mode: str) -> dict[str, Any]:
    children_map: dict[int, list[StoryNode]] = {}
    roots: list[StoryNode] = []
    for n in nodes:
        if n.parent_id is None:
            roots.append(n)
        else:
            children_map.setdefault(n.parent_id, []).append(n)

    for lst in children_map.values():
        lst.sort(key=lambda item: (item.sort_order, item.id))
    roots.sort(key=lambda item: (item.sort_order, item.id))

    def collect_kept_preorder(node: StoryNode, acc: list[StoryNode]) -> None:
        if node.status == "유지 확정":
            acc.append(node)
        for ch in children_map.get(node.id, []):
            collect_kept_preorder(ch, acc)

    def pick_best_nodes(node: StoryNode) -> list[StoryNode]:
        ch = children_map.get(node.id, [])
        if not ch:
            return [node]
        sentence_children = [c for c in ch if c.action_type == "문장 분리"]
        if sentence_children:
            stitched: list[StoryNode] = []
            for sent in sentence_children:
                stitched.extend(pick_best_nodes(sent))
            return stitched
        # Alternative branches: prefer latest branch child
        return pick_best_nodes(ch[-1])

    selected_nodes: list[StoryNode] = []

    if mode == "kept_only":
        for root in roots:
            collect_kept_preorder(root, selected_nodes)
    elif mode == "latest_branch":
        for root in roots:
            selected_nodes.extend(pick_best_nodes(root))
    else:
        # prefer_kept: per root, if any node in its subtree is kept, take those kept nodes;
        # otherwise take the latest expanded flow (stitching sentence-level splits in order)
        for root in roots:
            kept_in_root: list[StoryNode] = []
            collect_kept_preorder(root, kept_in_root)
            if kept_in_root:
                selected_nodes.extend(kept_in_root)
            else:
                selected_nodes.extend(pick_best_nodes(root))

    compiled_text = "\n\n".join(n.story_text.strip() for n in selected_nodes if n.story_text.strip())
    return {
        "mode": mode,
        "selected_node_ids": [n.id for n in selected_nodes],
        "selected_nodes": [_serialize_node(n) for n in selected_nodes],
        "compiled_text": compiled_text,
    }


async def _create_sentence_children(
    db: Session,
    project: StoryProject,
    parent_node: StoryNode,
    auto_expand: bool = False,
    user_prompt: str | None = None,
) -> tuple[list[int], list[int]]:
    segments = await split_story_text(parent_node.story_text, mode="sentence")
    if not segments:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="문장 단위로 분리할 내용이 없습니다.",
        )

    base_order = _next_child_sort_order(db, project.id, parent_node.id)
    sentence_nodes: list[StoryNode] = []
    for idx, seg in enumerate(segments):
        body = seg["story_text"].strip()
        title = seg["title"][:200] if seg.get("title") else summarize_line(body)
        s_node = StoryNode(
            project_id=project.id,
            parent_id=parent_node.id,
            sort_order=base_order + idx,
            title=title,
            story_text=body,
            action_type="문장 분리",
            user_prompt=None,
            status="대기",
        )
        db.add(s_node)
        sentence_nodes.append(s_node)

    db.flush()
    sentence_ids = [s.id for s in sentence_nodes]
    expanded_ids: list[int] = []

    if auto_expand:
        all_nodes = _get_project_nodes(db, project.id)
        for s_node in sentence_nodes:
            lineage = _build_lineage_context(all_nodes, s_node.id)
            generated = await generate_expanded_story(
                s_node.story_text,
                lineage,
                user_prompt=user_prompt,
            )
            exp_node = StoryNode(
                project_id=project.id,
                parent_id=s_node.id,
                sort_order=0,
                title=generated["title"],
                story_text=generated["story_text"],
                action_type="확장",
                user_prompt=(user_prompt or "").strip() or None,
                status="생성됨",
            )
            db.add(exp_node)
            db.flush()
            expanded_ids.append(exp_node.id)

    return sentence_ids, expanded_ids


async def run_story_tree(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    action = str((payload or {}).get("action", "")).strip()
    if not action:
        # Allow health/slot probe with empty payload without throwing an error
        return {
            "service": "story-tree",
            "status": "ready",
            "available_actions": [
                "list_projects",
                "get_project",
                "delete_project",
                "split_text",
                "create_project",
                "expand_all",
                "expand_node",
                "split_node_to_sentences",
                "request_round_expand",
                "re_expand_round_item",
                "update_round_item",
                "commit_round",
                "add_reference",
                "toggle_reference",
                "delete_reference",
                "auto_expand_story",
                "regenerate_story_image",
                "apply_auto_expansion_to_base",
                "keep_node",
                "modify_node",
                "modify_and_expand_node",
                "delete_node",
                "compile_story",
            ],
        }

    # Action that does not require DB access
    if action == "split_text":
        req = _parse_payload(SplitTextPayload, payload)
        segments = await split_story_text(req.text, mode=req.mode)
        if not segments:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="분리할 수 있는 유효한 텍스트 내용이 없습니다.",
            )
        return {"segments": segments}

    db = get_story_tree_session()
    try:
        if action == "list_projects":
            projects = (
                db.query(StoryProject)
                .filter(StoryProject.user_id == user_id)
                .order_by(StoryProject.updated_at.desc(), StoryProject.id.desc())
                .all()
            )
            items = []
            for p in projects:
                count = db.query(StoryNode).filter(StoryNode.project_id == p.id).count()
                items.append(_serialize_project_summary(p, count))
            return {"projects": items, "active_ai": _get_active_ai_info()}

        if action == "get_project":
            req = _parse_payload(ProjectIdPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            return _build_project_response(db, project)

        if action == "delete_project":
            req = _parse_payload(ProjectIdPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            db.delete(project)
            db.commit()
            return {"deleted_project_id": req.project_id}

        if action == "create_project":
            req = _parse_payload(CreateProjectPayload, payload)
            project = StoryProject(
                user_id=user_id,
                title=req.title.strip(),
                source_text=req.source_text.strip(),
            )
            db.add(project)
            db.flush()

            root_nodes: list[StoryNode] = []
            for idx, seg in enumerate(req.segments):
                body = seg.story_text.strip()
                title = (seg.title or "").strip() or summarize_line(body)
                node = StoryNode(
                    project_id=project.id,
                    parent_id=None,
                    sort_order=idx,
                    title=title[:200],
                    story_text=body,
                    action_type="원본",
                    user_prompt=None,
                    status="대기",
                )
                db.add(node)
                root_nodes.append(node)

            db.commit()

            if req.auto_expand:
                all_nodes = _get_project_nodes(db, project.id)
                for root in root_nodes:
                    lineage = _build_lineage_context(all_nodes, root.id)
                    generated = await generate_expanded_story(root.story_text, lineage)
                    child = StoryNode(
                        project_id=project.id,
                        parent_id=root.id,
                        sort_order=0,
                        title=generated["title"],
                        story_text=generated["story_text"],
                        action_type="확장",
                        user_prompt=None,
                        status="생성됨",
                    )
                    db.add(child)
                project.updated_at = datetime.now(timezone.utc)
                db.commit()

            return _build_project_response(db, project)

        if action == "expand_all":
            req = _parse_payload(ExpandAllPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            all_nodes = _get_project_nodes(db, project.id)
            roots = [n for n in all_nodes if n.parent_id is None]
            if not roots:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="확장할 기준 노드가 없습니다.",
                )

            existing_parent_ids = {n.parent_id for n in all_nodes if n.parent_id is not None}
            targets = [r for r in roots if r.id not in existing_parent_ids] or roots
            ref_context = _collect_reference_context(db, project.id, req.extra_context)

            created_ids: list[int] = []
            for target in targets:
                lineage = _build_lineage_context(all_nodes, target.id)
                generated = await generate_expanded_story(
                    target.story_text,
                    lineage,
                    user_prompt=req.user_prompt,
                    reference_context=ref_context,
                )
                child = StoryNode(
                    project_id=project.id,
                    parent_id=target.id,
                    sort_order=_next_child_sort_order(db, project.id, target.id),
                    title=generated["title"],
                    story_text=generated["story_text"],
                    action_type="확장",
                    user_prompt=(req.user_prompt or "").strip() or None,
                    status="생성됨",
                )
                db.add(child)
                db.flush()
                created_ids.append(child.id)

            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            res = _build_project_response(db, project)
            res["created_node_ids"] = created_ids
            return res

        if action == "expand_node":
            req = _parse_payload(ExpandNodePayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            all_nodes = _get_project_nodes(db, project.id)
            parent = _get_owned_node(db, project.id, req.node_id)

            lineage = _build_lineage_context(all_nodes, parent.id)
            ref_context = _collect_reference_context(db, project.id, req.extra_context)
            generated = await generate_expanded_story(
                parent.story_text,
                lineage,
                user_prompt=req.user_prompt,
                reference_context=ref_context,
            )
            child = StoryNode(
                project_id=project.id,
                parent_id=parent.id,
                sort_order=_next_child_sort_order(db, project.id, parent.id),
                title=generated["title"],
                story_text=generated["story_text"],
                action_type="확장",
                user_prompt=(req.user_prompt or "").strip() or None,
                status="생성됨",
            )
            db.add(child)
            db.flush()

            sentence_ids: list[int] = []
            if req.split_sentences:
                sentence_ids, _ = await _create_sentence_children(
                    db, project, child, auto_expand=False
                )

            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(child)

            res = _build_project_response(db, project)
            res["active_node_id"] = sentence_ids[0] if sentence_ids else child.id
            if sentence_ids:
                res["created_sentence_node_ids"] = sentence_ids
            return res

        if action == "split_node_to_sentences":
            req = _parse_payload(SplitNodeToSentencesPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            target = _get_owned_node(db, project.id, req.node_id)

            sentence_ids, expanded_ids = await _create_sentence_children(
                db,
                project,
                target,
                auto_expand=req.auto_expand,
                user_prompt=req.user_prompt,
            )
            project.updated_at = datetime.now(timezone.utc)
            db.commit()

            res = _build_project_response(db, project)
            res["created_sentence_node_ids"] = sentence_ids
            res["created_expanded_node_ids"] = expanded_ids
            res["active_node_id"] = (
                expanded_ids[0]
                if expanded_ids
                else (sentence_ids[0] if sentence_ids else target.id)
            )
            return res

        if action == "keep_node":
            req = _parse_payload(KeepNodePayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            node = _get_owned_node(db, project.id, req.node_id)

            if req.keep:
                node.status = "유지 확정"
            else:
                node.status = (
                    "대기" if node.action_type in ("원본", "문장 분리") else "생성됨"
                )

            node.updated_at = datetime.now(timezone.utc)
            project.updated_at = datetime.now(timezone.utc)
            db.commit()

            res = _build_project_response(db, project)
            res["active_node_id"] = node.id
            return res

        if action == "modify_node":
            req = _parse_payload(ModifyNodePayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            all_nodes = _get_project_nodes(db, project.id)
            node = _get_owned_node(db, project.id, req.node_id)

            if req.mode == "manual":
                if not (req.story_text and req.story_text.strip()):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="직접 편집 시 이야기 본문(story_text)은 비어 있을 수 없습니다.",
                    )
                new_body = req.story_text.strip()
                node.story_text = new_body
                node.title = (req.title or "").strip()[:200] or summarize_line(new_body)
                node.action_type = "변경"
                node.user_prompt = (req.user_prompt or "").strip() or "직접 편집"
                node.status = "생성됨"
            else:
                if not (req.user_prompt and req.user_prompt.strip()):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="AI 재작성 시 변경 지시사항(user_prompt)을 입력해 주세요.",
                    )
                lineage = _build_lineage_context(all_nodes, node.id)
                generated = await generate_modified_story(
                    node.story_text,
                    lineage,
                    user_prompt=req.user_prompt,
                )
                node.title = generated["title"]
                node.story_text = generated["story_text"]
                node.action_type = "변경"
                node.user_prompt = req.user_prompt.strip()
                node.status = "생성됨"

            node.updated_at = datetime.now(timezone.utc)
            project.updated_at = datetime.now(timezone.utc)
            db.commit()

            res = _build_project_response(db, project)
            res["active_node_id"] = node.id
            return res

        if action == "modify_and_expand_node":
            req = _parse_payload(ModifyAndExpandNodePayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            all_nodes = _get_project_nodes(db, project.id)
            parent = _get_owned_node(db, project.id, req.node_id)

            lineage = _build_lineage_context(all_nodes, parent.id)
            ref_context = _collect_reference_context(db, project.id, req.extra_context)
            generated = await generate_modified_and_expanded_story(
                parent.story_text,
                lineage,
                user_prompt=req.user_prompt,
                reference_context=ref_context,
            )
            child = StoryNode(
                project_id=project.id,
                parent_id=parent.id,
                sort_order=_next_child_sort_order(db, project.id, parent.id),
                title=generated["title"],
                story_text=generated["story_text"],
                action_type="변경 후 확장",
                user_prompt=req.user_prompt.strip(),
                status="생성됨",
            )
            db.add(child)
            db.flush()

            sentence_ids: list[int] = []
            if req.split_sentences:
                sentence_ids, _ = await _create_sentence_children(
                    db, project, child, auto_expand=False
                )

            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(child)

            res = _build_project_response(db, project)
            res["active_node_id"] = sentence_ids[0] if sentence_ids else child.id
            if sentence_ids:
                res["created_sentence_node_ids"] = sentence_ids
            return res

        if action == "delete_node":
            req = _parse_payload(DeleteNodePayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            all_nodes = _get_project_nodes(db, project.id)
            target = _get_owned_node(db, project.id, req.node_id)

            deleted_ids = _collect_subtree_ids(all_nodes, target.id)
            parent_id = target.parent_id

            # Explicit deletion of full subtree + CASCADE safety
            db.query(StoryNode).filter(
                StoryNode.project_id == project.id,
                StoryNode.id.in_(deleted_ids),
            ).delete(synchronize_session=False)
            project.updated_at = datetime.now(timezone.utc)
            db.commit()

            res = _build_project_response(db, project)
            res["deleted_node_ids"] = deleted_ids
            res["active_node_id"] = parent_id
            return res

        if action == "request_round_expand":
            req = _parse_payload(RequestRoundExpandPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)

            sentences = split_into_sentences(project.source_text)
            if not sentences:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="확장할 기본 문서 문장이 없습니다.",
                )

            # Clear any prior uncommitted draft round
            db.query(StoryRoundItem).filter(
                StoryRoundItem.project_id == project.id,
                StoryRoundItem.is_committed == 0,
            ).delete(synchronize_session=False)

            round_num = _next_round_number(db, project.id)
            used_sentences = _get_used_sentences(db, project.id)
            ref_context = _collect_reference_context(db, project.id, req.extra_context)
            notes_map = {
                str(k): (v or "").strip()
                for k, v in (req.sentence_notes or {}).items()
                if (v or "").strip()
            }
            seen_in_round: list[str] = []

            expanded_count = 0
            skipped_count = 0

            for idx, sent in enumerate(sentences):
                sent_note = notes_map.get(str(idx)) or None
                result = await expand_single_sentence_guarded(
                    sentence=sent,
                    used_sentences=used_sentences,
                    current_round_seen=seen_in_round,
                    document_context=project.source_text,
                    user_prompt=req.user_prompt,
                    reference_context=ref_context,
                    sentence_note=sent_note,
                )
                seen_in_round.append(sent)

                if result["can_expand"]:
                    expanded_count += 1
                    item = StoryRoundItem(
                        project_id=project.id,
                        round_number=round_num,
                        sort_order=idx,
                        original_sentence=sent,
                        expanded_text=result["expanded_text"],
                        modified_text=None,
                        expansion_status="expanded",
                        skip_reason=None,
                        choice="use_expanded",
                        note=sent_note,
                        user_prompt=(req.user_prompt or "").strip() or None,
                        is_committed=0,
                    )
                else:
                    skipped_count += 1
                    item = StoryRoundItem(
                        project_id=project.id,
                        round_number=round_num,
                        sort_order=idx,
                        original_sentence=sent,
                        expanded_text=None,
                        modified_text=None,
                        expansion_status="skipped",
                        skip_reason=result["reason"],
                        choice="keep_original",
                        note=sent_note,
                        user_prompt=None,
                        is_committed=0,
                    )
                db.add(item)

            project.updated_at = datetime.now(timezone.utc)
            db.commit()

            res = _build_project_response(db, project)
            res["round_summary"] = {
                "round_number": round_num,
                "total_sentences": len(sentences),
                "expanded_count": expanded_count,
                "skipped_count": skipped_count,
            }
            return res

        if action == "re_expand_round_item":
            req = _parse_payload(ReExpandRoundItemPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            item = (
                db.query(StoryRoundItem)
                .filter(
                    StoryRoundItem.id == req.item_id,
                    StoryRoundItem.project_id == project.id,
                    StoryRoundItem.is_committed == 0,
                )
                .first()
            )
            if item is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="재확장할 문장 항목을 찾을 수 없습니다.",
                )

            item_note = req.extra_context.strip()
            ref_context = _collect_reference_context(db, project.id)
            used_sentences = _get_used_sentences(db, project.id)
            result = await expand_single_sentence_guarded(
                sentence=item.original_sentence,
                used_sentences=used_sentences,
                current_round_seen=[],
                document_context=project.source_text,
                user_prompt=req.user_prompt,
                reference_context=ref_context,
                sentence_note=item_note,
                force_allow_reexpand=True,
            )
            item.note = item_note
            if result["can_expand"]:
                item.expanded_text = result["expanded_text"]
                item.expansion_status = "expanded"
                item.skip_reason = None
                item.choice = "use_expanded"
                item.user_prompt = item_note
            else:
                item.expansion_status = "skipped"
                item.skip_reason = result["reason"]
                item.choice = "keep_original"

            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            return _build_project_response(db, project)

        if action == "add_reference":
            req = _parse_payload(AddReferencePayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            ref = StoryReference(
                project_id=project.id,
                category=req.category,
                title=req.title.strip(),
                content=req.content.strip(),
                is_enabled=1,
            )
            db.add(ref)
            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(ref)
            res = _build_project_response(db, project)
            res["created_reference_id"] = ref.id
            return res

        if action == "toggle_reference":
            req = _parse_payload(ToggleReferencePayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            ref = (
                db.query(StoryReference)
                .filter(
                    StoryReference.id == req.reference_id,
                    StoryReference.project_id == project.id,
                )
                .first()
            )
            if ref is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="해당 참고 정보를 찾을 수 없습니다.",
                )
            ref.is_enabled = 1 if req.is_enabled else 0
            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            return _build_project_response(db, project)

        if action == "delete_reference":
            req = _parse_payload(DeleteReferencePayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            ref = (
                db.query(StoryReference)
                .filter(
                    StoryReference.id == req.reference_id,
                    StoryReference.project_id == project.id,
                )
                .first()
            )
            if ref is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="해당 참고 정보를 찾을 수 없습니다.",
                )
            db.delete(ref)
            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            return _build_project_response(db, project)

        if action == "update_round_item":
            req = _parse_payload(UpdateRoundItemPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            item = (
                db.query(StoryRoundItem)
                .filter(
                    StoryRoundItem.id == req.item_id,
                    StoryRoundItem.project_id == project.id,
                    StoryRoundItem.is_committed == 0,
                )
                .first()
            )
            if item is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="편집 중인 문장 항목을 찾을 수 없습니다.",
                )

            if req.choice == "use_expanded":
                if item.expansion_status != "expanded" or not item.expanded_text:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="확장되지 않은(중복/확장 불가) 항목은 확장 문장으로 선택할 수 없습니다.",
                    )
                item.choice = "use_expanded"
            elif req.choice == "keep_original":
                item.choice = "keep_original"
            elif req.choice == "deleted":
                item.choice = "deleted"
            elif req.choice == "use_modified":
                if req.mode == "manual":
                    text_val = (req.modified_text or "").strip()
                    if not text_val:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="수정할 문장 내용을 입력해 주세요.",
                        )
                    item.modified_text = text_val
                    item.choice = "use_modified"
                    item.user_prompt = (req.user_prompt or "").strip() or "직접 수정"
                else:
                    prompt_val = (req.user_prompt or "").strip()
                    if not prompt_val:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="AI 수정 지시사항을 입력해 주세요.",
                        )
                    base_for_mod = item.modified_text or item.expanded_text or item.original_sentence
                    generated = await generate_modified_story(
                        base_for_mod,
                        [project.source_text],
                        user_prompt=prompt_val,
                    )
                    item.modified_text = generated["story_text"]
                    item.choice = "use_modified"
                    item.user_prompt = prompt_val

            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            return _build_project_response(db, project)

        if action == "commit_round":
            req = _parse_payload(CommitRoundPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            active_items = _get_active_round_items(db, project.id)
            if not active_items:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="확정할 확장 라운드 항목이 없습니다. 먼저 [확장 요청]을 실행해 주세요.",
                )

            final_blocks: list[str] = []
            round_num = active_items[0].round_number

            # Create a round-level tracking node in StoryNode so Tree View keeps complete lineage
            existing_roots = (
                db.query(StoryNode)
                .filter(StoryNode.project_id == project.id, StoryNode.parent_id.is_(None))
                .all()
            )
            next_root_order = (
                max(r.sort_order for r in existing_roots) + 1 if existing_roots else 0
            )

            for idx, item in enumerate(active_items):
                if item.choice == "deleted":
                    # Deleted sentence also marked as used so user doesn't keep regenerating it
                    _record_used_sentence(db, project.id, item.original_sentence)
                    item.is_committed = 1
                    continue

                if item.choice == "use_expanded" and item.expanded_text:
                    chosen_text = item.expanded_text.strip()
                    node_action = "확장"
                    # Mark original sentence as already expanded/used so next round skips it
                    _record_used_sentence(db, project.id, item.original_sentence)
                elif item.choice == "use_modified" and item.modified_text:
                    chosen_text = item.modified_text.strip()
                    node_action = "변경"
                    _record_used_sentence(db, project.id, item.original_sentence)
                else:
                    chosen_text = item.original_sentence.strip()
                    node_action = "원본"
                    # If user explicitly kept an expandable sentence as-is, still do not force-block
                    # unless it was already skipped; if skipped, it's already guarded.

                if chosen_text:
                    final_blocks.append(chosen_text)
                    db.add(
                        StoryNode(
                            project_id=project.id,
                            parent_id=None,
                            sort_order=next_root_order + idx,
                            title=summarize_line(f"[R{round_num}·{node_action}] {chosen_text}"),
                            story_text=chosen_text,
                            action_type=node_action,
                            user_prompt=item.user_prompt,
                            status="유지 확정",
                        )
                    )
                item.is_committed = 1

            if not final_blocks:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="최소 1개 이상의 문장이 남아 있어야 확정할 수 있습니다.",
                )

            # Update LEFT base document with the finalized committed document content
            project.source_text = "\n\n".join(final_blocks)
            project.updated_at = datetime.now(timezone.utc)
            db.commit()

            res = _build_project_response(db, project)
            res["committed_round_number"] = round_num
            res["committed_sentence_count"] = len(res["base_sentences"])
            return res

        if action == "compile_story":
            req = _parse_payload(CompileStoryPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            if req.mode == "base_document":
                sents = split_into_sentences(project.source_text)
                return {
                    "project_title": project.title,
                    "mode": "base_document",
                    "selected_node_ids": [],
                    "selected_nodes": [],
                    "sentence_count": len(sents),
                    "compiled_text": project.source_text,
                }
            all_nodes = _get_project_nodes(db, project.id)
            compiled = _compile_project_story(all_nodes, mode=req.mode)
            return {
                "project_title": project.title,
                **compiled,
            }

        if action == "auto_expand_story":
            req = _parse_payload(AutoExpandStoryPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            proj_ref_context = _collect_reference_context(db, project.id)

            loc = (req.location_info or "").strip()
            t_info = (req.time_info or "").strip()
            rel = (req.related_info or "").strip()

            stage_result = await auto_expand_story_stages(
                source_text=project.source_text,
                location_info=loc,
                time_info=t_info,
                related_info=rel,
                project_references_context=proj_ref_context,
                target_stages=req.target_stages,
            )
            staged_sentences = stage_result["staged_sentences"]

            img_result: dict[str, Any] = {
                "image_url": None,
                "image_prompt": None,
                "image_model": "",
                "provider": "openai",
                "fallback_notice": None,
            }
            if req.generate_image:
                img_result = await generate_story_illustration(
                    title=project.title,
                    staged_sentences=staged_sentences,
                    location_info=loc,
                    time_info=t_info,
                    related_info=rel or proj_ref_context,
                )

            exp_row = StoryAutoExpansion(
                project_id=project.id,
                location_info=loc,
                time_info=t_info,
                related_info=rel,
                target_stages=req.target_stages,
                staged_sentences_json=json.dumps(staged_sentences, ensure_ascii=False),
                removed_duplicates_count=stage_result["removed_duplicates_count"],
                image_url=img_result.get("image_url"),
                image_prompt=img_result.get("image_prompt"),
                image_model=img_result.get("image_model") or "",
                image_provider=img_result.get("provider") or "openai",
                image_fallback_notice=img_result.get("fallback_notice"),
            )
            db.add(exp_row)
            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(exp_row)

            res = _build_project_response(db, project)
            res["removed_duplicates"] = stage_result["removed_duplicates"]
            return res

        if action == "regenerate_story_image":
            req = _parse_payload(RegenerateStoryImagePayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            if req.expansion_id:
                exp_row = (
                    db.query(StoryAutoExpansion)
                    .filter(
                        StoryAutoExpansion.id == req.expansion_id,
                        StoryAutoExpansion.project_id == project.id,
                    )
                    .first()
                )
            else:
                exp_row = _get_latest_auto_expansion(db, project.id)

            if exp_row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="먼저 3단계 자동 확장을 실행한 뒤 그림을 다시 생성해 주세요.",
                )

            try:
                staged_sentences = json.loads(exp_row.staged_sentences_json or "[]")
            except Exception:
                staged_sentences = []

            img_result = await generate_story_illustration(
                title=project.title,
                staged_sentences=staged_sentences,
                location_info=exp_row.location_info,
                time_info=exp_row.time_info,
                related_info=exp_row.related_info,
                custom_image_prompt=req.custom_image_prompt,
            )
            exp_row.image_url = img_result.get("image_url")
            exp_row.image_prompt = img_result.get("image_prompt")
            exp_row.image_model = img_result.get("image_model") or ""
            exp_row.image_provider = img_result.get("provider") or "openai"
            exp_row.image_fallback_notice = img_result.get("fallback_notice")
            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            return _build_project_response(db, project)

        if action == "apply_auto_expansion_to_base":
            req = _parse_payload(ApplyAutoExpansionPayload, payload)
            project = _get_owned_project(db, req.project_id, user_id)
            exp_row = (
                db.query(StoryAutoExpansion)
                .filter(
                    StoryAutoExpansion.id == req.expansion_id,
                    StoryAutoExpansion.project_id == project.id,
                )
                .first()
                if req.expansion_id
                else _get_latest_auto_expansion(db, project.id)
            )
            if exp_row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="적용할 자동 확장 결과가 없습니다.",
                )
            staged = json.loads(exp_row.staged_sentences_json or "[]")
            combined = " ".join(str(s.get("text", "")).strip() for s in staged if s.get("text")).strip()
            if not combined:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="적용할 확장 문장이 비어 있습니다.",
                )
            project.source_text = combined
            project.updated_at = datetime.now(timezone.utc)
            db.commit()
            return _build_project_response(db, project)

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"지원하지 않는 action입니다: {action}",
        )
    finally:
        db.close()
