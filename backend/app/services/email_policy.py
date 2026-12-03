from typing import Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.blocked_email import BlockedEmail
from app.models.user import User


def normalize_email(email: str) -> str:
    return email.strip().lower()


def normalize_block_pattern(pattern: str, match_type: str) -> str:
    cleaned = pattern.strip().lower()
    if match_type == "DOMAIN" and not cleaned.startswith("@"):
        cleaned = f"@{cleaned}"
    return cleaned


def is_email_blocked(db: Session, normalized_email: str) -> bool:
    blocks = db.query(BlockedEmail).all()
    for block in blocks:
        pattern = block.email_pattern.strip().lower()
        if block.match_type == "EXACT" and normalized_email == pattern:
            return True
        if block.match_type == "DOMAIN":
            domain_suffix = pattern if pattern.startswith("@") else f"@{pattern}"
            if normalized_email.endswith(domain_suffix):
                return True
    return False


def validate_email_for_registration(
    db: Session,
    email: str,
    exclude_user_id: Optional[int] = None,
) -> str:
    normalized = normalize_email(email)

    if is_email_blocked(db, normalized):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="가입이 제한된 이메일 주소입니다.",
        )

    query = db.query(User).filter(User.email == normalized)
    if exclude_user_id is not None:
        query = query.filter(User.id != exclude_user_id)
    if query.first() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="이미 등록된 이메일 주소입니다.",
        )

    return normalized
