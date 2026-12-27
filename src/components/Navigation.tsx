'use client';

import { useEffect, useState } from 'react';
import {
  BG_FADE_MS,
  HERO_INTRO_COMPLETE_EVENT,
  INTRO_DARK_MS,
  NAME_FADE_MS,
  SUBTITLE_REVEAL_ESTIMATE_MS,
} from '@/constants/introTimeline';
import Dock from './ui/Dock';
import MobileMenu from './MobileMenu';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { usePathname, useRouter } from 'next/navigation';
import {
  faUser,
  faBriefcase,
  faFileAlt,
  faEnvelope,
  faHome,
  faCamera,
} from '@fortawesome/free-solid-svg-icons';

const SECTION_IDS = ['hero', 'about', 'work', 'experience', 'contact'] as const;

const Navigation = () => {
  const router = useRouter();
  const pathname = usePathname();
  const isHome = pathname === '/';
  const isPhotography = pathname.startsWith('/photography');
  const [activeSection, setActiveSection] = useState<(typeof SECTION_IDS)[number]>('hero');
  const [showDock, setShowDock] = useState(false);

  const scrollToSection = (sectionId: string) => {
    if (!isHome) {
      // Sections only exist on the home page
      router.push(`/#${sectionId}`);
      return;
    }

    const section = document.getElementById(sectionId);
    if (section) {
      section.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const goToPhotography = () => {
    if (isPhotography) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    router.push('/photography');
  };

  useEffect(() => {
    const sectionElements = SECTION_IDS.map((id) => document.getElementById(id)).filter(
      (element): element is HTMLElement => element !== null
    );

    if (sectionElements.length === 0) return;

    const visibilityBySection = new Map<string, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = (entry.target as HTMLElement).id;

          if (entry.isIntersecting) {
            visibilityBySection.set(id, entry.intersectionRatio);
            return;
          }

          visibilityBySection.delete(id);
        });

        if (visibilityBySection.size === 0) return;

        const nextActiveSection = [...visibilityBySection.entries()].sort(
          (a, b) => b[1] - a[1]
        )[0]?.[0] as (typeof SECTION_IDS)[number] | undefined;

        if (nextActiveSection) {
          setActiveSection(nextActiveSection);
        }
      },
      {
        root: null,
        rootMargin: '-45% 0px -45% 0px',
        threshold: [0, 0.2, 0.4, 0.6, 0.8, 1],
      }
    );

    sectionElements.forEach((element) => observer.observe(element));

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // The hero intro (and its completion event) only exists on the home page;
    // elsewhere the dock should be visible right away.
    if (!isHome) {
      setShowDock(true);
      return;
    }

    const revealDock = () => setShowDock(true);

    window.addEventListener(HERO_INTRO_COMPLETE_EVENT, revealDock);

    const fallbackDelayMs = INTRO_DARK_MS + NAME_FADE_MS + BG_FADE_MS + SUBTITLE_REVEAL_ESTIMATE_MS;
    const fallbackTimer = window.setTimeout(revealDock, fallbackDelayMs);

    return () => {
      window.removeEventListener(HERO_INTRO_COMPLETE_EVENT, revealDock);
      window.clearTimeout(fallbackTimer);
    };
  }, [isHome]);

  const dockItems = [
    {
      icon: <FontAwesomeIcon icon={faHome} className="w-5 h-5" />,
      label: 'Home',
      sectionId: 'hero',
      isActive: isHome && activeSection === 'hero',
      onClick: () => scrollToSection('hero'),
    },
    {
      icon: <FontAwesomeIcon icon={faUser} className="w-5 h-5" />,
      label: 'About',
      sectionId: 'about',
      isActive: isHome && activeSection === 'about',
      onClick: () => scrollToSection('about'),
    },
    {
      icon: <FontAwesomeIcon icon={faBriefcase} className="w-5 h-5" />,
      label: 'Work',
      sectionId: 'work',
      isActive: isHome && activeSection === 'work',
      onClick: () => scrollToSection('work'),
    },
    {
      icon: <FontAwesomeIcon icon={faFileAlt} className="w-5 h-5" />,
      label: 'Experience',
      sectionId: 'experience',
      isActive: isHome && activeSection === 'experience',
      onClick: () => scrollToSection('experience'),
    },
    {
      icon: <FontAwesomeIcon icon={faEnvelope} className="w-5 h-5" />,
      label: 'Contact',
      sectionId: 'contact',
      isActive: isHome && activeSection === 'contact',
      onClick: () => scrollToSection('contact'),
    },
    {
      icon: <FontAwesomeIcon icon={faCamera} className="w-5 h-5" />,
      label: 'Photography',
      isActive: isPhotography,
      onClick: goToPhotography,
    },
  ];

  return (
    <>
      <Dock items={dockItems} isVisible={showDock} />
      <MobileMenu />
    </>
  );
};

export default Navigation;
