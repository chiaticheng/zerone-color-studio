# ZERONE Color Studio

Mobile-first 2D layered image recoloring studio for **Custom Button Keychains (`客製化按鍵鑰匙圈`)** and **Name Tags (`姓名吊牌`)**.

## Features
- **2D Layered Image Recoloring**: Real-time HTML5 Canvas compositing (`multiply`, `silhouette`, or `original` mode per layer).
- **Product-Specific Component Controls**:
  - **Custom Button Keychain**: Ring (`鑰匙圈環`), Body (`主體外殼`), Base (`底座`), Button Background (`按鍵底色`), Text (`文字`).
  - **Name Tag**: Base (`底板`), Body (`主體外框`), Text (`文字`).
- **Live Personalized English Text**: Auto-fitting display text with relief shading and contrast tip.
- **Client-Side Export**: Downloads a high-resolution composed preview PNG (with or without the color specification card) and provides one-tap copying of the text specification and shareable design link.
- **In-App Studio Setup (`資產與色票管理`)**: Replace sample PNG layers, adjust text bounds, edit/bulk-import numbered color swatches (`#Code`, `Name`, `Hex`), and export `studio-config.json`.

## Replacing Sample Assets & Sample Swatches Permanently
1. **Replace Layered PNG Files**:
   - Keychain layers: `assets/layers/keychain/{ring,base,body,buttonBg}.png`
   - Name Tag layers: `assets/layers/nametag/{base,body}.png`
   - Recommended format: `1000×1000px` transparent PNGs aligned to the same canvas, rendered in neutral white/light-gray shading so `multiply` tinting preserves bevels and highlights.
2. **Update Authoritative Swatches**:
   - Edit `js/studio-config.js` → `ZERONE_DEFAULT_CONFIG.swatches` with your production color numbers, names, and hex values.
   - Change `catalogMode: 'sample'` to `catalogMode: 'production'` once real assets and swatches are in place.

## Hosting for a Shareable Public URL
This `ZERONE/` project folder is 100% static (HTML/CSS/JS/PNG) with no server or database required.
- **Local XAMPP**: Start Apache and visit `http://localhost/ZERONE/`
- **GitHub Pages**: Push the project to the `main` branch of a GitHub repository. The workflow in `.github/workflows/deploy-pages.yml` publishes the site automatically. In the repository, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The public URL will appear in the workflow deployment details.
- **Other static hosting**: Upload the `ZERONE/` folder to Cloudflare Pages, Netlify Drop, or Vercel to obtain an HTTPS public URL.
