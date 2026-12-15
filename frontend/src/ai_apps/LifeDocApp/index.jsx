import { Provider } from 'react-redux';
import { store } from './store';
import App from './App';

export default function LifeDocApp() {
  return (
    <div
      data-testid="life-doc-app"
      className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 shadow-sm"
    >
      <Provider store={store}>
        <App />
      </Provider>
    </div>
  );
}
