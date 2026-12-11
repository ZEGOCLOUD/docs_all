import React, {useEffect} from 'react';

const DEFAULT_TITLES = ['语音通话', '视频通话', 'Voice Call', 'Video Call'];
const GROUP_SELECTOR = '.customTabs';
const TAB_SELECTOR = '[class*="Tabs_tab__"]';

function getTabTitle(tab) {
  const label = tab.querySelector('[class*="Tabs_tabBtn__"]');
  return (label ? label.textContent : tab.textContent).trim();
}

function isTabActive(tab) {
  return tab.className.split(/\s+/).some((name) => name.includes('Tabs_tabActive'));
}

function dispatchTabClick(tab) {
  if (!tab || isTabActive(tab)) return;
  tab.dispatchEvent(
    new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      view: window,
    }),
  );
}

/**
 * Syncs tab selections across multiple separate <Tabs> groups on the same page.
 * Only tabs whose title is in `titles` participate.
 */
export default function TabsSync({titles = DEFAULT_TITLES}) {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    let syncing = false;
    const titleList = titles;

    const handleClick = (event) => {
      if (syncing) return;
      const tab = event.target.closest(TAB_SELECTOR);
      if (!tab) return;

      const title = getTabTitle(tab);
      if (!titleList.includes(title)) return;

      const clickedGroup = tab.closest(GROUP_SELECTOR);
      if (!clickedGroup) return;

      syncing = true;
      try {
        document.querySelectorAll(GROUP_SELECTOR).forEach((group) => {
          if (group === clickedGroup) return;
          const target = Array.from(group.querySelectorAll(TAB_SELECTOR)).find(
            (item) => getTabTitle(item) === title,
          );
          dispatchTabClick(target);
        });
      } finally {
        window.setTimeout(() => {
          syncing = false;
        }, 0);
      }
    };

    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
    };
  }, [titles]);

  return null;
}