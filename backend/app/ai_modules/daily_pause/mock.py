"""Mock 모드(테스트·개발)에서 AI 대신 돌려줄 결정적 문장.

실제 AI 응답과 구분되도록 '(예시 문장)'을 붙인다. 화면에서 Mock임을 바로 알아볼 수 있게 하려는 것.
"""

from .schema import FortuneText


def mock_fortune(fallback_text: str):
    # chat_json은 messages를 받는 함수도 허용한다. 여기서는 입력 대신 이미 정해진 판정값으로 만든 문장을 쓴다.
    def _make(_messages) -> FortuneText:
        return FortuneText(message="(예시 문장) " + fallback_text)

    return _make
