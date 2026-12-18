import { describe, expect, it } from 'vitest';
import { isValidIce, normalizeIce, passwordProblem, reportFileProblem } from '@/lib/validators';

describe('validators', () => {
  it('valide l’ICE à 15 chiffres, espaces tolérés', () => {
    expect(isValidIce('001584920000064')).toBe(true);
    expect(isValidIce('001 584 920 000 064')).toBe(true);
    expect(normalizeIce('001.584.920.000.064')).toBe('001584920000064');
    expect(isValidIce('')).toBe(true);
    expect(isValidIce('12345')).toBe(false);
    expect(isValidIce('00158492000006A')).toBe(false);
  });

  it('impose un mot de passe de 10 caractères avec lettre et chiffre', () => {
    expect(passwordProblem('court1')).not.toBeNull();
    expect(passwordProblem('sanschiffres')).not.toBeNull();
    expect(passwordProblem('Chantier2026')).toBeNull();
  });

  it('refuse les fichiers interdits ou trop lourds', () => {
    expect(reportFileProblem({ name: 'a.jpg', type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(reportFileProblem({ name: 'a.html', type: 'text/html', size: 10 })).not.toBeNull();
    expect(reportFileProblem({ name: 'a.pdf', type: 'application/pdf', size: 25 * 1024 * 1024 })).not.toBeNull();
  });
});
