"""로그·오류 메시지에서 비밀 값(API 키 등)을 가리는 도구.

왜 필요한가: 외부 API 오류 메시지에는 요청 주소가 그대로 들어가는 경우가 많고,
DART(crtfc_key)·공공데이터포털(serviceKey)처럼 키를 주소에 붙이는 API는 오류 메시지에 키가 함께 찍힙니다.
"""

import re

from app.core.config import Settings

# 주소의 쿼리 파라미터나 헤더 형태로 붙는 키 (값을 모르는 경우에도 이름으로 가림)
_KEY_PARAM_RE = re.compile(
    r"(?i)((?:servicekey|crtfc_key|api[_-]?key|access[_-]?token|secret|password|authorization)\s*[=:]\s*(?:bearer\s+)?)"
    r"([^&\s'\"]+)"
)


def redact(text: str, settings: Settings | None = None) -> str:
    """text 안의 설정 비밀 값과 '키=값' 형태의 값을 *** 로 바꿉니다."""
    if settings is not None:
        for value in (
            settings.OPENAI_API_KEY,
            settings.DART_API_KEY,
            settings.DATA_GO_KR_API_KEY,
            settings.JWT_SECRET_KEY,
            settings.ADMIN_PASSWORD,
        ):
            if value and len(value) >= 6:  # 너무 짧은 값은 일반 글자까지 지울 수 있어 제외
                text = text.replace(value, "***")
    return _KEY_PARAM_RE.sub(lambda m: m.group(1) + "***", text)
