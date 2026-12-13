// 영어 이름 + 성별 입력 (회원가입 · 내 정보 · 관리자 사용자 편집 공용).
// 영어/프랑스어/일본어/스페인어 공부에서 영어 이름으로 불리고, 성별에 맞는 내 목소리와
// 반대 성별의 데이트 파트너가 정해집니다.

export const NAME_EN_PATTERN = "[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ .'\\-]*";

const GENDER_OPTIONS = [
  { value: 'male', label: '남성' },
  { value: 'female', label: '여성' },
];

export default function EnglishProfileFields({
  idPrefix,
  nameEn,
  onNameEnChange,
  gender,
  onGenderChange,
  required = false,
  compact = false,
}) {
  const inputClass = compact
    ? 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'
    : 'w-full min-h-[44px] rounded-lg border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500';
  const star = required ? (
    <>
      {' '}
      <span aria-hidden="true" className="text-red-500">
        *
      </span>
    </>
  ) : null;

  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-name-en`} className="block text-sm font-medium text-slate-700 mb-1">
          영어 이름{star}
        </label>
        <span id={`${idPrefix}-name-en-hint`} className="block text-xs text-slate-500 mb-1">
          영어·프랑스어·일본어·스페인어 공부에서 이 이름으로 불립니다.
        </span>
        <input
          id={`${idPrefix}-name-en`}
          name="name_en"
          type="text"
          required={required}
          maxLength={100}
          pattern={NAME_EN_PATTERN}
          title="영문자, 공백, 하이픈(-), 아포스트로피(')만 사용할 수 있습니다."
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          lang="en"
          aria-describedby={`${idPrefix}-name-en-hint`}
          data-testid={`${idPrefix}-name-en`}
          value={nameEn}
          onChange={(e) => onNameEnChange(e.target.value)}
          className={inputClass}
          placeholder="Gildong Hong"
        />
      </div>

      <fieldset>
        <legend className="block text-sm font-medium text-slate-700 mb-1">
          성별{star}
        </legend>
        <span className="block text-xs text-slate-500 mb-1.5">
          언어 공부에서 내 목소리는 이 성별로, 데이트 상대는 반대 성별로 정해집니다.
        </span>
        <div className="flex gap-2">
          {GENDER_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className={`flex-1 inline-flex items-center justify-center gap-2 rounded-lg border px-3 ${
                compact ? 'py-1.5 text-sm' : 'min-h-[44px] py-2'
              } cursor-pointer transition-colors ${
                gender === opt.value
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-800 font-semibold'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name={`${idPrefix}-gender`}
                value={opt.value}
                required={required}
                checked={gender === opt.value}
                onChange={() => onGenderChange(opt.value)}
                data-testid={`${idPrefix}-gender-${opt.value}`}
                className="accent-indigo-600"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
