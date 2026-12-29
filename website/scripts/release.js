/**
 * Visitor platform detection, GitHub Releases fetching, fallback handling, and safe release notes rendering.
 */

import { getCurrentLanguage, t } from './i18n.js';

/**
 * GitHub API endpoint for the latest Markflow release.
 * @type {string}
 */
const releaseApiUrl = 'https://api.github.com/repos/zhengliming2001/markflow/releases/latest';

/**
 * Canonical fallback web URL when API requests fail or a platform asset is missing.
 * @type {string}
 */
const releaseFallbackUrl = 'https://github.com/zhengliming2001/markflow/releases/latest';

/**
 * Default version tag shown before API response or when falling back.
 * @type {string}
 */
const fallbackVersion = 'v0.1.2';

/**
 * Network timeout in milliseconds for the GitHub Releases API request.
 * @type {number}
 */
const fetchTimeoutMs = 8000;

/**
 * Language-neutral release and platform state used for instant bilingual re-renders.
 * @type {{
 *   platform: 'win' | 'mac-arm64' | 'mac-x64' | 'other',
 *   macArchUncertain: boolean,
 *   status: 'loading' | 'ready' | 'error',
 *   rawRelease: { tag_name?: string, published_at?: string, body?: string, assets?: Array<{ name?: string, browser_download_url?: string, size?: number }> } | null
 * }}
 */
const releaseState = {
  platform: 'other',
  macArchUncertain: false,
  status: 'loading',
  rawRelease: null
};

/**
 * Synchronously detect the visitor operating system and CPU architecture hint.
 * @returns {{ platform: 'win' | 'mac-arm64' | 'mac-x64' | 'other', macArchUncertain: boolean }} Detected platform descriptor.
 */
export const detectVisitorPlatformSync = () => {
  const uaDataPlatform = navigator.userAgentData && typeof navigator.userAgentData.platform === 'string'
    ? navigator.userAgentData.platform
    : '';
  const rawPlatform = typeof navigator.platform === 'string' ? navigator.platform : '';
  const userAgent = typeof navigator.userAgent === 'string' ? navigator.userAgent : '';
  const combined = `${uaDataPlatform} ${rawPlatform} ${userAgent}`;

  if (/win/i.test(uaDataPlatform) || /win/i.test(rawPlatform) || /windows/i.test(userAgent)) {
    return { platform: 'win', macArchUncertain: false };
  }

  if (/mac/i.test(uaDataPlatform) || /mac/i.test(rawPlatform) || /macintosh|mac os x/i.test(userAgent)) {
    if (/arm64|aarch64|apple\s*silicon/i.test(combined)) {
      return { platform: 'mac-arm64', macArchUncertain: false };
    }
    return { platform: 'mac-arm64', macArchUncertain: true };
  }

  return { platform: 'other', macArchUncertain: false };
};

/**
 * Format asset byte length into a human-readable megabyte label.
 * @param {number | undefined} sizeBytes - File size in bytes.
 * @returns {string} Formatted MB string or empty string if unavailable.
 */
const formatFileSizeMb = (sizeBytes) => {
  if (typeof sizeBytes !== 'number' || !Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return '';
  }
  const megabytes = sizeBytes / (1024 * 1024);
  return `${megabytes.toFixed(1)} MB`;
};

/**
 * Format an ISO release timestamp according to the active UI language.
 * @param {string | undefined} isoDate - ISO 8601 date string.
 * @param {string} lang - Active language ('zh-CN' or 'en').
 * @returns {string} Formatted release date string.
 */
const formatReleaseDate = (isoDate, lang) => {
  if (!isoDate) {
    return '';
  }
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  try {
    return new Intl.DateTimeFormat(lang === 'zh-CN' ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
};

/**
 * Match Windows .exe, macOS arm64.dmg, and macOS x64.dmg assets from a GitHub Release payload.
 * @param {Array<{ name?: string, browser_download_url?: string, size?: number }>} assets - Release assets array.
 * @returns {{
 *   win: { name?: string, browser_download_url?: string, size?: number } | null,
 *   macArm64: { name?: string, browser_download_url?: string, size?: number } | null,
 *   macX64: { name?: string, browser_download_url?: string, size?: number } | null
 * }} Matched platform assets.
 */
const matchPlatformAssets = (assets) => {
  const list = Array.isArray(assets) ? assets : [];

  const winPreferred = list.find((asset) => {
    const name = typeof asset?.name === 'string' ? asset.name.toLowerCase() : '';
    return name.endsWith('win-x64.exe');
  });
  const winFallback = list.find((asset) => {
    const name = typeof asset?.name === 'string' ? asset.name.toLowerCase() : '';
    return name.endsWith('.exe');
  });

  const macArmExact = list.find((asset) => {
    const name = typeof asset?.name === 'string' ? asset.name : '';
    return /arm64\.dmg$/i.test(name);
  });
  const macArmUniversal = list.find((asset) => {
    const name = typeof asset?.name === 'string' ? asset.name : '';
    return /universal.*\.dmg$/i.test(name);
  });

  const macX64Exact = list.find((asset) => {
    const name = typeof asset?.name === 'string' ? asset.name : '';
    return /x64\.dmg$/i.test(name);
  });

  return {
    win: winPreferred || winFallback || null,
    macArm64: macArmExact || macArmUniversal || null,
    macX64: macX64Exact || null
  };
};

/**
 * Append plain text and inline backtick code spans safely using DOM nodes only.
 * @param {HTMLElement} parentEl - Target element receiving text and code nodes.
 * @param {string} rawText - Untrusted single-line text possibly containing backticks.
 */
const appendInlineCodeNodes = (parentEl, rawText) => {
  const segments = rawText.split(/(`[^`]+`)/g);
  segments.forEach((segment) => {
    if (!segment) {
      return;
    }
    if (segment.startsWith('`') && segment.endsWith('`') && segment.length >= 2) {
      const codeEl = document.createElement('code');
      codeEl.className = 'release_notes_code';
      codeEl.textContent = segment.slice(1, -1);
      parentEl.appendChild(codeEl);
      return;
    }
    parentEl.appendChild(document.createTextNode(segment));
  });
};

/**
 * Safely parse Markdown release notes into structured DOM nodes using createElement and textContent.
 * @param {HTMLElement} container - Release notes container element.
 * @param {string} markdownBody - Untrusted Markdown body string from GitHub Releases API.
 */
const renderReleaseNotesSafely = (container, markdownBody) => {
  const trimmed = typeof markdownBody === 'string' ? markdownBody.trim() : '';
  if (!trimmed) {
    const emptyEl = document.createElement('p');
    emptyEl.className = 'release_notes_placeholder';
    emptyEl.textContent = t('download.notesEmpty');
    container.replaceChildren(emptyEl);
    return;
  }

  const fragment = document.createDocumentFragment();
  const lines = trimmed.split(/\r?\n/);
  let currentList = null;

  const flushList = () => {
    if (currentList) {
      fragment.appendChild(currentList);
      currentList = null;
    }
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      return;
    }

    const headingMatch = line.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      const headingEl = document.createElement('h4');
      headingEl.className = 'release_notes_heading';
      appendInlineCodeNodes(headingEl, headingMatch[1].trim());
      fragment.appendChild(headingEl);
      return;
    }

    const bulletMatch = line.match(/^[-*+]\s+(.+)$/);
    if (bulletMatch) {
      if (!currentList) {
        currentList = document.createElement('ul');
        currentList.className = 'release_notes_list';
      }
      const itemEl = document.createElement('li');
      itemEl.className = 'release_notes_item';
      appendInlineCodeNodes(itemEl, bulletMatch[1].trim());
      currentList.appendChild(itemEl);
      return;
    }

    flushList();
    const paraEl = document.createElement('p');
    paraEl.className = 'release_notes_para';
    appendInlineCodeNodes(paraEl, line);
    fragment.appendChild(paraEl);
  });

  flushList();
  container.replaceChildren(fragment);
};

/**
 * Update a single platform download card with matched asset link or clean fallback state.
 * @param {{
 *   cardId: string,
 *   metaId: string,
 *   btnId: string,
 *   defaultBtnKey: string,
 *   platformKey: 'win' | 'mac-arm64' | 'mac-x64',
 *   asset: { browser_download_url?: string, size?: number } | null
 * }} config - Card element IDs and resolved asset descriptor.
 */
const updatePlatformCard = (config) => {
  const cardEl = document.getElementById(config.cardId);
  const metaEl = document.getElementById(config.metaId);
  const btnEl = document.getElementById(config.btnId);
  const isRecommended = releaseState.platform === config.platformKey;

  if (cardEl) {
    cardEl.classList.toggle('is_recommended', isRecommended);
  }

  if (!metaEl || !btnEl) {
    return;
  }

  if (releaseState.status === 'loading') {
    metaEl.textContent = t('download.metaPending');
    btnEl.setAttribute('href', releaseFallbackUrl);
    btnEl.textContent = t(config.defaultBtnKey);
    return;
  }

  if (releaseState.status === 'ready') {
    if (config.asset && config.asset.browser_download_url) {
      const sizeText = formatFileSizeMb(config.asset.size);
      metaEl.textContent = sizeText || t('download.metaFallback');
      btnEl.setAttribute('href', config.asset.browser_download_url);
      btnEl.textContent = t(config.defaultBtnKey);
      return;
    }
    metaEl.textContent = t('download.missingAsset');
    btnEl.setAttribute('href', releaseFallbackUrl);
    btnEl.textContent = t('download.missingAssetBtn');
    return;
  }

  metaEl.textContent = t('download.metaFallback');
  btnEl.setAttribute('href', releaseFallbackUrl);
  btnEl.textContent = t(config.defaultBtnKey);
};

/**
 * Render the Hero primary download CTA using detected platform and release asset metadata.
 * @param {{
 *   win: { browser_download_url?: string, size?: number } | null,
 *   macArm64: { browser_download_url?: string, size?: number } | null,
 *   macX64: { browser_download_url?: string, size?: number } | null
 * }} matchedAssets - Matched release assets by platform.
 * @param {string} versionLabel - Active release version label.
 */
const updateHeroPrimaryCta = (matchedAssets, versionLabel) => {
  const ctaEl = document.getElementById('heroPrimaryCta');
  const labelEl = document.getElementById('heroPrimaryCtaLabel');
  const metaEl = document.getElementById('heroPrimaryCtaMeta');
  if (!ctaEl || !labelEl || !metaEl) {
    return;
  }

  const platformConfigMap = {
    win: {
      ctaKey: 'hero.ctaWin',
      archLabel: 'Windows x64 (.exe)',
      asset: matchedAssets.win
    },
    'mac-arm64': {
      ctaKey: 'hero.ctaMacArm',
      archLabel: 'macOS Apple Silicon',
      asset: matchedAssets.macArm64
    },
    'mac-x64': {
      ctaKey: 'hero.ctaMacX64',
      archLabel: 'macOS Intel',
      asset: matchedAssets.macX64
    }
  };

  const activeConfig = platformConfigMap[releaseState.platform];
  if (!activeConfig) {
    labelEl.textContent = t('hero.ctaFallback');
    metaEl.textContent = t('hero.ctaMetaFallback', { version: versionLabel });
    if (releaseState.status === 'error') {
      ctaEl.setAttribute('href', releaseFallbackUrl);
      ctaEl.setAttribute('target', '_blank');
      ctaEl.setAttribute('rel', 'noopener noreferrer');
    } else {
      ctaEl.setAttribute('href', '#download');
      ctaEl.removeAttribute('target');
      ctaEl.removeAttribute('rel');
    }
    return;
  }

  labelEl.textContent = t(activeConfig.ctaKey);
  ctaEl.setAttribute('target', '_blank');
  ctaEl.setAttribute('rel', 'noopener noreferrer');

  if (releaseState.status === 'ready' && activeConfig.asset && activeConfig.asset.browser_download_url) {
    ctaEl.setAttribute('href', activeConfig.asset.browser_download_url);
    const sizeText = formatFileSizeMb(activeConfig.asset.size);
    if (sizeText) {
      metaEl.textContent = t('hero.ctaMetaReady', {
        arch: activeConfig.archLabel,
        version: versionLabel,
        size: sizeText
      });
      return;
    }
  } else {
    ctaEl.setAttribute('href', releaseFallbackUrl);
  }

  if (releaseState.status === 'error') {
    metaEl.textContent = t('hero.ctaMetaFallback', { version: versionLabel });
    return;
  }

  if (releaseState.platform === 'mac-arm64' && releaseState.macArchUncertain) {
    metaEl.textContent = t('hero.ctaMetaMacUncertain', {
      arch: activeConfig.archLabel,
      version: versionLabel
    });
    return;
  }

  metaEl.textContent = t('hero.ctaMetaDetected', {
    arch: activeConfig.archLabel,
    version: versionLabel
  });
};

/**
 * Re-render all release UI elements from stored state in the active language without re-fetching.
 */
export const rerenderReleaseUi = () => {
  const versionLabel =
    releaseState.rawRelease && typeof releaseState.rawRelease.tag_name === 'string' && releaseState.rawRelease.tag_name.trim()
      ? releaseState.rawRelease.tag_name.trim()
      : fallbackVersion;

  const heroVersionEl = document.getElementById('heroVersionBadge');
  const downloadVersionEl = document.getElementById('downloadVersionBadge');
  if (heroVersionEl) {
    heroVersionEl.textContent = versionLabel;
  }
  if (downloadVersionEl) {
    downloadVersionEl.textContent = versionLabel;
  }

  const matchedAssets = matchPlatformAssets(releaseState.rawRelease?.assets || []);

  updateHeroPrimaryCta(matchedAssets, versionLabel);

  updatePlatformCard({
    cardId: 'downloadCardWin',
    metaId: 'downloadMetaWin',
    btnId: 'downloadBtnWin',
    defaultBtnKey: 'download.winBtn',
    platformKey: 'win',
    asset: matchedAssets.win
  });

  updatePlatformCard({
    cardId: 'downloadCardMacArm64',
    metaId: 'downloadMetaMacArm64',
    btnId: 'downloadBtnMacArm64',
    defaultBtnKey: 'download.macArmBtn',
    platformKey: 'mac-arm64',
    asset: matchedAssets.macArm64
  });

  updatePlatformCard({
    cardId: 'downloadCardMacX64',
    metaId: 'downloadMetaMacX64',
    btnId: 'downloadBtnMacX64',
    defaultBtnKey: 'download.macX64Btn',
    platformKey: 'mac-x64',
    asset: matchedAssets.macX64
  });

  const dateEl = document.getElementById('releaseDateText');
  const bannerEl = document.getElementById('releaseStatusBanner');
  const notesEl = document.getElementById('releaseNotesBody');

  if (releaseState.status === 'loading') {
    if (dateEl) {
      dateEl.textContent = t('download.dateLoading');
    }
    if (bannerEl) {
      bannerEl.classList.remove('is_ready', 'is_error');
      bannerEl.textContent = t('download.statusLoading');
    }
    if (notesEl) {
      const loadingPara = document.createElement('p');
      loadingPara.className = 'release_notes_placeholder';
      loadingPara.textContent = t('download.notesLoading');
      notesEl.replaceChildren(loadingPara);
    }
    return;
  }

  if (releaseState.status === 'ready') {
    if (dateEl) {
      const formattedDate = formatReleaseDate(releaseState.rawRelease?.published_at, getCurrentLanguage());
      dateEl.textContent = formattedDate ? `${t('download.datePrefix')}${formattedDate}` : versionLabel;
    }
    if (bannerEl) {
      bannerEl.classList.remove('is_error');
      bannerEl.classList.add('is_ready');
      bannerEl.textContent = t('download.statusReady', { version: versionLabel });
    }
    if (notesEl) {
      renderReleaseNotesSafely(notesEl, releaseState.rawRelease?.body || '');
    }
    return;
  }

  if (dateEl) {
    dateEl.textContent = t('download.dateFallback');
  }
  if (bannerEl) {
    bannerEl.classList.remove('is_ready');
    bannerEl.classList.add('is_error');
    bannerEl.textContent = t('download.statusError');
  }
  if (notesEl) {
    const errorPara = document.createElement('p');
    errorPara.className = 'release_notes_placeholder';
    errorPara.textContent = t('download.notesError');
    notesEl.replaceChildren(errorPara);
  }
};

/**
 * Refine macOS CPU architecture asynchronously via User-Agent Client Hints when supported.
 * @returns {Promise<void>} Resolves after checking high-entropy architecture hints.
 */
const refineVisitorPlatformAsync = async () => {
  if (!navigator.userAgentData || typeof navigator.userAgentData.getHighEntropyValues !== 'function') {
    return;
  }
  try {
    const hints = await navigator.userAgentData.getHighEntropyValues(['architecture']);
    const arch = typeof hints?.architecture === 'string' ? hints.architecture.toLowerCase() : '';
    if (releaseState.platform === 'mac-arm64' || releaseState.platform === 'mac-x64') {
      if (arch === 'arm') {
        releaseState.platform = 'mac-arm64';
        releaseState.macArchUncertain = false;
        rerenderReleaseUi();
      } else if (arch === 'x86') {
        releaseState.platform = 'mac-x64';
        releaseState.macArchUncertain = false;
        rerenderReleaseUi();
      }
    }
  } catch {
    // Keep synchronous detection result when high-entropy hints are denied
  }
};

/**
 * Fetch latest release metadata from GitHub Releases API with an 8000ms AbortController timeout.
 * @returns {Promise<void>} Resolves once API response or fallback state is rendered.
 */
const fetchLatestRelease = async () => {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => {
    controller.abort();
  }, fetchTimeoutMs);

  try {
    const response = await fetch(releaseApiUrl, {
      headers: {
        Accept: 'application/vnd.github+json'
      },
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const payload = await response.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('Invalid release payload');
    }
    releaseState.rawRelease = payload;
    releaseState.status = 'ready';
  } catch {
    releaseState.rawRelease = null;
    releaseState.status = 'error';
  } finally {
    window.clearTimeout(timeoutId);
    rerenderReleaseUi();
  }
};

/**
 * Initialize synchronous platform detection, bind initial CTA, and trigger async refinement & API fetch.
 */
export const initRelease = () => {
  const detected = detectVisitorPlatformSync();
  releaseState.platform = detected.platform;
  releaseState.macArchUncertain = detected.macArchUncertain;
  releaseState.status = 'loading';
  rerenderReleaseUi();

  void refineVisitorPlatformAsync();
  void fetchLatestRelease();
};
