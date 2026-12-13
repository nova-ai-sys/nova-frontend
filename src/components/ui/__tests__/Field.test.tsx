import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Input, Textarea } from '../Field';

describe('form controls and password managers', () => {
  it('marks ordinary fields as not for a password manager', () => {
    for (const html of [
      renderToStaticMarkup(<Input aria-label="Name" />),
      renderToStaticMarkup(<Textarea aria-label="What" />),
    ]) {
      expect(html).toContain('data-1p-ignore="true"');
      expect(html).toContain('data-lpignore="true"');
      expect(html).toContain('data-bwignore="true"');
      expect(html).toMatch(/autocomplete="off"/i);
    }
  });

  it('leaves a password field to the password manager', () => {
    const html = renderToStaticMarkup(<Input type="password" aria-label="Secret" />);
    expect(html).not.toContain('data-1p-ignore');
    expect(html).not.toMatch(/autocomplete/i);
  });

  it('lets a caller override the default', () => {
    const html = renderToStaticMarkup(<Input autoComplete="email" aria-label="Email" />);
    expect(html).toMatch(/autocomplete="email"/i);
  });
});
