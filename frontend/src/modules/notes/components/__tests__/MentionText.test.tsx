import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MentionText } from '../MentionText';

describe('MentionText', () => {
  it('resalta las menciones que coinciden con el nombre', () => {
    render(
      <MentionText
        text="Hola @Ana Pérez, revisa esto"
        mentions={[{ user_id: 'u1', name: 'Ana Pérez' }]}
      />
    );
    const mention = screen.getByText('@Ana Pérez');
    expect(mention.className).toContain('text-accent-600');
  });

  it('no resalta texto plano sin menciones', () => {
    const { container } = render(<MentionText text="Solo texto @cualquiera" mentions={[]} />);
    expect(container.querySelector('.text-accent-600')).toBeNull();
    expect(screen.getByText(/Solo texto/)).toBeTruthy();
  });
});
