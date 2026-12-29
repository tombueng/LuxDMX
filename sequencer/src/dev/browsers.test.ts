// R48-3: what the app's CSS step makes of a rule a finger depends on, for the browsers it's for
import { describe, expect, it } from 'vitest';
import { transform } from 'lightningcss';
import { CSS_TARGETS } from './browsers';

const out = (css: string) => new TextDecoder().decode(transform({ filename: 'x.css', code: new TextEncoder().encode(css), targets: CSS_TARGETS }).code);

describe('the CSS targets', () => {
  it('user-select: none also comes out as -webkit-user-select for Safari', () => {
    const css = out('.tile { user-select: none; }');
    expect(css).toContain('-webkit-user-select: none');
    expect(css).toContain('user-select: none');
  });
  it('leaves what Safari only knows prefixed as it is: the touch callout, the line clamp', () => {
    const css = out('.a { -webkit-touch-callout: none; } .b { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }');
    expect(css).toContain('-webkit-touch-callout: none');
    expect(css).toContain('-webkit-line-clamp: 2');
  });
  it('keeps color-mix with a variable as written (Safari 16.2 has it)', () => {
    expect(out('.a { color: color-mix(in srgb, var(--c) 70%, transparent); }')).toContain('color-mix(in srgb, var(--c) 70%, transparent)');
  });
});
