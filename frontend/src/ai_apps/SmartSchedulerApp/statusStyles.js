export const STATUS_ORDER = [
  '시작전',
  '진행중',
  '시작예정',
  '지연중',
  '미완료종료',
  '완료',
];

export const STATUS_STYLES = {
  시작전: {
    label: '시작전',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    cardClass: 'bg-slate-50/90 border-slate-300 border-l-4 border-l-slate-500',
    activeBtnClass: 'bg-slate-700 text-white border-slate-700',
    dotClass: 'bg-slate-500',
    textClass: 'text-slate-800',
  },
  진행중: {
    label: '진행중',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
    cardClass: 'bg-blue-50/80 border-blue-200 border-l-4 border-l-blue-600',
    activeBtnClass: 'bg-blue-600 text-white border-blue-600',
    dotClass: 'bg-blue-600',
    textClass: 'text-blue-900',
  },
  시작예정: {
    label: '시작예정',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    cardClass: 'bg-amber-50/85 border-amber-200 border-l-4 border-l-amber-500',
    activeBtnClass: 'bg-amber-500 text-white border-amber-500',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-900',
  },
  지연중: {
    label: '지연중',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    cardClass: 'bg-rose-50/85 border-rose-200 border-l-4 border-l-rose-600',
    activeBtnClass: 'bg-rose-600 text-white border-rose-600',
    dotClass: 'bg-rose-600',
    textClass: 'text-rose-900',
  },
  미완료종료: {
    label: '미완료 종료',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-300',
    cardClass: 'bg-purple-50/85 border-purple-200 border-l-4 border-l-purple-600',
    activeBtnClass: 'bg-purple-600 text-white border-purple-600',
    dotClass: 'bg-purple-600',
    textClass: 'text-purple-900',
  },
  완료: {
    label: '완료',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    cardClass: 'bg-emerald-50/85 border-emerald-200 border-l-4 border-l-emerald-600',
    activeBtnClass: 'bg-emerald-600 text-white border-emerald-600',
    dotClass: 'bg-emerald-600',
    textClass: 'text-emerald-900',
  },
};

export function getStatusStyle(status) {
  return STATUS_STYLES[status] || STATUS_STYLES['시작전'];
}
