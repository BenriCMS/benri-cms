// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SortablePageRow from './SortablePageRow';

const boundary = vi.hoisted(() => ({
  sortable: vi.fn(),
  setNodeRef: vi.fn(),
  setActivatorNodeRef: vi.fn(),
  pointerDown: vi.fn(),
  keyDown: vi.fn(),
  dragging: false,
  transform: null as { x: number; y: number; scaleX: number; scaleY: number } | null,
}));
vi.mock('@dnd-kit/sortable', () => ({ useSortable: (options: unknown) => {
  boundary.sortable(options);
  return { attributes: { 'aria-describedby': 'sortable-instructions' }, listeners: { onPointerDown: boundary.pointerDown, onKeyDown: boundary.keyDown }, setNodeRef: boundary.setNodeRef, setActivatorNodeRef: boundary.setActivatorNodeRef, transform: boundary.transform, transition: 'transform 150ms ease', isDragging: boundary.dragging };
} }));
vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: 'en' } }) }));
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  boundary.dragging = false; boundary.transform = null;
  vi.clearAllMocks();
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

it('attaches drag listeners and the activator ref only to the named drag handle', async () => {
  await act(async () => root.render(<SortablePageRow id="about" name="About us" disabled={false}>{(handle) => <>{handle}<a href="/pages/about">Edit page</a></>}</SortablePageRow>));
  const row = container.querySelector<HTMLElement>('.page-list-item')!;
  const handle = container.querySelector<HTMLButtonElement>('.page-drag-handle')!;
  expect(boundary.sortable).toHaveBeenCalledWith({ id: 'about', disabled: false });
  expect(boundary.setNodeRef).toHaveBeenCalledWith(row); expect(boundary.setActivatorNodeRef).toHaveBeenCalledWith(handle);
  expect(handle.getAttribute('aria-label')).toBe('Drag to reorder About us'); expect(handle.getAttribute('aria-describedby')).toBe('sortable-instructions');
  await act(async () => handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await act(async () => handle.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })));
  expect(boundary.pointerDown).toHaveBeenCalledOnce(); expect(boundary.keyDown).toHaveBeenCalledOnce();
  await act(async () => container.querySelector('a')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  expect(boundary.pointerDown).toHaveBeenCalledOnce(); expect(row.className).not.toContain('--dragging');
});

it('reflects sorting position and drag state while preserving child actions', async () => {
  boundary.dragging = true; boundary.transform = { x: 12, y: 34, scaleX: 1, scaleY: 1 };
  await act(async () => root.render(<SortablePageRow id="home" name="Home" disabled={false}>{(handle) => <>{handle}<button>Edit Home</button></>}</SortablePageRow>));
  const row = container.querySelector<HTMLElement>('.page-list-item')!;
  expect(row.classList.contains('page-list-item--dragging')).toBe(true); expect(row.style.transform).toContain('translate3d(12px, 34px, 0)'); expect(row.style.transition).toBe('transform 150ms ease'); expect(container.textContent).toContain('Edit Home');
});

it('disables the handle and passes the disabled state to the sorting boundary', async () => {
  await act(async () => root.render(<SortablePageRow id="only" name="Only page" disabled>{(handle) => handle}</SortablePageRow>));
  expect(boundary.sortable).toHaveBeenCalledWith({ id: 'only', disabled: true }); expect(container.querySelector<HTMLButtonElement>('button')?.disabled).toBe(true);
});
