import Link from 'next/link';
import type { Metadata } from 'next';
import { GalleryGrid } from '@/components/gallery/GalleryGrid';
import { getItems } from '@/lib/storage';
import wide from '@/components/gallery/ultrawide.module.css';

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
      <div className={`mx-auto max-w-7xl px-5 pb-20 sm:px-8 lg:px-12 lg:pb-28 ${wide.shell}`}>
        <header className={`grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-4 border-b border-[#f3eee6]/25 pb-5 pt-4 sm:pb-7 sm:pt-8 ${wide.pageHeader}`}>
          <p className="col-start-1 row-start-1 self-center text-xs font-semibold uppercase tracking-[0.3em] text-[#d2cbc1] sm:self-end sm:text-sm">Amedeo Majer</p>
          <h1 className="col-span-2 row-start-2 mt-2 font-bricolage text-[clamp(2.5rem,10vw,6.25rem)] font-bold leading-[0.94] tracking-[-0.065em] sm:col-span-1">
            Photography
          </h1>
          <Link href="/" className="col-start-2 row-start-1 inline-flex min-h-11 items-center gap-2 whitespace-nowrap text-base font-semibold transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 sm:row-span-2">
            <span aria-hidden="true">←</span> Portfolio
          </Link>
        </header>

        <GalleryGrid items={items} />
      </div>
    </main>
  );
}
