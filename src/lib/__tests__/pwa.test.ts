import { afterEach, describe, expect, it, vi } from 'vitest';
import { importWithReload } from '@/lib/pwa';

describe('importWithReload', () => {
  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('recharge une seule fois si un écran a disparu après un déploiement', async () => {
    const reload = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload } as Location);
    const failing = importWithReload(() => Promise.reject(new Error('chunk introuvable')));

    void failing(); // 1er échec : rechargement
    await Promise.resolve();
    await Promise.resolve();
    expect(reload).toHaveBeenCalledTimes(1);

    // 2e échec juste après le rechargement : l'erreur remonte (écran d'erreur), pas de boucle
    await expect(failing()).rejects.toThrow('chunk introuvable');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('réarme le mécanisme après un chargement réussi', async () => {
    sessionStorage.setItem('quantro_chunk_reload', '1');
    await expect(importWithReload(() => Promise.resolve('ok'))()).resolves.toBe('ok');
    expect(sessionStorage.getItem('quantro_chunk_reload')).toBeNull();
  });
});
