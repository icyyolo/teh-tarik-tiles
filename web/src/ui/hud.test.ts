import { describe, it, expect } from 'vitest';
import { resolveBannerContent } from './hud.js';

describe('CNY banner mapping', () => {
  it('maps CHOW, PUNG, KONG, and WIN/HUAT strings to CNY characters and English labels', () => {
    expect(resolveBannerContent('CHOW!')).toEqual({
      main: '上!',
      sub: 'CHOW',
      variant: 'chow',
    });
    expect(resolveBannerContent('pung')).toEqual({
      main: '碰!',
      sub: 'PUNG',
      variant: 'pung',
    });
    expect(resolveBannerContent('KONG!')).toEqual({
      main: '杠!',
      sub: 'KONG',
      variant: 'kong',
    });
    expect(resolveBannerContent('HUAT AH!')).toEqual({
      main: '胡! HUAT AH!',
      sub: 'WIN',
      variant: 'win',
    });
    expect(resolveBannerContent('WIN')).toEqual({
      main: '胡! HUAT AH!',
      sub: 'WIN',
      variant: 'win',
    });
  });

  it('falls back cleanly for custom strings', () => {
    expect(resolveBannerContent('BONUS')).toEqual({
      main: 'BONUS',
      sub: '',
      variant: 'default',
    });
  });
});
