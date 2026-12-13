from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.security import get_current_admin, hash_password
from app.db.database import get_db
from app.db.user_cache_db import delete_user_cache_db
from app.models.blocked_email import BlockedEmail
from app.models.user import User
from app.schemas.admin import (
    AdminUserUpdateRequest,
    BlockedEmailCreateRequest,
    BlockedEmailResponse,
)
from app.schemas.auth import UserResponse
from app.services.email_policy import (
    normalize_block_pattern,
    validate_email_for_registration,
)

router = APIRouter(prefix="/api/admin", tags=["Admin"])


@router.get("/users", response_model=list[UserResponse])
def list_users(
    q: Optional[str] = Query(default=None),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    query = db.query(User)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                User.username.ilike(term),
                User.name.ilike(term),
                User.email.ilike(term),
            )
        )
    return query.order_by(User.id.asc()).all()


@router.patch("/users/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    payload: AdminUserUpdateRequest,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="사용자를 찾을 수 없습니다.",
        )

    if payload.name is not None:
        cleaned_name = payload.name.strip()
        if not cleaned_name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="이름은 비워둘 수 없습니다.",
            )
        target.name = cleaned_name

    if payload.email is not None:
        normalized_email = validate_email_for_registration(
            db, payload.email, exclude_user_id=user_id
        )
        target.email = normalized_email

    if payload.role is not None and payload.role != target.role:
        if target.role == "ADMIN" and payload.role != "ADMIN":
            if target.id == current_admin.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="현재 로그인한 관리자 본인의 권한은 변경할 수 없습니다.",
                )
            admin_count = db.query(User).filter(User.role == "ADMIN").count()
            if admin_count <= 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="최소 1명의 관리자가 유지되어야 합니다.",
                )
        target.role = payload.role

    if payload.password:
        target.password_hash = hash_password(payload.password)

    if "name_en" in payload.model_fields_set:
        target.name_en = payload.name_en
    if "gender" in payload.model_fields_set:
        target.gender = payload.gender

    db.add(target)
    db.commit()
    db.refresh(target)
    return target


@router.delete("/users/{user_id}", status_code=status.HTTP_200_OK)
def delete_user(
    user_id: int,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="사용자를 찾을 수 없습니다.",
        )

    if target.id == current_admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="현재 로그인한 관리자 본인 계정은 삭제할 수 없습니다.",
        )

    if target.role == "ADMIN":
        admin_count = db.query(User).filter(User.role == "ADMIN").count()
        if admin_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="시스템 내 마지막 관리자 계정은 삭제할 수 없습니다.",
            )

    db.delete(target)
    db.commit()
    delete_user_cache_db(user_id)
    return {"message": "사용자가 삭제되었습니다.", "deleted_user_id": user_id}


@router.get("/blocked-emails", response_model=list[BlockedEmailResponse])
def list_blocked_emails(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return db.query(BlockedEmail).order_by(BlockedEmail.created_at.desc(), BlockedEmail.id.desc()).all()


@router.post(
    "/blocked-emails",
    response_model=BlockedEmailResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_blocked_email(
    payload: BlockedEmailCreateRequest,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    normalized_pattern = normalize_block_pattern(payload.email_pattern, payload.match_type)
    if payload.match_type == "EXACT" and "@" not in normalized_pattern:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="정확 일치(EXACT) 패턴은 올바른 이메일 형식이어야 합니다.",
        )

    existing = (
        db.query(BlockedEmail)
        .filter(BlockedEmail.email_pattern == normalized_pattern)
        .first()
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="이미 차단 목록에 등록된 이메일/도메인 패턴입니다.",
        )

    block = BlockedEmail(
        email_pattern=normalized_pattern,
        match_type=payload.match_type,
        reason=payload.reason.strip() if payload.reason else None,
        created_by=current_admin.id,
    )
    db.add(block)
    db.commit()
    db.refresh(block)
    return block


@router.delete("/blocked-emails/{block_id}", status_code=status.HTTP_200_OK)
def remove_blocked_email(
    block_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    block = db.query(BlockedEmail).filter(BlockedEmail.id == block_id).first()
    if block is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="차단 항목을 찾을 수 없습니다.",
        )
    db.delete(block)
    db.commit()
    return {"message": "이메일 차단이 해제되었습니다.", "deleted_block_id": block_id}
