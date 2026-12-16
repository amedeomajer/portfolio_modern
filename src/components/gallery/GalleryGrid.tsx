'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { GalleryItem } from '@/types/gallery';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import wide from './ultrawide.module.css';

function formatDate(dateStr: string): string {
  // Handle both ISO strings and raw EXIF format "YYYY:MM:DD HH:MM:SS"
  const normalized = /^\d{4}:\d{2}:\d{2}/.test(dateStr)
    ? dateStr.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3')
    : dateStr;
  const date = new Date(normalized);
  if (isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatAperture(aperture: string) {
  return `f/${aperture.replace(/^f\//i, '')}`;
}

interface LightboxProps {
  items: GalleryItem[];
  index: number;
  onClose: () => void;
  onNavigate: (index: number) => void;
}

const LIGHTBOX_ARROW_CLASS =
  'grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-[#101010]/75 text-white hover:bg-[#101010] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 [translate:0_var(--photo-caption-offset)] min-[1188px]:absolute min-[1188px]:top-1/2 min-[1188px]:[translate:0_-50%]';

const CLOSE_ANIMATION_MS = 200;
const SWIPE_THRESHOLD_PX = 60;
const CLOSE_DRAG_THRESHOLD_PX = 100;

function Lightbox({ items, index, onClose, onNavigate }: LightboxProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const imageAreaRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const item = items[index];
  const reduceMotion = useReducedMotion();
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const dragDelta = useRef({ x: 0, y: 0 }); // live values; state would be stale in pointer handlers
  const dragAxis = useRef<'x' | 'y' | null>(null); // locked once the dominant axis is clear
  const didDrag = useRef(false); // suppress the click-close that follows a drag release
  const closeTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [closing, setClosing] = useState(false);
  const [imageArea, setImageArea] = useState({ width: 0, height: 0 });
  const [loadedImage, setLoadedImage] = useState<{ id: string; ratio: number } | null>(null);

  useEffect(() => {
    const area = imageAreaRef.current;
    if (!area) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setImageArea({ width, height });
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  // Animate out before actually unmounting; guard against double-trigger
  // (close button click also bubbles to the backdrop onClick)
  const requestClose = useCallback(() => {
    if (closeTimeout.current !== null) return;
    if (reduceMotion) {
      onClose();
      return;
    }
    setClosing(true);
    closeTimeout.current = setTimeout(onClose, CLOSE_ANIMATION_MS);
  }, [onClose, reduceMotion]);

  // Cancel pending close on unmount so a fast reopen isn't killed by a stale timer
  useEffect(() => {
    return () => {
      if (closeTimeout.current !== null) clearTimeout(closeTimeout.current);
    };
  }, []);

  const goPrev = useCallback(() => {
    onNavigate((index - 1 + items.length) % items.length);
  }, [index, items.length, onNavigate]);

  const goNext = useCallback(() => {
    onNavigate((index + 1) % items.length);
  }, [index, items.length, onNavigate]);

  // Keyboard navigation + focus trap (Tab cycles within the dialog)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestClose, goPrev, goNext]);

  // Lock body scroll while open
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  // Focus management: move focus into the lightbox, restore on close
  useEffect(() => {
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    return () => previouslyFocused.current?.focus();
  }, []);

  // Preload neighbors for instant navigation
  useEffect(() => {
    [items[(index + 1) % items.length], items[(index - 1 + items.length) % items.length]].forEach(
      (neighbor) => {
        if (neighbor) prefetchImage(neighbor.imageUrl);
      }
    );
  }, [index, items]);

  // Drag handling: horizontal swipe navigates, pulling down closes
  const onPointerDown = (e: React.PointerEvent) => {
    // Don't start a drag from interactive controls (arrows, close button)
    if ((e.target as HTMLElement).closest('button')) return;
    dragStart.current = { x: e.clientX, y: e.clientY };
    dragDelta.current = { x: 0, y: 0 };
    dragAxis.current = null;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current) return;
    const delta = {
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y,
    };
    dragDelta.current = delta;

    // Lock onto an axis once movement is unambiguous
    if (!dragAxis.current && (Math.abs(delta.x) > 10 || Math.abs(delta.y) > 10)) {
      dragAxis.current = Math.abs(delta.x) >= Math.abs(delta.y) ? 'x' : 'y';
    }
    if (Math.abs(delta.x) > 5 || Math.abs(delta.y) > 5) didDrag.current = true;

    if (dragAxis.current === 'y') {
      // Downward pull only; upward does nothing
      setDragOffset({ x: 0, y: Math.max(0, delta.y) });
    } else {
      setDragOffset({ x: delta.x, y: 0 });
    }
  };

  const onPointerUp = () => {
    if (!dragStart.current) return;
    const delta = dragDelta.current;
    const axis = dragAxis.current;
    dragStart.current = null;
    dragDelta.current = { x: 0, y: 0 };
    dragAxis.current = null;
    setDragOffset({ x: 0, y: 0 });

    if (axis === 'y' && delta.y > CLOSE_DRAG_THRESHOLD_PX) {
      requestClose();
    } else if (axis === 'x' && Math.abs(delta.x) > SWIPE_THRESHOLD_PX) {
      if (delta.x > 0) goPrev();
      else goNext();
    }
  };

  if (!item) return null;

  const exif = item.exif;
  const hasExif = exif && Object.values(exif).some(Boolean);
  const imageRatio = loadedImage?.id === item.id
    ? loadedImage.ratio
    : item.width && item.height ? item.width / item.height : undefined;
  // Match the visible photo edges, not the letterboxed image element.
  const insetX = imageRatio ? Math.max(0, (imageArea.width - imageArea.height * imageRatio) / 2) : 0;
  const insetY = imageRatio ? Math.max(0, (imageArea.height - imageArea.width / imageRatio) / 2) : 0;

  // Backdrop click closes — but not if it was the tail end of a drag
  const onBackdropClick = () => {
    if (didDrag.current) {
      didDrag.current = false;
      return;
    }
    requestClose();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={item?.title ? `Photo: ${item.title}` : `Photo ${index + 1} of ${items.length}`}
      className="fixed inset-0 z-50 isolate flex select-none touch-none items-center justify-center overflow-hidden bg-[#101010]"
      style={{
        animation: reduceMotion ? 'none' : closing ? 'lightboxFadeOut 0.2s ease forwards' : 'lightboxFadeIn 0.25s ease',
      }}
      onClick={onBackdropClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" data-photo-halo>
        {/* A neutral pool of light stays visible even when the frame is very dark. */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#53504a_0%,#292724_54%,#101010_94%)]" />
        <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_22%,black_48%,transparent_98%)]">
          <AnimatePresence initial={false}>
            <motion.div
              key={item.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.62 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.32 }}
              className="absolute inset-[-8%] blur-[48px] brightness-[1.4] saturate-[1.15] mix-blend-screen"
            >
              <Image
                src={item.thumbnailUrl || item.imageUrl}
                alt=""
                fill
                sizes="320px"
                className="object-cover"
                draggable={false}
              />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Close */}
      <button
        ref={closeButtonRef}
        className="absolute right-4 top-4 z-20 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-[#101010]/75 text-white hover:bg-[#101010] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        onClick={(e) => {
          e.stopPropagation();
          requestClose();
        }}
        aria-label="Close"
      >
        <X className="h-8 w-8" />
      </button>

      {/* Image */}
      <div
        className="relative z-10 mx-3 flex h-[82dvh] w-full max-w-5xl flex-col sm:mx-12"
        style={{
          transform: `translate(${dragOffset.x}px, ${dragOffset.y}px)`,
          opacity: dragOffset.y > 0 ? Math.max(0.3, 1 - dragOffset.y / 400) : 1,
          transition:
            reduceMotion || dragStart.current !== null
              ? 'none'
              : 'transform 0.15s ease-out, opacity 0.15s ease-out',
          animation: reduceMotion ? 'none' : 'lightboxZoomIn 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div ref={imageAreaRef} className="relative min-h-0 flex-1">
          <Image
            key={item.id}
            src={item.imageUrl}
            alt={item.title || 'Gallery photograph'}
            fill
            className="object-contain"
            style={{ animation: reduceMotion ? 'none' : 'slideCrossfade 0.3s ease' }}
            sizes="(max-width: 768px) 100vw, 80vw"
            priority
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalWidth && naturalHeight) {
                setLoadedImage({ id: item.id, ratio: naturalWidth / naturalHeight });
              }
            }}
            draggable={false}
          />
        </div>
        {(hasExif || items.length > 1) && (
          <div
            className="mt-2 flex shrink-0 flex-col gap-2 text-left text-xs leading-relaxed text-[#e2dacf] min-[1188px]:flex-row min-[1188px]:items-start"
            style={{ '--photo-caption-offset': `${-insetY}px` } as CSSProperties}
          >
            {hasExif && (
              <div aria-label="Photo metadata" role="group" className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 break-words text-sm leading-relaxed [translate:0_var(--photo-caption-offset)] sm:text-base sm:leading-relaxed" style={{ marginInlineStart: insetX }}>
                {exif.dateTaken && <span className="min-w-0">{formatDate(exif.dateTaken)}</span>}
                {exif.camera && <span className="min-w-0">{exif.camera}</span>}
                {exif.lens && <span className="min-w-0">{exif.lens}</span>}
                {exif.focalLength && <span className="min-w-0">{exif.focalLength}</span>}
                {exif.aperture && <span className="min-w-0">{formatAperture(exif.aperture)}</span>}
                {exif.shutterSpeed && <span className="min-w-0">{exif.shutterSpeed}s</span>}
                {exif.iso && <span className="min-w-0">ISO {exif.iso}</span>}
                {exif.location && <span className="min-w-0">{exif.location}</span>}
              </div>
            )}
            {items.length > 1 && (
              <div role="group" aria-label="Photo navigation" className="flex shrink-0 items-center justify-center gap-4 min-[1188px]:ml-auto">
                <button
                  type="button"
                  className={`${LIGHTBOX_ARROW_CLASS} min-[1188px]:-left-14`}
                  onClick={goPrev}
                  aria-label="Previous image"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <p aria-live="polite" className="whitespace-nowrap text-sm tabular-nums text-[#cec6b9] sm:text-base [translate:0_var(--photo-caption-offset)]">{index + 1} / {items.length}</p>
                <button
                  type="button"
                  className={`${LIGHTBOX_ARROW_CLASS} min-[1188px]:-right-14`}
                  onClick={goNext}
                  aria-label="Next image"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// Cache so we don't create duplicate prefetch requests on repeated hovers
const prefetched = new Set<string>();

function prefetchImage(src: string) {
  if (prefetched.has(src)) return;
  prefetched.add(src);
  const img = new window.Image();
  img.src = src;
}

const TILE_SIZES = '(max-width: 1023px) 50vw, (max-width: 1279px) 33vw, 384px';

function GalleryGlow({ src, sizes, featured = false }: { src: string; sizes: string; featured?: boolean }) {
  // Blur a bounded thumbnail into transparent space. Clipping or masking the
  // blurred layer would cut off the falloff and turn it into a visible frame.
  return (
    <div
      aria-hidden="true"
      data-gallery-glow
      className="pointer-events-none absolute inset-0 z-0 mix-blend-screen"
    >
      <div className={featured
        ? 'absolute inset-0 scale-[1.035] opacity-[.62] blur-[36px] brightness-[1.46] saturate-[1.15] sm:blur-[54px]'
        : 'absolute inset-0 scale-[1.045] opacity-[.57] blur-[28px] brightness-[1.38] saturate-[1.12] sm:blur-[40px]'
      }>
        <Image src={src} alt="" fill sizes={sizes} className="object-cover" draggable={false} />
      </div>
    </div>
  );
}

const RAIL_ARROW_CLASS =
  'grid h-11 w-11 place-items-center rounded-full border border-white/20 text-[#f3eee6] hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-transparent';

export function GalleryGrid({ items }: { items: GalleryItem[] }) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [loadedRatios, setLoadedRatios] = useState<Record<string, number>>({});
  const railRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [railBounds, setRailBounds] = useState({ previous: false, next: false, scrollbar: 0 });
  const featured = items.find((item) => item.featured) ?? items[0];
  const hasFeatured = Boolean(featured);

  const updateRailBounds = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    const canScroll = getComputedStyle(rail).overflowX === 'auto' && rail.scrollWidth > rail.clientWidth + 2;
    const previous = canScroll && rail.scrollLeft > 2;
    const next = canScroll && rail.scrollWidth - rail.clientWidth - rail.scrollLeft > 2;
    const scrollbar = rail.offsetHeight - rail.clientHeight;
    setRailBounds((current) => current.previous === previous && current.next === next && current.scrollbar === scrollbar
      ? current : { previous, next, scrollbar });
  }, []);

  useEffect(() => {
    const rail = railRef.current;
    const track = trackRef.current;
    if (!rail || !track) return;
    const observer = new ResizeObserver(updateRailBounds);
    observer.observe(rail);
    observer.observe(track);
    updateRailBounds();

    const onWheel = (event: WheelEvent) => {
      // Preserve sideways trackpad gestures, Shift+wheel, and browser zoom.
      if (
        event.ctrlKey || event.shiftKey || !event.cancelable ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
        getComputedStyle(rail).overflowX !== 'auto'
      ) return;

      const maxScroll = rail.scrollWidth - rail.clientWidth;
      if (event.deltaY < 0 ? rail.scrollLeft <= 1 : rail.scrollLeft >= maxScroll - 1) return;

      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? rail.clientWidth
        : 1;
      event.preventDefault();
      rail.scrollBy({ left: event.deltaY * unit, behavior: 'instant' });
    };

    rail.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      rail.removeEventListener('wheel', onWheel);
    };
  }, [hasFeatured, updateRailBounds]);

  const scrollRail = (direction: -1 | 1) => {
    const rail = railRef.current;
    if (!rail || !(direction < 0 ? railBounds.previous : railBounds.next)) return;
    rail.scrollBy({
      left: direction * rail.clientWidth * 0.85,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };

  if (!featured) {
    return (
      <section aria-label="Gallery" className="mt-5 grid min-h-[15rem] content-end border-b border-[#f3eee6]/20 bg-[#161616] p-5 sm:mt-7 sm:min-h-[20rem] sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-[0.24em] sm:text-base text-[#c9c0b3]">Gallery</p>
        <p className="mt-2 font-bricolage text-2xl">No photographs yet.</p>
      </section>
    );
  }

  const photoRatio = (item: GalleryItem) => loadedRatios[item.id]
    ?? (item.width && item.height && item.width > 0 && item.height > 0 ? item.width / item.height : 4 / 3);
  const rememberRatio = (item: GalleryItem, img: HTMLImageElement) => {
    if (!img.naturalWidth || !img.naturalHeight) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    if (Math.abs(photoRatio(item) - ratio) < 0.005) return;
    setLoadedRatios((current) => ({ ...current, [item.id]: ratio }));
  };

  const featuredExif = featured.exif;
  const featuredMetadata = [
    featuredExif?.camera,
    featuredExif?.focalLength,
    featuredExif?.aperture && formatAperture(featuredExif.aperture),
  ].filter(Boolean);
  const gallery = items.filter((item) => item.id !== featured.id);
  const sequence = [featured, ...gallery];
  // Place each photo in the shorter lane without changing gallery or tab order.
  // Distances are expressed in tile heights plus a fixed gap per preceding tile.
  const lanes = [{ length: 0, count: 0 }, { length: 0, count: 0 }];
  const strip = gallery.map((item) => {
    const score = (lane: typeof lanes[number]) => lane.length + lane.count * 0.05;
    const row = score(lanes[0]) <= score(lanes[1]) ? 0 : 1;
    const lane = lanes[row];
    const ratio = photoRatio(item);
    const style = {
      '--photo-ratio': ratio, '--photo-row': row,
      '--photo-offset': lane.length, '--photo-gaps': lane.count,
    } as CSSProperties;
    lane.length += ratio;
    lane.count += 1;
    return { item, ratio, style };
  });
  const trackStyle = {
    '--featured-ratio': photoRatio(featured),
    '--featured-gap': gallery.length > 0 ? 'var(--rail-gap)' : '0px',
    '--caption-space': featuredMetadata.length > 0 ? '2rem' : '0px',
    '--top-length': lanes[0].length, '--top-gaps': Math.max(0, lanes[0].count - 1),
    '--bottom-length': lanes[1].length, '--bottom-gaps': Math.max(0, lanes[1].count - 1),
  } as CSSProperties;
  const featuredRatio = photoRatio(featured);
  const hasGallery = gallery.length > 0;
  const canScroll = railBounds.previous || railBounds.next;
  const featuredSizes = `(min-width: 1440px) and (min-aspect-ratio: 2/1) min(100vw, ${featuredRatio * 100}dvh), (max-width: 1280px) 100vw, 1184px`;

  return (
    <>
      <section
        className={wide.layout}
        aria-labelledby={hasGallery ? 'gallery-heading' : undefined}
        aria-label={hasGallery ? undefined : 'Photography'}
        style={{ '--scrollbar-space': `${railBounds.scrollbar}px` } as CSSProperties}
      >
        <div className={`mt-9 sm:mt-12 ${wide.galleryHeader}`} data-has-gallery={hasGallery}>
          {hasGallery && <h2 id="gallery-heading" className="mb-3 text-sm font-semibold uppercase tracking-[0.24em] sm:text-base sm:mb-4">Gallery</h2>}
          {canScroll && (
            <div className={wide.railControls} role="group" aria-label="Gallery scrolling">
              <button type="button" className={RAIL_ARROW_CLASS} aria-label="Scroll gallery left" aria-controls="photo-rail" aria-disabled={!railBounds.previous} onClick={() => scrollRail(-1)}>
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button type="button" className={RAIL_ARROW_CLASS} aria-label="Scroll gallery right" aria-controls="photo-rail" aria-disabled={!railBounds.next} onClick={() => scrollRail(1)}>
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>
        <div className={wide.railFrame}>
          <div
            className={`${wide.rail} focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2`}
            id="photo-rail"
            data-more-left={railBounds.previous}
            data-more-right={railBounds.next}
            ref={railRef}
            onScroll={updateRailBounds}
            tabIndex={canScroll ? 0 : undefined}
            role={canScroll ? 'region' : undefined}
            aria-label={canScroll ? 'Scrollable photographs' : undefined}
          >
            <div ref={trackRef} className={wide.track} style={trackStyle}>
              <figure className={`mt-6 sm:mt-8 ${wide.featured}`}>
                <div className="relative isolate">
                  <GalleryGlow src={featured.thumbnailUrl || featured.imageUrl} sizes="320px" featured />
                  <button
                    type="button"
                    className={`group relative z-10 block aspect-[4/5] w-full overflow-hidden bg-[#191918] text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 sm:aspect-[2.4/1] ${wide.featuredButton}`}
                    onClick={() => setSelectedIndex(0)}
                    aria-label={`Open featured photo: ${featured.title || 'untitled photograph'}`}
                  >
                    <Image
                      src={featured.imageUrl}
                      alt={featured.title || 'Featured photograph'}
                      fill
                      sizes={featuredSizes}
                      priority
                      onLoad={(event) => rememberRatio(featured, event.currentTarget)}
                      className={`object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.015] motion-reduce:transition-none ${wide.photo}`}
                    />
                  </button>
                </div>
                {featuredMetadata.length > 0 && (
                  <figcaption className={`pt-3 text-base text-[#d2cbc1] sm:text-lg ${wide.featuredCaption}`}>{featuredMetadata.join(' · ')}</figcaption>
                )}
              </figure>
              {hasGallery && (
                <div className={`relative isolate grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 ${wide.tiles}`}>
                  {strip.map(({ item, ratio, style }, index) => {
                    const thumbnail = item.thumbnailUrl || item.imageUrl;
                    const sizes = `(min-width: 1440px) and (min-aspect-ratio: 2/1) min(100vw, ${ratio * 50}dvh), ${TILE_SIZES}`;
                    return (
                      <div key={item.id} className={`relative ${wide.tile}`} style={style}>
                        <GalleryGlow src={thumbnail} sizes={sizes} />
                        <button
                          type="button"
                          className={`group relative z-10 block aspect-[4/5] w-full overflow-hidden bg-[#191918] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 sm:aspect-[4/3] ${wide.tileButton}`}
                          onClick={() => setSelectedIndex(index + 1)}
                          onMouseEnter={() => prefetchImage(item.imageUrl)}
                          aria-label={item.title ? `Open photo: ${item.title}` : `Open photo ${index + 2}`}
                        >
                          <Image
                            src={thumbnail}
                            alt={item.title || 'Gallery photograph'}
                            fill
                            className={`object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.035] motion-reduce:transition-none ${wide.photo}`}
                            onLoad={(event) => rememberRatio(item, event.currentTarget)}
                            sizes={sizes}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {selectedIndex !== null && (
        <Lightbox
          items={sequence}
          index={selectedIndex}
          onClose={() => setSelectedIndex(null)}
          onNavigate={setSelectedIndex}
        />
      )}
    </>
  );
}
