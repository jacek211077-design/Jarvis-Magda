import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Nieznany błąd uruchamiania interfejsu.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('MAGDA startup error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0b0f14] text-[#f1f5f9] flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-xl border border-[#212b38] bg-[#111720] p-6 space-y-4">
            <h1 className="text-lg font-semibold text-sky-400">
              MAGDA napotkała błąd podczas uruchamiania
            </h1>
            <p className="text-xs text-[#cbd5e1] leading-relaxed">
              Zamiast pustego ekranu wyświetlamy komunikat błędu. Spróbuj odświeżyć okno lub wyczyścić pamięć podręczną aplikacji.
            </p>
            <pre className="rounded-lg bg-[#070b10] border border-[#212b38] p-3 text-xs text-red-300 overflow-x-auto whitespace-pre-wrap">
              {this.state.message}
            </pre>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer"
              >
                Odśwież aplikację
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.localStorage.clear();
                  } catch {
                    // Ignore storage error
                  }
                  window.location.reload();
                }}
                className="px-4 py-2 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] hover:bg-[#172130] cursor-pointer"
              >
                Resetuj ustawienia lokalne
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
