(() => {
  'use strict';

  const downloadButton = document.getElementById('download');
  if (!downloadButton) return;

  function roundRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }

  function toHex(color) {
    const hex = String(color || '').match(/^#([\da-f]{6})$/i);
    if (hex) return `#${hex[1].toUpperCase()}`;
    const rgb = String(color || '').match(/rgba?\((\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/i);
    if (!rgb) return '#CCCCCC';
    return `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  }

  function readPalette() {
    const result = new Map();
    document.querySelectorAll('#plate-swatches .swatch, #lever-swatches .swatch').forEach((button) => {
      const code = button.dataset.code;
      const name = button.querySelector('.swatch-name')?.textContent.trim() || '';
      const nameZh = button.title.startsWith(name) ? button.title.slice(name.length).trim() : '';
      result.set(code, {
        code,
        name,
        nameZh,
        hex: toHex(button.querySelector('.swatch-dot')?.style.backgroundColor || button.querySelector('.swatch-dot')?.style.background)
      });
    });
    return result;
  }

  function updatePreviewColorCodes() {
    const output = document.getElementById('preview-color-codes');
    const plateButton = document.querySelector('#plate-swatches .swatch.selected');
    const activeStyle = document.querySelector('.style-option.active');
    const count = Math.max(1, Math.min(3, Number(activeStyle?.dataset.count) || 1));
    if (!output || !plateButton) return;

    const uniform = document.getElementById('lever-mode-uniform')?.classList.contains('active');
    const selectedLever = document.querySelector('#lever-swatches .swatch.selected');
    const leverCodes = uniform
      ? Array(count).fill(selectedLever?.dataset.code)
      : Array.from(document.querySelectorAll('#lever-targets .lever-target')).slice(0, count).map((target) => target.textContent.match(/#(\d+)/)?.[1]);
    if (leverCodes.some((code) => !code)) return;

    const palette = readPalette();
    const items = [
      { label: '飾板', code: plateButton.dataset.code },
      ...leverCodes.map((code, index) => ({ label: `撥桿 ${index + 1}`, code }))
    ];
    output.innerHTML = items.map(({ label, code }) => {
      const swatch = palette.get(code);
      if (!swatch) return '';
      return `<span class="preview-color-chip" title="#${swatch.code} ${swatch.name} ${swatch.nameZh}"><span class="preview-color-dot" style="background:${swatch.hex}"></span>${label} <strong>#${swatch.code}</strong></span>`;
    }).join('');
  }

  function watchPreviewColors() {
    updatePreviewColorCodes();
    const observer = new MutationObserver(() => requestAnimationFrame(updatePreviewColorCodes));
    ['plate-swatches', 'lever-swatches', 'lever-targets'].forEach((id) => {
      const element = document.getElementById(id);
      if (element) observer.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    });
    const styles = document.querySelector('.style-options');
    if (styles) observer.observe(styles, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  watchPreviewColors();

  function drawColorCard(ctx, x, y, width, title, swatch) {
    roundRect(ctx, x, y, width, 142, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#EEE3D4';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#827B73';
    ctx.font = "700 19px 'Outfit','Noto Sans TC',sans-serif";
    ctx.fillText(title, x + 20, y + 32);

    ctx.beginPath();
    ctx.arc(x + 39, y + 82, 20, 0, Math.PI * 2);
    ctx.fillStyle = swatch.hex;
    ctx.fill();
    ctx.strokeStyle = 'rgba(32,32,36,.16)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#202024';
    ctx.font = "800 20px 'Outfit','Noto Sans TC',sans-serif";
    ctx.fillText(`#${swatch.code} ${swatch.name}`, x + 70, y + 78);
    ctx.fillStyle = '#827B73';
    ctx.font = "500 17px 'Outfit','Noto Sans TC',sans-serif";
    ctx.fillText(swatch.nameZh, x + 70, y + 105);
  }

  function buildDownload() {
    const product = document.getElementById('product-preview');
    if (!product) return;
    const palette = readPalette();
    const selectedPlate = document.querySelector('#plate-swatches .swatch.selected');
    const plateCode = selectedPlate?.dataset.code;
    if (!plateCode) return;

    const activeStyle = document.querySelector('.style-option.active');
    const count = Math.max(1, Math.min(3, Number(activeStyle?.dataset.count) || 1));
    const uniform = document.getElementById('lever-mode-uniform')?.classList.contains('active');
    const selectedLever = document.querySelector('#lever-swatches .swatch.selected');
    const leverCodes = uniform
      ? Array(count).fill(selectedLever?.dataset.code)
      : Array.from(document.querySelectorAll('#lever-targets .lever-target')).slice(0, count).map((target) => target.textContent.match(/#(\d+)/)?.[1]);
    if (!leverCodes.length || leverCodes.some((code) => !code)) return;

    const preview = document.createElement('canvas');
    preview.width = 1600;
    preview.height = 992;
    preview.getContext('2d').drawImage(product, 0, 0, preview.width, preview.height);

    const output = document.createElement('canvas');
    output.width = 1600;
    output.height = 1240;
    const ctx = output.getContext('2d');
    ctx.fillStyle = '#FAF7F2';
    ctx.fillRect(0, 0, output.width, output.height);
    ctx.drawImage(preview, 0, 0);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#202024';
    ctx.font = "800 27px 'Outfit','Noto Sans TC',sans-serif";
    ctx.fillText('配色色票 COLOR SPECIFICATION', 48, 1038);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#827B73';
    ctx.font = "500 15px 'Outfit','Noto Sans TC',sans-serif";
    ctx.fillText('PANCHROMA MATTE PLA', output.width - 48, 1037);
    ctx.fillText(`${palette.size} 色`, output.width - 48, 1058);

    const items = [
      { title: '飾板底色', code: plateCode },
      ...leverCodes.map((code, index) => ({ title: `撥桿 ${index + 1}`, code }))
    ];
    const margin = 48;
    const gap = 14;
    const cardY = 1068;
    const cardWidth = (output.width - margin * 2 - gap * (items.length - 1)) / items.length;
    items.forEach((item, index) => {
      const swatch = palette.get(item.code);
      if (swatch) drawColorCard(ctx, margin + index * (cardWidth + gap), cardY, cardWidth, item.title, swatch);
    });

    const anchor = document.createElement('a');
    anchor.download = `zerone-switch-${count}-lever.png`;
    anchor.href = output.toDataURL('image/png');
    anchor.click();
  }

  downloadButton.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    buildDownload();
  }, true);
})();

