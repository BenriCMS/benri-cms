import { getPluginLabel, useI18n } from '../../i18n';
import { useState, useRef, useEffect } from 'react';
import { Block, BlockNode, Plugin } from '../../api/client';
import { useTheme } from '../../contexts/ThemeContext';
import './EditableBlock.css';

interface EditableBlockProps {
  block: Block | BlockNode;
  plugin?: Plugin;
  html: string;
  styles?: string;
  onEdit: () => void;
  onDelete: () => void;
  isDragging?: boolean;
}

export default function EditableBlock({
  block,
  plugin,
  html,
  styles = '',
  onEdit,
  onDelete,
  isDragging,
}: EditableBlockProps) {
  const { text, language } = useI18n();
  const [isHovered, setIsHovered] = useState(false);
  const blockRef = useRef<HTMLDivElement>(null);
  const shadowHostRef = useRef<HTMLDivElement>(null);
  const shadowRootRef = useRef<ShadowRoot | null>(null);
  const { themeCss } = useTheme();

  // Check if block is empty (no meaningful content)
  const isBlockEmpty = (() => {
    if (
      !html ||
      html.trim() === '' ||
      html.trim() === '<div></div>' ||
      html.trim() === '<div style="padding: 1rem;">Loading...</div>'
    ) {
      return true;
    }

    // Check for empty images (img with empty src)
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const images = doc.querySelectorAll('img');

    // If there are only images with empty src, consider it empty
    if (images.length > 0) {
      const allImagesEmpty = Array.from(images).every((img) => {
        const src = img.getAttribute('src');
        return !src || src.trim() === '';
      });

      // If all images are empty and there's no other meaningful content
      if (allImagesEmpty) {
        const body = doc.body;
        const textContent = body.textContent?.trim() || '';
        const hasOtherElements = Array.from(body.children).some((child) => {
          return child.tagName !== 'IMG' && child.textContent?.trim();
        });

        // If no text content and no other meaningful elements, it's empty
        if (!textContent && !hasOtherElements) {
          return true;
        }
      }
    }

    return false;
  })();

  useEffect(() => {
    const element = blockRef.current;
    if (!element) return;

    const handleMouseEnter = () => setIsHovered(true);
    const handleMouseLeave = () => setIsHovered(false);

    element.addEventListener('mouseenter', handleMouseEnter);
    element.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      element.removeEventListener('mouseenter', handleMouseEnter);
      element.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  // Create shadow DOM for style isolation with theme styles
  useEffect(() => {
    if (!shadowHostRef.current) return;

    if (!shadowRootRef.current) {
      const shadowRoot = shadowHostRef.current.attachShadow({ mode: 'open' });
      shadowRootRef.current = shadowRoot;
    }

    const shadowRoot = shadowRootRef.current;

    // Clear existing content
    shadowRoot.innerHTML = '';

    // Add theme CSS - same styles as rendered pages use
    const themeStyle = document.createElement('style');
    themeStyle.textContent = `
      ${themeCss}
      
      :host {
        display: block;
        width: auto;
        max-width: 100%;
      }
      * {
        box-sizing: border-box;
      }
    `;
    shadowRoot.appendChild(themeStyle);

    // Add any additional styles passed as props
    if (styles) {
      const styleContainer = document.createElement('div');
      styleContainer.innerHTML = styles;
      Array.from(styleContainer.children).forEach((child) => {
        shadowRoot.appendChild(child.cloneNode(true));
      });
    }

    // Add content container
    const container = document.createElement('div');
    container.className = 'block-content';
    container.innerHTML = html;
    shadowRoot.appendChild(container);

    // Handle clicks inside shadow DOM
    container.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      // Don't trigger edit if clicking on links or buttons
      if (
        target.tagName === 'A' ||
        target.tagName === 'BUTTON' ||
        target.closest('a, button')
      ) {
        return;
      }
      // Trigger edit on click in content area
      e.preventDefault();
      e.stopPropagation();
      onEdit();
    });

    // Make shadow DOM content clickable
    container.style.pointerEvents = 'auto';
    container.style.cursor = 'pointer';
  }, [html, styles, themeCss, onEdit]);

  return (
    <div
      ref={blockRef}
      className={`editable-block ${isHovered ? 'editable-block-hovered' : ''} ${isDragging ? 'editable-block-dragging' : ''} ${isBlockEmpty ? 'editable-block-empty' : ''}`}
      data-block-id={block.id}
      data-plugin={block.plugin}
      onClick={(e) => {
        // If block is empty, clicking anywhere on it should open editor
        if (isBlockEmpty && e.target === e.currentTarget) {
          onEdit();
        }
      }}
      style={{ cursor: isBlockEmpty ? 'pointer' : 'default' }}
    >
      {/* Shadow DOM host for style isolation */}
      <div
        ref={shadowHostRef}
        className="editable-block-shadow-host"
        style={{ display: isBlockEmpty ? 'none' : 'block' }}
      />

      {/* Placeholder for empty blocks */}
      {isBlockEmpty && (
        <div
          className="editable-block-placeholder"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
        >
          <div className="editable-block-placeholder-content">
            <span className="editable-block-placeholder-icon">📄</span>
            <span className="editable-block-placeholder-text">
              {getPluginLabel(block.plugin, plugin?.name || block.plugin, language)}  {text("- Click to edit")} </span>
          </div>
        </div>
      )}

      {isHovered && (
        <div className="editable-block-overlay">
          <span className="editable-block-label">
            {getPluginLabel(block.plugin, plugin?.name || block.plugin, language)}
          </span>
          <button
            className="editable-block-action-button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            title={text("Edit")}
          >
            ✏️
          </button>
          <button
            className="editable-block-action-button editable-block-action-button--danger"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title={text("Delete")}
          >
            🗑️
          </button>
        </div>
      )}
    </div>
  );
}
