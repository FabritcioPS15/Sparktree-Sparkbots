import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { InternalNoteComposer } from '../InternalNoteComposer';
import type { MentionableMember } from '../../../../services/domains/internalNotes';

const members: MentionableMember[] = [
  { id: 'u1', name: 'Ana Pérez', email: 'ana@x.com', role: 'agent' },
  { id: 'u2', name: 'Luis Gómez', email: 'luis@x.com', role: 'admin' },
  { id: 'u3', name: 'Maria Torres', email: 'maria@x.com', role: 'staff' },
];

const setCaretToEnd = (el: HTMLTextAreaElement) => {
  el.selectionStart = el.value.length;
  el.selectionEnd = el.value.length;
};

const typeAndTriggerMention = (text: string) => {
  const textarea = screen.getByPlaceholderText(/Escribe una nota interna/i) as HTMLTextAreaElement;
  fireEvent.change(textarea, { target: { value: text } });
  setCaretToEnd(textarea);
  fireEvent.keyUp(textarea, { key: 'ArrowRight' });
  return textarea;
};

describe('InternalNoteComposer — menciones @', () => {
  it('muestra el selector al escribir @ y filtra por nombre', () => {
    render(<InternalNoteComposer members={members} onSubmit={vi.fn()} />);
    typeAndTriggerMention('Hola @an');
    expect(screen.getByRole('listbox')).toBeTruthy();
    expect(screen.getByText('Ana Pérez')).toBeTruthy();
    expect(screen.queryByText('Luis Gómez')).toBeNull();
  });

  it('navega con teclado y selecciona con Enter', () => {
    const onSubmit = vi.fn();
    render(<InternalNoteComposer members={members} onSubmit={onSubmit} />);
    const textarea = typeAndTriggerMention('@');
    // 3 miembros → ArrowDown dos veces llega a Maria, Enter la selecciona
    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(screen.getByText('@Maria Torres')).toBeTruthy();
    expect((textarea as HTMLTextAreaElement).value).toContain('@Maria Torres');
  });

  it('envía mentionedUserIds en el payload', async () => {
    const onSubmit = vi.fn();
    render(<InternalNoteComposer members={members} onSubmit={onSubmit} />);
    const textarea = typeAndTriggerMention('Revisa esto @Lu');
    fireEvent.keyDown(textarea, { key: 'Enter' }); // selecciona a Luis (único match)
    fireEvent.click(screen.getByRole('button', { name: /Publicar nota/i }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        note: expect.stringContaining('@Luis Gómez'),
        mentionedUserIds: ['u2'],
      })
    );
  });

  it('Escape cierra el selector sin seleccionar', () => {
    render(<InternalNoteComposer members={members} onSubmit={vi.fn()} />);
    const textarea = typeAndTriggerMention('@');
    expect(screen.getByRole('listbox')).toBeTruthy();
    fireEvent.keyDown(textarea, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

describe('InternalNoteComposer — visibilidad', () => {
  it('modo "Personas" envía viewerIds', async () => {
    const onSubmit = vi.fn();
    render(<InternalNoteComposer members={members} onSubmit={onSubmit} showVisibility />);
    fireEvent.click(screen.getByRole('button', { name: /Personas/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Ana Pérez' }));
    fireEvent.change(screen.getByPlaceholderText(/Escribe una nota interna/i), { target: { value: 'Nota privada' } });
    fireEvent.click(screen.getByRole('button', { name: /Publicar nota/i }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ isVisibleToAll: false, viewerIds: ['u1'] })
    );
  });

  it('modo "Todos" envía isVisibleToAll=true', async () => {
    const onSubmit = vi.fn();
    render(<InternalNoteComposer members={members} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByPlaceholderText(/Escribe una nota interna/i), { target: { value: 'Nota abierta' } });
    fireEvent.click(screen.getByRole('button', { name: /Publicar nota/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ isVisibleToAll: true }));
  });
});
