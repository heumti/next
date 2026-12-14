import os, re

# backend/knowledge 폴더의 txt 문서를 문단 단위로 읽어서, 질문과 비슷한 문단을 찾아 줍니다.
KNOWLEDGE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "knowledge")


def load_chunks():
    chunks = []
    if not os.path.isdir(KNOWLEDGE_DIR):
        return chunks
    for fname in sorted(os.listdir(KNOWLEDGE_DIR)):
        if not fname.endswith(".txt"):
            continue
        with open(os.path.join(KNOWLEDGE_DIR, fname), encoding="utf-8") as f:
            raw = f.read()
        for part in re.split(r"\n\s*\n", raw):     # 빈 줄로 문단을 나눔
            part = part.strip()
            if part:
                chunks.append((fname, part))
    return chunks


def grams(s):
    s = re.sub(r"\s+", "", s)
    return {s[i:i + 2] for i in range(len(s) - 1)}


def search_docs(query, k=3, min_score=3):
    q = grams(query)
    scored = []
    for fname, part in load_chunks():
        score = len(q & grams(part))
        if score >= min_score:
            scored.append((score, fname, part))
    scored.sort(key=lambda x: -x[0])
    return scored[:k]


def build_knowledge(query, k=2, include_common=True):
    # AI 에게 같이 보낼 '참고 자료' 글을 만들어 줍니다
    chunks = load_chunks()
    picked = []
    if include_common:
        picked += [part for _, part in chunks if part.startswith("[공통]")]
    picked += [part for _, _, part in search_docs(query, k) if not part.startswith("[공통]")]
    if not picked:
        return ""
    return "\n\n[참고 자료 - 아래 규칙과 팁을 반드시 반영해서 작성해]\n" + "\n\n".join(picked)