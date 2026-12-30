import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PreviewDropdown from './PreviewDropdown';

describe('preview dropdown', () => {
  it('selects an option, closes the menu and restores focus', () => {
    const onSelect = vi.fn();
    render(
      <PreviewDropdown
        label="Theme"
        value="dark"
        options={[
          { value: 'dark', label: 'Dark' },
          { value: 'light', label: 'Light' },
        ]}
        onSelect={onSelect}
      />,
    );
    const trigger = screen.getByText('Theme').closest('summary');
    const details = trigger?.closest('details');
    expect(trigger).not.toBeNull();
    expect(details).not.toBeNull();
    if (!trigger || !details) throw new Error('Missing dropdown');
    details.open = true;
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(onSelect).toHaveBeenCalledWith('light');
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on Escape and when focus leaves with Tab', async () => {
    render(
      <div>
        <PreviewDropdown label="Screen" value="unknown" options={[]} onSelect={vi.fn()} />
        <button type="button">Outside</button>
      </div>,
    );
    const trigger = screen.getByText('Screen').closest('summary');
    const details = trigger?.closest('details');
    expect(screen.getByText('unknown')).toBeTruthy();
    if (!trigger || !details) throw new Error('Missing dropdown');
    details.open = true;
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(trigger);
    details.open = true;
    screen.getByRole('button', { name: 'Outside' }).focus();
    fireEvent.keyDown(trigger, { key: 'Tab' });
    await waitFor(() => expect(details.open).toBe(false));
  });
});
