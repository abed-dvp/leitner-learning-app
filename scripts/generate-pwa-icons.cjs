const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

// 1. Regular standard icon SVG (512x512)
const standardSvg = `
<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#312E81" />
      <stop offset="100%" stop-color="#4338CA" />
    </linearGradient>
    <linearGradient id="cardGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="100%" stop-color="#F5F7FF" />
    </linearGradient>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="125%" filterUnits="userSpaceOnUse">
      <feDropShadow dx="0" dy="16" stdDeviation="20" flood-color="#1E1B4B" flood-opacity="0.45" />
    </filter>
    <filter id="subtleShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#000000" flood-opacity="0.25" />
    </filter>
  </defs>

  <!-- Background rounded squircle for standard icon -->
  <rect width="512" height="512" rx="112" fill="url(#bgGrad)" />

  <!-- Underlapping card layer 2 (rotated -6 deg) -->
  <g transform="translate(256, 256) rotate(-7) translate(-256, -256)" opacity="0.35">
    <rect x="136" y="116" width="240" height="280" rx="28" fill="#C7D2FE" filter="url(#subtleShadow)" />
  </g>

  <!-- Underlapping card layer 1 (rotated +6 deg) -->
  <g transform="translate(256, 256) rotate(6) translate(-256, -256)" opacity="0.6">
    <rect x="136" y="116" width="240" height="280" rx="28" fill="#E0E7FF" filter="url(#subtleShadow)" />
  </g>

  <!-- Main Front Flashcard (straight) -->
  <g filter="url(#shadow)">
    <rect x="136" y="116" width="240" height="280" rx="28" fill="url(#cardGrad)" stroke="#E5E7EB" stroke-width="2" />

    <!-- Card Header: German Flag accent ribbon -->
    <rect x="164" y="146" width="36" height="6" rx="3" fill="#1F2937" />
    <rect x="204" y="146" width="36" height="6" rx="3" fill="#DC2626" />
    <rect x="244" y="146" width="36" height="6" rx="3" fill="#F59E0B" />

    <!-- Center Leitner Symbol: Stylized "L" + Flashcard text lines -->
    <!-- Flashcard lines -->
    <rect x="164" y="174" width="130" height="14" rx="7" fill="#4338CA" />
    <rect x="164" y="200" width="80" height="10" rx="5" fill="#9CA3AF" />

    <!-- Cloze bracket / Accent element -->
    <rect x="164" y="234" width="184" height="60" rx="14" fill="#EEF2FF" stroke="#C7D2FE" stroke-width="1.5" />
    <rect x="180" y="252" width="48" height="10" rx="5" fill="#4338CA" />
    <rect x="236" y="252" width="70" height="10" rx="5" fill="#818CF8" />
    <rect x="180" y="270" width="100" height="8" rx="4" fill="#9CA3AF" />

    <!-- 5 Leitner Steps Indicator at card bottom -->
    <g transform="translate(164, 346)">
      <!-- Step 1 (Active) -->
      <rect x="0" y="0" width="32" height="8" rx="4" fill="#4338CA" />
      <!-- Step 2 -->
      <rect x="38" y="0" width="32" height="8" rx="4" fill="#3B82F6" />
      <!-- Step 3 -->
      <rect x="76" y="0" width="32" height="8" rx="4" fill="#06B6D4" />
      <!-- Step 4 -->
      <rect x="114" y="0" width="32" height="8" rx="4" fill="#10B981" />
      <!-- Step 5 (Mastered) -->
      <rect x="152" y="0" width="32" height="8" rx="4" fill="#F59E0B" />
    </g>
  </g>
</svg>
`;

// 2. Maskable icon SVG (512x512)
// In maskable icons, the canvas has full bleed background and all graphics stay inside safe 80% circle (r=204px around (256, 256))
const maskableSvg = `
<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="mBgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#312E81" />
      <stop offset="100%" stop-color="#4338CA" />
    </linearGradient>
    <linearGradient id="mCardGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="100%" stop-color="#F5F7FF" />
    </linearGradient>
    <filter id="mShadow" x="-10%" y="-10%" width="120%" height="125%" filterUnits="userSpaceOnUse">
      <feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#1E1B4B" flood-opacity="0.45" />
    </filter>
  </defs>

  <!-- Full-bleed background for Android safe clipping -->
  <rect width="512" height="512" fill="url(#mBgGrad)" />

  <!-- All graphics scaled down by 0.8 to remain safely inside 80% circle -->
  <g transform="translate(51.2, 51.2) scale(0.8)">
    <!-- Underlapping card layer 2 (rotated -6 deg) -->
    <g transform="translate(256, 256) rotate(-7) translate(-256, -256)" opacity="0.35">
      <rect x="136" y="116" width="240" height="280" rx="28" fill="#C7D2FE" />
    </g>

    <!-- Underlapping card layer 1 (rotated +6 deg) -->
    <g transform="translate(256, 256) rotate(6) translate(-256, -256)" opacity="0.6">
      <rect x="136" y="116" width="240" height="280" rx="28" fill="#E0E7FF" />
    </g>

    <!-- Main Front Flashcard -->
    <g filter="url(#mShadow)">
      <rect x="136" y="116" width="240" height="280" rx="28" fill="url(#mCardGrad)" stroke="#E5E7EB" stroke-width="2" />

      <!-- Card Header: German Flag accent ribbon -->
      <rect x="164" y="146" width="36" height="6" rx="3" fill="#1F2937" />
      <rect x="204" y="146" width="36" height="6" rx="3" fill="#DC2626" />
      <rect x="244" y="146" width="36" height="6" rx="3" fill="#F59E0B" />

      <!-- Card Title Lines -->
      <rect x="164" y="174" width="130" height="14" rx="7" fill="#4338CA" />
      <rect x="164" y="200" width="80" height="10" rx="5" fill="#9CA3AF" />

      <!-- Cloze bracket / Accent element -->
      <rect x="164" y="234" width="184" height="60" rx="14" fill="#EEF2FF" stroke="#C7D2FE" stroke-width="1.5" />
      <rect x="180" y="252" width="48" height="10" rx="5" fill="#4338CA" />
      <rect x="236" y="252" width="70" height="10" rx="5" fill="#818CF8" />
      <rect x="180" y="270" width="100" height="8" rx="4" fill="#9CA3AF" />

      <!-- 5 Leitner Steps Indicator at card bottom -->
      <g transform="translate(164, 346)">
        <rect x="0" y="0" width="32" height="8" rx="4" fill="#4338CA" />
        <rect x="38" y="0" width="32" height="8" rx="4" fill="#3B82F6" />
        <rect x="76" y="0" width="32" height="8" rx="4" fill="#06B6D4" />
        <rect x="114" y="0" width="32" height="8" rx="4" fill="#10B981" />
        <rect x="152" y="0" width="32" height="8" rx="4" fill="#F59E0B" />
      </g>
    </g>
  </g>
</svg>
`;

async function generate() {
  const publicDir = path.resolve(__dirname, '../public');
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  // Write SVGs
  fs.writeFileSync(path.join(publicDir, 'icon.svg'), standardSvg.trim());
  fs.writeFileSync(path.join(publicDir, 'icon-maskable.svg'), maskableSvg.trim());

  const stdBuffer = Buffer.from(standardSvg);
  const maskableBuffer = Buffer.from(maskableSvg);

  // 1. pwa-192x192.png
  await sharp(stdBuffer)
    .resize(192, 192)
    .png()
    .toFile(path.join(publicDir, 'pwa-192x192.png'));
  console.log('✓ Created pwa-192x192.png');

  // 2. pwa-512x512.png
  await sharp(stdBuffer)
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'pwa-512x512.png'));
  console.log('✓ Created pwa-512x512.png');

  // 3. pwa-maskable-192x192.png
  await sharp(maskableBuffer)
    .resize(192, 192)
    .png()
    .toFile(path.join(publicDir, 'pwa-maskable-192x192.png'));
  console.log('✓ Created pwa-maskable-192x192.png');

  // 4. pwa-maskable-512x512.png
  await sharp(maskableBuffer)
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'pwa-maskable-512x512.png'));
  console.log('✓ Created pwa-maskable-512x512.png');

  // 5. apple-touch-icon.png (180x180)
  await sharp(maskableBuffer)
    .resize(180, 180)
    .png()
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));
  console.log('✓ Created apple-touch-icon.png');

  // 6. favicon.png (48x48) & favicon.ico
  await sharp(stdBuffer)
    .resize(64, 64)
    .png()
    .toFile(path.join(publicDir, 'favicon.png'));
  console.log('✓ Created favicon.png');
}

generate().catch(err => {
  console.error(err);
  process.exit(1);
});
