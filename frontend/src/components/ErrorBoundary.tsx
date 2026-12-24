import React from 'react';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  compact?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Đã xảy ra sự cố hiển thị ngoài ý muốn.',
    };
  }

  componentDidCatch(error: Error) {
    if (import.meta.env.DEV) {
      console.error('[ErrorBoundary]', error);
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.compact) {
      return (
        <div className="card flex flex-col items-center justify-center gap-3 p-6 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-status-danger/10 text-status-danger">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">
              {this.props.fallbackTitle || 'Không thể hiển thị nội dung này'}
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              Vui lòng thử tải lại khối nội dung hoặc chuyển sang chế độ xem khác.
            </p>
          </div>
          <button type="button" onClick={this.handleRetry} className="btn-secondary text-xs">
            <RotateCw className="h-3.5 w-3.5" />
            Thử lại
          </button>
        </div>
      );
    }

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12 text-ink">
        <div className="card w-full max-w-md p-6 text-center sm:p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-status-danger/10 text-status-danger">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-ink">
            {this.props.fallbackTitle || 'Đã xảy ra sự cố hiển thị'}
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Trang gặp lỗi tạm thời. Dữ liệu làm bài của bạn vẫn được lưu an toàn trên thiết bị.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-accent text-sm"
            >
              <RotateCw className="h-4 w-4" />
              Tải lại trang
            </button>
            <a href="/" className="btn-secondary text-sm">
              <Home className="h-4 w-4" />
              Về trang chủ
            </a>
          </div>
        </div>
      </div>
    );
  }
}
