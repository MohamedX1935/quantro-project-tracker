import { usePageTitle } from "@/hooks/usePageTitle";
import { LegalLinks } from "@/pages/legal/LegalLinks";
import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { QuantroBrand } from '@/components/QuantroMark';
import { useAuth } from '@/contexts/AuthContext';
import { AccountSuspendedError } from '@/hooks/useSupabaseAuth';

const LoginPage = () => {
  usePageTitle("Connexion");
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const success = await login(identifier, password);
      if (!success) {
        setError('Identifiant/email ou mot de passe incorrect.');
      }
    } catch (err) {
      if (err instanceof AccountSuspendedError) {
        setError('L’abonnement de votre entreprise est suspendu. Contactez votre administrateur Quantro.');
      } else {
        console.error('Login error:', err);
        setError('Impossible de joindre le service d’authentification.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#F6F4EF] lg:grid-cols-12">
      {/* Left Editorial Panel — Obsidian with subtle architectural grid */}
      <div className="architectural-grid relative hidden flex-col justify-between border-r border-[#262421] bg-[#161513] p-12 text-[#F6F4EF] lg:col-span-7 lg:flex">
        <div className="flex items-center justify-between">
          <QuantroBrand variant="dark" size="lg" />
          <span className="border border-[#2E2B27] bg-[#1D1B18] px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-[#9A948C]">
            v2.0 · Opérations
          </span>
        </div>

        <div className="max-w-xl space-y-6">
          <div className="h-[2px] w-10 bg-[#C84B31]" aria-hidden="true" />
          <h1 className="font-display text-4xl font-semibold leading-[1.12] tracking-tight text-[#F6F4EF] xl:text-[46px]">
            Suivez vos projets, vos délais et vos rapports d’intervention au même endroit.
          </h1>
          <p className="max-w-md text-[15px] leading-relaxed text-[#A8A29A]">
            Un outil de coordination conçu pour les équipes qui livrent sur le terrain comme au bureau :
            affectations par spécialité, planning multi-vues et rapports d’intervention validés.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-6 border-t border-[#262421] pt-6">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8E8982]">01 · Projets</p>
            <p className="mt-1.5 text-sm text-[#D7D2CA]">Échéances, priorités et suivi par site</p>
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8E8982]">02 · Planning</p>
            <p className="mt-1.5 text-sm text-[#D7D2CA]">Vues jour, semaine, mois et prolongations</p>
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8E8982]">03 · Rapports</p>
            <p className="mt-1.5 text-sm text-[#D7D2CA]">Photos intégrées, visa et exports PDF / Word</p>
          </div>
        </div>
      </div>

      {/* Right Sign-In Form — Warm Paper (zone principale pour les lecteurs d’écran) */}
      <main className="flex flex-col justify-between p-6 sm:p-12 lg:col-span-5">
        <div className="lg:hidden">
          <QuantroBrand variant="light" subtitle="Opérations" />
        </div>

        <div className="mx-auto my-auto w-full max-w-[380px] py-10">
          <div className="mb-8 space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#B0422A]">
              Accès sécurisé
            </p>
            <h2 className="font-display text-3xl font-semibold text-[#181715]">
              Connexion
            </h2>
            <p className="text-sm text-[#6E6963]">
              Saisissez vos identifiants fournis par votre administrateur.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label
                htmlFor="identifier"
                className="text-xs font-semibold uppercase tracking-[0.06em] text-[#44403B]"
              >
                Email ou identifiant
              </Label>
              <Input
                id="identifier"
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="prenom.nom@entreprise.com"
                required
                disabled={isLoading}
                className="h-11 rounded-[5px] border-[#D6D1C7] bg-white px-3.5 text-[#181715] placeholder:text-[#9A948C] focus-visible:border-[#181715] focus-visible:ring-[#C84B31]"
              />
            </div>

            <div className="space-y-2">
              <Label
                htmlFor="password"
                className="text-xs font-semibold uppercase tracking-[0.06em] text-[#44403B]"
              >
                Mot de passe
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  disabled={isLoading}
                  className="h-11 rounded-[5px] border-[#D6D1C7] bg-white px-3.5 pr-10 text-[#181715] placeholder:text-[#9A948C] focus-visible:border-[#181715] focus-visible:ring-[#C84B31]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  tabIndex={-1}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E8982] hover:text-[#181715]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <Alert variant="destructive" className="rounded-[5px] border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]">
                <AlertDescription className="text-sm">{error}</AlertDescription>
              </Alert>
            )}

            <Button
              type="submit"
              disabled={isLoading}
              className="h-11 w-full rounded-[5px] bg-[#181715] text-sm font-medium text-[#F6F4EF] transition-colors hover:bg-[#C84B31]"
            >
              {isLoading ? (
                <>
                  <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#F6F4EF]/30 border-t-[#F6F4EF]" />
                  Connexion en cours...
                </>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  Accéder à l’espace
                  <ArrowRight className="h-4 w-4" />
                </span>
              )}
            </Button>
          </form>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3DFD7] pt-4 text-xs text-[#6E6963]">
          <span>Quantro · Gestion de projets</span>
          <LegalLinks />
        </div>
      </main>
    </div>
  );
};

export default LoginPage;
