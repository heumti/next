import { useRef, useState } from 'react';
import {
  BookMarked,
  ChevronDown,
  ChevronUp,
  FileUp,
  Plus,
  Trash2,
} from 'lucide-react';

const CATEGORIES = ['인물 설정', '세계관/배경', '사건/복선', '참고 자료'];

const CATEGORY_BADGE = {
  '인물 설정': 'bg-sky-50 text-sky-700 border-sky-200',
  '세계관/배경': 'bg-violet-50 text-violet-700 border-violet-200',
  '사건/복선': 'bg-amber-50 text-amber-800 border-amber-200',
  '참고 자료': 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function ReferenceInfoPanel({
  references,
  busy,
  onAddReference,
  onToggleReference,
  onDeleteReference,
}) {
  const fileRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState('인물 설정');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [localError, setLocalError] = useState('');

  const enabledCount = references.filter((r) => r.is_enabled).length;

  const handleUploadTxt = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setContent(String(ev.target?.result || ''));
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, ''));
      }
      setLocalError('');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    if (!title.trim() || !content.trim()) {
      setLocalError('관련 정보의 제목과 내용을 모두 입력해 주세요.');
      return;
    }
    await onAddReference({
      category,
      title: title.trim(),
      content: content.trim(),
    });
    setTitle('');
    setContent('');
  };

  return (
    <div
      className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden"
      data-testid="story-reference-panel"
    >
      <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-amber-50/50 via-white to-slate-50">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-amber-100 text-amber-800 shrink-0">
            <BookMarked className="w-4 h-4" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900">
                확장용 관련 참고 정보 (인물 · 세계관 · 배경 지식)
              </span>
              <span
                data-testid="story-reference-count"
                className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
              >
                반영 중 {enabledCount} / 전체 {references.length}건
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              등록된 관련 정보는 문장 확장 시 AI 프롬프트에 자동 반영되어 일관성 있고 풍부한 이야기를 생성합니다.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          data-testid="story-reference-toggle"
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isOpen ? '참고 정보 접기' : '관련 정보 추가 / 관리'}</span>
          {isOpen ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {isOpen && (
        <div
          className="border-t border-slate-200 p-5 space-y-5 bg-white"
          data-testid="story-reference-body"
        >
          {/* 새 관련 정보 등록 폼 */}
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                새 관련 정보 등록
              </span>
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".txt,text/plain"
                  onChange={handleUploadTxt}
                  data-testid="ref-file-input"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileUp className="w-3 h-3" aria-hidden="true" />
                  <span>.txt 참고 파일 불러오기</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                data-testid="ref-category-select"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-amber-500 focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="정보 제목 예: 주인공 민수의 과거 / 등대의 비밀"
                data-testid="ref-title-input"
                className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <textarea
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="문장 확장 시 AI가 참고할 인물 성격, 배경 지식, 시대적 사실, 복선 등을 입력하세요."
              data-testid="ref-content-textarea"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 leading-relaxed focus:border-amber-500 focus:outline-none"
            />

            {localError && (
              <div className="text-xs text-red-600">{localError}</div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                data-testid="ref-add-btn"
                className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>관련 정보 추가</span>
              </button>
            </div>
          </form>

          {/* 등록된 관련 정보 목록 */}
          {references.length === 0 ? (
            <div className="text-center py-4 text-xs text-slate-400">
              아직 등록된 관련 정보가 없습니다. 인물 설정이나 배경 지식을 추가하면 확장 품질이 높아집니다.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {references.map((ref, idx) => (
                <div
                  key={ref.reference_id}
                  data-testid={`ref-item-${idx}`}
                  className={`rounded-xl border p-3.5 transition-opacity ${
                    ref.is_enabled
                      ? 'border-slate-200 bg-white'
                      : 'border-slate-200 bg-slate-50 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          CATEGORY_BADGE[ref.category] ||
                          'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {ref.category}
                      </span>
                      <span className="text-xs font-bold text-slate-900">
                        {ref.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ref.is_enabled}
                          disabled={busy}
                          onChange={(e) =>
                            onToggleReference(ref.reference_id, e.target.checked)
                          }
                          data-testid={`ref-toggle-${idx}`}
                          className="rounded border-slate-300 text-amber-600"
                        />
                        <span>반영</span>
                      </label>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDeleteReference(ref.reference_id)}
                        data-testid={`ref-delete-${idx}`}
                        className="text-slate-400 hover:text-red-600"
                        title="삭제"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed line-clamp-3">
                    {ref.content}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
