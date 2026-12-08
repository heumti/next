import {
  BarChart,
  BookOpen,
  Bot,
  Calendar,
  Code,
  FileText,
  GitBranch,
  Image,
  Languages,
  Layers,
  Mic,
  Sparkles,
} from 'lucide-react';

export const ICON_MAP = {
  Layers,
  BookOpen,
  Bot,
  Calendar,
  FileText,
  Code,
  Sparkles,
  Languages,
  Image,
  BarChart,
  Mic,
  GitBranch,
};

const COLOR_MAP = {
  blue: 'bg-blue-100 text-blue-600',
  indigo: 'bg-indigo-100 text-indigo-600',
  violet: 'bg-violet-100 text-violet-600',
  cyan: 'bg-cyan-100 text-cyan-600',
  emerald: 'bg-emerald-100 text-emerald-600',
  amber: 'bg-amber-100 text-amber-600',
  rose: 'bg-rose-100 text-rose-600',
  teal: 'bg-teal-100 text-teal-600',
};

export function ServiceBadgeIcon({ iconKey, badgeColor, size = 'md' }) {
  const IconComp = ICON_MAP[iconKey] || Sparkles;
  const colorCls = COLOR_MAP[badgeColor] || 'bg-slate-100 text-slate-700';
  const sizeCls = size === 'sm' ? 'w-10 h-10 rounded-xl' : 'w-12 h-12 rounded-2xl';
  const iconCls = size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';

  return (
    <span className={`${sizeCls} ${colorCls} inline-flex items-center justify-center shrink-0`}>
      <IconComp className={iconCls} aria-hidden="true" />
    </span>
  );
}

export default function ServiceIconCard({ service, onClick, testId }) {
  return (
    <button
      type="button"
      onClick={() => onClick(service)}
      data-testid={testId || `service-icon-${service.slug}`}
      className="group flex flex-col items-center justify-center text-center gap-3 p-5 rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-indigo-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-all"
    >
      <div className="transition-transform group-hover:scale-105">
        <ServiceBadgeIcon
          iconKey={service.icon_key}
          badgeColor={service.badge_color}
        />
      </div>
      <div>
        <div className="font-semibold text-slate-900 text-sm">{service.name}</div>
        <div className="text-xs text-slate-500 mt-1 line-clamp-2">
          {service.description}
        </div>
      </div>
    </button>
  );
}
