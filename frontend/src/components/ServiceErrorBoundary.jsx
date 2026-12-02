import { Component } from 'react';
import { AlertTriangle, ArrowLeft } from 'lucide-react';

export default class ServiceErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || '알 수 없는 오류가 발생했습니다.',
    };
  }

  componentDidUpdate(prevProps) {
    if (prevProps.slug !== this.props.slug && this.state.hasError) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          data-testid="service-error-fallback"
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center max-w-xl mx-auto my-8"
        >
          <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 mb-2">
            현재 AI 서비스({this.props.slug})에서 일시적인 오류가 발생했습니다
          </h2>
          <p className="text-sm text-slate-600 mb-6">
            이 오류는 해당 서비스 내부에만 격리되었으며 다른 AI 서비스 및 포털 기능에는 영향을 주지 않습니다.
          </p>
          <button
            type="button"
            onClick={this.props.onReturnDashboard}
            data-testid="fallback-back-to-dashboard-btn"
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 text-white px-4 py-2.5 text-sm font-medium hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>대시보드로 돌아가기</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
