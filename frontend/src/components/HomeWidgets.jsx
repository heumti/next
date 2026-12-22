import { Component, Suspense } from 'react';
import { resolveHomeWidget } from '../ai_apps/registry';

// 메인 화면 카드가 고장 나도 메인 전체가 멈추지 않게 카드 하나씩 감싼다.
// ServiceErrorBoundary는 큰 오류 안내를 띄우지만, 메인 카드는 곁들이라서 조용히 숨긴다.
class SilentBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// 서비스가 registry.js의 HOME_WIDGETS에 등록한 카드를 메인 화면에 그린다.
// services: 지금 이용할 수 있는 서비스 목록. 관리자가 끈 서비스는 목록에 없으므로 카드도 나오지 않는다.
// onOpen(service, query): 서비스 아이콘과 같은 길로 이동한다 (클릭 수·이용 시간이 똑같이 기록된다).
export default function HomeWidgets({ services = [], onOpen }) {
  const cards = services.map((service) => {
    const Widget = resolveHomeWidget(service.slug);
    if (!Widget) return null;
    return (
      <SilentBoundary key={service.slug}>
        {/* 카드 파일은 따로 내려받으므로, 받는 동안 비워 두고 메인은 먼저 보여 준다. */}
        <Suspense fallback={null}>
          <Widget service={service} onOpen={(query) => onOpen(service, query)} />
        </Suspense>
      </SilentBoundary>
    );
  });
  // empty:hidden: 보여 줄 카드가 없거나 모두 숨었으면 빈 여백도 남기지 않는다.
  return <div className="mb-8 space-y-4 empty:hidden">{cards}</div>;
}
