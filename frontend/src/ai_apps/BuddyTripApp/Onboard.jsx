import { useState } from 'react';
import { SIZES } from './data';
import { PAW } from './shared';

// =========================================================
// 처음 화면 (처음 한 번) · 프로필 (메뉴 "프로필"로 다시 열기)
// 우리 아이 이름 · 크기를 서버에 저장해요.
// =========================================================

export default function Onboard({ profile, edit, onSave, onCancel }) {
  const [name, setName] = useState(profile && profile.name !== '우리 아이' ? profile.name : '');
  const [size, setSize] = useState(profile?.size || '중형견');
  const [busy, setBusy] = useState(false);

  return (
    <div className="bt-onboard" data-testid="buddytrip-onboard">
      <span className="blob" style={{ width: 260, height: 260, left: -90, top: -70 }} />
      <span className="blob" style={{ width: 160, height: 160, right: -50, top: '38%' }} />
      <div className="logo-box">{PAW}</div>
      <h1>BuddyTrip {PAW}</h1>
      <p>
        반려동물과 함께 떠나는 여행
        <br />
        함께 갈 수 있는 곳을 찾아줄게요!
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          Promise.resolve(onSave(name.trim(), size)).finally(() => setBusy(false));
        }}
      >
        <b>우리 아이 이름은?</b>
        <input data-testid="buddytrip-name" maxLength={10} placeholder="예: 몽이" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="sz">
          {SIZES.map((s) => (
            <button key={s} type="button" className={s === size ? 'on' : ''} onClick={() => setSize(s)}>
              {s}
            </button>
          ))}
        </div>
        <button type="submit" className="go" disabled={busy} data-testid="buddytrip-start">
          {edit ? '저장하기 ✓' : '시작하기 →'}
        </button>
        {edit && (
          <button type="button" className="cancel" onClick={onCancel}>
            취소
          </button>
        )}
      </form>
    </div>
  );
}
