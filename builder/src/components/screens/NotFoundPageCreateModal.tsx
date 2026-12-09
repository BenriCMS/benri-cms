import { useI18n } from '../../i18n';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  notFoundPageApi,
  pagesApi,
  type Page,
  type PageLayout,
} from '../../api/client';
import { Button, ModalDialog } from '../ui';
import './NotFoundPageCreateModal.css';

export function createNotFoundLayout(id: string): PageLayout {
  return {
    title: 'Page not found',
    seo: { index: false, include_in_sitemap: false },
    root: {
      type: 'container',
      id: `${id}-root`,
      flex: {
        display: 'flex',
        flexDirection: 'column',
        flexWrap: 'nowrap',
        justifyContent: 'center',
        alignItems: 'stretch',
        gap: '24px',
        padding: '80px 24px',
        minHeight: '50vh',
      },
      children: [
        {
          type: 'block',
          id: `${id}-message`,
          plugin: 'text-block',
          data: {
            content:
              '<h1>Page not found</h1><p>We could not find the page you were looking for. It may have moved, or the address may be incorrect.</p>',
            align: 'center',
            spacing_top: 'none',
            spacing_bottom: 'none',
          },
        },
        {
          type: 'block',
          id: `${id}-home`,
          plugin: 'button',
          data: {
            text: 'Back to home',
            url: '/',
            alignment: 'center',
            variant: 'solid',
            size: 'md',
          },
        },
      ],
    },
  };
}

interface NotFoundPageCreateModalProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onCreated?: (page: Page) => void;
}

export default function NotFoundPageCreateModal({
  isOpen,
  onOpenChange,
  onCreated,
}: NotFoundPageCreateModalProps) {
  const { text } = useI18n();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdPage, setCreatedPage] = useState<Page | null>(null);

  const createPage = async () => {
    setCreating(true);
    setError(null);
    let page = createdPage;
    try {
      if (!page) {
        const currentPages = await pagesApi.list();
        const paths = new Set(currentPages.map((item) => item.path));
        let path = '/404';
        let suffix = 2;
        while (paths.has(path)) path = `/404-${suffix++}`;
        const id = `page-${crypto.randomUUID()}`;
        page = await pagesApi.create({
          id,
          path,
          layout: createNotFoundLayout(id),
        });
        setCreatedPage(page);
      }
      await notFoundPageApi.update(page.id);
      setCreatedPage(null);
      onOpenChange(false);
      if (onCreated) onCreated(page);
      else navigate(`/pages/${page.id}`);
    } catch {
      setError(
        page
          ? 'Your page was created, but could not be set as the page not found design. Retry to finish using the same page.'
          : 'Could not create the page. Please try again.'
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!creating) onOpenChange(open);
      }}
      title={text('Create not found')}
      footer={
        <>
          <Button
            variant="secondary"
            isDisabled={creating}
            onPress={() => onOpenChange(false)}
          >
            {text('Cancel')}
          </Button>
          <Button variant="primary" isDisabled={creating} onPress={createPage}>
            {creating
              ? text('Creating...')
              : createdPage
                ? text('Retry')
                : text('Create not found')}
          </Button>
        </>
      }
    >
      <div className="not-found-create">
        <p>
          {text(
            "Create a page visitors will see when an address is incorrect or missing. It uses your website's theme, navigation and footer."
          )}
        </p>
        <ol className="not-found-create__steps">
          <li>
            <strong>{text('Design your page.')}</strong>{' '}
            {text(
              'Start with a message and a Back to home button. Double-click text to edit it, then add and arrange blocks.'
            )}
          </li>
          <li>
            <strong>{text('Save Page.')}</strong>{' '}
            {text(
              'Your saved design automatically appears at missing addresses.'
            )}
          </li>
          <li>
            <strong>{text('Test it.')}</strong>{' '}
            {text('Return to Pages and use Test on the Page not found row.')}
          </li>
        </ol>
        {error && (
          <p className="not-found-create__error" role="alert">
            {text(error)}
          </p>
        )}
      </div>
    </ModalDialog>
  );
}
