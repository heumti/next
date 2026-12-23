"""캡처 업로드 (§17): 이미지 속 글자를 옮겨 입력 칸에 채워 줍니다.

설계 판단
- AI(Vision)는 글자를 옮겨 적기만 합니다. 판정은 이용자가 확인·수정한 글로 기존 30초 체크(check)가 합니다.
  글자를 잘못 읽으면(400억 → 4000억) 등급이 틀어지므로, 체크 전에 사람이 고칠 기회를 주려는 것입니다.
- 이미지와 옮긴 글은 DB·파일·로그 어디에도 남기지 않습니다 (캡처에는 대화방 참여자 이름 같은 개인정보가 찍힘).
"""

import re

from ._compat import ServiceContext
from .schema import ExtractTextRequest, ExtractTextResponse

MAX_TEXT = 4000  # 체크 입력 상한(CheckRequest.text max_length)과 같게. 더 길면 체크에서 422가 나므로

SYSTEM_PROMPT = (
    "당신은 이미지 속 글자를 그대로 옮겨 적는 도구입니다. "
    "고치거나 요약하거나 설명하거나 판단하지 않습니다."
)
PROMPT = (
    "이미지 속 메시지 본문 글자를 보이는 그대로 옮겨 적으세요.\n"
    "- 숫자·단위·링크·전화번호·기호는 한 글자도 바꾸지 마세요.\n"
    "- 대화방 이름, 보낸 사람 이름·프로필, 보낸 시각, 읽음 표시, 화면 메뉴 글자는 빼세요.\n"
    "- 메시지가 여러 개면 위에서 아래 순서로, 메시지 사이는 빈 줄 하나로 나누세요.\n"
    "- 옮긴 글만 출력하세요. 앞뒤 설명을 붙이지 마세요.\n"
    "- 글자가 없으면 아무것도 출력하지 마세요."
)

# Mock 모드 샘플: 한빛전자(가짜 회사) 숫자 + 오픈채팅 유도 문구 → 체크하면 일치·불일치·유도 신호가 함께 나옴
FAKE_CAPTURE_TEXT = (
    "한빛전자 2025년 매출 5,000억 달성. 한빛전자 영업이익 1000억 돌파.\n\n"
    "목표가 10만원 간다. 자세한 건 오픈채팅 https://open.kakao.com/o/sAbCdEf 으로"
)

# 모델이 ``` ... ``` 코드 블록으로 감싸 답하는 경우가 있어 안쪽만 꺼냅니다
_FENCE_RE = re.compile(r"^\s*```[a-zA-Z]*\s*(.*?)\s*```\s*$", re.DOTALL)


def clean_text(raw: str) -> ExtractTextResponse:
    """AI 답을 입력 칸에 넣을 글로 다듬습니다: 코드 블록 표시·앞뒤 공백 제거, 줄바꿈 정리, 4,000자 자르기."""
    match = _FENCE_RE.match(raw or "")
    text = (match.group(1) if match else (raw or "")).strip()
    text = re.sub(r"\r\n?", "\n", text)
    # 줄 끝 공백 제거: 실제 모델(qwen3-vl)이 마크다운 줄바꿈 표시로 줄 끝에 공백 2칸을 붙여 답함 (2026-12-14 확인)
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)  # 빈 줄이 여러 개 이어지면 하나로
    truncated = len(text) > MAX_TEXT
    if truncated:
        text = text[:MAX_TEXT].rstrip()
    return ExtractTextResponse(text=text, truncated=truncated, empty=not text)


async def extract_text(req: ExtractTextRequest, ctx: ServiceContext) -> ExtractTextResponse:
    raw = await ctx.openai.read_image_text(
        req.image_data_url, prompt=PROMPT, system_prompt=SYSTEM_PROMPT, mock=FAKE_CAPTURE_TEXT
    )
    return clean_text(raw)
