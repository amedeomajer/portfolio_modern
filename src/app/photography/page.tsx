import Link from 'next/link';
import type { Metadata } from 'next';
import { GalleryGrid } from '@/components/gallery/GalleryGrid';
import GlitchText from '@/components/ui/GlitchText';
import styles from './photography.module.css';
import { getItems } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Photography | Amedeo Majer',
  description: 'Selected photographs by Amedeo Majer.',
  alternates: { canonical: '/photography' },
  openGraph: {
    title: 'Photography | Amedeo Majer',
    description: 'Selected photographs by Amedeo Majer.',
    url: '/photography',
  },
};

export default async function PhotographyPage() {
  const items = await getItems();

  return (
    <main className="min-h-[100dvh] bg-[#101010] text-[#f3eee6]">
      <div className="mx-auto max-w-7xl px-5 pb-20 sm:px-8 lg:px-12 lg:pb-28">
        <nav aria-label="Portfolio" className="flex items-center justify-between border-b border-[#f3eee6]/25 py-4 sm:py-5">
          <div aria-hidden="true">
            <GlitchText speed={1.1} enableShadows enableOnHover className={`${styles.brand} font-bricolage`}>AM</GlitchText>
          </div>
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-base font-semibold transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
            <span aria-hidden="true">←</span> Portfolio
          </Link>
        </nav>

        <header className="border-b border-[#f3eee6]/25 pb-5 pt-9 sm:pb-7 sm:pt-12 lg:pt-16">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[#d2cbc1] sm:text-sm">Amedeo Majer</p>
          <h1 className="mt-2 font-bricolage text-[clamp(2.5rem,10vw,6.25rem)] font-bold leading-[0.94] tracking-[-0.065em]">
            Photography
          </h1>
          <p className="mt-4 text-base tracking-[0.09em] text-[#d2cbc1] sm:text-lg">Selected photographs</p>
        </header>

        <GalleryGrid items={items} />
      </div>
    </main>
  );
}
