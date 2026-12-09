import { useI18n } from '../../../i18n';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  resetKey: unknown;
  onDelete?: () => void;
}

interface State {
  error: Error | null;
}

export default class PluginSettingsErrorBoundary extends Component<
  Props,
  State
> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Plugin settings failed to render:', error, info);
  }

  override componentDidUpdate(previous: Props) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  override render() {
    if (!this.state.error) return this.props.children;

    return <PluginSettingsFailure onRetry={() => this.setState({ error: null })} onDelete={this.props.onDelete} />;
  }
}


function PluginSettingsFailure({ onRetry, onDelete }: { onRetry: () => void; onDelete?: () => void }) {
  const { text } = useI18n();
  return (
      <div className="page-editor-sidebar-inline-info" role="alert">
        <div className="inline-info-header">
          <span className="inline-info-icon" aria-hidden="true">⚠️</span>
          <span className="inline-info-title">{text("Settings unavailable")}</span>
        </div>
        <p className="inline-info-text">
          {text("One of this block’s settings is invalid. The rest of the Page Editor is still available.")}
        </p>
        <button
          type="button"
          className="ui-button ui-button--secondary ui-button--sm"
          onClick={onRetry}
        >
          {text("Try again")}
        </button>
        {onDelete && (
          <button
            type="button"
            className="ui-button ui-button--danger ui-button--sm"
            onClick={onDelete}
          >
            {text("Delete block")}
          </button>
        )}
      </div>
    );
}
