// =========================================================
// 나의 기록: 완주한 길 모아 보기 (계정별로 저장)
// =========================================================

import { Icon, typeName } from './shared';

export default function Record({ done, jongjuDone, onOpen, onRemove }) {
  const list = Object.entries(done)
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const km = list.reduce((s, x) => s + (Number(x.km) || 0), 0);
  const walk = list.filter((x) => x.type === 'walk').length;
  const bike = list.filter((x) => x.type === 'bike').length;

  return (
    <div className="gw-rec">
      <div className="gw-rec-head">
        <h1>나의 기록</h1>
        <p>길 상세 화면에서 <b>완주했어요</b>를 누르면 여기에 모여요. 로그인한 계정에 저장돼요.</p>
      </div>

      <div className="gw-rec-stats">
        <div><small>완주한 길</small><b>{list.length}<small>개</small></b></div>
        <div><small>걸은·달린 거리</small><b>{Math.round(km * 10) / 10}<small>km</small></b></div>
        <div><small>둘레길</small><b className="mint">{walk}<small>개</small></b></div>
        <div><small>자전거길</small><b className="deep">{bike}<small>개</small></b></div>
        <div><small>종주 완주</small><b>{jongjuDone}<small>구간</small></b></div>
      </div>

      {list.length ? (
        <div className="gw-rec-list" data-testid="greenways-record-list">
          {list.map((x) => (
            <div key={x.id} className="gw-rec-item">
              <button type="button" className="gw-rec-open" onClick={() => onOpen(x.id)}>
                <span className={`gw-rec-ic ${x.type}`}><Icon name={x.type === 'bike' ? 'bike' : 'walk'} size={20} /></span>
                <span className="gw-rec-txt">
                  <b>{x.name || x.id}</b>
                  <small>{typeName(x.type)} · {x.region || '-'} · {x.km}km · {String(x.date).replaceAll('-', '.')}</small>
                </span>
              </button>
              <button type="button" className="gw-rec-del" onClick={() => onRemove(x)} aria-label={`${x.name} 기록 지우기`}>
                <Icon name="x" size={16} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="gw-empty">아직 완주한 길이 없어요 🌱<br />마음에 드는 길을 골라 걸어 보세요.</div>
      )}
    </div>
  );
}
