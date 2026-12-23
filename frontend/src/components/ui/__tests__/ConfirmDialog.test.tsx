import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConfirmDialog } from '../ConfirmDialog';

const baseProps = {
  open: true,
  onClose: vi.fn(),
  onConfirm: vi.fn(),
  title: '¿Eliminar este registro?',
  message: 'Esta acción no se puede deshacer.',
};

describe('ConfirmDialog — H4.6', () => {
  it('renderiza como diálogo accesible con título y mensaje', () => {
    render(<ConfirmDialog {...baseProps} />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('¿Eliminar este registro?')).toBeTruthy();
    expect(screen.getByText('Esta acción no se puede deshacer.')).toBeTruthy();
  });

  it('variante danger usa texto y color destructivo por defecto', () => {
    render(<ConfirmDialog {...baseProps} />);
    const confirm = screen.getByText('Eliminar definitivamente');
    expect(confirm.className).toContain('bg-red-600');
  });

  it('variante success usa identidad visual distinta (verde)', () => {
    render(<ConfirmDialog {...baseProps} variant="success" confirmText="Aceptar" />);
    const confirm = screen.getByText('Aceptar');
    expect(confirm.className).toContain('bg-emerald-500');
  });

  it('variante info usa botón de acento', () => {
    render(<ConfirmDialog {...baseProps} variant="info" />);
    expect(screen.getByText('Confirmar').className).toContain('bg-accent-500');
  });

  it('confirmar y cancelar invocan los callbacks correctos', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog {...baseProps} onConfirm={onConfirm} onClose={onClose} />);
    fireEvent.click(screen.getByText('Eliminar definitivamente'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Cancelar'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('isLoading muestra "Procesando..." y bloquea Escape/backdrop/cierre', () => {
    const onClose = vi.fn();
    const { container } = render(<ConfirmDialog {...baseProps} onClose={onClose} isLoading />);
    expect(screen.getByText(/Procesando/)).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    const backdrop = container.querySelector('.absolute.inset-0.bg-black\\/60');
    if (backdrop) fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();
    // El botón cancelar queda deshabilitado.
    expect((screen.getByText('Cancelar') as HTMLButtonElement).disabled).toBe(true);
  });

  it('Escape cierra cuando no está cargando', () => {
    const onClose = vi.fn();
    render(<ConfirmDialog {...baseProps} onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('no renderiza cuando open=false', () => {
    render(<ConfirmDialog {...baseProps} open={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
