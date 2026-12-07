import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Newspaper, RefreshCw, X } from 'lucide-react';
import apiClient from '../api/client';

function isSafeHttpUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export default function TodayNewsSection() {
  const [newsData, setNewsData] = useState({
    feed_title: '오늘의 뉴스',
    items: [],
    error: null,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedNews, setSelectedNews] = useState(null);
  const dialogRef = useRef(null);

  const loadNews = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setRefreshing(true);
    }
    try {
      const res = await apiClient.get('/api/news/today', {
        params: forceRefresh ? { refresh: true } : undefined,
      });
      setNewsData(res.data);
    } catch (err) {
      setNewsData((prev) => ({
        ...prev,
        error:
          err.response?.data?.detail ||
          '오늘의 뉴스 피드를 불러오지 못했습니다.',
      }));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadNews(false);
  }, [loadNews]);

  // Light-dismiss fallback for browsers without native <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return undefined;

    let pressedOutside = false;
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onPointerDown = (e) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const openNewsModal = (item) => {
    setSelectedNews(item);
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  };

  const closeNewsModal = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
  };

  const handleDialogClose = () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    setSelectedNews(null);
  };

  return (
    <section
      data-testid="today-news-section"
      aria-labelledby="today-news-heading"
      className="mb-8 rounded-2xl bg-white border border-slate-200 shadow-sm p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 inline-flex items-center justify-center shrink-0">
            <Newspaper className="w-4 h-4" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="today-news-heading"
                className="text-base font-bold text-slate-900"
              >
                오늘의 뉴스
              </h2>
              {!loading && !newsData.error && newsData.items.length > 0 && (
                <span
                  data-testid="news-cache-badge"
                  className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                >
                  {newsData.cached
                    ? `로컬 DB 캐시${newsData.hour_slot ? ` (${newsData.hour_slot.slice(-2)}시 기준)` : ''}`
                    : `실시간 조회${newsData.hour_slot ? ` (${newsData.hour_slot.slice(-2)}시 기준)` : ''}`}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {newsData.feed_title} · 제목을 클릭하면 상세 내용을 확인할 수 있습니다.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadNews(true)}
          disabled={refreshing}
          data-testid="news-refresh-btn"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{refreshing ? '불러오는 중...' : '새로고침'}</span>
        </button>
      </div>

      {loading ? (
        <div className="py-6 text-center text-sm text-slate-500">
          오늘의 뉴스를 불러오는 중...
        </div>
      ) : newsData.error && newsData.items.length === 0 ? (
        <div
          role="status"
          data-testid="today-news-error"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          {newsData.error}
        </div>
      ) : newsData.items.length === 0 ? (
        <div className="py-6 text-center text-sm text-slate-500">
          표시할 뉴스가 없습니다.
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {newsData.items.map((item, idx) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => openNewsModal(item)}
                data-testid={`news-item-${idx}`}
                className="w-full py-2.5 px-2 -mx-2 rounded-lg flex items-center justify-between gap-3 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-medium text-slate-900 truncate">
                    {item.title}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-xs text-slate-500">
                  {item.source && (
                    <span className="hidden sm:inline rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">
                      {item.source}
                    </span>
                  )}
                  {item.published_at && (
                    <span className="hidden md:inline tabular-nums">
                      {item.published_at}
                    </span>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <dialog
        ref={dialogRef}
        closedby="any"
        onClose={handleDialogClose}
        aria-labelledby="news-dialog-title"
        data-testid="news-detail-dialog"
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        {selectedNews && (
          <div>
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
                  {selectedNews.source && (
                    <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 font-medium text-amber-800">
                      {selectedNews.source}
                    </span>
                  )}
                  {selectedNews.published_at && (
                    <span className="tabular-nums">{selectedNews.published_at}</span>
                  )}
                </div>
                <h1
                  id="news-dialog-title"
                  className="text-lg font-bold text-slate-900 leading-snug"
                >
                  {selectedNews.title}
                </h1>
              </div>

              <button
                type="button"
                onClick={closeNewsModal}
                aria-label="뉴스 상세 닫기"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div
              data-testid="news-dialog-content"
              className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-700 leading-relaxed whitespace-pre-line max-h-[50vh] overflow-y-auto"
            >
              {selectedNews.related_links && selectedNews.related_links.length > 0 ? (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-slate-500">
                    관련 기사 목록 ({selectedNews.related_links.length}건)
                  </p>
                  <ul className="space-y-2">
                    {selectedNews.related_links.map((rel, rIdx) => (
                      <li key={rIdx} className="text-sm">
                        {isSafeHttpUrl(rel.link) ? (
                          <a
                            href={rel.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-indigo-700 hover:underline font-medium"
                          >
                            • {rel.title}
                          </a>
                        ) : (
                          <span>• {rel.title}</span>
                        )}
                        {rel.source && (
                          <span className="ml-1.5 text-xs text-slate-500">
                            ({rel.source})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                selectedNews.summary
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              {isSafeHttpUrl(selectedNews.link) && (
                <a
                  href={selectedNews.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="news-dialog-external-link"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-semibold hover:bg-indigo-700 transition-colors"
                >
                  <span>원문 기사 보기</span>
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </a>
              )}
              <button
                type="button"
                autoFocus
                onClick={closeNewsModal}
                data-testid="news-dialog-close-btn"
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                닫기
              </button>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
