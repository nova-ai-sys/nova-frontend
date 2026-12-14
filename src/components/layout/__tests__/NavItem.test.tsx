import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { NavItem } from '../sidebar/NavItem';

function render(collapsed: boolean) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <NavItem to="/brain" icon={<svg />} label="Brain" collapsed={collapsed} />
    </MemoryRouter>,
  );
}

describe('NavItem', () => {
  it('keeps the label rendered when collapsed, faded and invisible, named by aria-label', () => {
    const html = render(true);
    expect(html).toContain('aria-label="Brain"');
    expect(html).toContain('>Brain</span>');
    expect(html).toMatch(/invisible opacity-0/);
  });

  it('shows the label when expanded, with the same padding so the icon does not move', () => {
    const expanded = render(false);
    const collapsed = render(true);
    expect(expanded).not.toContain('aria-label');
    expect(expanded).toMatch(/visible opacity-100/);
    expect(expanded).toContain('px-2.5');
    expect(collapsed).toContain('px-2.5');
  });
});
