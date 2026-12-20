/**
 * ZERONE Color Studio - Product Style, Layer & Swatch Configuration
 * ============================================================
 * Style 1 (style1): 字首按鍵 + 名牌款 (Initial Button + Bubble Nameplate Combo)
 * Style 2 (style2): 全名按鍵款 (Full-Name Connected Button Keychain Row)
 *
 * Update `swatches` below with your authoritative color numbers, names, and hex codes,
 * and set `catalogMode: 'production'` once real production swatches are loaded.
 */

window.ZERONE_DEFAULT_CONFIG = {
  appName: 'ZERONE Color Studio',
  brandTagline: '零一工坊',
  catalogMode: 'production',
  catalogTitle: 'PANCHROMA MATTE PLA',
  configVersion: 3,

  // Client-side gate for Studio Setup. The password is stored as a SHA-256 hash.
  adminAuth: {
    username: 'admin',
    passwordHash: 'db082460db6b6d2c4e501b3f1d032f2e50ace4067be21bdd42725157f64d57b3'
  },

  // Official PANCHROMA MATTE PLA 25-color swatches
  swatches: [
    { code: '01', name: 'Muted Blue', nameZh: '霧感藍', hex: '#608099' },
    { code: '02', name: 'Pastel Periwinkle', nameZh: '粉彩長春花紫', hex: '#B8AFE8' },
    { code: '03', name: 'Cotton White', nameZh: '棉花白', hex: '#F1EDE2' },
    { code: '04', name: 'Emerald Green', nameZh: '翠綠色', hex: '#298F6A' },
    { code: '05', name: 'Wood Brown', nameZh: '木質棕', hex: '#BC7C56' },
    { code: '06', name: 'Pastel Coral', nameZh: '粉彩珊瑚粉', hex: '#FD908B' },
    { code: '07', name: 'Pastel Banana', nameZh: '粉彩香蕉黃', hex: '#FCDB4E' },
    { code: '08', name: 'Pastel Beige', nameZh: '粉彩米色', hex: '#E0B89E' },
    { code: '09', name: 'Muted Terracotta', nameZh: '霧感陶土橘', hex: '#CE6F5B' },
    { code: '10', name: 'Pastel Peanut', nameZh: '粉彩花生棕', hex: '#CF9E7D' },
    { code: '11', name: 'Army Beige', nameZh: '軍裝米色', hex: '#D0AE93' },
    { code: '12', name: 'Wine Burgundy', nameZh: '葡萄酒紅', hex: '#864257' },
    { code: '13', name: 'Pastel Peach', nameZh: '粉彩蜜桃色', hex: '#FEB684' },
    { code: '14', name: 'Muted Mauve', nameZh: '霧感藕紫', hex: '#B887A4' },
    { code: '15', name: 'Lavender Purple', nameZh: '薰衣草紫', hex: '#9879D7' },
    { code: '16', name: 'Muted Teal', nameZh: '霧感藍綠', hex: '#5CA2A2' },
    { code: '17', name: 'Sakura Pink', nameZh: '櫻花粉', hex: '#F8ADCB' },
    { code: '18', name: 'Sky Blue', nameZh: '天空藍', hex: '#0CB0EF' },
    { code: '19', name: 'Seafoam Green', nameZh: '海沫綠', hex: '#6FCFB4' },
    { code: '20', name: 'Sapphire Blue', nameZh: '藍寶石藍', hex: '#0E64A1' },
    { code: '21', name: 'Scarlet Red', nameZh: '猩紅', hex: '#DB2126' },
    { code: '22', name: 'Mandarin Orange', nameZh: '橘橙', hex: '#FB9028' },
    { code: '23', name: 'Desert Brown', nameZh: '沙漠棕', hex: '#E5BF9A' },
    { code: '24', name: 'Lemon Yellow', nameZh: '檸檬黃', hex: '#FED41D' },
    { code: '25', name: 'Ice Blue', nameZh: '冰藍', hex: '#87D8F5' }
  ],

  products: {
    style1: {
      id: 'style1',
      styleNumber: '款式一',
      name: 'Initial Button + Nameplate',
      nameZh: '字首按鍵 + 名牌款',
      shortLabel: '款式一 · 字首按鍵+名牌款',
      shortLabelZh: '圖一款式・名牌與字首按鍵組',
      subtitle: 'Bubble contour nameplate paired with customizable initial-letter clicker buttons',
      subtitleZh: '立體輪廓英文名牌 ＋ 可增減字首按鍵組合',
      renderType: 'style1',
      isProcedural: true,
      canvasSize: 1000,
      textConfig: {
        defaultText: 'Justin',
        placeholder: 'e.g. Justin',
        maxLength: 12,
        recommendedLength: 8,
        uppercaseOnly: false,
        hint: '輸入英文名字供名牌顯示；按鍵字首可在下方獨立設定，不會隨名牌文字變動。'
      },
      layers: [
        {
          id: 'nameplateBase',
          label: 'Nameplate Base',
          labelZh: '名牌底板',
          fixedHex: '#FFFFFF',
          fixedName: '固定白色',
          defaultColorCode: '03',
          controlOrder: 1
        },
        {
          id: 'nameplateText',
          label: 'Nameplate Text',
          labelZh: '名牌文字',
          isTextLayer: true,
          defaultColorCode: '24',
          controlOrder: 2
        },
        {
          id: 'buttonShell',
          label: 'Base Color',
          labelZh: '底座顏色',
          defaultColorCode: '15',
          controlOrder: 3
        },
        {
          id: 'buttonCap',
          label: 'Keycap Color',
          labelZh: '鍵帽顏色',
          defaultColorCode: '25',
          controlOrder: 4
        },
        {
          id: 'buttonText',
          label: 'Initial Text',
          labelZh: '字首文字',
          isTextLayer: true,
          fixedHex: '#FFFFFF',
          fixedName: '固定白色',
          defaultColorCode: '03',
          controlOrder: 5
        }
      ],
      contrastPairs: [
        { fg: 'nameplateText', bg: 'nameplateBase', label: '名牌文字 vs 名牌底板' },
        { fg: 'buttonText', bg: 'buttonCap', label: '字首文字 vs 按鍵鍵帽' }
      ]
    },

    style2: {
      id: 'style2',
      styleNumber: '款式二',
      name: 'Full-Name Button Row',
      nameZh: '全名按鍵款',
      shortLabel: '款式二 · 全名按鍵款',
      shortLabelZh: '圖二款式・全名多顆連排按鍵',
      subtitle: 'Connected clicker buttons — one tactile keycap per letter of your name',
      subtitleZh: '依英文全名每個字母排列，多顆相連的按鍵鑰匙圈',
      renderType: 'style2',
      isProcedural: true,
      canvasSize: 1000,
      textConfig: {
        defaultText: 'JASON',
        placeholder: 'e.g. JASON',
        maxLength: 10,
        recommendedLength: 7,
        uppercaseOnly: true,
        hint: '輸入英文全名（建議 2～8 字元，如 JASON），每個字母會自動生成一顆連排按鍵'
      },
      layers: [
        {
          id: 'buttonShell',
          label: 'Base Color',
          labelZh: '底座顏色',
          defaultColorCode: '23',
          controlOrder: 1
        },
        {
          id: 'buttonCap',
          label: 'Keycap Base',
          labelZh: '鍵帽底色',
          defaultColorCode: '03',
          controlOrder: 2
        },
        {
          id: 'buttonText',
          label: 'Button Text',
          labelZh: '按鍵文字',
          isTextLayer: true,
          fixedHex: '#FFFFFF',
          fixedName: '固定白色',
          defaultColorCode: '22',
          controlOrder: 3
        }
      ],
      contrastPairs: [
        { fg: 'buttonText', bg: 'buttonCap', label: '按鍵文字 vs 按鍵鍵帽' }
      ]
    }
  }
};

