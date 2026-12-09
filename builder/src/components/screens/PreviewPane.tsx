import { useI18n } from '../../i18n';
import { useEffect, useState } from 'react';
import { pagesApi } from '../../api/client';
import './PreviewPane.css';

interface PreviewPaneProps {
  pageId: string;
}

export default function PreviewPane({ pageId }: PreviewPaneProps) {
  const { text } = useI18n();
  const [html, setHtml] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadPreview();
  }, [pageId, text]);

  const loadPreview = async () => {
    if (!pageId || pageId === 'new') {
      setHtml(
        `<div style="padding: 2rem; text-align: center; color: #666;">${text('Save page to see preview')}</div>`
      );
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const previewHtml = await pagesApi.preview(pageId);
      setHtml(previewHtml);
    } catch (error) {
      console.error('Failed to load preview:', error);
      setHtml(
        `<div style="padding: 2rem; color: red;">${text('Could not load preview')}</div>`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="preview-pane">
      <div className="preview-pane-header">
        <h3>{text('Preview')}</h3>
        <button
          onClick={loadPreview}
          className="ui-button ui-button--secondary ui-button--sm"
        >
          {text('Refresh')}
        </button>
      </div>
      <div className="preview-pane-content">
        {loading ? (
          <div className="preview-pane-loading">{text('Loading...')}</div>
        ) : (
          <iframe
            srcDoc={html}
            title={text('Preview')}
            className="preview-iframe"
            sandbox="allow-same-origin"
          />
        )}
      </div>
    </div>
  );
}
