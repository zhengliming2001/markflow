/**
 * Entry module wiring bilingual i18n, interactive demos, GitHub Releases, scroll reveal, and header/nav behavior.
 */

import { loadSavedLanguage, setLanguage, t, toggleLanguage } from './i18n.js';
import { initDemos, rerenderDemosUi } from './demos.js';
import { initRelease, rerenderReleaseUi } from './release.js';

/**
 * macOS Gatekeeper terminal command copied by the installation guide button.
 * @type {string}
 */
const macosXattrCommand = 'xattr -cr /Applications/Markflow.app';

/**
 * Duration in milliseconds for showing the copied state on #copyXattrBtn.
 * @type {number}
 */
const copyFeedbackDurationMs = 2000;

/**
 * Active timeout handle for resetting copy button state.
 * @type {number | null}
 */
let copyResetTimer = null;

/**
 * Bind sticky header scroll state to the #appScroll container rather than window.
 */
const initHeaderScrollState = () => {
  const appScroll = document.getElementById('appScroll');
  const siteHeader = document.getElementById('siteHeader');
  if (!appScroll || !siteHeader) {
    return;
  }

  const syncHeaderState = () => {
    siteHeader.classList.toggle('is_scrolled', appScroll.scrollTop > 12);
  };

  syncHeaderState();
  appScroll.addEventListener('scroll', syncHeaderState, { passive: true });
};

/**
 * Reveal .reveal_item sections smoothly as they enter the #appScroll viewport.
 */
const initScrollReveal = () => {
  const appScroll = document.getElementById('appScroll');
  const revealItems = document.querySelectorAll('.reveal_item');
  if (revealItems.length === 0) {
    return;
  }

  if (typeof window.IntersectionObserver !== 'function') {
    revealItems.forEach((itemEl) => {
      itemEl.classList.add('is_revealed');
    });
    return;
  }

  const containerRect = appScroll
    ? appScroll.getBoundingClientRect()
    : { top: 0, bottom: window.innerHeight };

  const observer = new window.IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is_revealed');
          observer.unobserve(entry.target);
        }
      });
    },
    {
      root: appScroll || null,
      threshold: 0.12
    }
  );

  revealItems.forEach((itemEl) => {
    if (itemEl.classList.contains('is_revealed')) {
      return;
    }
    const rect = itemEl.getBoundingClientRect();
    if (rect.top < containerRect.bottom && rect.bottom > containerRect.top) {
      itemEl.classList.add('is_revealed');
      return;
    }
    observer.observe(itemEl);
  });
};

/**
 * Initialize mobile navigation drawer toggle and auto-close on anchor click.
 */
const initMobileNavigation = () => {
  const toggleBtn = document.getElementById('mobileNavToggle');
  const drawerEl = document.getElementById('mobileNavMenu');
  if (!toggleBtn || !drawerEl) {
    return;
  }

  const setDrawerOpen = (isOpen) => {
    toggleBtn.classList.toggle('is_open', isOpen);
    drawerEl.classList.toggle('is_open', isOpen);
    toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  };

  toggleBtn.addEventListener('click', () => {
    const nextOpen = !drawerEl.classList.contains('is_open');
    setDrawerOpen(nextOpen);
  });

  const drawerLinks = drawerEl.querySelectorAll('a');
  drawerLinks.forEach((linkEl) => {
    linkEl.addEventListener('click', () => {
      setDrawerOpen(false);
    });
  });
};

/**
 * Copy text to clipboard using Clipboard API with a DOM textarea fallback.
 * @param {string} text - Plain text string to copy.
 * @returns {Promise<boolean>} Resolves true when copy succeeded.
 */
const copyTextToClipboard = async (text) => {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  const fallbackArea = document.createElement('textarea');
  fallbackArea.value = text;
  fallbackArea.setAttribute('readonly', '');
  fallbackArea.setAttribute('aria-hidden', 'true');
  document.body.appendChild(fallbackArea);
  fallbackArea.select();

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(fallbackArea);
  }
  return copied;
};

/**
 * Bind click handler on #copyXattrBtn to copy the macOS quarantine removal command.
 */
const initCopyCommandButton = () => {
  const copyBtn = document.getElementById('copyXattrBtn');
  if (!copyBtn) {
    return;
  }

  copyBtn.addEventListener('click', async () => {
    const codeEl = document.getElementById('xattrCommandCode');
    const commandText = codeEl && codeEl.textContent ? codeEl.textContent.trim() : macosXattrCommand;
    const copied = await copyTextToClipboard(commandText);
    if (!copied) {
      return;
    }

    copyBtn.classList.add('is_copied');
    copyBtn.textContent = t('macosGuide.copiedBtn');

    if (copyResetTimer !== null) {
      window.clearTimeout(copyResetTimer);
    }
    copyResetTimer = window.setTimeout(() => {
      copyBtn.classList.remove('is_copied');
      copyBtn.textContent = t('macosGuide.copyBtn');
      copyResetTimer = null;
    }, copyFeedbackDurationMs);
  });
};

/**
 * Bind click handler on #langToggleBtn and re-sync both demos and release UI after switching.
 */
const initLanguageToggle = () => {
  const langBtn = document.getElementById('langToggleBtn');
  if (!langBtn) {
    return;
  }

  langBtn.addEventListener('click', () => {
    toggleLanguage();
    rerenderDemosUi();
    rerenderReleaseUi();
  });
};

/**
 * Bootstrap all website modules in safe initialization order.
 */
const bootstrapWebsite = () => {
  const initialLang = loadSavedLanguage();
  setLanguage(initialLang);

  initDemos();
  initRelease();
  initHeaderScrollState();
  initScrollReveal();
  initMobileNavigation();
  initCopyCommandButton();
  initLanguageToggle();
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapWebsite);
} else {
  bootstrapWebsite();
}
