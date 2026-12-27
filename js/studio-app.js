/**
 * ZERONE Color Studio - Application Controller
 */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'zerone_color_studio_config_v3';
  let setupDraftActive = false;

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function sanitizeHex(val) {
    let clean = String(val || '').trim();
    if (!clean.startsWith('#')) clean = '#' + clean;
    if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
    if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
      return ('#' + clean[1] + clean[1] + clean[2] + clean[2] + clean[3] + clean[3]).toUpperCase();
    }
    return null;
  }

  function hexToRgb(hex) {
    const clean = (sanitizeHex(hex) || '#FFFFFF').slice(1);
    const num = parseInt(clean, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function isLowContrast(hexA, hexB) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const dist = Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
    return dist < 42;
  }

  function splitGraphemes(value) {
    const text = String(value ?? '').normalize('NFC');
    if (typeof Intl.Segmenter === 'function') {
      return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (part) => part.segment);
    }
    return Array.from(text);
  }

  function splitKeyTexts(value) {
    return splitGraphemes(String(value ?? '').replace(/\s/gu, ''));
  }

  function firstKeyText(value) {
    return (splitKeyTexts(value)[0] || '').toLocaleUpperCase();
  }

  function getStyle2KeyTexts(productId) {
    const product = config.products[productId];
    const value = state.textByProduct[productId] || product?.textConfig.defaultText || '';
    return splitKeyTexts(value).map((char) => char.toLocaleUpperCase());
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function loadSavedConfig() {
    const base = deepClone(global.ZERONE_DEFAULT_CONFIG);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return base;

      if (saved.catalogMode === 'production' || saved.catalogMode === 'sample') {
        base.catalogMode = saved.catalogMode;
      }
      if (Array.isArray(saved.swatches) && saved.swatches.length > 0) {
        base.swatches = saved.swatches;
      }
      if (saved.products) {
        for (const pid of Object.keys(base.products)) {
          const sp = saved.products[pid];
          if (!sp) continue;
          if (sp.textConfig) {
            Object.assign(base.products[pid].textConfig, sp.textConfig);
          }
          if (Array.isArray(sp.layers)) {
            base.products[pid].layers.forEach((layer) => {
              const savedLayer = sp.layers.find((l) => l.id === layer.id);
              if (savedLayer) {
                if (savedLayer.tintMode) layer.tintMode = savedLayer.tintMode;
                if (savedLayer.customDataUrl) layer.customDataUrl = savedLayer.customDataUrl;
                if (savedLayer.defaultColorCode && base.swatches.some((swatch) => swatch.code === savedLayer.defaultColorCode)) {
                  layer.defaultColorCode = savedLayer.defaultColorCode;
                }
              }
            });
          }
        }
      }
    } catch (err) {
      console.warn('Could not load saved studio config, using defaults:', err);
    }
    return base;
  }

  function persistConfig(config) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
      return true;
    } catch (err) {
      console.warn('localStorage save failed (likely large image size):', err);
      return false;
    }
  }

  function saveConfig(config) {
    if (setupDraftActive) return true;
    return persistConfig(config);
  }

  // Application State
  const config = loadSavedConfig();
  const productIds = Object.keys(config.products);
  const defaultProductId = productIds[0] || 'style1';

  const state = {
    activeProductId: defaultProductId,
    activeLayerByProduct: {},
    activeKeyIndexByProduct: {},
    keyColorModeByProduct: {},
    baseColorModeByProduct: {},
    selections: {},
    keySelections: {},
    baseSelections: {},
    buttonCountByProduct: {},
    buttonTextsByProduct: {},
    textByProduct: {},
    initialByProduct: {},
    setupAssetProduct: defaultProductId,
    renderToken: 0
  };

  function initDefaultSelections(productId) {
    const prod = config.products[productId];
    if (!prod) return;
    const fallbackCode = config.swatches[0]?.code || '01';
    state.selections[productId] = state.selections[productId] || {};
    prod.layers.forEach((layer) => {
      const valid = config.swatches.some((s) => s.code === layer.defaultColorCode);
      state.selections[productId][layer.id] = valid ? layer.defaultColorCode : fallbackCode;
    });
    syncKeySelections(productId);
    syncBaseSelections(productId);
  }

  function syncKeySelections(productId) {
    const prod = config.products[productId];
    if (!prod || !['style1', 'style2'].includes(prod.renderType)) return;
    const count = prod.renderType === 'style1' ? (state.buttonCountByProduct[productId] || 1) : getStyle2KeyTexts(productId).length;
    const previous = state.keySelections[productId] || [];
    state.keySelections[productId] = Array.from({ length: count }, (_, i) =>
      config.swatches.some((swatch) => swatch.code === previous[i]) ? previous[i] : state.selections[productId].buttonCap
    );
  }

  function syncBaseSelections(productId) {
    const prod = config.products[productId];
    if (!prod || !['style1', 'style2'].includes(prod.renderType)) return;
    const count = prod.renderType === 'style1' ? (state.buttonCountByProduct[productId] || 1) : getStyle2KeyTexts(productId).length;
    const previous = state.baseSelections[productId] || [];
    state.baseSelections[productId] = Array.from({ length: count }, (_, i) =>
      config.swatches.some((swatch) => swatch.code === previous[i]) ? previous[i] : state.selections[productId].buttonShell
    );
  }

  function getNameplateInitial(productId) {
    const prod = config.products[productId];
    if (!prod) return 'J';
    const source = state.textByProduct[productId] || prod.textConfig.defaultText || 'J';
    return firstKeyText(source).toLocaleUpperCase() || 'J';
  }

  productIds.forEach((pid) => {
    const prod = config.products[pid];
    const editableLayers = getEditableControlLayers(prod);
    state.activeLayerByProduct[pid] = ['style1', 'style2'].includes(prod.renderType)
      ? (editableLayers.find((layer) => layer.id === 'buttonCap')?.id || editableLayers[0]?.id)
      : (editableLayers[0]?.id || prod.layers[0]?.id);
    state.textByProduct[pid] = prod.textConfig.defaultText || '';
    state.initialByProduct[pid] = getNameplateInitial(pid);
    state.activeKeyIndexByProduct[pid] = null;
    state.keyColorModeByProduct[pid] = 'uniform';
    state.baseColorModeByProduct[pid] = 'uniform';
    state.buttonCountByProduct[pid] = 1;
    state.buttonTextsByProduct[pid] = [state.initialByProduct[pid]];
    initDefaultSelections(pid);
  });

  // Parse URL query state if opened via a shared link (?p=style1&t=Justin&c=...)
  function applyUrlParams() {
    try {
      const params = new URLSearchParams(window.location.search);
      const p = params.get('p');
      if (p && config.products[p]) {
        state.activeProductId = p;
      }
      const targetProd = state.activeProductId;
      const t = params.get('t');
      if (t !== null) {
        const maxLen = config.products[targetProd].textConfig.maxLength || 12;
        state.textByProduct[targetProd] = t.slice(0, maxLen);
      }
      const initial = params.get('i');
      if (targetProd === 'style1' && initial !== null) {
        state.initialByProduct[targetProd] = firstKeyText(initial).toLocaleUpperCase() || getNameplateInitial(targetProd);
      }
      const buttonCount = Number(params.get('n'));
      if (targetProd === 'style1' && Number.isFinite(buttonCount)) {
        state.buttonCountByProduct[targetProd] = Math.max(1, Math.min(6, Math.round(buttonCount)));
      }
      if (targetProd === 'style1') {
        const count = state.buttonCountByProduct[targetProd] || 1;
        const keyTexts = params.get('q');
        let parsedTexts = [];
        if (keyTexts !== null) {
          try {
            const decoded = JSON.parse(keyTexts);
            parsedTexts = Array.isArray(decoded) ? decoded.map(firstKeyText) : splitKeyTexts(keyTexts);
          } catch {
            parsedTexts = keyTexts.split(',').map(firstKeyText);
          }
        }
        state.buttonTextsByProduct[targetProd] = Array.from({ length: count }, (_, index) => parsedTexts[index] || state.initialByProduct[targetProd] || 'J');
        state.initialByProduct[targetProd] = state.buttonTextsByProduct[targetProd][0] || 'J';
      }
      const c = params.get('c');
      if (c) {
        c.split(',').forEach((pair) => {
          const [layerId, code] = pair.split(':');
          if (layerId && code && state.selections[targetProd].hasOwnProperty(layerId)) {
            if (config.swatches.some((s) => s.code === code)) {
              state.selections[targetProd][layerId] = code;
            }
          }
        });
      }
      const b = params.get('b');
      if (['style1', 'style2'].includes(targetProd) && b) {
        state.baseSelections[targetProd] = b.split(',').map((code) =>
          config.swatches.some((swatch) => swatch.code === code) ? code : state.selections[targetProd].buttonShell
        ).slice(0, targetProd === 'style1' ? 6 : config.products[targetProd].textConfig.maxLength);
        state.activeLayerByProduct[targetProd] = 'buttonShell';
        state.baseColorModeByProduct[targetProd] = 'individual';
        state.activeKeyIndexByProduct[targetProd] = 0;
      }
      const k = params.get('k');
      if (['style1', 'style2'].includes(targetProd) && k) {
        state.keySelections[targetProd] = k.split(',').map((code) =>
          config.swatches.some((swatch) => swatch.code === code) ? code : state.selections[targetProd].buttonCap
        ).slice(0, targetProd === 'style1' ? 6 : config.products[targetProd].textConfig.maxLength);
        state.activeLayerByProduct[targetProd] = 'buttonCap';
        state.keyColorModeByProduct[targetProd] = 'individual';
        state.activeKeyIndexByProduct[targetProd] = 0;
      }
    } catch (err) {
      // Ignore malformed query strings
    }
  }
  applyUrlParams();

  // DOM References
  const els = {
    catalogModeBadge: document.getElementById('catalog-mode-badge'),
    demoNoticeBar: document.getElementById('demo-notice-bar'),
    previewAssetTag: document.getElementById('preview-asset-tag'),
    previewColorCodes: document.getElementById('preview-color-codes'),
    swatchCatalogTag: document.getElementById('swatch-catalog-tag'),
    productTabs: document.querySelectorAll('.product-tab'),
    previewStage: document.getElementById('preview-stage'),
    previewCanvas: document.getElementById('product-preview-canvas'),
    previewLoading: document.getElementById('preview-loading'),
    previewProductLabel: document.getElementById('preview-product-label'),
    bgDots: document.querySelectorAll('.bg-dot'),
    randomizeBtn: document.getElementById('randomize-btn'),
    resetProductBtn: document.getElementById('reset-product-btn'),
    textInput: document.getElementById('custom-text-input'),
    style1KeyTextGroup: document.getElementById('style1-key-text-group'),
    style1KeyTextFields: document.getElementById('style1-key-text-fields'),
    style1KeyCountGroup: document.getElementById('style1-key-count-group'),
    style1KeyCountValue: document.getElementById('style1-key-count-value'),
    style1KeyCountMinus: document.getElementById('style1-key-count-minus'),
    style1KeyCountPlus: document.getElementById('style1-key-count-plus'),
    clearTextBtn: document.getElementById('clear-text-btn'),
    textCounter: document.getElementById('text-counter'),
    textDerivedInfo: document.getElementById('text-derived-info'),
    textHelper: document.getElementById('text-helper'),
    textWarning: document.getElementById('text-warning'),
    componentTabs: document.getElementById('component-tabs'),
    keyColorSelector: document.getElementById('key-color-selector'),
    keyColorHint: document.getElementById('key-color-hint'),
    activeComponentBar: document.getElementById('active-component-bar'),
    contrastWarning: document.getElementById('contrast-warning'),
    swatchGrid: document.getElementById('swatch-grid'),
    specSummaryList: document.getElementById('spec-summary-list'),
    specPlaintext: document.getElementById('spec-plaintext'),
    downloadPngBtn: document.getElementById('download-png-btn'),
    copySpecBtn: document.getElementById('copy-spec-btn'),
    includeSpecCheckbox: document.getElementById('include-spec-checkbox'),
    copyShareLinkBtn: document.getElementById('copy-share-link-btn'),
    toast: document.getElementById('studio-toast'),
    // Setup modal
    openSetupBtn: document.getElementById('open-setup-btn'),
    noticeSetupLink: document.getElementById('notice-setup-link'),
    loginModal: document.getElementById('admin-login-modal'),
    loginForm: document.getElementById('admin-login-form'),
    loginUsername: document.getElementById('admin-username-input'),
    loginPassword: document.getElementById('admin-password-input'),
    loginError: document.getElementById('admin-login-error'),
    closeLoginBtn: document.getElementById('close-login-btn'),
    cancelLoginBtn: document.getElementById('cancel-login-btn'),
    logoutBtn: document.getElementById('admin-logout-btn'),
    setupModal: document.getElementById('setup-modal'),
    closeSetupBtn: document.getElementById('close-setup-btn'),
    doneSetupBtn: document.getElementById('done-setup-btn'),
    modalTabs: document.querySelectorAll('.modal-tab'),
    modalPanes: document.querySelectorAll('.modal-tab-pane'),
    catalogModeSelect: document.getElementById('catalog-mode-select'),
    swatchEditorList: document.getElementById('swatch-editor-list'),
    addSwatchBtn: document.getElementById('add-swatch-btn'),
    bulkSwatchInput: document.getElementById('bulk-swatch-input'),
    applyBulkSwatchesBtn: document.getElementById('apply-bulk-swatches-btn'),
    assetProdBtns: document.querySelectorAll('.asset-prod-btn'),
    assetEditorList: document.getElementById('asset-editor-list'),
    defaultProdBtns: document.querySelectorAll('.default-prod-btn'),
    defaultColorEditorList: document.getElementById('default-color-editor-list'),
    textPlacementEditor: document.getElementById('text-placement-editor'),
    exportConfigJsonBtn: document.getElementById('export-config-json-btn'),
    resetAllConfigBtn: document.getElementById('reset-all-config-btn')
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('show');
    }, 2400);
  }

  function getSwatchesByCode() {
    const map = {};
    config.swatches.forEach((s) => {
      map[s.code] = s;
    });
    return map;
  }

  function getActiveProduct() {
    return config.products[state.activeProductId];
  }

  function getOrderedControlLayers(product) {
    return [...product.layers].sort((a, b) => (a.controlOrder || 99) - (b.controlOrder || 99));
  }

  function getEditableControlLayers(product) {
    return getOrderedControlLayers(product).filter((layer) => !layer.fixedHex);
  }

  function getLayerSwatch(product, layer) {
    if (layer.fixedHex) {
      return {
        code: '',
        name: layer.fixedName || '固定色',
        nameZh: '',
        hex: layer.fixedHex,
        fixed: true
      };
    }
    const code = state.selections[product.id][layer.id];
    return getSwatchesByCode()[code] || config.swatches[0];
  }

  function hasCustomAssets(product) {
    return product.layers.some((l) => Boolean(l.customDataUrl));
  }

  function updateCatalogLabels() {
    const isProd = config.catalogMode === 'production';
    const prod = getActiveProduct();
    const customImgUsed = hasCustomAssets(prod);

    if (isProd) {
      els.catalogModeBadge.textContent = config.catalogTitle || 'PANCHROMA MATTE PLA';
      els.catalogModeBadge.classList.add('production');
      els.demoNoticeBar.classList.add('hidden');
      els.swatchCatalogTag.textContent = `${config.catalogTitle || 'PANCHROMA MATTE PLA'} (${config.swatches.length}色)`;
    } else {
      els.catalogModeBadge.textContent = 'DEMO · Sample Assets';
      els.catalogModeBadge.classList.remove('production');
      els.demoNoticeBar.classList.remove('hidden');
      els.swatchCatalogTag.textContent = 'Sample Swatches (Demo)';
    }

    els.previewAssetTag.textContent = prod.isProcedural
      ? '即時 2D 立體預覽'
      : (customImgUsed ? 'Custom 2D Layers' : 'Sample 2D Layers');
    els.catalogModeSelect.value = config.catalogMode;
  }

  function renderProductSwitcher() {
    els.productTabs.forEach((btn) => {
      const isActive = btn.dataset.product === state.activeProductId;
      btn.classList.toggle('active', isActive);
    });
    const prod = getActiveProduct();
    const prefix = prod.styleNumber ? `${prod.styleNumber} · ` : '';
    els.previewProductLabel.textContent = `${prefix}${prod.nameZh} (${prod.name})`;
  }

  function renderTextInput() {
    const prod = getActiveProduct();
    const tc = prod.textConfig;
    const val = state.textByProduct[prod.id] ?? '';
    const buttonCount = state.buttonCountByProduct[prod.id] || 1;
    const keyTexts = Array.from({ length: buttonCount }, (_, index) => state.buttonTextsByProduct[prod.id]?.[index] || state.initialByProduct[prod.id] || 'J');

    if (els.style1KeyTextGroup) els.style1KeyTextGroup.classList.toggle('hidden', prod.renderType !== 'style1');
    if (els.style1KeyCountGroup) els.style1KeyCountGroup.classList.toggle('hidden', prod.renderType !== 'style1');
    if (els.style1KeyCountValue) els.style1KeyCountValue.textContent = `${buttonCount} 顆`;
    if (els.style1KeyCountMinus) els.style1KeyCountMinus.disabled = buttonCount <= 1;
    if (els.style1KeyCountPlus) els.style1KeyCountPlus.disabled = buttonCount >= 6;

    els.textInput.maxLength = tc.maxLength * 8;
    els.textInput.placeholder = tc.placeholder;
    els.textInput.setAttribute('autocapitalize', prod.renderType === 'style2' ? 'off' : (tc.uppercaseOnly ? 'characters' : 'words'));
    if (els.textInput.value !== val) {
      els.textInput.value = val;
    }
    els.textCounter.textContent = `${splitGraphemes(val).length} / ${tc.maxLength}`;
    els.textHelper.textContent = prod.renderType === 'style1'
      ? '輸入英文名字供名牌顯示；下方可逐顆設定按鍵文字。'
      : prod.renderType === 'style2'
        ? '輸入按鍵文字，可使用中文、英文字母或鍵盤符號；每個字元會自動生成一顆連排按鍵。'
        : tc.hint;

    if (els.textDerivedInfo) {
      const clean = val.trim();
      if (prod.renderType === 'style1') {
        const displayName = clean || tc.defaultText;
        els.textDerivedInfo.innerHTML = `
          <span class="derived-chip">名牌文字：<strong>${escapeHtml(displayName)}</strong></span>
          <span class="derived-chip">按鍵文字：<strong>${escapeHtml(keyTexts.join(' · '))}</strong></span>
        `;
      } else if (prod.renderType === 'style2') {
        const letters = getStyle2KeyTexts(prod.id);
        els.textDerivedInfo.innerHTML = `
          <span class="derived-chip">共 <strong>${letters.length}</strong> 顆連排按鍵：<strong>${escapeHtml(letters.join(' · '))}</strong></span>
        `;
      } else {
        els.textDerivedInfo.innerHTML = '';
      }
    }

    const hasNonAscii = /[^\x20-\x7E]/.test(val);
    if (hasNonAscii) {
      els.textWarning.textContent = '中文與符號可輸入；特殊字形的預覽效果依裝置字型支援為準。';
      els.textWarning.classList.remove('hidden');
    } else {
      els.textWarning.classList.add('hidden');
    }
  }

  function renderStyle1KeyTextFields(product = getActiveProduct()) {
    if (product.renderType !== 'style1' || !els.style1KeyTextFields) return;
    const count = state.buttonCountByProduct[product.id] || 1;
    const values = state.buttonTextsByProduct[product.id] || [];
    state.buttonTextsByProduct[product.id] = Array.from({ length: count }, (_, index) => values[index] || state.initialByProduct[product.id] || 'J');
    els.style1KeyTextFields.innerHTML = state.buttonTextsByProduct[product.id].map((char, index) => `
      <div class="style1-key-text-field">
        <label for="style1-key-text-${index}">按鍵 ${index + 1}</label>
        <input id="style1-key-text-${index}" type="text" maxlength="8" value="${escapeHtml(char)}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="按鍵 ${index + 1} 文字">
      </div>
    `).join('');
    els.style1KeyTextFields.querySelectorAll('input').forEach((input, index) => {
      input.addEventListener('input', () => {
        const char = firstKeyText(input.value);
        state.buttonTextsByProduct[product.id][index] = char;
        if (input.value !== char) input.value = char;
        state.initialByProduct[product.id] = state.buttonTextsByProduct[product.id][0] || 'J';
        renderTextInput();
        renderComponentTabs();
        renderActiveComponentBar();
        renderSwatchGrid();
        renderSpecification();
        schedulePreviewRender();
      });
    });
  }

  function renderComponentTabs() {
    const prod = getActiveProduct();
    const swatchesByCode = getSwatchesByCode();
    const hasPerKeyColors = ['style1', 'style2'].includes(prod.renderType);
    const ordered = getEditableControlLayers(prod).filter((layer) => !(hasPerKeyColors && ['buttonShell', 'buttonCap'].includes(layer.id)));
    const activeLayerId = state.activeLayerByProduct[prod.id];
    const showKeySelector = hasPerKeyColors;
    const isEditingKeycap = activeLayerId === 'buttonCap';
    const isEditingIndividualKey = hasPerKeyColors && activeLayerId === 'buttonCap'
      ? state.keyColorModeByProduct[prod.id] === 'individual'
      : hasPerKeyColors && activeLayerId === 'buttonShell' && state.baseColorModeByProduct[prod.id] === 'individual';
    if (els.keyColorHint) {
      els.keyColorHint.classList.toggle('hidden', !hasPerKeyColors);
      els.keyColorHint.textContent = isEditingIndividualKey
        ? '個別選色：先選字母按鍵，再點選色票。備註：鍵帽文字統一為白色。'
        : '備註：鍵帽文字統一為白色。';
    }
    if (els.keyColorSelector) els.keyColorSelector.classList.toggle('hidden', !showKeySelector);
    if (els.keyColorSelector) els.keyColorSelector.innerHTML = '';

    els.componentTabs.innerHTML = '';
    ordered.forEach((layer) => {
      const code = state.selections[prod.id][layer.id];
      const swatch = swatchesByCode[code] || config.swatches[0];
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = layer.id === activeLayerId;
      btn.className = (['buttonShell', 'buttonCap'].includes(layer.id) ? 'key-color-choice base-color-display' : 'component-pill') + (active ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      if (['buttonShell', 'buttonCap'].includes(layer.id)) {
        const label = document.createElement('span');
        label.className = 'base-color-label';
        label.textContent = '底座顏色：';
        els.componentTabs.appendChild(label);
        btn.innerHTML = `
          <span class="pill-swatch-dot" style="background:${swatch ? swatch.hex : '#ccc'}"></span>
          <span class="pill-code">#${swatch?.code || '--'} ${swatch?.name || ''}</span>
        `;
      } else {
        btn.innerHTML = `
          <span class="pill-swatch-dot" style="background:${swatch ? swatch.hex : '#ccc'}"></span>
          <span>${layer.label} <span style="opacity:0.78;font-weight:500;">${layer.labelZh}</span></span>
          <span class="pill-code">#${swatch ? swatch.code : '--'}</span>
        `;
      }
      btn.addEventListener('click', () => {
        state.activeKeyIndexByProduct[prod.id] = null;
        state.activeLayerByProduct[prod.id] = layer.id;
        renderComponentTabs();
        renderActiveComponentBar();
        renderSwatchGrid();
      });
      els.componentTabs.appendChild(btn);
    });
    if (showKeySelector && els.keyColorSelector) {
      const chars = prod.renderType === 'style1'
        ? (state.buttonTextsByProduct[prod.id] || []).slice(0, state.buttonCountByProduct[prod.id] || 1)
        : getStyle2KeyTexts(prod.id);
      const addModeRow = (layerId, labelText, mode, selectionArray, modeStateKey) => {
        const isActiveLayer = activeLayerId === layerId;
        const currentSwatch = swatchesByCode[state.selections[prod.id][layerId]] || config.swatches[0];
        const modeRow = document.createElement('div');
        modeRow.className = 'key-color-mode-row';
        const modeLabel = document.createElement('strong');
        modeLabel.className = 'key-color-mode-label';
        modeLabel.textContent = labelText;
        modeRow.appendChild(modeLabel);

        const uniformButton = document.createElement('button');
        uniformButton.type = 'button';
        uniformButton.className = 'key-color-choice key-color-mode-choice' + (isActiveLayer && mode === 'uniform' ? ' active' : '');
        uniformButton.innerHTML = `<span>統一顏色</span><span class="pill-swatch-dot" style="background:${currentSwatch?.hex || '#ccc'}"></span><span class="key-color-mode-value">${currentSwatch ? `#${currentSwatch.code} ${currentSwatch.name}` : ''}</span>`;
        uniformButton.addEventListener('click', () => {
          state.activeLayerByProduct[prod.id] = layerId;
          state[modeStateKey][prod.id] = 'uniform';
          state.activeKeyIndexByProduct[prod.id] = null;
          state[selectionArray][prod.id] = (state[selectionArray][prod.id] || []).map(() => state.selections[prod.id][layerId]);
          renderComponentTabs();
          renderActiveComponentBar();
          renderSwatchGrid();
        });
        modeRow.appendChild(uniformButton);

        const orLabel = document.createElement('span');
        orLabel.className = 'key-color-or-label';
        orLabel.textContent = '或';
        modeRow.appendChild(orLabel);

        const individualButton = document.createElement('button');
        individualButton.type = 'button';
        individualButton.className = 'key-color-choice key-color-mode-choice' + (isActiveLayer && mode === 'individual' ? ' active' : '');
        individualButton.textContent = '個別選色';
        individualButton.addEventListener('click', () => {
          state.activeLayerByProduct[prod.id] = layerId;
          state[modeStateKey][prod.id] = 'individual';
          if (state.activeKeyIndexByProduct[prod.id] == null) state.activeKeyIndexByProduct[prod.id] = 0;
          renderComponentTabs();
          renderActiveComponentBar();
          renderSwatchGrid();
        });
        modeRow.appendChild(individualButton);
        els.keyColorSelector.appendChild(modeRow);

        if (isActiveLayer && mode === 'individual') {
          const keyRow = document.createElement('div');
          keyRow.className = 'key-color-letter-row';
          chars.forEach((char, index) => {
            const code = state[selectionArray][prod.id]?.[index] || state.selections[prod.id][layerId];
            const swatch = swatchesByCode[code] || config.swatches[0];
            const btn = document.createElement('button');
            const active = state.activeKeyIndexByProduct[prod.id] === index;
            btn.type = 'button';
            btn.className = 'key-color-choice' + (active ? ' active' : '');
            btn.innerHTML = `<span class="pill-swatch-dot" style="background:${swatch?.hex || '#ccc'}"></span><span>${index + 1} · ${escapeHtml(char)}</span>`;
            btn.addEventListener('click', () => {
              state.activeLayerByProduct[prod.id] = layerId;
              state.activeKeyIndexByProduct[prod.id] = index;
              renderComponentTabs();
              renderActiveComponentBar();
              renderSwatchGrid();
            });
            keyRow.appendChild(btn);
          });
          els.keyColorSelector.appendChild(keyRow);
        }
      };

      addModeRow('buttonShell', '底座顏色：', state.baseColorModeByProduct[prod.id] || 'uniform', 'baseSelections', 'baseColorModeByProduct');
      addModeRow('buttonCap', '鍵帽顏色：', state.keyColorModeByProduct[prod.id] || 'uniform', 'keySelections', 'keyColorModeByProduct');
    }
  }

  function renderActiveComponentBar() {
    const prod = getActiveProduct();
    const activeLayerId = state.activeLayerByProduct[prod.id];
    const editableLayers = getEditableControlLayers(prod);
    const activeLayer = editableLayers.find((l) => l.id === activeLayerId) || editableLayers[0] || prod.layers[0];
    const activeKeyIndex = state.activeKeyIndexByProduct[prod.id];
    const keyChars = prod.renderType === 'style1'
      ? state.buttonTextsByProduct[prod.id] || []
      : getStyle2KeyTexts(prod.id);
    const activeLayerCode = activeLayerId === 'buttonShell' && activeKeyIndex != null
      ? state.baseSelections[prod.id]?.[activeKeyIndex] || state.selections[prod.id].buttonShell
      : activeLayerId === 'buttonCap' && activeKeyIndex != null
        ? state.keySelections[prod.id]?.[activeKeyIndex] || state.selections[prod.id].buttonCap
        : null;
    const swatch = activeKeyIndex == null
      ? getLayerSwatch(prod, activeLayer)
      : (getSwatchesByCode()[activeLayerCode] || config.swatches[0]);

    const activeLabel = ['style1', 'style2'].includes(prod.renderType)
      ? (activeKeyIndex == null
          ? (activeLayerId === 'buttonCap'
              ? `編輯：鍵帽顏色（${state.keyColorModeByProduct[prod.id] === 'individual' ? '個別' : '統一'}）`
              : `編輯：底座顏色（${state.baseColorModeByProduct[prod.id] === 'individual' ? '個別' : '統一'}）`)
          : `編輯：按鍵 ${activeKeyIndex + 1} · ${keyChars[activeKeyIndex]} ${activeLayerId === 'buttonCap' ? '鍵帽' : '底座'}顏色`)
      : `Editing: ${activeLayer.label} (${activeLayer.labelZh})`;
    els.activeComponentBar.innerHTML = `
      <span class="active-comp-left">${escapeHtml(activeLabel)}</span>
      <span class="active-comp-right">
        <span class="active-comp-chip" style="background:${swatch ? swatch.hex : '#ccc'}"></span>
        <span>${swatch.fixed ? `${swatch.name} ${swatch.hex}` : `#${swatch.code} ${swatch.name}`}</span>
      </span>
    `;

    // Contrast warning check
    let warningMsg = '';
    if (Array.isArray(prod.contrastPairs)) {
      for (const pair of prod.contrastPairs) {
        const fgLayer = prod.layers.find((layer) => layer.id === pair.fg);
        const bgLayer = prod.layers.find((layer) => layer.id === pair.bg);
        const fgSwatch = fgLayer && getLayerSwatch(prod, fgLayer);
        const bgSwatch = bgLayer && getLayerSwatch(prod, bgLayer);
        if (fgSwatch && bgSwatch && isLowContrast(fgSwatch.hex, bgSwatch.hex)) {
          const fgLabel = fgSwatch.fixed ? fgSwatch.name : `#${fgSwatch.code}`;
          const bgLabel = bgSwatch.fixed ? bgSwatch.name : `#${bgSwatch.code}`;
          warningMsg = `Contrast tip: ${pair.label} colors (${fgLabel} & ${bgLabel}) are very similar — text may be hard to read.`;
          break;
        }
      }
    }
    if (warningMsg) {
      els.contrastWarning.textContent = warningMsg;
      els.contrastWarning.classList.remove('hidden');
    } else {
      els.contrastWarning.classList.add('hidden');
    }
  }

  function renderSwatchGrid() {
    const prod = getActiveProduct();
    const activeLayerId = state.activeLayerByProduct[prod.id];
    const activeKeyIndex = state.activeKeyIndexByProduct[prod.id];
    const activeSelections = activeLayerId === 'buttonShell' ? state.baseSelections[prod.id] : state.keySelections[prod.id];
    const currentCode = activeKeyIndex == null
      ? state.selections[prod.id][activeLayerId]
      : (activeSelections?.[activeKeyIndex] || state.selections[prod.id][activeLayerId]);

    els.swatchGrid.innerHTML = '';
    config.swatches.forEach((swatch) => {
      const isSelected = swatch.code === currentCode;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-tile' + (isSelected ? ' selected' : '');
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
      btn.innerHTML = `
        <span class="swatch-check" aria-hidden="true">✓</span>
        <div class="swatch-top-row">
          <span class="swatch-circle" style="background:${swatch.hex}"></span>
          <span class="swatch-code">#${swatch.code}</span>
        </div>
        <span class="swatch-name">${swatch.name}</span>
        ${swatch.nameZh ? `<span class="swatch-name-zh">${swatch.nameZh}</span>` : ''}
      `;
      btn.addEventListener('click', () => {
        if (activeKeyIndex == null) {
          state.selections[prod.id][activeLayerId] = swatch.code;
          if (['style1', 'style2'].includes(prod.renderType) && activeLayerId === 'buttonCap') {
            state.keySelections[prod.id] = (state.keySelections[prod.id] || []).map(() => swatch.code);
          }
          if (['style1', 'style2'].includes(prod.renderType) && activeLayerId === 'buttonShell') {
            state.baseSelections[prod.id] = (state.baseSelections[prod.id] || []).map(() => swatch.code);
          }
        } else if (activeLayerId === 'buttonShell') state.baseSelections[prod.id][activeKeyIndex] = swatch.code;
        else state.keySelections[prod.id][activeKeyIndex] = swatch.code;
        renderComponentTabs();
        renderActiveComponentBar();
        renderSwatchGrid();
        renderSpecification();
        schedulePreviewRender();
      });
      els.swatchGrid.appendChild(btn);
    });
  }

  function buildPlaintextSpec() {
    const prod = getActiveProduct();
    const ordered = getOrderedControlLayers(prod).filter((layer) => !(['style1', 'style2'].includes(prod.renderType) && ['buttonShell', 'buttonCap'].includes(layer.id)));
    const enteredText = (state.textByProduct[prod.id] || '').trim() || '(None)';
    const paletteTag = config.catalogMode === 'production'
      ? 'Color Specification'
      : 'Color Specification (Sample Swatches Demo)';

    const styleTitle = prod.styleNumber ? `${prod.styleNumber}：${prod.nameZh} (${prod.name})` : `${prod.name} (${prod.nameZh})`;
    const lines = [
      `[ZERONE Color Studio]`,
      `款式 Style: ${styleTitle}`,
      `客製名稱 Name: ${enteredText}`
    ];

    if (prod.renderType === 'style1') {
      const keyTexts = state.buttonTextsByProduct[prod.id] || [state.initialByProduct[prod.id] || 'J'];
      if (enteredText !== '(None)') lines.push(`按鍵文字 Key letters: ${keyTexts.join(' · ')}`);
      lines.push(`按鍵顆數 Button count: ${state.buttonCountByProduct[prod.id] || 1} 顆（底座與鍵帽配色統一；鍵帽文字白色）`);
    } else if (prod.renderType === 'style2' && enteredText !== '(None)') {
      const letters = getStyle2KeyTexts(prod.id);
      lines.push(`按鍵顆數 Keys: ${letters.length} 顆 (${letters.join('-')})`);
    }

    lines.push(`--- ${paletteTag} ---`);

    ordered.forEach((layer) => {
      if (layer.fixedHex) {
        lines.push(`• ${layer.labelZh} (${layer.label}): ${layer.fixedName || '固定白色'} ${layer.fixedHex}`);
        return;
      }
      const code = state.selections[prod.id][layer.id];
      const sw = getSwatchesByCode()[code] || { code, name: 'Unknown', nameZh: '' };
      const zhPart = sw.nameZh ? ` (${sw.nameZh})` : '';
      lines.push(`• ${layer.labelZh} (${layer.label}): #${sw.code} ${sw.name}${zhPart}`);
    });
    if (['style1', 'style2'].includes(prod.renderType)) {
      const letters = prod.renderType === 'style1'
        ? (state.buttonTextsByProduct[prod.id] || []).slice(0, state.buttonCountByProduct[prod.id] || 1)
        : getStyle2KeyTexts(prod.id);
      const swatchesByCode = getSwatchesByCode();
      letters.forEach((char, index) => {
        const baseCode = state.baseSelections[prod.id]?.[index] || state.selections[prod.id].buttonShell;
        const baseSwatch = swatchesByCode[baseCode];
        if (baseSwatch) lines.push(`• 按鍵 ${index + 1} ${char} 底座: #${baseSwatch.code} ${baseSwatch.name}${baseSwatch.nameZh ? ` (${baseSwatch.nameZh})` : ''}`);
        const capCode = state.keySelections[prod.id]?.[index] || state.selections[prod.id].buttonCap;
        const capSwatch = swatchesByCode[capCode];
        if (capSwatch) lines.push(`• 按鍵 ${index + 1} ${char} 鍵帽: #${capSwatch.code} ${capSwatch.name}${capSwatch.nameZh ? ` (${capSwatch.nameZh})` : ''}`);
      });
    }

    return lines.join('\n');
  }

  function renderSpecification() {
    const prod = getActiveProduct();
    const swatchesByCode = getSwatchesByCode();
    const ordered = getOrderedControlLayers(prod).filter((layer) => !(['style1', 'style2'].includes(prod.renderType) && ['buttonShell', 'buttonCap'].includes(layer.id)));

    els.specSummaryList.innerHTML = '';
    ordered.forEach((layer) => {
      const code = state.selections[prod.id][layer.id];
      const sw = layer.fixedHex
        ? { code: '', name: layer.fixedName || '固定白色', nameZh: '', hex: layer.fixedHex, fixed: true }
        : (swatchesByCode[code] || { code, name: 'Unknown', nameZh: '', hex: '#ccc' });
      const row = document.createElement('div');
      row.className = 'spec-row';
      row.innerHTML = `
        <span class="spec-dot" style="background:${sw.hex}"></span>
        <div class="spec-row-info">
          <div class="spec-row-part">${layer.label} · ${layer.labelZh}</div>
          <div class="spec-row-val">${sw.fixed ? `${sw.name} ${sw.hex}` : `#${sw.code} ${sw.name} ${sw.nameZh || ''}`}</div>
        </div>
      `;
      els.specSummaryList.appendChild(row);
    });
    if (prod.renderType === 'style1') {
      const count = state.buttonCountByProduct[prod.id] || 1;
      const row = document.createElement('div');
      row.className = 'spec-row';
      row.innerHTML = `<span class="spec-dot" style="background:var(--brand-orange-soft);color:var(--brand-orange-hover);display:grid;place-items:center;font-weight:800;">${count}</span><div class="spec-row-info"><div class="spec-row-part">按鍵顆數 · Button Count</div><div class="spec-row-val">${count} 顆（文字可個別設定；底座與鍵帽顏色可統一或逐顆設定，文字白色）</div></div>`;
      els.specSummaryList.appendChild(row);
    }
    if (['style1', 'style2'].includes(prod.renderType)) {
      const letters = prod.renderType === 'style1'
        ? (state.buttonTextsByProduct[prod.id] || []).slice(0, state.buttonCountByProduct[prod.id] || 1)
        : getStyle2KeyTexts(prod.id);
      letters.forEach((char, index) => {
        [
          { label: '底座', code: state.baseSelections[prod.id]?.[index] || state.selections[prod.id].buttonShell },
          { label: '鍵帽', code: state.keySelections[prod.id]?.[index] || state.selections[prod.id].buttonCap }
        ].forEach((item) => {
          const sw = swatchesByCode[item.code] || { code: item.code, name: 'Unknown', nameZh: '', hex: '#ccc' };
          const row = document.createElement('div');
          row.className = 'spec-row';
          row.innerHTML = `<span class="spec-dot" style="background:${sw.hex}"></span><div class="spec-row-info"><div class="spec-row-part">按鍵 ${index + 1} · ${escapeHtml(char)} ${item.label}</div><div class="spec-row-val">#${sw.code} ${sw.name} ${sw.nameZh || ''}</div></div>`;
          els.specSummaryList.appendChild(row);
        });
      });
    }

    els.specPlaintext.textContent = buildPlaintextSpec();
    renderPreviewColorCodes();
  }

  function renderPreviewColorCodes() {
    if (!els.previewColorCodes) return;
    const prod = getActiveProduct();
    const swatchesByCode = getSwatchesByCode();
    const rows = [];
    const addRow = (label, entries) => {
      const uniqueCodes = new Set(entries.map((entry) => entry.code));
      const compact = uniqueCodes.size === 1;
      const items = compact
        ? [{ code: entries[0]?.code, label: `#${entries[0]?.code} 統一` }]
        : entries.map((entry) => ({ code: entry.code, label: `${entry.keyLabel} · #${entry.code}` }));
      rows.push(`<div class="studio-preview-color-row"><strong class="studio-preview-color-label">${escapeHtml(label)}</strong><span class="studio-preview-color-values">${items.map((item) => {
        const swatch = swatchesByCode[item.code] || config.swatches[0];
        return `<span class="studio-preview-color-item"><span class="pill-swatch-dot" style="background:${swatch.hex}"></span>${escapeHtml(item.label)}</span>`;
      }).join('')}</span></div>`);
    };

    if (prod.renderType === 'style1') {
      const nameplate = swatchesByCode[state.selections[prod.id].nameplateText] || config.swatches[0];
      rows.push(`<div class="studio-preview-color-row"><strong class="studio-preview-color-label">名牌文字</strong><span class="studio-preview-color-values"><span class="studio-preview-color-item"><span class="pill-swatch-dot" style="background:${nameplate.hex}"></span>#${nameplate.code}</span></span></div>`);
    }

    if (['style1', 'style2'].includes(prod.renderType)) {
      const count = prod.renderType === 'style1'
        ? (state.buttonCountByProduct[prod.id] || 1)
        : getStyle2KeyTexts(prod.id).length;
      const makeEntries = (selection, fallback) => Array.from({ length: count }, (_, index) => ({
        keyLabel: `按鍵 ${index + 1}`,
        code: selection[prod.id]?.[index] || state.selections[prod.id][fallback]
      }));
      addRow('底座', makeEntries(state.baseSelections, 'buttonShell'));
      addRow('鍵帽', makeEntries(state.keySelections, 'buttonCap'));
    } else {
      getEditableControlLayers(prod).filter((layer) => !layer.fixedHex).forEach((layer) => {
        const swatch = swatchesByCode[state.selections[prod.id][layer.id]] || config.swatches[0];
        rows.push(`<div class="studio-preview-color-row"><strong class="studio-preview-color-label">${escapeHtml(layer.labelZh)}</strong><span class="studio-preview-color-values"><span class="studio-preview-color-item"><span class="pill-swatch-dot" style="background:${swatch.hex}"></span>#${swatch.code}</span></span></div>`);
      });
    }

    els.previewColorCodes.innerHTML = `${rows.join('')}<span class="studio-preview-white-note">鍵帽文字：白色</span>`;
  }

  async function schedulePreviewRender() {
    const token = ++state.renderToken;
    const prod = getActiveProduct();
    const swatchesByCode = getSwatchesByCode();
    const text = state.textByProduct[prod.id] || '';

    els.previewLoading.classList.remove('hidden');
    try {
      await global.ZeroneLayerRenderer.renderProductToCanvas(els.previewCanvas, {
        product: prod,
        selections: state.selections[prod.id],
        keySelections: state.keySelections[prod.id],
        baseSelections: state.baseSelections[prod.id],
        initial: state.initialByProduct[prod.id],
        buttonCount: state.buttonCountByProduct[prod.id] || 1,
        buttonTexts: state.buttonTextsByProduct[prod.id],
        text,
        swatchesByCode,
        size: 1000,
        clear: true
      });
    } catch (err) {
      console.error('Preview render error:', err);
      showToast('Error rendering preview layer');
    } finally {
      if (token === state.renderToken) {
        els.previewLoading.classList.add('hidden');
      }
    }
  }

  function renderAll() {
    updateCatalogLabels();
    renderProductSwitcher();
    renderTextInput();
    renderStyle1KeyTextFields();
    renderComponentTabs();
    renderActiveComponentBar();
    renderSwatchGrid();
    renderSpecification();
    schedulePreviewRender();
  }

  // Clipboard Helper with fallback
  async function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (e) {
        // Fallback below
      }
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  function buildShareableUrl() {
    const prod = getActiveProduct();
    const url = new URL(window.location.href);
    url.searchParams.set('p', prod.id);
    url.searchParams.set('t', state.textByProduct[prod.id] || '');
    if (prod.renderType === 'style1') {
      url.searchParams.set('i', state.initialByProduct[prod.id] || 'J');
      url.searchParams.set('n', String(state.buttonCountByProduct[prod.id] || 1));
      url.searchParams.set('q', JSON.stringify(state.buttonTextsByProduct[prod.id] || ['J']));
    }
    const colorPairs = prod.layers.map((l) => `${l.id}:${state.selections[prod.id][l.id]}`).join(',');
    url.searchParams.set('c', colorPairs);
    if (['style1', 'style2'].includes(prod.renderType)) {
      url.searchParams.set('b', (state.baseSelections[prod.id] || []).join(','));
      url.searchParams.set('k', (state.keySelections[prod.id] || []).join(','));
    }
    return url.toString();
  }

  // Event Bindings: Customer Flow
  els.productTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.product;
      if (pid && config.products[pid] && pid !== state.activeProductId) {
        state.activeProductId = pid;
        renderAll();
      }
    });
  });

  els.bgDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      els.bgDots.forEach((d) => d.classList.remove('active'));
      dot.classList.add('active');
      els.previewStage.className = `preview-stage bg-${dot.dataset.bg}`;
    });
  });

  els.textInput.addEventListener('input', () => {
    const prod = getActiveProduct();
    const nextText = splitGraphemes(els.textInput.value).slice(0, prod.textConfig.maxLength).join('');
    state.textByProduct[prod.id] = nextText;
    if (els.textInput.value !== nextText) els.textInput.value = nextText;
    syncKeySelections(prod.id);
    syncBaseSelections(prod.id);
    if (prod.renderType === 'style2') {
      const count = getStyle2KeyTexts(prod.id).length;
      if (state.activeKeyIndexByProduct[prod.id] >= count) {
        const mode = state.activeLayerByProduct[prod.id] === 'buttonShell'
          ? state.baseColorModeByProduct[prod.id]
          : state.keyColorModeByProduct[prod.id];
        state.activeKeyIndexByProduct[prod.id] = mode === 'individual' && count ? 0 : null;
      }
    }
    renderTextInput();
    renderComponentTabs();
    renderActiveComponentBar();
    renderSwatchGrid();
    renderSpecification();
    schedulePreviewRender();
  });

  const changeStyle1ButtonCount = (amount) => {
    const prod = getActiveProduct();
    if (prod.renderType !== 'style1') return;
    const current = state.buttonCountByProduct[prod.id] || 1;
    const nextCount = Math.max(1, Math.min(6, current + amount));
    const currentTexts = state.buttonTextsByProduct[prod.id] || [state.initialByProduct[prod.id] || 'J'];
    state.buttonCountByProduct[prod.id] = nextCount;
    state.buttonTextsByProduct[prod.id] = Array.from({ length: nextCount }, (_, index) => currentTexts[index] || currentTexts[currentTexts.length - 1] || 'J');
    syncKeySelections(prod.id);
    syncBaseSelections(prod.id);
    if (state.activeKeyIndexByProduct[prod.id] >= nextCount) state.activeKeyIndexByProduct[prod.id] = null;
    state.initialByProduct[prod.id] = state.buttonTextsByProduct[prod.id][0] || 'J';
    renderTextInput();
    renderStyle1KeyTextFields(prod);
    renderComponentTabs();
    renderActiveComponentBar();
    renderSwatchGrid();
    renderSpecification();
    schedulePreviewRender();
  };
  els.style1KeyCountMinus.addEventListener('click', () => changeStyle1ButtonCount(-1));
  els.style1KeyCountPlus.addEventListener('click', () => changeStyle1ButtonCount(1));

  els.clearTextBtn.addEventListener('click', () => {
    const prod = getActiveProduct();
    state.textByProduct[prod.id] = '';
    syncKeySelections(prod.id);
    syncBaseSelections(prod.id);
    state.activeKeyIndexByProduct[prod.id] = null;
    state.keyColorModeByProduct[prod.id] = 'uniform';
    els.textInput.focus();
    renderTextInput();
    renderComponentTabs();
    renderActiveComponentBar();
    renderSwatchGrid();
    renderSpecification();
    schedulePreviewRender();
  });

  els.randomizeBtn.addEventListener('click', () => {
    const prod = getActiveProduct();
    const swatches = config.swatches;
    if (swatches.length < 2) return;
    prod.layers.forEach((layer) => {
      if (layer.fixedHex) return;
      const rand = swatches[Math.floor(Math.random() * swatches.length)];
      state.selections[prod.id][layer.id] = rand.code;
    });
    if (['style1', 'style2'].includes(prod.renderType)) {
      const count = prod.renderType === 'style1' ? (state.buttonCountByProduct[prod.id] || 1) : getStyle2KeyTexts(prod.id).length;
      state.keySelections[prod.id] = Array.from({ length: count }, () => state.selections[prod.id].buttonCap);
      state.baseSelections[prod.id] = Array.from({ length: count }, () => state.selections[prod.id].buttonShell);
      state.keyColorModeByProduct[prod.id] = 'uniform';
      state.baseColorModeByProduct[prod.id] = 'uniform';
      state.activeLayerByProduct[prod.id] = 'buttonCap';
      state.activeKeyIndexByProduct[prod.id] = null;
    }
    // Ensure text contrasts with its immediate background
    if (Array.isArray(prod.contrastPairs)) {
      prod.contrastPairs.forEach((pair) => {
        const bgLayer = prod.layers.find((layer) => layer.id === pair.bg);
        const fgLayer = prod.layers.find((layer) => layer.id === pair.fg);
        const bgSw = bgLayer && getLayerSwatch(prod, bgLayer);
        const fgSw = fgLayer && getLayerSwatch(prod, fgLayer);
        if (bgSw && fgSw && isLowContrast(fgSw.hex, bgSw.hex)) {
          const alt = swatches.find((s) => !isLowContrast(s.hex, bgSw.hex));
          if (alt) state.selections[prod.id][pair.fg] = alt.code;
        }
      });
    }
    renderComponentTabs();
    renderActiveComponentBar();
    renderSwatchGrid();
    renderSpecification();
    schedulePreviewRender();
    showToast('Randomized color palette!');
  });

  els.resetProductBtn.addEventListener('click', () => {
    const prod = getActiveProduct();
    state.textByProduct[prod.id] = prod.textConfig.defaultText;
    if (prod.renderType === 'style1') state.buttonCountByProduct[prod.id] = 1;
    state.initialByProduct[prod.id] = prod.renderType === 'style1'
      ? getNameplateInitial(prod.id)
      : state.initialByProduct[prod.id];
    if (prod.renderType === 'style1') state.buttonTextsByProduct[prod.id] = [state.initialByProduct[prod.id]];
    state.activeKeyIndexByProduct[prod.id] = null;
    state.keySelections[prod.id] = [];
    state.baseSelections[prod.id] = [];
    state.keyColorModeByProduct[prod.id] = 'uniform';
    state.baseColorModeByProduct[prod.id] = 'uniform';
    state.activeLayerByProduct[prod.id] = ['style1', 'style2'].includes(prod.renderType) ? 'buttonCap' : getEditableControlLayers(prod)[0]?.id;
    initDefaultSelections(prod.id);
    renderAll();
    showToast('Reset to default design');
  });

  els.copySpecBtn.addEventListener('click', async () => {
    const ok = await copyToClipboard(buildPlaintextSpec());
    showToast(ok ? 'Specification copied! 已複製規格文字' : 'Please select and copy the text box');
  });

  els.copyShareLinkBtn.addEventListener('click', async () => {
    const shareUrl = buildShareableUrl();
    const ok = await copyToClipboard(shareUrl);
    showToast(ok ? 'Shareable design link copied! 已複製分享連結' : 'Could not copy link');
  });

  els.downloadPngBtn.addEventListener('click', async () => {
    const prod = getActiveProduct();
    const swatchesByCode = getSwatchesByCode();
    const text = state.textByProduct[prod.id] || '';
    const includeSpecCard = els.includeSpecCheckbox.checked;

    els.downloadPngBtn.disabled = true;
    try {
      const exportCanvas = await global.ZeroneLayerRenderer.generateExportCanvas({
        product: prod,
        selections: state.selections[prod.id],
        keySelections: state.keySelections[prod.id],
        baseSelections: state.baseSelections[prod.id],
        initial: state.initialByProduct[prod.id],
        buttonCount: state.buttonCountByProduct[prod.id] || 1,
        buttonTexts: state.buttonTextsByProduct[prod.id],
        text,
        swatchesByCode,
        catalogMode: config.catalogMode,
        includeSpecCard
      });

      const safeText = (text.trim() || 'custom').replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `zerone-${prod.id}-${safeText}.png`;

      const triggerDownload = (url, downloadName = filename) => {
        const a = document.createElement('a');
        a.href = url;
        a.download = downloadName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      };

      if (exportCanvas.toBlob) {
        const blob = await new Promise((resolve) => exportCanvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('Could not encode PNG');

        const blobUrl = URL.createObjectURL(blob);
        const isTouchDevice = navigator.maxTouchPoints > 0 || Boolean(global.matchMedia?.('(max-width: 768px)').matches);
        if (isTouchDevice) {
          const dialog = document.getElementById('png-export-dialog');
          const preview = document.getElementById('png-export-preview');
          const closeButton = document.getElementById('png-export-close');
          const oldUrl = dialog.dataset.blobUrl;
          if (oldUrl) URL.revokeObjectURL(oldUrl);

          dialog.dataset.blobUrl = blobUrl;
          preview.src = blobUrl;
          closeButton.onclick = () => dialog.close();
          dialog.onclose = () => {
            preview.removeAttribute('src');
            delete dialog.dataset.blobUrl;
            URL.revokeObjectURL(blobUrl);
          };
          dialog.showModal();
          showToast('請截圖儲存配色預覽');
        } else {
          triggerDownload(blobUrl, filename);
          setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
          showToast('PNG downloaded! 已下載配色圖檔');
        }
      } else {
        triggerDownload(exportCanvas.toDataURL('image/png'));
        showToast('PNG downloaded! 已下載配色圖檔');
      }
    } catch (err) {
      console.error('PNG export failed:', err);
      showToast('Failed to generate PNG');
    } finally {
      els.downloadPngBtn.disabled = false;
    }
  });

  // ==========================================
  // Studio Setup Modal (Swatch & Asset Config)
  // ==========================================

  let setupUnlocked = false;
  let setupSnapshot = null;

  function showLoginModal() {
    els.loginError.classList.add('hidden');
    els.loginError.textContent = '';
    els.loginPassword.value = '';
    els.loginModal.classList.remove('hidden');
    els.loginUsername.focus();
  }

  function closeLoginModal() {
    els.loginModal.classList.add('hidden');
  }

  async function sha256Hex(value) {
    if (!global.crypto?.subtle) throw new Error('Secure crypto API unavailable');
    const bytes = new TextEncoder().encode(value);
    const digest = await global.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function openSetupModal() {
    if (!setupUnlocked) {
      showLoginModal();
      return;
    }
    setupSnapshot = {
      config: deepClone(config),
      state: deepClone(state)
    };
    setupDraftActive = true;
    renderSwatchEditor();
    renderAssetEditor();
    renderDefaultColorPane();
    els.setupModal.classList.remove('hidden');
  }

  function saveSetupDraft() {
    if (!setupDraftActive) return;
    if (!persistConfig(config)) {
      showToast('儲存失敗，未儲存修改仍保留在視窗中');
      return;
    }
    setupSnapshot = {
      config: deepClone(config),
      state: deepClone(state)
    };
    showToast('已儲存修改，後台保持開啟');
  }

  function closeSetupModal() {
    els.setupModal.classList.add('hidden');
    if (setupDraftActive && setupSnapshot) {
      const latestRenderToken = state.renderToken;
      Object.keys(config).forEach((key) => delete config[key]);
      Object.assign(config, deepClone(setupSnapshot.config));
      Object.assign(state, deepClone(setupSnapshot.state));
      state.renderToken = Math.max(state.renderToken, latestRenderToken) + 1;
      global.ZeroneLayerRenderer.clearTintedCache();
      renderAll();
    }
    setupDraftActive = false;
    setupSnapshot = null;
    setupUnlocked = false;
  }

  els.openSetupBtn.addEventListener('click', showLoginModal);
  els.noticeSetupLink.addEventListener('click', showLoginModal);
  els.closeLoginBtn.addEventListener('click', closeLoginModal);
  els.cancelLoginBtn.addEventListener('click', closeLoginModal);
  els.loginModal.addEventListener('click', (e) => {
    if (e.target === els.loginModal) closeLoginModal();
  });
  els.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const expected = config.adminAuth;
    try {
      const enteredHash = await sha256Hex(els.loginPassword.value);
      if (els.loginUsername.value.trim() !== expected.username || enteredHash !== expected.passwordHash) {
        throw new Error('Invalid credentials');
      }
      setupUnlocked = true;
      closeLoginModal();
      openSetupModal();
    } catch (err) {
      els.loginError.textContent = err.message === 'Secure crypto API unavailable'
        ? '此瀏覽器環境無法安全驗證，請透過 localhost 或 HTTPS 開啟。'
        : '帳號或密碼錯誤，請再試一次。';
      els.loginError.classList.remove('hidden');
      els.loginPassword.select();
    }
  });
  els.logoutBtn.addEventListener('click', () => {
    closeSetupModal();
    showToast('未儲存修改已捨棄，已登出後台');
  });
  els.closeSetupBtn.addEventListener('click', closeSetupModal);
  els.doneSetupBtn.addEventListener('click', saveSetupDraft);

  els.modalTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.modalTab;
      els.modalTabs.forEach((t) => t.classList.toggle('active', t === tab));
      els.modalPanes.forEach((pane) => pane.classList.toggle('active', pane.id === `tab-${target}`));
      if (target === 'defaults') renderDefaultColorPane();
    });
  });

  els.catalogModeSelect.addEventListener('change', () => {
    config.catalogMode = els.catalogModeSelect.value;
    saveConfig(config);
    updateCatalogLabels();
    renderSpecification();
    showToast(`Switched to ${config.catalogMode === 'production' ? 'Production' : 'Sample Demo'} mode`);
  });

  function ensureValidSelections() {
    const validCodes = new Set(config.swatches.map((s) => s.code));
    const fallback = config.swatches[0]?.code || '01';
    Object.values(config.products).forEach((product) => {
      product.layers.forEach((layer) => {
        if (!layer.fixedHex && !validCodes.has(layer.defaultColorCode)) layer.defaultColorCode = fallback;
      });
    });
    for (const pid of Object.keys(state.selections)) {
      for (const lid of Object.keys(state.selections[pid])) {
        if (!validCodes.has(state.selections[pid][lid])) {
          state.selections[pid][lid] = fallback;
        }
      }
      state.keySelections[pid] = (state.keySelections[pid] || []).map((code) => validCodes.has(code) ? code : fallback);
      state.baseSelections[pid] = (state.baseSelections[pid] || []).map((code) => validCodes.has(code) ? code : fallback);
    }
  }

  function commitSwatchChanges() {
    ensureValidSelections();
    saveConfig(config);
    renderComponentTabs();
    renderActiveComponentBar();
    renderSwatchGrid();
    renderSpecification();
    schedulePreviewRender();
  }

  function renumberSwatchesAfterDelete(deletedCode) {
    const newCodes = config.swatches.map((_, index) => String(index + 1).padStart(2, '0'));
    const codeMap = new Map();
    config.swatches.forEach((swatch, index) => {
      codeMap.set(String(swatch.code), newCodes[index]);
    });

    Object.keys(state.selections).forEach((productId) => {
      Object.keys(state.selections[productId]).forEach((layerId) => {
        const currentCode = String(state.selections[productId][layerId]);
        state.selections[productId][layerId] = currentCode === String(deletedCode)
          ? newCodes[0]
          : (codeMap.get(currentCode) || newCodes[0]);
      });
      state.keySelections[productId] = (state.keySelections[productId] || []).map((currentCode) => {
        const code = String(currentCode);
        return code === String(deletedCode) ? newCodes[0] : (codeMap.get(code) || newCodes[0]);
      });
      state.baseSelections[productId] = (state.baseSelections[productId] || []).map((currentCode) => {
        const code = String(currentCode);
        return code === String(deletedCode) ? newCodes[0] : (codeMap.get(code) || newCodes[0]);
      });
    });

    Object.values(config.products).forEach((product) => {
      product.layers.forEach((layer) => {
        if (!layer.defaultColorCode) return;
        const defaultCode = String(layer.defaultColorCode);
        layer.defaultColorCode = defaultCode === String(deletedCode)
          ? newCodes[0]
          : (codeMap.get(defaultCode) || newCodes[0]);
      });
    });

    config.swatches.forEach((swatch, index) => {
      swatch.code = newCodes[index];
    });
  }

  function renderSwatchEditor() {
    els.swatchEditorList.innerHTML = '';
    config.swatches.forEach((sw, idx) => {
      const row = document.createElement('div');
      row.className = 'swatch-editor-row';
      row.innerHTML = `
        <input type="text" class="sw-code" value="${sw.code}" title="Color Number" placeholder="01">
        <input type="text" class="sw-name" value="${sw.name}" title="English Name" placeholder="English Name">
        <input type="text" class="sw-zh swatch-edit-zh" value="${sw.nameZh || ''}" title="Chinese Name" placeholder="中文名稱">
        <input type="color" class="sw-picker" value="${sanitizeHex(sw.hex) || '#FFFFFF'}" title="Pick color">
        <input type="text" class="sw-hex" value="${sw.hex}" title="Hex Value" placeholder="#FF7700">
        <button type="button" class="row-del-btn" title="Remove swatch">✕</button>
      `;

      const codeIn = row.querySelector('.sw-code');
      const nameIn = row.querySelector('.sw-name');
      const zhIn = row.querySelector('.sw-zh');
      const pickerIn = row.querySelector('.sw-picker');
      const hexIn = row.querySelector('.sw-hex');
      const delBtn = row.querySelector('.row-del-btn');

      codeIn.addEventListener('input', () => {
        const oldCode = sw.code;
        const newCode = codeIn.value.trim() || String(idx + 1).padStart(2, '0');
        sw.code = newCode;
        // Update active selections using oldCode
        for (const pid of Object.keys(state.selections)) {
          for (const lid of Object.keys(state.selections[pid])) {
            if (state.selections[pid][lid] === oldCode) state.selections[pid][lid] = newCode;
          }
        }
        commitSwatchChanges();
      });

      nameIn.addEventListener('input', () => {
        sw.name = nameIn.value;
        commitSwatchChanges();
      });

      zhIn.addEventListener('input', () => {
        sw.nameZh = zhIn.value;
        commitSwatchChanges();
      });

      pickerIn.addEventListener('input', () => {
        sw.hex = pickerIn.value.toUpperCase();
        hexIn.value = sw.hex;
        commitSwatchChanges();
      });

      hexIn.addEventListener('change', () => {
        const valid = sanitizeHex(hexIn.value);
        if (valid) {
          sw.hex = valid;
          hexIn.value = valid;
          pickerIn.value = valid;
          commitSwatchChanges();
        } else {
          hexIn.value = sw.hex;
        }
      });

      delBtn.addEventListener('click', () => {
        if (config.swatches.length <= 1) {
          showToast('Keep at least 1 color swatch');
          return;
        }
        const deletedCode = sw.code;
        config.swatches.splice(idx, 1);
        renumberSwatchesAfterDelete(deletedCode);
        renderSwatchEditor();
        commitSwatchChanges();
      });

      els.swatchEditorList.appendChild(row);
    });
  }

  els.addSwatchBtn.addEventListener('click', () => {
    const nextNum = String(config.swatches.length + 1).padStart(2, '0');
    config.swatches.push({
      code: nextNum,
      name: `Color ${nextNum}`,
      nameZh: '',
      hex: '#FF7700'
    });
    renderSwatchEditor();
    commitSwatchChanges();
  });

  els.applyBulkSwatchesBtn.addEventListener('click', () => {
    const raw = els.bulkSwatchInput.value.trim();
    if (!raw) {
      showToast('Paste CSV lines or JSON array first');
      return;
    }
    let parsed = [];
    try {
      if (raw.startsWith('[')) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          parsed = arr
            .filter((item) => item && item.code && sanitizeHex(item.hex))
            .map((item) => ({
              code: String(item.code).trim(),
              name: String(item.name || item.code).trim(),
              nameZh: String(item.nameZh || '').trim(),
              hex: sanitizeHex(item.hex)
            }));
        }
      } else {
        const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        lines.forEach((line) => {
          const parts = line.split(',').map((p) => p.trim());
          if (parts.length >= 3) {
            const hexCandidate = parts.find((p) => /^#?[0-9a-fA-F]{3,6}$/.test(p) && p !== parts[0]);
            const hex = sanitizeHex(hexCandidate || parts[parts.length - 1]);
            if (hex) {
              const code = parts[0];
              const name = parts[1] || code;
              const nameZh = parts.length >= 4 ? parts[2] : '';
              parsed.push({ code, name, nameZh, hex });
            }
          }
        });
      }
    } catch (err) {
      showToast('Could not parse swatches — check format');
      return;
    }

    if (parsed.length === 0) {
      showToast('No valid swatches found in input');
      return;
    }

    config.swatches = parsed;
    renderSwatchEditor();
    commitSwatchChanges();
    showToast(`Imported ${parsed.length} swatches!`);
  });

  // Asset Replacer Tab
  els.assetProdBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.setupAssetProduct = btn.dataset.assetProduct;
      els.assetProdBtns.forEach((b) => b.classList.toggle('active', b === btn));
      renderAssetEditor();
    });
  });

  els.defaultProdBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.setupAssetProduct = btn.dataset.defaultProduct;
      els.defaultProdBtns.forEach((item) => item.classList.toggle('active', item === btn));
      renderDefaultColorPane();
    });
  });

  function renderAssetEditor() {
    const prod = config.products[state.setupAssetProduct];
    if (!prod) return;
    els.assetEditorList.innerHTML = '';

    if (prod.isProcedural) {
      const info = document.createElement('div');
      info.className = 'docs-card';
      info.innerHTML = `
        <h3>${prod.styleNumber || ''} ${prod.nameZh} (${prod.name})</h3>
        <p style="font-size:0.84rem;color:var(--text-muted);margin-bottom:10px;">
          此款式採用動態 2D 幾何立體繪製，會依據客人輸入的英文名稱自動生成外框輪廓與按鍵顆數，包含以下可配色分件：
        </p>
        <ul style="padding-left:18px;font-size:0.84rem;display:grid;gap:4px;">
          ${prod.layers.map((l) => `<li><strong>${l.labelZh}</strong> (${l.label})</li>`).join('')}
        </ul>
      `;
      els.assetEditorList.appendChild(info);
      const tc = prod.textConfig;
      els.textPlacementEditor.innerHTML = `
        <h4>Text Limit (${prod.styleNumber || prod.name})</h4>
        <div class="placement-grid">
          <div class="placement-field">
            <label>Max Chars (最大字數)</label>
            <input type="number" data-tfield="maxLength" value="${tc.maxLength}" min="1" max="20">
          </div>
          <div class="placement-field">
            <label>Default Name (預設示範名稱)</label>
            <input type="text" data-tfield="defaultText" value="${tc.defaultText}">
          </div>
        </div>
      `;
      els.textPlacementEditor.querySelectorAll('input').forEach((inp) => {
        inp.addEventListener('change', () => {
          const field = inp.dataset.tfield;
          if (field === 'maxLength') {
            const num = parseInt(inp.value, 10);
            if (!Number.isNaN(num) && num > 0) {
              tc.maxLength = num;
              saveConfig(config);
              renderTextInput();
              schedulePreviewRender();
            }
          } else if (field === 'defaultText') {
            tc.defaultText = inp.value;
            saveConfig(config);
          }
        });
      });
      return;
    }

    prod.layers.filter((l) => !l.isTextLayer).forEach((layer) => {
      const thumbSrc = layer.customDataUrl ||
        (window.location.protocol === 'file:' && global.ZERONE_SAMPLE_LAYER_FALLBACKS?.[layer.fallbackKey]) ||
        layer.asset;

      const row = document.createElement('div');
      row.className = 'asset-row';
      row.innerHTML = `
        <div class="asset-row-left">
          <img class="asset-thumb" src="${thumbSrc}" alt="${layer.label}">
          <div>
            <div style="font-weight:700;font-size:0.85rem;">${layer.label} (${layer.labelZh})</div>
            <div style="font-size:0.72rem;color:var(--text-muted);">
              ${layer.customDataUrl ? 'Custom uploaded PNG active' : `Sample: ${layer.asset}`}
            </div>
          </div>
        </div>
        <div class="asset-row-actions">
          <select class="select-input layer-tint-select" title="Recoloring Mode">
            <option value="multiply" ${layer.tintMode === 'multiply' ? 'selected' : ''}>Multiply (Shaded)</option>
            <option value="silhouette" ${layer.tintMode === 'silhouette' ? 'selected' : ''}>Silhouette (Flat)</option>
            <option value="original" ${layer.tintMode === 'original' ? 'selected' : ''}>Original (No Tint)</option>
          </select>
          <label class="upload-label-btn">
            Upload PNG
            <input type="file" accept="image/png,image/webp,image/svg+xml">
          </label>
          ${layer.customDataUrl ? '<button type="button" class="btn-small-danger reset-layer-btn">Reset</button>' : ''}
        </div>
      `;

      const tintSel = row.querySelector('.layer-tint-select');
      const fileIn = row.querySelector('input[type="file"]');
      const resetBtn = row.querySelector('.reset-layer-btn');

      tintSel.addEventListener('change', () => {
        layer.tintMode = tintSel.value;
        global.ZeroneLayerRenderer.clearTintedCache();
        saveConfig(config);
        schedulePreviewRender();
      });

      fileIn.addEventListener('change', () => {
        const file = fileIn.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          layer.customDataUrl = reader.result;
          global.ZeroneLayerRenderer.clearTintedCache();
          const savedOk = saveConfig(config);
          renderAssetEditor();
          updateCatalogLabels();
          schedulePreviewRender();
          showToast(savedOk ? `Updated ${layer.label} layer!` : `Updated ${layer.label} (session only — file too large for localStorage)`);
        };
        reader.readAsDataURL(file);
      });

      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          delete layer.customDataUrl;
          global.ZeroneLayerRenderer.clearTintedCache();
          saveConfig(config);
          renderAssetEditor();
          updateCatalogLabels();
          schedulePreviewRender();
          showToast(`Restored sample ${layer.label} layer`);
        });
      }

      els.assetEditorList.appendChild(row);
    });

    // Text placement adjustment controls
    const tc = prod.textConfig;
    els.textPlacementEditor.innerHTML = `
      <h4>Text Placement &amp; Bounds (${prod.name}, 1000×1000 canvas)</h4>
      <div class="placement-grid">
        <div class="placement-field">
          <label>Center X</label>
          <input type="number" data-tfield="centerX" value="${tc.centerX}">
        </div>
        <div class="placement-field">
          <label>Center Y</label>
          <input type="number" data-tfield="centerY" value="${tc.centerY}">
        </div>
        <div class="placement-field">
          <label>Max Width</label>
          <input type="number" data-tfield="maxWidth" value="${tc.maxWidth}">
        </div>
        <div class="placement-field">
          <label>Font Size</label>
          <input type="number" data-tfield="baseFontSize" value="${tc.baseFontSize}">
        </div>
        <div class="placement-field">
          <label>Max Chars</label>
          <input type="number" data-tfield="maxLength" value="${tc.maxLength}">
        </div>
      </div>
    `;

    els.textPlacementEditor.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('change', () => {
        const field = inp.dataset.tfield;
        const num = parseInt(inp.value, 10);
        if (!Number.isNaN(num) && num > 0) {
          tc[field] = num;
          saveConfig(config);
          renderTextInput();
          schedulePreviewRender();
        }
      });
    });
  }

  function renderDefaultColorPane() {
    const prod = config.products[state.setupAssetProduct];
    els.defaultProdBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.defaultProduct === state.setupAssetProduct));
    if (prod) renderDefaultColorEditor(prod, els.defaultColorEditorList);
  }

  function renderDefaultColorEditor(prod, target) {
    const editableLayers = prod.layers.filter((layer) => !layer.fixedHex);
    target.innerHTML = '';
    if (!editableLayers.length) return;

    const card = document.createElement('div');
    card.className = 'docs-card default-color-editor';
    card.innerHTML = `
      <h3>左側預覽預設配色</h3>
      <p class="pane-hint">設定消費者初次開啟或按下「重設」時使用的顏色。</p>
      <div class="default-color-list"></div>
    `;
    const list = card.querySelector('.default-color-list');
    editableLayers.forEach((layer) => {
      const row = document.createElement('label');
      row.className = 'default-color-row';
      const title = document.createElement('span');
      title.textContent = `${layer.labelZh} (${layer.label})`;
      const select = document.createElement('select');
      select.className = 'select-input';
      select.setAttribute('aria-label', `${layer.labelZh}預設顏色`);
      config.swatches.forEach((swatch) => {
        const option = document.createElement('option');
        option.value = swatch.code;
        option.textContent = `#${swatch.code} ${swatch.name}${swatch.nameZh ? ` · ${swatch.nameZh}` : ''}`;
        option.selected = swatch.code === layer.defaultColorCode;
        select.appendChild(option);
      });
      select.addEventListener('change', () => {
        layer.defaultColorCode = select.value;
        state.activeProductId = prod.id;
        state.selections[prod.id][layer.id] = select.value;
        if (['style1', 'style2'].includes(prod.renderType) && (layer.id === 'buttonShell' || layer.id === 'buttonCap')) {
          const count = prod.renderType === 'style1' ? (state.buttonCountByProduct[prod.id] || 1) : getStyle2KeyTexts(prod.id).length;
          if (layer.id === 'buttonShell') {
            state.baseSelections[prod.id] = Array.from({ length: count }, () => select.value);
            state.baseColorModeByProduct[prod.id] = 'uniform';
          } else {
            state.keySelections[prod.id] = Array.from({ length: count }, () => select.value);
            state.keyColorModeByProduct[prod.id] = 'uniform';
          }
          state.activeLayerByProduct[prod.id] = layer.id;
        }
        state.activeKeyIndexByProduct[prod.id] = null;
        if (layer.id !== 'buttonShell') state.keyColorModeByProduct[prod.id] = 'uniform';
        saveConfig(config);
        renderAll();
      });
      row.append(title, select);
      list.appendChild(row);
    });
    target.appendChild(card);
  }

  // Export config JSON & Reset All
  els.exportConfigJsonBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'studio-config.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast('Exported studio-config.json');
  });

  els.resetAllConfigBtn.addEventListener('click', () => {
    const fresh = deepClone(global.ZERONE_DEFAULT_CONFIG);
    Object.assign(config, fresh);
    global.ZeroneLayerRenderer.clearTintedCache();
    Object.keys(config.products).forEach((pid) => {
      state.textByProduct[pid] = config.products[pid].textConfig.defaultText || '';
      state.initialByProduct[pid] = getNameplateInitial(pid);
      state.keySelections[pid] = [];
      state.baseSelections[pid] = [];
      state.activeKeyIndexByProduct[pid] = null;
      state.keyColorModeByProduct[pid] = 'uniform';
      state.baseColorModeByProduct[pid] = 'uniform';
      state.activeLayerByProduct[pid] = ['style1', 'style2'].includes(config.products[pid].renderType)
        ? 'buttonCap'
        : getEditableControlLayers(config.products[pid])[0]?.id;
      initDefaultSelections(pid);
    });
    renderSwatchEditor();
    renderAssetEditor();
    renderAll();
    showToast('Reset all settings to sample defaults');
  });

  // Initial Boot (also re-render once web fonts like Fredoka finish loading)
  renderAll();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      schedulePreviewRender();
    });
  }
})(window);

