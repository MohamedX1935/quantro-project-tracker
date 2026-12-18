import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { QuantroBrand } from '@/components/QuantroMark';
import { usePageTitle } from '@/hooks/usePageTitle';
import { LEGAL_DOCUMENTS, type LegalDocument } from './legalContent';
import { LegalLinks } from './LegalLinks';

const LegalPage = ({ slug }: { slug: LegalDocument['slug'] }) => {
  const doc = LEGAL_DOCUMENTS.find((d) => d.slug === slug)!;
  usePageTitle(doc.title);

  return (
    <div className="min-h-screen bg-[#F6F4EF] px-6 py-10 text-[#181715]">
      <div className="mx-auto max-w-3xl">
        <header className="mb-8 flex items-center justify-between">
          <QuantroBrand variant="light" />
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-[#6E6963] hover:text-[#C84B31]">
            <ArrowLeft className="h-4 w-4" />
            Retour à l’application
          </Link>
        </header>
        <main className="rounded-[6px] border border-[#DDD8CE] bg-white p-8">
          <h1 className="font-display text-3xl font-semibold">{doc.title}</h1>
          <p className="mt-1 text-xs text-[#6E6963]">
            Dernière mise à jour : {new Date(doc.updatedAt).toLocaleDateString('fr-FR')}
          </p>
          {doc.sections.map((section) => (
            <section key={section.title} className="mt-8">
              <h2 className="font-display text-lg font-semibold">{section.title}</h2>
              {section.paragraphs.map((p) => (
                <p key={p} className="mt-2 text-sm leading-relaxed text-[#44403B]">
                  {p}
                </p>
              ))}
            </section>
          ))}
        </main>
        <footer className="mt-6">
          <LegalLinks />
        </footer>
      </div>
    </div>
  );
};

export default LegalPage;
