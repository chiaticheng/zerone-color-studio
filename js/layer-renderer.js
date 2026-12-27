/**
 * ZERONE Color Studio - 2D Layered Image Recoloring & PNG Export Engine
 * Pure client-side HTML5 Canvas compositing (zero 3D, zero server dependency).
 */

(function (global) {
  'use strict';

  const imageCache = new Map();
  const tintedCache = new Map();
  const MAX_TINT_CACHE = 80;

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

  function parseHex(hex) {
    const clean = String(hex || '#FFFFFF').replace('#', '').trim();
    const full = clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16);
    if (Number.isNaN(num)) return { r: 255, g: 255, b: 255 };
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255
    };
  }

  function resolveLayerSource(layer) {
    if (layer.customDataUrl) {
      return layer.customDataUrl;
    }
    const isFileProtocol = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
    if (isFileProtocol && layer.fallbackKey && global.ZERONE_SAMPLE_LAYER_FALLBACKS && global.ZERONE_SAMPLE_LAYER_FALLBACKS[layer.fallbackKey]) {
      return global.ZERONE_SAMPLE_LAYER_FALLBACKS[layer.fallbackKey];
    }
    return layer.asset;
  }

  function loadImage(src) {
    if (!src) return Promise.reject(new Error('Missing layer image source'));
    if (imageCache.has(src)) {
      return imageCache.get(src);
    }
    const promise = new Promise((resolve, reject) => {
      const img = new Image();
      if (!src.startsWith('data:') && !src.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => {
        imageCache.delete(src);
        reject(new Error('Failed to load layer image: ' + src));
      };
      img.src = src;
    });
    imageCache.set(src, promise);
    return promise;
  }

  function trimTintedCache() {
    while (tintedCache.size >= MAX_TINT_CACHE) {
      const oldestKey = tintedCache.keys().next().value;
      tintedCache.delete(oldestKey);
    }
  }

  /**
   * Recolors a 2D transparent PNG layer using either:
   * - 'multiply': Luminance-preserving tint with subtle specular lift so dark colors retain bevels
   * - 'silhouette': Solid flat color mask ('source-in')
   * - 'original': Untinted original layer image
   */
  function getTintedLayerCanvas(img, srcKey, hex, tintMode, targetSize) {
    const mode = tintMode || 'multiply';
    const cacheKey = `${srcKey}|${hex}|${mode}|${targetSize}`;
    if (tintedCache.has(cacheKey)) {
      return tintedCache.get(cacheKey);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d', { willReadFrequently: mode === 'multiply' });

    if (mode === 'original') {
      ctx.drawImage(img, 0, 0, targetSize, targetSize);
      trimTintedCache();
      tintedCache.set(cacheKey, canvas);
      return canvas;
    }

    if (mode === 'silhouette') {
      ctx.drawImage(img, 0, 0, targetSize, targetSize);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = hex;
      ctx.fillRect(0, 0, targetSize, targetSize);
      ctx.globalCompositeOperation = 'source-over';
      trimTintedCache();
      tintedCache.set(cacheKey, canvas);
      return canvas;
    }

    // Default: 'multiply' luminance-preserving tint
    ctx.drawImage(img, 0, 0, targetSize, targetSize);
    const imageData = ctx.getImageData(0, 0, targetSize, targetSize);
    const data = imageData.data;
    const { r: tr, g: tg, b: tb } = parseHex(hex);
    const targetLum = (tr * 0.299 + tg * 0.587 + tb * 0.114) / 255;
    // Darker colors get a subtle specular sheen boost on bright highlights so bevels remain crisp
    const specStrength = (1 - targetLum) * 34;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a === 0) continue;

      const sr = data[i];
      const sg = data[i + 1];
      const sb = data[i + 2];

      let nr = (sr * tr) / 255;
      let ng = (sg * tg) / 255;
      let nb = (sb * tb) / 255;

      const lum = (sr * 0.299 + sg * 0.587 + sb * 0.114) / 255;
      if (lum > 0.92 && specStrength > 0) {
        const boost = ((lum - 0.92) / 0.08) * specStrength;
        nr = Math.min(255, nr + boost);
        ng = Math.min(255, ng + boost);
        nb = Math.min(255, nb + boost);
      }

      data[i] = nr;
      data[i + 1] = ng;
      data[i + 2] = nb;
    }

    ctx.putImageData(imageData, 0, 0);
    trimTintedCache();
    tintedCache.set(cacheKey, canvas);
    return canvas;
  }

  function measureTextWithTracking(ctx, text, tracking) {
    if (!text) return 0;
    let total = 0;
    for (let i = 0; i < text.length; i++) {
      total += ctx.measureText(text[i]).width;
      if (i < text.length - 1) total += tracking;
    }
    return total;
  }

  function drawTextWithTracking(ctx, text, centerX, centerY, tracking) {
    if (!text) return;
    const totalWidth = measureTextWithTracking(ctx, text, tracking);
    let cursorX = centerX - totalWidth / 2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const chWidth = ctx.measureText(ch).width;
      ctx.fillText(ch, cursorX, centerY);
      cursorX += chWidth + tracking;
    }
  }

  function drawProductText(ctx, textValue, textConfig, hex, scale) {
    const cleanText = String(textValue || '').trim();
    if (!cleanText) return;

    const cx = textConfig.centerX * scale;
    const cy = textConfig.centerY * scale;
    const maxW = textConfig.maxWidth * scale;
    const tracking = (textConfig.letterSpacing || 0) * scale;
    const fontWeight = textConfig.fontWeight || '800';
    let fontSize = textConfig.baseFontSize * scale;
    const minSize = (textConfig.minFontSize || 24) * scale;

    ctx.save();
    while (fontSize > minSize) {
      ctx.font = `${fontWeight} ${fontSize}px 'Outfit', 'Noto Sans TC', system-ui, sans-serif`;
      const measured = measureTextWithTracking(ctx, cleanText, tracking);
      if (measured <= maxW) break;
      fontSize -= 2 * scale;
    }
    ctx.font = `${fontWeight} ${fontSize}px 'Outfit', 'Noto Sans TC', system-ui, sans-serif`;

    // Subtle 3D-printed relief drop shadow for legibility & tactile depth
    const { r, g, b } = parseHex(hex);
    const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
    ctx.fillStyle = lum < 0.28 ? 'rgba(255, 255, 255, 0.16)' : 'rgba(20, 20, 24, 0.22)';
    drawTextWithTracking(ctx, cleanText, cx, cy + 2.5 * scale, tracking);

    ctx.fillStyle = hex;
    drawTextWithTracking(ctx, cleanText, cx, cy, tracking);
    ctx.restore();
  }

  /**
   * 3D-Printed Shading & Procedural Geometry Helpers for Style 1 & Style 2
   */
  function rgbToHex(r, g, b) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return '#' + [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }

  function mixHex(hexA, hexB, t) {
    const a = parseHex(hexA);
    const b = parseHex(hexB);
    return rgbToHex(
      a.r + (b.r - a.r) * t,
      a.g + (b.g - a.g) * t,
      a.b + (b.b - a.b) * t
    );
  }

  function getTonePalette(hex) {
    const { r, g, b } = parseHex(hex);
    const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
    const isVeryLight = lum > 0.86;
    const isVeryDark = lum < 0.22;

    return {
      base: hex,
      lum,
      highlight: isVeryLight ? '#FFFFFF' : mixHex(hex, '#FFFFFF', isVeryDark ? 0.28 : 0.24),
      topFace: isVeryLight ? mixHex(hex, '#ECEEF2', 0.10) : hex,
      midShadow: isVeryLight ? mixHex(hex, '#C9CDD6', 0.45) : mixHex(hex, '#14141A', 0.22),
      deepShadow: isVeryLight ? mixHex(hex, '#9FA5B2', 0.52) : mixHex(hex, '#0E0E13', 0.36),
      extrude: isVeryLight ? mixHex(hex, '#B5BAC6', 0.46) : mixHex(hex, '#0E0E13', 0.28)
    };
  }

  function traceScallopedSquare(ctx, cx, cy, size) {
    const R = size * 0.465;
    const rc = size * 0.135;
    const sh = R - rc; // straight half-length
    const arcLen = rc * (Math.PI / 2);
    const segs = [
      { type: 'line', x0: 0, y0: -R, x1: sh, y1: -R, nx: 0, ny: -1, len: sh },
      { type: 'arc', acx: sh, acy: -sh, a0: -Math.PI / 2, a1: 0, len: arcLen },
      { type: 'line', x0: R, y0: -sh, x1: R, y1: sh, nx: 1, ny: 0, len: 2 * sh },
      { type: 'arc', acx: sh, acy: sh, a0: 0, a1: Math.PI / 2, len: arcLen },
      { type: 'line', x0: sh, y0: R, x1: -sh, y1: R, nx: 0, ny: 1, len: 2 * sh },
      { type: 'arc', acx: -sh, acy: sh, a0: Math.PI / 2, a1: Math.PI, len: arcLen },
      { type: 'line', x0: -R, y0: sh, x1: -R, y1: -sh, nx: -1, ny: 0, len: 2 * sh },
      { type: 'arc', acx: -sh, acy: -sh, a0: Math.PI, a1: 1.5 * Math.PI, len: arcLen },
      { type: 'line', x0: -sh, y0: -R, x1: 0, y1: -R, nx: 0, ny: -1, len: sh }
    ];

    const totalLen = segs.reduce((acc, s) => acc + s.len, 0);
    const steps = 288;
    const amp = size * 0.032;

    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = (i % steps) / steps;
      let dist = t * totalLen;
      let px = 0;
      let py = 0;
      let nx = 0;
      let ny = -1;

      for (const s of segs) {
        if (dist <= s.len || s === segs[segs.length - 1]) {
          const u = s.len > 0 ? Math.min(1, dist / s.len) : 0;
          if (s.type === 'line') {
            px = s.x0 + (s.x1 - s.x0) * u;
            py = s.y0 + (s.y1 - s.y0) * u;
            nx = s.nx;
            ny = s.ny;
          } else {
            const ang = s.a0 + (s.a1 - s.a0) * u;
            px = s.acx + rc * Math.cos(ang);
            py = s.acy + rc * Math.sin(ang);
            nx = Math.cos(ang);
            ny = Math.sin(ang);
          }
          break;
        }
        dist -= s.len;
      }

      const lobe = Math.pow(Math.abs(Math.cos(24 * Math.PI * t)), 0.82);
      const x = cx + px + nx * amp * lobe;
      const y = cy + py + ny * amp * lobe;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function fillSilhouetteCanvas(maskCanvas, fillStyle) {
    const out = document.createElement('canvas');
    out.width = maskCanvas.width;
    out.height = maskCanvas.height;
    const octx = out.getContext('2d');
    octx.drawImage(maskCanvas, 0, 0);
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = fillStyle;
    octx.fillRect(0, 0, out.width, out.height);
    octx.globalCompositeOperation = 'source-over';
    return out;
  }

  function fillEnclosedMaskHoles(maskCanvas, bounds) {
    const x0 = Math.max(0, Math.floor(bounds.left));
    const y0 = Math.max(0, Math.floor(bounds.top));
    const x1 = Math.min(maskCanvas.width, Math.ceil(bounds.right));
    const y1 = Math.min(maskCanvas.height, Math.ceil(bounds.bottom));
    const width = x1 - x0;
    const height = y1 - y0;
    if (width <= 0 || height <= 0) return;

    const ctx = maskCanvas.getContext('2d');
    const image = ctx.getImageData(x0, y0, width, height);
    const pixels = image.data;
    const pixelCount = width * height;
    const exterior = new Uint8Array(pixelCount);
    const queue = new Int32Array(pixelCount);
    let read = 0;
    let write = 0;

    const enqueueIfTransparent = (index) => {
      if (!exterior[index] && pixels[index * 4 + 3] === 0) {
        exterior[index] = 1;
        queue[write++] = index;
      }
    };

    for (let x = 0; x < width; x++) {
      enqueueIfTransparent(x);
      enqueueIfTransparent((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
      enqueueIfTransparent(y * width);
      enqueueIfTransparent(y * width + width - 1);
    }

    while (read < write) {
      const index = queue[read++];
      const x = index % width;
      if (x > 0) enqueueIfTransparent(index - 1);
      if (x + 1 < width) enqueueIfTransparent(index + 1);
      if (index >= width) enqueueIfTransparent(index - width);
      if (index + width < pixelCount) enqueueIfTransparent(index + width);
    }

    for (let index = 0; index < pixelCount; index++) {
      if (!exterior[index] && pixels[index * 4 + 3] === 0) {
        const offset = index * 4;
        pixels[offset] = 0;
        pixels[offset + 1] = 0;
        pixels[offset + 2] = 0;
        pixels[offset + 3] = 255;
      }
    }

    ctx.putImageData(image, x0, y0);
  }

  function drawRaised3DText(ctx, text, x, y, fontStr, textHex, depthPx) {
    const tone = getTonePalette(textHex);
    ctx.save();
    ctx.font = fontStr;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Contact shadow onto keycap / nameplate surface
    ctx.fillStyle = 'rgba(15, 15, 22, 0.22)';
    ctx.fillText(text, x + depthPx * 0.35, y + depthPx * 1.45);

    // 3D printed extrusion layers
    ctx.fillStyle = tone.extrude;
    ctx.fillText(text, x, y + depthPx);
    ctx.fillText(text, x, y + depthPx * 0.5);

    // Top face with subtle directional gradient (keeps bright colors vibrant)
    const grad = ctx.createLinearGradient(x, y - depthPx * 8, x, y + depthPx * 8);
    grad.addColorStop(0, tone.highlight);
    grad.addColorStop(0.6, tone.topFace);
    grad.addColorStop(1, mixHex(tone.topFace, tone.midShadow, 0.28));
    ctx.fillStyle = grad;
    ctx.fillText(text, x, y);

    // Subtle crisp edge for very light colors
    if (tone.lum > 0.88) {
      ctx.strokeStyle = 'rgba(30, 30, 38, 0.08)';
      ctx.lineWidth = Math.max(1, depthPx * 0.28);
      ctx.strokeText(text, x, y);
    }
    ctx.restore();
  }

  function drawButtonUnit(ctx, opts) {
    const {
      cx,
      cy,
      size,
      shellHex,
      capHex,
      textHex,
      char,
      hasLeftLoop = false,
      canvasSize = 1000
    } = opts;

    const displayChar = String(char || '').toLocaleUpperCase();

    const shellTone = getTonePalette(shellHex);
    const capTone = getTonePalette(capHex);

    // Build offscreen mask for scalloped shell + optional left keyring ear (so eyelet hole is truly transparent)
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = canvasSize;
    maskCanvas.height = canvasSize;
    const mctx = maskCanvas.getContext('2d');

    if (hasLeftLoop) {
      const earW = size * 0.25;
      const earH = size * 0.34;
      const earX = cx - size * 0.48 - earW * 0.66;
      const earY = cy - earH / 2;
      drawRoundedRect(mctx, earX, earY, earW, earH, earH * 0.42);
      mctx.fillStyle = '#000';
      mctx.fill();
    }

    traceScallopedSquare(mctx, cx, cy, size);
    mctx.fillStyle = '#000';
    mctx.fill();

    if (hasLeftLoop) {
      mctx.globalCompositeOperation = 'destination-out';
      mctx.beginPath();
      mctx.arc(cx - size * 0.555, cy, size * 0.068, 0, Math.PI * 2);
      mctx.fill();
      mctx.globalCompositeOperation = 'source-over';
    }

    // Create 3D shaded shell layers
    const wallDepth = size * 0.048;
    const wallCanvas = fillSilhouetteCanvas(maskCanvas, shellTone.deepShadow);

    const topGrad = mctx.createLinearGradient(cx - size * 0.5, cy - size * 0.5, cx + size * 0.5, cy + size * 0.5);
    topGrad.addColorStop(0, shellTone.highlight);
    topGrad.addColorStop(0.55, shellTone.topFace);
    topGrad.addColorStop(1, shellTone.midShadow);
    const topCanvas = fillSilhouetteCanvas(maskCanvas, topGrad);

    // Drop shadow beneath entire unit
    ctx.save();
    ctx.shadowColor = 'rgba(20, 20, 28, 0.24)';
    ctx.shadowBlur = size * 0.09;
    ctx.shadowOffsetY = size * 0.04;
    ctx.drawImage(wallCanvas, 0, wallDepth);
    ctx.restore();

    // Smooth 3D side extrusion
    ctx.drawImage(wallCanvas, 0, wallDepth * 0.55);
    ctx.drawImage(topCanvas, 0, 0);

    // Subtle scalloped top rim highlight
    ctx.save();
    traceScallopedSquare(ctx, cx, cy, size * 0.96);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
    ctx.lineWidth = Math.max(1.2, size * 0.008);
    ctx.stroke();
    ctx.restore();

    // Dark recessed switch gap
    const wellSize = size * 0.725;
    drawRoundedRect(ctx, cx - wellSize / 2, cy - wellSize / 2, wellSize, wellSize, size * 0.14);
    ctx.fillStyle = '#17171D';
    ctx.fill();

    // Keycap base skirt (3D depth)
    const capSize = size * 0.655;
    const capRadius = size * 0.125;
    const capSkirtShift = size * 0.022;
    drawRoundedRect(
      ctx,
      cx - capSize / 2,
      cy - capSize / 2 + capSkirtShift,
      capSize,
      capSize,
      capRadius
    );
    ctx.fillStyle = capTone.deepShadow;
    ctx.fill();

    // Keycap main body
    const capGrad = ctx.createLinearGradient(cx - capSize / 2, cy - capSize / 2, cx + capSize / 2, cy + capSize / 2);
    capGrad.addColorStop(0, capTone.highlight);
    capGrad.addColorStop(0.55, capTone.topFace);
    capGrad.addColorStop(1, capTone.midShadow);
    drawRoundedRect(ctx, cx - capSize / 2, cy - capSize / 2, capSize, capSize, capRadius);
    ctx.fillStyle = capGrad;
    ctx.fill();

    // Keycap top chamfered face
    const plateauSize = size * 0.545;
    const plateauShiftY = -size * 0.012;
    drawRoundedRect(
      ctx,
      cx - plateauSize / 2,
      cy - plateauSize / 2 + plateauShiftY,
      plateauSize,
      plateauSize,
      size * 0.105
    );
    ctx.fillStyle = capTone.topFace;
    ctx.fill();
    ctx.strokeStyle = capTone.lum > 0.85 ? 'rgba(20, 20, 28, 0.07)' : 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = Math.max(1.2, size * 0.008);
    ctx.stroke();

    // Raised 3D-printed letter on keycap (large & chunky to match real clicker caps)
    if (displayChar) {
      let fontSize = size * 0.49;
      ctx.save();
      ctx.font = `700 ${fontSize}px 'Fredoka', 'Outfit', 'Noto Sans TC', sans-serif`;
      const measuredW = ctx.measureText(displayChar).width;
      const maxCharW = plateauSize * 0.86;
      if (measuredW > maxCharW && measuredW > 0) {
        fontSize *= maxCharW / measuredW;
      }
      ctx.restore();
      const fontStr = `700 ${fontSize}px 'Fredoka', 'Outfit', 'Noto Sans TC', sans-serif`;
      drawRaised3DText(ctx, displayChar, cx, cy + plateauShiftY + size * 0.012, fontStr, textHex, Math.max(2, size * 0.015));
    }
  }

  function drawBubbleNameplate(ctx, opts) {
    const {
      text,
      cx,
      cy,
      maxTotalWidth,
      baseHex,
      textHex,
      canvasSize = 1000
    } = opts;

    const clean = String(text || '').trim() || 'Name';
    const baseTone = getTonePalette(baseHex);

    // Auto-fit font size so bubble contour + left keyring lobe fits comfortably
    let fontSize = Math.round(210 * (canvasSize / 1000));
    const minFont = Math.round(82 * (canvasSize / 1000));
    const measureCanvas = document.createElement('canvas');
    const mctx = measureCanvas.getContext('2d');

    let textWidth = 0;
    while (fontSize > minFont) {
      mctx.font = `700 ${fontSize}px 'Fredoka', 'Outfit', 'Noto Sans TC', sans-serif`;
      textWidth = mctx.measureText(clean).width;
      const totalApprox = textWidth + fontSize * 0.78;
      if (totalApprox <= maxTotalWidth) break;
      fontSize -= Math.round(4 * (canvasSize / 1000));
    }

    const fontStr = `700 ${fontSize}px 'Fredoka', 'Outfit', 'Noto Sans TC', sans-serif`;
    const strokeW = fontSize * 0.54;
    const eyeletOffset = fontSize * 0.13;
    const textX = cx + eyeletOffset;
    const textY = cy;

    // Build bubble contour silhouette mask
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = canvasSize;
    maskCanvas.height = canvasSize;
    const bctx = maskCanvas.getContext('2d');
    bctx.font = fontStr;
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.lineJoin = 'round';
    bctx.lineCap = 'round';

    // Left keyring ear integrated cleanly on the left side of the name
    const leftEdgeX = textX - textWidth / 2 - fontSize * 0.22;
    const holeX = leftEdgeX - fontSize * 0.04;
    const holeY = textY;
    bctx.fillStyle = '#000';
    bctx.beginPath();
    bctx.arc(holeX, holeY, fontSize * 0.28, 0, Math.PI * 2);
    bctx.fill();

    // Thick merged bubble outline around all letters
    bctx.strokeStyle = '#000';
    bctx.lineWidth = strokeW;
    bctx.strokeText(clean, textX, textY);
    bctx.fillText(clean, textX, textY);

    // Letter counters (for example the centers of O and Q) should show the
    // nameplate material underneath, not transparent canvas through the plate.
    fillEnclosedMaskHoles(maskCanvas, {
      left: textX - textWidth / 2 - strokeW / 2 - 2,
      right: textX + textWidth / 2 + strokeW / 2 + 2,
      top: textY - fontSize * 0.85,
      bottom: textY + fontSize * 0.85
    });

    // Punch out transparent keyring eyelet hole
    bctx.globalCompositeOperation = 'destination-out';
    bctx.beginPath();
    bctx.arc(holeX, holeY, fontSize * 0.115, 0, Math.PI * 2);
    bctx.fill();
    bctx.globalCompositeOperation = 'source-over';

    // 3D depth shading for the nameplate base
    const plateDepth = fontSize * 0.07;
    const wallCanvas = fillSilhouetteCanvas(maskCanvas, baseTone.deepShadow);

    const plateGrad = bctx.createLinearGradient(0, cy - fontSize * 0.8, 0, cy + fontSize * 0.8);
    plateGrad.addColorStop(0, baseTone.highlight);
    plateGrad.addColorStop(0.65, baseTone.topFace);
    plateGrad.addColorStop(1, baseTone.midShadow);
    const topCanvas = fillSilhouetteCanvas(maskCanvas, plateGrad);

    // Drop shadow behind nameplate
    ctx.save();
    ctx.shadowColor = 'rgba(20, 20, 28, 0.22)';
    ctx.shadowBlur = fontSize * 0.16;
    ctx.shadowOffsetY = fontSize * 0.07;
    ctx.drawImage(wallCanvas, 0, plateDepth);
    ctx.restore();

    ctx.drawImage(wallCanvas, 0, plateDepth * 0.5);
    ctx.drawImage(topCanvas, 0, 0);

    // Raised 3D-printed name text on top
    drawRaised3DText(ctx, clean, textX, textY, fontStr, textHex, Math.max(2.5, fontSize * 0.024));
  }

  /**
   * Renders Style 1: 字首按鍵 + 名牌款 (Bubble Nameplate on top + Initial Button Keychain below)
   */
  function renderStyle1(ctx, options) {
    const { product, selections, keySelections, baseSelections, text, initial, buttonCount = 1, buttonTexts = [], swatchesByCode, size } = options;
    const scale = size / 1000;
    const getHex = (id, def) => (swatchesByCode[selections[id]] ? swatchesByCode[selections[id]].hex : def);
    const nameplateBase = product.layers.find((layer) => layer.id === 'nameplateBase');

    const cleanName = String(text || '').trim() || 'Justin';
    const firstChar = splitKeyTexts(initial || 'J')[0]?.toLocaleUpperCase() || 'J';

    // Top: Bubble Nameplate
    drawBubbleNameplate(ctx, {
      text: cleanName,
      cx: 500 * scale,
      cy: 256 * scale,
      maxTotalWidth: 910 * scale,
      baseHex: nameplateBase?.fixedHex || '#FFFFFF',
      textHex: getHex('nameplateText', '#FED41D'),
      canvasSize: size
    });

    // Bottom: one or more matching initial clicker buttons.
    const count = Math.max(1, Math.min(6, Math.round(Number(buttonCount) || 1)));
    const usableWidth = 930 * scale;
    const loopRatio = 0.21;
    const gapRatio = 0.035;
    const unitSize = Math.min(445 * scale, usableWidth / (loopRatio + count + Math.max(0, count - 1) * gapRatio));
    const gap = unitSize * gapRatio;
    const loopOverhang = unitSize * loopRatio;
    const totalWidth = loopOverhang + count * unitSize + Math.max(0, count - 1) * gap;
    const firstCenter = (size - totalWidth) / 2 + loopOverhang + unitSize / 2;
    for (let index = 0; index < count; index++) {
      const keyText = (splitKeyTexts(buttonTexts[index] || firstChar)[0] || firstChar).toLocaleUpperCase();
      drawButtonUnit(ctx, {
        cx: firstCenter + index * (unitSize + gap),
        cy: 690 * scale,
        size: unitSize,
        shellHex: swatchesByCode[baseSelections?.[index]]?.hex || getHex('buttonShell', '#9879D7'),
        capHex: swatchesByCode[keySelections?.[index]]?.hex || getHex('buttonCap', '#87D8F5'),
        textHex: '#FFFFFF',
        char: keyText,
        hasLeftLoop: index === 0,
        canvasSize: size
      });
    }
  }

  /**
   * Renders Style 2: 全名按鍵款 (Connected row of scalloped clicker buttons, 1 per character)
   */
  function renderStyle2(ctx, options) {
    const { selections, keySelections, baseSelections, text, swatchesByCode, size } = options;
    const scale = size / 1000;
    const getHex = (id, def) => (swatchesByCode[selections[id]] ? swatchesByCode[selections[id]].hex : def);

    const chars = splitKeyTexts(text || 'JASON').map((char) => char.toLocaleUpperCase());
    const n = chars.length;

    const shellHex = getHex('buttonShell', '#E5BF9A');
    const capHex = getHex('buttonCap', '#F1EDE2');
    const textHex = '#FFFFFF';
    const usableWidth = 930 * scale;
    const gapRatio = 0.028;
    const loopRatio = 0.21;
    const unitSize = Math.min(285 * scale, usableWidth / (loopRatio + n + Math.max(0, n - 1) * gapRatio));
    const gap = unitSize * gapRatio;
    const loopOverhang = unitSize * loopRatio;

    const rowOnlyWidth = n * unitSize + Math.max(0, n - 1) * gap;
    const totalVisualWidth = loopOverhang + rowOnlyWidth;
    const leftEdge = (size - totalVisualWidth) / 2 + loopOverhang;
    const cy = size * 0.50;

    // Draw small connector bridges between adjacent buttons first
    if (n > 1) {
      const bridgeH = unitSize * 0.24;
      const bridgeDepth = unitSize * 0.048;
      for (let i = 0; i < n - 1; i++) {
        const bridgeHex = swatchesByCode[baseSelections?.[i]]?.hex || shellHex;
        const bridgeTone = getTonePalette(bridgeHex);
        const rightOfCurr = leftEdge + i * (unitSize + gap) + unitSize * 0.90;
        const bridgeW = gap + unitSize * 0.20;
        ctx.fillStyle = bridgeTone.deepShadow;
        ctx.fillRect(rightOfCurr, cy - bridgeH / 2 + bridgeDepth, bridgeW, bridgeH);
        ctx.fillStyle = bridgeTone.midShadow;
        ctx.fillRect(rightOfCurr, cy - bridgeH / 2, bridgeW, bridgeH);
      }
    }

    // Draw each connected button unit left-to-right
    for (let i = 0; i < n; i++) {
      const unitCx = leftEdge + i * (unitSize + gap) + unitSize / 2;
      drawButtonUnit(ctx, {
        cx: unitCx,
        cy,
        size: unitSize,
        shellHex: swatchesByCode[baseSelections?.[i]]?.hex || shellHex,
        capHex: swatchesByCode[keySelections?.[i]]?.hex || capHex,
        textHex,
        char: chars[i],
        hasLeftLoop: i === 0,
        canvasSize: size
      });
    }
  }

  /**
   * Renders the full 2D layered product composition onto a target canvas.
   */
  async function renderProductToCanvas(canvas, options) {
    const { product, selections, keySelections, baseSelections, initial, buttonCount = 1, buttonTexts = [], text, swatchesByCode, size = 1000, clear = true } = options;
    const ctx = canvas.getContext('2d');
    if (canvas.width !== size || canvas.height !== size) {
      canvas.width = size;
      canvas.height = size;
    }
    if (clear) {
      ctx.clearRect(0, 0, size, size);
    }

    if (product.renderType === 'style1') {
      renderStyle1(ctx, { product, selections, keySelections, baseSelections, text, initial, buttonCount, buttonTexts, swatchesByCode, size });
      return;
    }
    if (product.renderType === 'style2') {
      renderStyle2(ctx, { selections, keySelections, baseSelections, text, swatchesByCode, size });
      return;
    }

    const scale = size / (product.canvasSize || 1000);

    // Preload all image layers in parallel
    const loadedLayers = await Promise.all(
      product.layers.map(async (layer) => {
        if (layer.isTextLayer) return { layer, img: null };
        const src = resolveLayerSource(layer);
        try {
          const img = await loadImage(src);
          return { layer, img, src };
        } catch (err) {
          // Fallback to bundled sample if custom or relative load failed
          if (layer.fallbackKey && global.ZERONE_SAMPLE_LAYER_FALLBACKS && global.ZERONE_SAMPLE_LAYER_FALLBACKS[layer.fallbackKey]) {
            const fallbackSrc = global.ZERONE_SAMPLE_LAYER_FALLBACKS[layer.fallbackKey];
            const img = await loadImage(fallbackSrc);
            return { layer, img, src: fallbackSrc };
          }
          throw err;
        }
      })
    );

    // Composite layers back-to-front
    for (const item of loadedLayers) {
      const { layer, img, src } = item;
      const swatchCode = selections[layer.id] || layer.defaultColorCode;
      const swatch = swatchesByCode[swatchCode];
      const hex = swatch ? swatch.hex : '#FFFFFF';

      if (layer.isTextLayer) {
        drawProductText(ctx, text, product.textConfig, hex, scale);
      } else if (img) {
        const tinted = getTintedLayerCanvas(img, layer.id + ':' + src.slice(0, 80), hex, layer.tintMode, size);
        ctx.drawImage(tinted, 0, 0, size, size);
      }
    }
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /**
   * Generates a crisp high-resolution Studio Spec Card PNG (1200x1540) or Transparent Product PNG (1000x1000).
   */
  async function generateExportCanvas(options) {
    const {
      product,
      selections,
      keySelections,
      baseSelections,
      initial,
      buttonCount = 1,
      buttonTexts = [],
      text,
      swatchesByCode,
      catalogMode,
      includeSpecCard = true
    } = options;

    if (!includeSpecCard) {
      const pureCanvas = document.createElement('canvas');
      await renderProductToCanvas(pureCanvas, {
        product,
        selections,
        keySelections,
        baseSelections,
        initial,
        buttonCount,
        buttonTexts,
        text,
        swatchesByCode,
        size: 1000,
        clear: true
      });
      return pureCanvas;
    }

    const W = 1200;
    const orderedControls = [...product.layers]
      .filter((layer) => !(['style1', 'style2'].includes(product.renderType) && ['buttonShell', 'buttonCap'].includes(layer.id)))
      .sort((a, b) => (a.controlOrder || 99) - (b.controlOrder || 99));
    const specControls = [...orderedControls];
    if (['style1', 'style2'].includes(product.renderType)) {
      const chars = product.renderType === 'style1'
        ? Array.from({ length: buttonCount }, (_, index) => buttonTexts[index] || splitKeyTexts(initial || 'J')[0] || 'J')
        : splitKeyTexts(text || product.textConfig.defaultText);
      chars.forEach((char, index) => {
        specControls.push({
          id: `keyBase${index}`,
          label: `Base ${index + 1} · ${char}`,
          labelZh: `按鍵 ${index + 1} · ${char} 底座`,
          defaultColorCode: baseSelections?.[index] || selections.buttonShell,
          controlOrder: 100 + index * 2
        });
        specControls.push({
          id: `keyCap${index}`,
          label: `Keycap ${index + 1} · ${char}`,
          labelZh: `按鍵 ${index + 1} · ${char} 鍵帽`,
          defaultColorCode: keySelections?.[index] || selections.buttonCap,
          controlOrder: 101 + index * 2
        });
      });
    }
    const rows = Math.ceil(specControls.length / 2);
    const H = 1180 + rows * 96 + 90;

    const card = document.createElement('canvas');
    card.width = W;
    card.height = H;
    const ctx = card.getContext('2d');

    // Warm studio ivory background
    ctx.fillStyle = '#FAF7F2';
    ctx.fillRect(0, 0, W, H);

    // Subtle dot grid decoration
    ctx.fillStyle = 'rgba(255, 119, 0, 0.09)';
    for (let x = 44; x < W; x += 36) {
      for (let y = 44; y < H; y += 36) {
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Main white card
    ctx.save();
    ctx.shadowColor = 'rgba(30, 30, 34, 0.08)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 36);
    ctx.strokeStyle = '#EFE6D8';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Top Header Bar (with ZERONE Chameleon Logo)
    let logoLoaded = false;
    try {
      const logoImg = await loadImage('assets/zerone-logo.png');
      ctx.save();
      drawRoundedRect(ctx, 94, 88, 56, 56, 12);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#EFE6D8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.clip();
      ctx.drawImage(logoImg, 97, 91, 50, 50);
      ctx.restore();
      logoLoaded = true;
    } catch (e) {
      logoLoaded = false;
    }

    if (!logoLoaded) {
      ctx.fillStyle = '#FF7700';
      drawRoundedRect(ctx, 96, 94, 44, 44, 12);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = "900 22px 'Outfit', sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Z', 118, 117);
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1E1E22';
    ctx.font = "800 28px 'Outfit', 'Noto Sans TC', sans-serif";
    ctx.fillText('ZERONE Color Studio', 164, 117);

    // Catalog badge (Sample vs Production)
    const badgeText = catalogMode === 'production' ? 'PANCHROMA MATTE PLA' : 'SAMPLE DEMO PALETTE';
    ctx.font = "700 18px 'Outfit', 'Noto Sans TC', sans-serif";
    const badgeW = ctx.measureText(badgeText).width + 36;
    drawRoundedRect(ctx, W - 96 - badgeW, 96, badgeW, 40, 20);
    ctx.fillStyle = catalogMode === 'production' ? '#FFF2E8' : '#F3F0EA';
    ctx.fill();
    ctx.fillStyle = catalogMode === 'production' ? '#E66600' : '#736E67';
    ctx.textAlign = 'center';
    ctx.fillText(badgeText, W - 96 - badgeW / 2, 117);

    // Product Title
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1E1E22';
    ctx.font = "800 34px 'Outfit', 'Noto Sans TC', sans-serif";
    const stylePrefix = product.styleNumber ? `${product.styleNumber} · ` : '';
    ctx.fillText(`${stylePrefix}${product.nameZh} (${product.name})`, 96, 188);

    // Preview Pad
    const padX = 96;
    const padY = 236;
    const padW = W - 192;
    const padH = 740;
    drawRoundedRect(ctx, padX, padY, padW, padH, 28);
    ctx.fillStyle = '#FAF7F2';
    ctx.fill();
    ctx.strokeStyle = '#EFE6D8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Render product preview into offscreen 760x760 canvas
    const prodCanvas = document.createElement('canvas');
    await renderProductToCanvas(prodCanvas, {
      product,
      selections,
      keySelections,
      baseSelections,
      initial,
      buttonCount,
      buttonTexts,
      text,
      swatchesByCode,
      size: 760,
      clear: true
    });

    ctx.save();
    ctx.shadowColor = 'rgba(30, 30, 34, 0.14)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 12;
    ctx.drawImage(prodCanvas, (W - 700) / 2, padY + 20, 700, 700);
    ctx.restore();

    // Entered Custom Text Bar
    const textBarY = padY + padH + 30;
    drawRoundedRect(ctx, 96, textBarY, W - 192, 76, 18);
    ctx.fillStyle = '#1E1E22';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFCBA4';
    ctx.font = "700 20px 'Outfit', 'Noto Sans TC', sans-serif";
    ctx.fillText('CUSTOM NAME / 客製文字', 128, textBarY + 39);

    const cleanTxt = String(text || '').trim();
    let displayTxt = cleanTxt || '(None)';
    if (product.renderType === 'style1') {
      const initChar = splitKeyTexts(initial || 'J')[0]?.toLocaleUpperCase() || 'J';
      const keyLetters = Array.from({ length: buttonCount }, (_, index) => buttonTexts[index] || initChar).join('-');
      displayTxt = `${cleanTxt || '(None)'}  ·  按鍵 ${keyLetters}  ·  ${buttonCount} 顆`;
    } else if (cleanTxt && product.renderType === 'style2') {
      const keyTexts = splitKeyTexts(cleanTxt);
      displayTxt = `${keyTexts.join('')}  ·  ${keyTexts.length} 顆按鍵`;
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = "800 28px 'Outfit', 'Noto Sans TC', sans-serif";
    ctx.fillText(displayTxt, W - 128, textBarY + 39);

    // Component Color Spec Grid
    const gridStartY = textBarY + 104;
    const colW = (W - 192 - 20) / 2;

    specControls.forEach((layer, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 96 + col * (colW + 20);
      const y = gridStartY + row * 96;

      const code = selections[layer.id] || layer.defaultColorCode;
      const swatch = layer.fixedHex
        ? { code: '', name: layer.fixedName || '固定白色', nameZh: '', hex: layer.fixedHex, fixed: true }
        : (swatchesByCode[code] || { code, name: 'Custom', nameZh: '', hex: '#CCCCCC' });

      drawRoundedRect(ctx, x, y, colW, 80, 16);
      ctx.fillStyle = '#FAF7F2';
      ctx.fill();
      ctx.strokeStyle = '#EFE6D8';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Swatch circle
      ctx.beginPath();
      ctx.arc(x + 42, y + 40, 20, 0, Math.PI * 2);
      ctx.fillStyle = swatch.hex;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(30, 30, 34, 0.2)';
      ctx.stroke();

      // Component label
      ctx.textAlign = 'left';
      ctx.fillStyle = '#736E67';
      ctx.font = "600 18px 'Outfit', 'Noto Sans TC', sans-serif";
      ctx.fillText(`${layer.label} (${layer.labelZh})`, x + 78, y + 27);

      // Swatch code + name
      ctx.fillStyle = '#1E1E22';
      ctx.font = "800 22px 'Outfit', 'Noto Sans TC', sans-serif";
      const labelStr = swatch.fixed
        ? `${swatch.name} ${swatch.hex}`
        : `#${swatch.code} ${swatch.name}${swatch.nameZh ? ' ' + swatch.nameZh : ''}`;
      ctx.fillText(labelStr.slice(0, 26), x + 78, y + 54);
    });

    // Product disclaimer appears above the brand footer on exported spec cards.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#736E67';
    ctx.font = "500 18px 'Outfit', 'Noto Sans TC', sans-serif";
    ctx.fillText('渲染圖為示意圖，顏色、字型與外型以實際商品為主。', W / 2, H - 118);

    // Footer Note
    ctx.textAlign = 'center';
    ctx.fillStyle = '#736E67';
    ctx.font = "500 18px 'Outfit', 'Noto Sans TC', sans-serif";
    const footerMsg = catalogMode === 'production'
      ? 'ZERONE Color Studio · 零一工坊'
      : 'ZERONE Color Studio · 零一工坊 · Sample Demo Preview (Colors & illustrations for reference)';
    ctx.fillText(footerMsg, W / 2, H - 84);

    return card;
  }

  function clearTintedCache() {
    tintedCache.clear();
  }

  global.ZeroneLayerRenderer = {
    renderProductToCanvas,
    generateExportCanvas,
    clearTintedCache,
    loadImage
  };
})(window);

