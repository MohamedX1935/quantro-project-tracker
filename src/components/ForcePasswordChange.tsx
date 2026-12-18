import { usePageTitle } from "@/hooks/usePageTitle";
import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { QuantroMark } from '@/components/QuantroMark';
import { passwordProblem, PASSWORD_MIN_LENGTH } from '@/lib/validators';

/** Écran bloquant affiché tant qu'un mot de passe temporaire n'a pas été remplacé. */
export const ForcePasswordChange = () => {
  const { completePasswordChange, logout } = useAuth();
  usePageTitle("Nouveau mot de passe");
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== confirm) return setError('Les deux mots de passe ne correspondent pas.');
    setSaving(true);
    setError(null);
    const res = await completePasswordChange(password);
    setSaving(false);
    if (!res.success) setError(res.error ?? 'Impossible de changer le mot de passe.');
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F6F4EF] p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm space-y-5 rounded-lg border border-[#E4DFD6] bg-white p-6 shadow-sm"
      >
        <div className="flex items-center gap-3">
          <QuantroMark size={28} variant="light" />
          <h1 className="text-lg font-semibold">Choisissez votre mot de passe</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Votre compte utilise un mot de passe temporaire. Définissez un mot de passe personnel
          ({PASSWORD_MIN_LENGTH} caractères minimum, avec au moins une lettre et un chiffre).
        </p>
        <div className="space-y-2">
          <Label htmlFor="new-password">Nouveau mot de passe</Label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password">Confirmation</Label>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" className="flex-1" disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
          <Button type="button" variant="outline" onClick={() => logout()}>
            Se déconnecter
          </Button>
        </div>
      </form>
    </main>
  );
};
