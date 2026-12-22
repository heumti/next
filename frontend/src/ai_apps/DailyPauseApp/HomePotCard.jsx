import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import apiClient from '../../api/client';
import { PotArt } from './GardenArt';

const T = 'daily-pause-home';

// 카드에 적을 두 줄. 심기 전 / 키우는 중 / 만개를 나눈다.
function describe(garden) {
  const { pot } = garden;
  if (!pot) return { title: '아직 심은 씨앗이 없어요', detail: '씨앗을 심고 나만의 화분을 키워 보세요.' };
  // 무작위 씨앗은 피기 전까지 서버가 꽃 이름을 보내지 않는다 → 여기서도 이름을 알려 주지 않는다.
  const name = pot.flower_name || '무작위 씨앗';
  if (pot.drops >= pot.bloom_at) return { title: `${name} · ${pot.stage_name}`, detail: '활짝 피었어요! 도감에 담아 주세요.' };
  const water = garden.test_mode
    ? '물을 마음껏 줄 수 있어요'
    : garden.water_left > 0
      ? `줄 수 있는 물 ${garden.water_left}번`
      : '지금은 줄 물이 없어요';
  return { title: `${name} · ${pot.stage_name}`, detail: `💧 ${water}` };
}

// 포털 메인에 보이는 내 화분 카드 (§18). 보기만 하고, 물 주기·꾸미기는 「쉼 화분」 탭에서 한다.
export default function HomePotCard({ service, onOpen }) {
  const [garden, setGarden] = useState(null);

  useEffect(() => {
    let active = true;
    apiClient
      .post(`/api/ai-apps/${service.slug}/run`, { mode: 'garden' })
      .then((res) => {
        if (active) setGarden(res.data?.result?.garden ?? null);
      })
      .catch(() => {
        // 메인의 곁들이 카드라서, 못 불러오면 오류를 띄우지 않고 카드를 숨긴 채 둔다.
      });
    return () => {
      active = false;
    };
  }, [service.slug]);

  if (!garden) return null;
  const { pot } = garden;
  const { title, detail } = describe(garden);
  return (
    <button
      type="button"
      data-testid={`${T}-card`}
      onClick={() => onOpen({ tab: 'garden' })}
      className="group flex w-full items-center gap-4 break-keep rounded-2xl border border-violet-100 bg-white p-4 text-left shadow-sm transition hover:border-violet-300 hover:bg-violet-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 sm:gap-6 sm:px-6"
    >
      <span data-testid={`${T}-pot`} className="shrink-0">
        <PotArt
          stage={pot?.stage ?? 0}
          flower={pot?.flower ?? null}
          size={96}
          potStyle={garden.pot_style}
          decor={(garden.decor_pieces ?? []).filter((p) => p.placed)}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-violet-700">내 쉼 화분</span>
        <span data-testid={`${T}-title`} className="mt-1 block text-base font-bold text-slate-900">{title}</span>
        <span data-testid={`${T}-detail`} className="mt-1 block text-sm text-slate-600">{detail}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-violet-700">
        <span className="hidden sm:inline">{pot ? '화분 보러 가기' : '씨앗 심으러 가기'}</span>
        <ChevronRight className="h-5 w-5 transition group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </button>
  );
}
