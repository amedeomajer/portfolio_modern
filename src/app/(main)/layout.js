import Navigation from '@/components/Navigation';

/**
 * Layout for pages that share the site navigation (dock + mobile menu).
 * Route groups do not affect the URL, so only pages placed inside (main)
 * get the navigation chrome.
 */
export default function MainLayout({ children }) {
  return (
    <>
      <Navigation />
      {children}
    </>
  );
}
