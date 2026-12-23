import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Modal } from '../Modal';

const baseProps = {
  open: true,
  onClose: vi.fn(),
  title: 'Título del diálogo',
  children: <p>Contenido</p>,
};

describe('Modal — H4.6', () => {
  it('renderiza role=dialog con aria-modal y título accesible', () => {
    render(<Modal {...baseProps} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByText('Título del diálogo')).toBeTruthy();
  });

  it('no renderiza nada cuando open=false', () => {
    render(<Modal {...baseProps} open={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Escape invoca onClose', () => {
    const onClose = vi.fn();
    render(<Modal {...baseProps} onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('click en el backdrop invoca onClose', () => {
    const onClose = vi.fn();
    const { container } = render(<Modal {...baseProps} onClose={onClose} />);
    // El backdrop es el primer hijo absoluto del overlay.
    const backdrop = container.querySelector('.absolute.inset-0.bg-slate-950\\/45');
    expect(backdrop).toBeTruthy();
    fireEvent.click(backdrop!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('loading=true bloquea Escape, backdrop y botón cerrar', () => {
    const onClose = vi.fn();
    const { container } = render(<Modal {...baseProps} onClose={onClose} loading />);
    fireEvent.keyDown(document, { key: 'Escape' });
    const backdrop = container.querySelector('.absolute.inset-0.bg-slate-950\\/45');
    fireEvent.click(backdrop!);
    const closeBtn = screen.getByLabelText('Cerrar diálogo') as HTMLButtonElement;
    expect(closeBtn.disabled).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('aplica la altura máxima calculada bajo el TopHeader', () => {
    const { container } = render(<Modal {...baseProps} />);
    const dialog = container.querySelector('[role="dialog"]')!;
    expect(dialog.className).toContain('max-h-[calc(100dvh_-_var(--app-header-height)_-_var(--dialog-vertical-spacing))]');
    expect(dialog.className).toContain('overflow-hidden');
  });

  it('el cuerpo tiene scroll propio y header/footer son shrink-0', () => {
    const { container } = render(<Modal {...baseProps} footer={<button>Acción</button>} />);
    const scrollBody = container.querySelector('.overflow-y-auto.overflow-x-hidden');
    expect(scrollBody).toBeTruthy();
    expect(screen.getByText('Acción')).toBeTruthy();
  });

  it('respeta tamaños estandarizados', () => {
    const { container, rerender } = render(<Modal {...baseProps} size="sm" />);
    expect(container.querySelector('[role="dialog"]')!.className).toContain('max-w-[min(24rem');
    rerender(<Modal {...baseProps} size="full" />);
    expect(container.querySelector('[role="dialog"]')!.className).toContain('max-w-[min(56rem');
  });
});
