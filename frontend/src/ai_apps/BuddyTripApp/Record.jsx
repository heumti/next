import { useState } from 'react';
import { ICON } from './data';
import { dateText, Empty, LRow, shrinkPhoto, clickable } from './shared';
import { errorText } from './api';

// =========================================================
// 기록: 통계 · 달력(다녀온 날 🐾) · 다녀온 곳(사진 · 메모) / 찜한 곳
// =========================================================

function Calendar({ vList, y, m, setYM }) {
  const first = new Date(y, m, 1).getDay();
  const last = new Date(y, m + 1, 0).getDate();
  const daysOn = new Set(
    vList
      .filter((v) => {
        const d = new Date(v.t);
        return d.getFullYear() === y && d.getMonth() === m;
      })
      .map((v) => new Date(v.t).getDate())
  );
  const now = new Date();
  const cells = [];
  for (let i = 0; i < first; i += 1) cells.push(<div key={`e${i}`} />);
  for (let d = 1; d <= last; d += 1) {
    const isToday = now.getFullYear() === y && now.getMonth() === m && now.getDate() === d;
    cells.push(
      <div key={d} className={`${daysOn.has(d) ? 'on' : ''} ${isToday ? 'today' : ''}`}>
        {daysOn.has(d) ? '🐾' : d}
      </div>
    );
  }
  const shift = (n) => {
    const dt = new Date(y, m + n, 1);
    setYM([dt.getFullYear(), dt.getMonth()]);
  };
  return (
    <div className="bt-cal">
      <div className="h">
        <button type="button" aria-label="이전 달" onClick={() => shift(-1)}>
          ‹
        </button>
        <b>
          {y}년 {m + 1}월
        </b>
        <button type="button" aria-label="다음 달" onClick={() => shift(1)}>
          ›
        </button>
        <span>이번 달 {daysOn.size}일 다녀왔어요</span>
      </div>
      <div className="bt-days">
        {['일', '월', '화', '수', '목', '금', '토'].map((w) => (
          <div key={w} className="w">
            {w}
          </div>
        ))}
        {cells}
      </div>
    </div>
  );
}

function MemoCard({ v, name, api, open, updateVisit, onRemove, setViewer, toast }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(v.memo || '');
  const [busy, setBusy] = useState(false);
  const photos = v.photos || [];

  const view = (i) =>
    setViewer({
      src: photos[i],
      onDelete: () => {
        setViewer(null);
        api
          .photoDel(v.id, i)
          .then((r) => {
            updateVisit(r.item);
            toast('사진을 지웠어요');
          })
          .catch((err) => toast(`⚠️ ${errorText(err, '사진을 지우지 못했어요.')}`));
      },
    });

  const addPhoto = async (file) => {
    if (!file) return;
    if (photos.length >= 3) {
      toast('사진은 3장까지 올릴 수 있어요');
      return;
    }
    setBusy(true);
    try {
      const data = await shrinkPhoto(file);
      const r = await api.photoAdd(v.id, data);
      updateVisit(r.item);
      toast('사진을 올렸어요 📷');
    } catch (err) {
      toast(`⚠️ ${errorText(err, err.message || '사진을 올리지 못했어요.')}`);
    } finally {
      setBusy(false);
    }
  };

  const saveMemo = () =>
    api
      .memo(v.id, text.trim())
      .then((r) => {
        updateVisit(r.item);
        setEditing(false);
        toast('메모를 저장했어요');
      })
      .catch((err) => toast(`⚠️ ${errorText(err, '메모를 저장하지 못했어요.')}`));

  let cover;
  if (photos.length) {
    cover = (
      <div className="ph bt-img" style={{ backgroundImage: `url("${photos[0]}")`, cursor: 'pointer' }} {...clickable(() => view(0))}>
        <span>📷 {photos.length}</span>
      </div>
    );
  } else if (v.img) {
    cover = <div className="ph bt-img" style={{ backgroundImage: `url("${v.img}")` }} />;
  } else {
    cover = <div className="ph bt-img noimg">{ICON[v.typeId] || '🐾'}</div>;
  }

  return (
    <div className="bt-memo" data-testid="buddytrip-memo-card">
      {cover}
      <div className="txt">
        <div className="top">
          <div {...clickable(() => open(v))}>
            <b>{v.title}</b>
            <small>
              {dateText(v.t)} · {v.area || ''}
            </small>
          </div>
          <button type="button" className="del" title="기록 지우기" aria-label="기록 지우기" onClick={() => onRemove(v)}>
            ✕
          </button>
        </div>
        {editing ? (
          <>
            <textarea rows={3} maxLength={200} placeholder={`${name}와(과) 어땠나요?`} value={text} onChange={(e) => setText(e.target.value)} data-testid="buddytrip-memo-input" />
            <div className="tools">
              <button type="button" onClick={saveMemo} data-testid="buddytrip-memo-save">
                저장
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setText(v.memo || '');
                }}
              >
                취소
              </button>
            </div>
          </>
        ) : (
          <>
            {v.memo && <p data-testid="buddytrip-memo-text">{v.memo}</p>}
            {photos.length > 1 && (
              <div className="thumbs">
                {photos.map((u, i) => (
                  <img key={i} src={u} alt="" onClick={() => view(i)} />
                ))}
              </div>
            )}
            <div className="tools">
              <label>
                {busy ? '올리는 중…' : '📷 사진 추가'}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  disabled={busy}
                  onChange={(e) => {
                    addPhoto(e.target.files[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              <button type="button" onClick={() => setEditing(true)} data-testid="buddytrip-memo-btn">
                ✏️ {v.memo ? '메모 수정' : '메모 남기기'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function Record({ api, profile, visited, liked, courses, tab, open, onLike, updateVisit, setVisited, setViewer, toast }) {
  const [which, setWhich] = useState(tab === 'like' ? 'like' : 'visit');
  const [[y, m], setYM] = useState(() => [new Date().getFullYear(), new Date().getMonth()]);
  const vList = Object.values(visited).sort((a, b) => (b.t || 0) - (a.t || 0));
  const lList = Object.values(liked).sort((a, b) => (b.t || 0) - (a.t || 0));
  const regions = new Set(vList.map((v) => (v.area || '').split(' ')[0]).filter(Boolean));
  const name = profile?.name || '우리 아이';

  const remove = (v) => {
    if (!window.confirm('이 기록을 지울까요? (사진·메모도 지워져요)')) return;
    api
      .visit({ id: v.id, title: v.title || '', area: v.area || '', img: v.img || '', type: v.type || '', typeId: v.typeId || '', lat: v.lat || null, lng: v.lng || null }, false)
      .then(() => {
        setVisited((all) => {
          const n = { ...all };
          delete n[v.id];
          return n;
        });
        toast('기록을 지웠어요');
      })
      .catch((err) => toast(`⚠️ ${errorText(err, '기록을 지우지 못했어요.')}`));
  };

  return (
    <>
      <div className="bt-rtop">
        <div className="bt-prof">
          <b data-testid="buddytrip-record-name">{name}의 여행 기록</b>
          <small>{profile?.size || ''}</small>
        </div>
      </div>
      <div className="bt-stat">
        <div>
          <b data-testid="buddytrip-stat-visit">{vList.length}</b>
          <small>다녀온 곳</small>
        </div>
        <div>
          <b>{regions.size}</b>
          <small>방문 지역</small>
        </div>
        <div>
          <b data-testid="buddytrip-stat-like">{lList.length}</b>
          <small>찜</small>
        </div>
        <div>
          <b>{courses.length}</b>
          <small>코스</small>
        </div>
      </div>
      <div className="bt-record-grid">
        <div>
          <Calendar vList={vList} y={y} m={m} setYM={setYM} />
        </div>
        <div>
          <div className="bt-rtabs">
            <button type="button" className={which === 'visit' ? 'on' : ''} onClick={() => setWhich('visit')} data-testid="buddytrip-rtab-visit">
              다녀온 곳 {vList.length}
            </button>
            <button type="button" className={which === 'like' ? 'on' : ''} onClick={() => setWhich('like')} data-testid="buddytrip-rtab-like">
              찜한 곳 {lList.length}
            </button>
          </div>
          <div data-testid="buddytrip-record-list">
            {which === 'like' ? (
              lList.length ? (
                lList.map((v) => <LRow key={v.id} p={v} sub={v.area} liked={liked} onLike={onLike} onOpen={open} />)
              ) : (
                <Empty title="아직 찜한 곳이 없어요">마음에 드는 장소에서 ♡를 눌러 봐요</Empty>
              )
            ) : vList.length ? (
              vList.map((v) => (
                <MemoCard key={v.id} v={v} name={name} api={api} open={open} updateVisit={updateVisit} onRemove={remove} setViewer={setViewer} toast={toast} />
              ))
            ) : (
              <Empty title="아직 다녀온 곳이 없어요">장소 화면에서 "✓ 다녀왔어요"를 눌러 기록해요</Empty>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
