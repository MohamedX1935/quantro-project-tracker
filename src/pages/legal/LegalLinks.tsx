import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { LEGAL_DOCUMENTS } from './legalContent';

/** Liens vers les pages légales (pied de page de la connexion, du menu et des pages légales). */
export const LegalLinks = ({ className, tone = 'light' }: { className?: string; tone?: 'light' | 'dark' }) => (
  <nav aria-label="Informations légales" className={cn('flex flex-wrap gap-x-4 gap-y-1 text-xs', className)}>
    {LEGAL_DOCUMENTS.map((d) => (
      <Link
        key={d.slug}
        to={`/${d.slug}`}
        className={tone === 'dark' ? 'text-[#8E8982] hover:text-[#F6F4EF]' : 'text-[#6E6963] hover:text-[#C84B31]'}
      >
        {d.title}
      </Link>
    ))}
  </nav>
);
