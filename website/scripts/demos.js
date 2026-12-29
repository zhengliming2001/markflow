/**
 * Interactive product demos: 7-theme switcher, Hero dual-mode studio, and 5 core feature workbenches.
 */

import { t, tData } from './i18n.js';

/**
 * Storage key for persisting the visitor's selected theme across reloads.
 * @type {string}
 */
const themeStorageKey = 'markflow_website_theme';

/**
 * Ordered list of all 7 built-in Markflow themes.
 * @type {string[]}
 */
const supportedThemes = ['pure', 'paper', 'sepia', 'mist', 'ink', 'nord', 'forest'];

/**
 * Default theme applied on first visit.
 * @type {string}
 */
const defaultTheme = 'paper';

/**
 * Ordered note IDs included in Feature 4 cross-file full-text search.
 * @type {string[]}
 */
const searchableDocIds = ['guide', 'notes', 'plan', 'archive'];

/**
 * Language-neutral interactive state across all website demos.
 * @type {{
 *   theme: string,
 *   heroMode: 'preview' | 'source',
 *   f1Mode: 'preview' | 'source',
 *   f1Tasks: boolean[],
 *   f2Formats: { bold: boolean, italic: boolean, code: boolean, highlight: boolean },
 *   f2Rows: number,
 *   f2Cols: number,
 *   f2HoverRows: number,
 *   f2HoverCols: number,
 *   f3Tab: 'code' | 'math' | 'flow',
 *   f4ActiveDocId: string,
 *   f4SearchQuery: string,
 *   f5Size: string,
 *   f5Lh: string,
 *   f5Width: string,
 *   f5Font: string,
 *   f5ExportFormat: 'html' | 'pdf'
 * }}
 */
const demoState = {
  theme: defaultTheme,
  heroMode: 'preview',
  f1Mode: 'preview',
  f1Tasks: [true, false, false],
  f2Formats: {
    bold: true,
    italic: false,
    code: false,
    highlight: false
  },
  f2Rows: 3,
  f2Cols: 3,
  f2HoverRows: 0,
  f2HoverCols: 0,
  f3Tab: 'code',
  f4ActiveDocId: 'guide',
  f4SearchQuery: 'Markflow',
  f5Size: 'md',
  f5Lh: 'normal',
  f5Width: 'normal',
  f5Font: 'sans',
  f5ExportFormat: 'html'
};

/**
 * Apply one of the 7 built-in themes to the root .page container and synchronize active controls.
 * @param {string} themeId - Theme identifier ('pure'..'forest').
 */
const applyTheme = (themeId) => {
  const resolved = supportedThemes.includes(themeId) ? themeId : defaultTheme;
  demoState.theme = resolved;

  try {
    window.localStorage.setItem(themeStorageKey, resolved);
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  const appPage = document.getElementById('appPage');
  if (appPage) {
    supportedThemes.forEach((id) => {
      appPage.classList.remove(`theme_${id}`);
    });
    appPage.classList.add(`theme_${resolved}`);
  }

  const themeButtons = document.querySelectorAll('[data-theme]');
  themeButtons.forEach((buttonEl) => {
    const btnTheme = buttonEl.getAttribute('data-theme');
    buttonEl.classList.toggle('is_active', btnTheme === resolved);
  });

  const headerThemeLabel = document.getElementById('headerThemeLabel');
  if (headerThemeLabel) {
    headerThemeLabel.textContent = t(`themes.${resolved}.name`);
  }
};

/**
 * Open or close the header theme picker popover cleanly via CSS class toggling.
 * @param {boolean} [forceOpen] - Explicit open state; toggles when omitted.
 */
const setThemePopoverOpen = (forceOpen) => {
  const pickerEl = document.getElementById('headerThemePicker');
  const triggerEl = document.getElementById('headerThemeTrigger');
  if (!pickerEl || !triggerEl) {
    return;
  }
  const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !pickerEl.classList.contains('is_open');
  pickerEl.classList.toggle('is_open', nextOpen);
  triggerEl.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
};

/**
 * Initialize the 7-theme live switcher in both header popover and theme swatch grid.
 */
const initThemeSwitcher = () => {
  let savedTheme = defaultTheme;
  try {
    const stored = window.localStorage.getItem(themeStorageKey);
    if (stored && supportedThemes.includes(stored)) {
      savedTheme = stored;
    }
  } catch {
    savedTheme = defaultTheme;
  }

  applyTheme(savedTheme);

  const triggerEl = document.getElementById('headerThemeTrigger');
  const pickerEl = document.getElementById('headerThemePicker');
  if (triggerEl) {
    triggerEl.addEventListener('click', (event) => {
      event.stopPropagation();
      setThemePopoverOpen();
    });
  }

  const themeButtons = document.querySelectorAll('[data-theme]');
  themeButtons.forEach((buttonEl) => {
    buttonEl.addEventListener('click', () => {
      const targetTheme = buttonEl.getAttribute('data-theme');
      if (targetTheme) {
        applyTheme(targetTheme);
        setThemePopoverOpen(false);
      }
    });
  });

  document.addEventListener('click', (event) => {
    if (!pickerEl || !pickerEl.classList.contains('is_open')) {
      return;
    }
    const targetNode = event.target;
    if (targetNode instanceof Node && !pickerEl.contains(targetNode)) {
      setThemePopoverOpen(false);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      setThemePopoverOpen(false);
    }
  });
};

/**
 * Render the Hero studio showcase mode (preview vs source).
 */
const renderHeroMode = () => {
  const showcaseEl = document.getElementById('heroStudioShowcase');
  const previewBtn = document.getElementById('heroModePreviewBtn');
  const sourceBtn = document.getElementById('heroModeSourceBtn');
  const isSource = demoState.heroMode === 'source';

  if (showcaseEl) {
    showcaseEl.classList.toggle('is_source_mode', isSource);
  }
  if (previewBtn) {
    previewBtn.classList.toggle('is_active', !isSource);
    previewBtn.setAttribute('aria-selected', !isSource ? 'true' : 'false');
  }
  if (sourceBtn) {
    sourceBtn.classList.toggle('is_active', isSource);
    sourceBtn.setAttribute('aria-selected', isSource ? 'true' : 'false');
  }
};

/**
 * Initialize Hero dual-mode studio toggle buttons.
 */
const initHeroShowcase = () => {
  const previewBtn = document.getElementById('heroModePreviewBtn');
  const sourceBtn = document.getElementById('heroModeSourceBtn');

  if (previewBtn) {
    previewBtn.addEventListener('click', () => {
      demoState.heroMode = 'preview';
      renderHeroMode();
    });
  }
  if (sourceBtn) {
    sourceBtn.addEventListener('click', () => {
      demoState.heroMode = 'source';
      renderHeroMode();
    });
  }
  renderHeroMode();
};

/**
 * Render Feature 1 dual-mode stage and live-synced Markdown source checklist.
 */
const renderFeature1 = () => {
  const stageEl = document.getElementById('f1DemoStage');
  const previewBtn = document.getElementById('f1PreviewBtn');
  const sourceBtn = document.getElementById('f1SourceBtn');
  const sourceCodeEl = document.getElementById('f1SourceCode');
  const isSource = demoState.f1Mode === 'source';

  if (stageEl) {
    stageEl.classList.toggle('is_source_mode', isSource);
  }
  if (previewBtn) {
    previewBtn.classList.toggle('is_active', !isSource);
  }
  if (sourceBtn) {
    sourceBtn.classList.toggle('is_active', isSource);
  }

  const taskItems = document.querySelectorAll('#f1TaskList .demo_task_item');
  taskItems.forEach((itemEl) => {
    const idx = Number(itemEl.getAttribute('data-task-index'));
    const checked = Boolean(demoState.f1Tasks[idx]);
    itemEl.classList.toggle('is_checked', checked);
    const boxEl = itemEl.querySelector('.demo_task_box');
    if (boxEl) {
      boxEl.textContent = checked ? '✓' : '';
    }
  });

  if (sourceCodeEl) {
    const heading = t('demos.f1.sourceHeading');
    const quote = t('demos.f1.sourceQuote');
    const taskTexts = tData('demos.f1.tasks');
    const safeTasks = Array.isArray(taskTexts) ? taskTexts : [];
    const taskLines = demoState.f1Tasks.map((checked, idx) => {
      const marker = checked ? '[x]' : '[ ]';
      const label = typeof safeTasks[idx] === 'string' ? safeTasks[idx] : '';
      return `- ${marker} ${label}`;
    });
    sourceCodeEl.textContent = `${heading}\n\n${quote}\n\n${taskLines.join('\n')}`;
  }
};

/**
 * Initialize Feature 1 dual-mode switcher and interactive task checklist.
 */
const initFeature1DualMode = () => {
  const previewBtn = document.getElementById('f1PreviewBtn');
  const sourceBtn = document.getElementById('f1SourceBtn');
  const taskListEl = document.getElementById('f1TaskList');

  if (previewBtn) {
    previewBtn.addEventListener('click', () => {
      demoState.f1Mode = 'preview';
      renderFeature1();
    });
  }
  if (sourceBtn) {
    sourceBtn.addEventListener('click', () => {
      demoState.f1Mode = 'source';
      renderFeature1();
    });
  }

  if (taskListEl) {
    const taskItems = taskListEl.querySelectorAll('.demo_task_item');
    taskItems.forEach((itemEl) => {
      const buttonEl = itemEl.querySelector('.demo_task_btn');
      if (!buttonEl) {
        return;
      }
      buttonEl.addEventListener('click', () => {
        const idx = Number(itemEl.getAttribute('data-task-index'));
        if (Number.isInteger(idx) && idx >= 0 && idx < demoState.f1Tasks.length) {
          demoState.f1Tasks[idx] = !demoState.f1Tasks[idx];
          renderFeature1();
        }
      });
    });
  }

  renderFeature1();
};

/**
 * Render Feature 2 inline toolbar formatting states.
 */
const renderFeature2Formats = () => {
  const spanEl = document.getElementById('f2FormattedSpan');
  const formatBindings = [
    { id: 'f2FmtBold', key: 'bold', className: 'is_bold' },
    { id: 'f2FmtItalic', key: 'italic', className: 'is_italic' },
    { id: 'f2FmtCode', key: 'code', className: 'is_code' },
    { id: 'f2FmtHighlight', key: 'highlight', className: 'is_highlight' }
  ];

  formatBindings.forEach((binding) => {
    const active = Boolean(demoState.f2Formats[binding.key]);
    const btnEl = document.getElementById(binding.id);
    if (btnEl) {
      btnEl.classList.toggle('is_active', active);
    }
    if (spanEl) {
      spanEl.classList.toggle(binding.className, active);
    }
  });
};

/**
 * Render Feature 2 table picker cell highlight classes and dimension label.
 */
const renderFeature2GridState = () => {
  const dimsEl = document.getElementById('f2TableDims');
  const displayRows = demoState.f2HoverRows > 0 ? demoState.f2HoverRows : demoState.f2Rows;
  const displayCols = demoState.f2HoverCols > 0 ? demoState.f2HoverCols : demoState.f2Cols;

  if (dimsEl) {
    dimsEl.textContent = `${displayRows} × ${displayCols}`;
  }

  const cells = document.querySelectorAll('#f2TableGrid .table_picker_cell');
  cells.forEach((cellEl) => {
    const row = Number(cellEl.getAttribute('data-row'));
    const col = Number(cellEl.getAttribute('data-col'));
    const isSelected = row <= demoState.f2Rows && col <= demoState.f2Cols;
    const isHovered =
      demoState.f2HoverRows > 0 &&
      demoState.f2HoverCols > 0 &&
      row <= demoState.f2HoverRows &&
      col <= demoState.f2HoverCols;

    cellEl.classList.toggle('is_selected', isSelected);
    cellEl.classList.toggle('is_hovered', isHovered);
  });
};

/**
 * Rebuild the Feature 2 preview table safely via DOM elements for the chosen dimensions.
 */
const renderFeature2Table = () => {
  const tableEl = document.getElementById('f2PreviewTable');
  if (!tableEl) {
    return;
  }

  const rows = Math.max(1, demoState.f2Rows);
  const cols = Math.max(1, demoState.f2Cols);
  const colPrefix = t('demos.f2.colPrefix');
  const cellWordsRaw = tData('demos.f2.cellWords');
  const cellWords = Array.isArray(cellWordsRaw) && cellWordsRaw.length > 0 ? cellWordsRaw : ['Cell'];

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (let c = 1; c <= cols; c += 1) {
    const th = document.createElement('th');
    th.textContent = `${colPrefix}${c}`;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);

  const tbody = document.createElement('tbody');
  const bodyRowCount = rows - 1;
  for (let r = 0; r < bodyRowCount; r += 1) {
    const tr = document.createElement('tr');
    for (let c = 0; c < cols; c += 1) {
      const td = document.createElement('td');
      const wordIndex = (r * cols + c) % cellWords.length;
      td.textContent = String(cellWords[wordIndex]);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }

  tableEl.replaceChildren(thead, tbody);
};

/**
 * Initialize Feature 2 floating format toolbar and 6x6 interactive table grid picker.
 */
const initFeature2ToolbarAndTable = () => {
  const formatButtonMap = [
    { id: 'f2FmtBold', key: 'bold' },
    { id: 'f2FmtItalic', key: 'italic' },
    { id: 'f2FmtCode', key: 'code' },
    { id: 'f2FmtHighlight', key: 'highlight' }
  ];

  formatButtonMap.forEach((entry) => {
    const btnEl = document.getElementById(entry.id);
    if (!btnEl) {
      return;
    }
    btnEl.addEventListener('click', () => {
      demoState.f2Formats[entry.key] = !demoState.f2Formats[entry.key];
      renderFeature2Formats();
    });
  });

  const gridEl = document.getElementById('f2TableGrid');
  if (gridEl) {
    const cells = gridEl.querySelectorAll('.table_picker_cell');
    cells.forEach((cellEl) => {
      const row = Number(cellEl.getAttribute('data-row'));
      const col = Number(cellEl.getAttribute('data-col'));

      const handlePreviewHover = () => {
        demoState.f2HoverRows = row;
        demoState.f2HoverCols = col;
        renderFeature2GridState();
      };

      cellEl.addEventListener('mouseenter', handlePreviewHover);
      cellEl.addEventListener('focus', handlePreviewHover);
      cellEl.addEventListener('click', () => {
        demoState.f2Rows = row;
        demoState.f2Cols = col;
        demoState.f2HoverRows = 0;
        demoState.f2HoverCols = 0;
        renderFeature2GridState();
        renderFeature2Table();
      });
    });

    gridEl.addEventListener('mouseleave', () => {
      demoState.f2HoverRows = 0;
      demoState.f2HoverCols = 0;
      renderFeature2GridState();
    });
  }

  renderFeature2Formats();
  renderFeature2GridState();
  renderFeature2Table();
};

/**
 * Render Feature 3 Code / Math / Flowchart active sub-tab and panel.
 */
const renderFeature3Tabs = () => {
  const tabMap = [
    { key: 'code', btnId: 'f3TabCode', panelId: 'f3PanelCode' },
    { key: 'math', btnId: 'f3TabMath', panelId: 'f3PanelMath' },
    { key: 'flow', btnId: 'f3TabFlow', panelId: 'f3PanelFlow' }
  ];

  tabMap.forEach((item) => {
    const isActive = demoState.f3Tab === item.key;
    const btnEl = document.getElementById(item.btnId);
    const panelEl = document.getElementById(item.panelId);
    if (btnEl) {
      btnEl.classList.toggle('is_active', isActive);
    }
    if (panelEl) {
      panelEl.classList.toggle('is_active', isActive);
    }
  });
};

/**
 * Initialize Feature 3 rich content sub-tabs (Code, Math, Flowchart).
 */
const initFeature3RichTabs = () => {
  const tabButtons = [
    { id: 'f3TabCode', key: 'code' },
    { id: 'f3TabMath', key: 'math' },
    { id: 'f3TabFlow', key: 'flow' }
  ];

  tabButtons.forEach((entry) => {
    const btnEl = document.getElementById(entry.id);
    if (!btnEl) {
      return;
    }
    btnEl.addEventListener('click', () => {
      demoState.f3Tab = entry.key;
      renderFeature3Tabs();
    });
  });

  renderFeature3Tabs();
};

/**
 * Append text with case-insensitive highlighted match segments using safe DOM nodes.
 * @param {HTMLElement} parentEl - Snippet element receiving text and mark nodes.
 * @param {string} sourceText - Full note body text.
 * @param {string} query - Non-empty search keyword.
 */
const appendHighlightedSnippet = (parentEl, sourceText, query) => {
  const lowerText = sourceText.toLowerCase();
  const lowerQuery = query.toLowerCase();
  let cursor = 0;

  while (cursor < sourceText.length) {
    const matchIndex = lowerText.indexOf(lowerQuery, cursor);
    if (matchIndex === -1) {
      parentEl.appendChild(document.createTextNode(sourceText.slice(cursor)));
      break;
    }
    if (matchIndex > cursor) {
      parentEl.appendChild(document.createTextNode(sourceText.slice(cursor, matchIndex)));
    }
    const markEl = document.createElement('mark');
    markEl.className = 'search_match_mark';
    markEl.textContent = sourceText.slice(matchIndex, matchIndex + query.length);
    parentEl.appendChild(markEl);
    cursor = matchIndex + query.length;
  }
};

/**
 * Render Feature 4 active document tab and preview pane.
 */
const renderFeature4ActiveDoc = () => {
  const tabButtons = document.querySelectorAll('#f4TabBar [data-doc-id]');
  tabButtons.forEach((btnEl) => {
    const docId = btnEl.getAttribute('data-doc-id');
    const isActive = docId === demoState.f4ActiveDocId;
    btnEl.classList.toggle('is_active', isActive);
    btnEl.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });

  const titleEl = document.getElementById('f4ActiveDocTitle');
  const bodyEl = document.getElementById('f4ActiveDocBody');
  const docsMap = tData('demos.f4.docs');
  const activeDoc =
    docsMap && typeof docsMap === 'object' && demoState.f4ActiveDocId in docsMap
      ? docsMap[demoState.f4ActiveDocId]
      : null;

  if (titleEl && activeDoc && typeof activeDoc.title === 'string') {
    titleEl.textContent = activeDoc.title;
  }
  if (bodyEl && activeDoc && typeof activeDoc.body === 'string') {
    bodyEl.textContent = activeDoc.body;
  }
};

/**
 * Render Feature 4 live cross-file search results and match counter safely via DOM nodes.
 */
const renderFeature4Search = () => {
  const countEl = document.getElementById('demoSearchCount');
  const resultsEl = document.getElementById('demoSearchResults');
  if (!countEl || !resultsEl) {
    return;
  }

  const trimmedQuery = demoState.f4SearchQuery.trim();
  if (!trimmedQuery) {
    countEl.textContent = t('demos.f4.searchEmptyPrompt');
    resultsEl.replaceChildren();
    return;
  }

  const docsMap = tData('demos.f4.docs');
  const lowerQuery = trimmedQuery.toLowerCase();
  const matches = [];

  searchableDocIds.forEach((docId) => {
    const doc = docsMap && typeof docsMap === 'object' ? docsMap[docId] : null;
    if (!doc || typeof doc.title !== 'string' || typeof doc.body !== 'string') {
      return;
    }
    const inTitle = doc.title.toLowerCase().includes(lowerQuery);
    const inBody = doc.body.toLowerCase().includes(lowerQuery);
    if (inTitle || inBody) {
      matches.push({ title: doc.title, body: doc.body });
    }
  });

  if (matches.length === 0) {
    countEl.textContent = t('demos.f4.searchNoMatch', { query: trimmedQuery });
    resultsEl.replaceChildren();
    return;
  }

  countEl.textContent = t('demos.f4.searchCountSummary', {
    count: matches.length,
    query: trimmedQuery
  });

  const fragment = document.createDocumentFragment();
  matches.forEach((matchItem) => {
    const liEl = document.createElement('li');
    liEl.className = 'search_result_item';

    const headerEl = document.createElement('div');
    headerEl.className = 'search_result_header';

    const fileEl = document.createElement('span');
    fileEl.className = 'search_result_file';
    appendHighlightedSnippet(fileEl, matchItem.title, trimmedQuery);
    headerEl.appendChild(fileEl);

    const snippetEl = document.createElement('p');
    snippetEl.className = 'search_result_snippet';
    appendHighlightedSnippet(snippetEl, matchItem.body, trimmedQuery);

    liEl.appendChild(headerEl);
    liEl.appendChild(snippetEl);
    fragment.appendChild(liEl);
  });

  resultsEl.replaceChildren(fragment);
};

/**
 * Initialize Feature 4 multi-tab switcher and cross-file full-text search box.
 */
const initFeature4TabsAndSearch = () => {
  const tabButtons = document.querySelectorAll('#f4TabBar [data-doc-id]');
  tabButtons.forEach((btnEl) => {
    btnEl.addEventListener('click', () => {
      const docId = btnEl.getAttribute('data-doc-id');
      if (docId) {
        demoState.f4ActiveDocId = docId;
        renderFeature4ActiveDoc();
      }
    });
  });

  const searchInput = document.getElementById('demoSearchInput');
  const clearBtn = document.getElementById('demoSearchClearBtn');

  if (searchInput instanceof HTMLInputElement) {
    demoState.f4SearchQuery = searchInput.value || 'Markflow';
    searchInput.addEventListener('input', () => {
      demoState.f4SearchQuery = searchInput.value;
      renderFeature4Search();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      demoState.f4SearchQuery = '';
      if (searchInput instanceof HTMLInputElement) {
        searchInput.value = '';
        searchInput.focus();
      }
      renderFeature4Search();
    });
  }

  renderFeature4ActiveDoc();
  renderFeature4Search();
};

/**
 * Render Feature 5 typography classes on the sample paper sheet.
 */
const renderFeature5Typography = () => {
  const paperEl = document.getElementById('f5TypoPaper');
  const groups = [
    { attr: 'data-typo-size', prefix: 'typo_size_', values: ['sm', 'md', 'lg'], stateKey: 'f5Size' },
    { attr: 'data-typo-lh', prefix: 'typo_lh_', values: ['tight', 'normal', 'loose'], stateKey: 'f5Lh' },
    { attr: 'data-typo-width', prefix: 'typo_width_', values: ['narrow', 'normal', 'wide'], stateKey: 'f5Width' },
    { attr: 'data-typo-font', prefix: 'typo_font_', values: ['sans', 'serif'], stateKey: 'f5Font' }
  ];

  groups.forEach((group) => {
    const activeVal = demoState[group.stateKey];
    if (paperEl) {
      group.values.forEach((val) => {
        paperEl.classList.remove(`${group.prefix}${val}`);
      });
      paperEl.classList.add(`${group.prefix}${activeVal}`);
    }

    const buttons = document.querySelectorAll(`[${group.attr}]`);
    buttons.forEach((btnEl) => {
      const btnVal = btnEl.getAttribute(group.attr);
      btnEl.classList.toggle('is_active', btnVal === activeVal);
    });
  });
};

/**
 * Render Feature 5 HTML vs PDF export preview state.
 */
const renderFeature5Export = () => {
  const previewEl = document.getElementById('f5ExportPreview');
  const htmlBtn = document.getElementById('f5ExportHtmlBtn');
  const pdfBtn = document.getElementById('f5ExportPdfBtn');
  const badgeEl = document.getElementById('f5ExportBadge');
  const descEl = document.getElementById('f5ExportDesc');
  const isPdf = demoState.f5ExportFormat === 'pdf';

  if (previewEl) {
    previewEl.classList.toggle('is_pdf_mode', isPdf);
  }
  if (htmlBtn) {
    htmlBtn.classList.toggle('is_active', !isPdf);
  }
  if (pdfBtn) {
    pdfBtn.classList.toggle('is_active', isPdf);
  }
  if (badgeEl) {
    badgeEl.textContent = t(isPdf ? 'features.f5.pdfBadge' : 'features.f5.htmlBadge');
  }
  if (descEl) {
    descEl.textContent = t(isPdf ? 'features.f5.pdfDesc' : 'features.f5.htmlDesc');
  }
};

/**
 * Initialize Feature 5 typography preference controls and HTML/PDF export preview toggle.
 */
const initFeature5TypographyAndExport = () => {
  const bindGroup = (attr, stateKey) => {
    const buttons = document.querySelectorAll(`[${attr}]`);
    buttons.forEach((btnEl) => {
      btnEl.addEventListener('click', () => {
        const value = btnEl.getAttribute(attr);
        if (value) {
          demoState[stateKey] = value;
          renderFeature5Typography();
        }
      });
    });
  };

  bindGroup('data-typo-size', 'f5Size');
  bindGroup('data-typo-lh', 'f5Lh');
  bindGroup('data-typo-width', 'f5Width');
  bindGroup('data-typo-font', 'f5Font');

  const htmlBtn = document.getElementById('f5ExportHtmlBtn');
  const pdfBtn = document.getElementById('f5ExportPdfBtn');

  if (htmlBtn) {
    htmlBtn.addEventListener('click', () => {
      demoState.f5ExportFormat = 'html';
      renderFeature5Export();
    });
  }
  if (pdfBtn) {
    pdfBtn.addEventListener('click', () => {
      demoState.f5ExportFormat = 'pdf';
      renderFeature5Export();
    });
  }

  renderFeature5Typography();
  renderFeature5Export();
};

/**
 * Re-render all dynamic demo text and labels after a language toggle.
 */
export const rerenderDemosUi = () => {
  const headerThemeLabel = document.getElementById('headerThemeLabel');
  if (headerThemeLabel) {
    headerThemeLabel.textContent = t(`themes.${demoState.theme}.name`);
  }
  renderFeature1();
  renderFeature2Table();
  renderFeature4ActiveDoc();
  renderFeature4Search();
  renderFeature5Export();
};

/**
 * Initialize theme switching, Hero studio showcase, and all 5 interactive feature demos.
 */
export const initDemos = () => {
  initThemeSwitcher();
  initHeroShowcase();
  initFeature1DualMode();
  initFeature2ToolbarAndTable();
  initFeature3RichTabs();
  initFeature4TabsAndSearch();
  initFeature5TypographyAndExport();
};
