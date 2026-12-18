import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeDbError } from '@/lib/dbErrors';

describe('describeDbError', () => {
  afterEach(() => vi.restoreAllMocks());

  it('traduit les codes Postgres en messages lisibles', () => {
    expect(describeDbError({ code: '42501' })).toMatch(/refusée/);
    expect(describeDbError({ code: '54000' })).toMatch(/quelques minutes/);
    expect(describeDbError({ code: '23514' })).toMatch(/format/);
  });

  it('signale les problèmes réseau', () => {
    expect(describeDbError(new TypeError('Failed to fetch'))).toMatch(/injoignable/);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(describeDbError({ code: '42501' })).toMatch(/hors ligne/);
  });

  it('utilise le message de repli sinon', () => {
    expect(describeDbError({ code: 'XX000' }, 'Repli')).toBe('Repli');
    expect(describeDbError(null)).toBe('L’opération a échoué.');
  });
});
