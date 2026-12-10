import fs from 'fs';
import path from 'path';
import { Resvg } from '@resvg/resvg-js';

// SVG 1: Main App Icon (1024x1024)
const mainSvg = `<svg width="1024" height="1024" viewBox="0 0 1024 1024" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- Background Gradient -->
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3A02E5" />
      <stop offset="50%" stop-color="#2800C4" />
      <stop offset="100%" stop-color="#180088" />
    </linearGradient>

    <!-- Radial Top-Left Light Highlight -->
    <radialGradient id="topGlow" cx="25%" cy="20%" r="60%">
      <stop offset="0%" stop-color="#8052FF" stop-opacity="0.45" />
      <stop offset="100%" stop-color="#3A02E5" stop-opacity="0" />
    </radialGradient>

    <!-- Front Card Purple Neon Glow -->
    <filter id="purpleGlow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="32" result="blur1" />
      <feGaussianBlur stdDeviation="16" result="blur2" />
      <feMerge>
        <feMergeNode in="blur1" />
        <feMergeNode in="blur2" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>

    <!-- Deep Shadow for Cards -->
    <filter id="cardShadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="-10" dy="18" stdDeviation="20" flood-color="#08003A" flood-opacity="0.45" />
    </filter>

    <!-- Ring Gradient -->
    <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.8" />
      <stop offset="50%" stop-color="#D8B4FE" stop-opacity="0.5" />
      <stop offset="100%" stop-color="#818CF8" stop-opacity="0.2" />
    </linearGradient>

    <!-- Front Card Surface Gradient -->
    <linearGradient id="frontCardGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="70%" stop-color="#FAF5FF" />
      <stop offset="100%" stop-color="#F3E8FF" />
    </linearGradient>

    <!-- Back Cards Surface Gradients -->
    <linearGradient id="cardGrad2" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FAF5FF" />
      <stop offset="100%" stop-color="#E9D5FF" />
    </linearGradient>

    <linearGradient id="cardGrad3" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F3E8FF" />
      <stop offset="100%" stop-color="#D8B4FE" />
    </linearGradient>

    <linearGradient id="cardGrad4" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#E9D5FF" />
      <stop offset="100%" stop-color="#C084FC" />
    </linearGradient>

    <linearGradient id="cardGrad5" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#D8B4FE" />
      <stop offset="100%" stop-color="#A855F7" />
    </linearGradient>

    <!-- Cap Fill Gradient -->
    <linearGradient id="capGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#2800B0" />
      <stop offset="100%" stop-color="#19007E" />
    </linearGradient>
  </defs>

  <!-- Background Canvas Squircle -->
  <rect width="1024" height="1024" rx="224" fill="url(#bgGrad)" />
  <rect width="1024" height="1024" rx="224" fill="url(#topGlow)" />

  <!-- Orbital Ring Loop around base -->
  <g transform="translate(520, 560) rotate(-18)">
    <ellipse cx="0" cy="0" rx="360" ry="120" fill="none" stroke="url(#ringGrad)" stroke-width="20" opacity="0.65" filter="url(#cardShadow)" />
  </g>

  <!-- 3D Perspective Flashcard Stack -->
  <!-- Group container with overall perspective angle -->
  <g transform="translate(100, 110) rotate(-10) skewX(-8)">

    <!-- Card 5 (Backmost / Rightmost) -->
    <g transform="translate(560, 210) rotate(14)">
      <rect x="0" y="0" width="220" height="310" rx="36" fill="url(#cardGrad5)" opacity="0.85" filter="url(#cardShadow)" />
      <rect x="0" y="0" width="220" height="310" rx="36" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.4" />
    </g>

    <!-- Card 4 -->
    <g transform="translate(470, 225) rotate(11)">
      <rect x="0" y="0" width="225" height="315" rx="38" fill="url(#cardGrad4)" opacity="0.9" filter="url(#cardShadow)" />
      <rect x="0" y="0" width="225" height="315" rx="38" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.5" />
    </g>

    <!-- Card 3 -->
    <g transform="translate(380, 240) rotate(8)">
      <rect x="0" y="0" width="230" height="320" rx="40" fill="url(#cardGrad3)" opacity="0.95" filter="url(#cardShadow)" />
      <rect x="0" y="0" width="230" height="320" rx="40" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.6" />
    </g>

    <!-- Card 2 -->
    <g transform="translate(290, 255) rotate(5)">
      <rect x="0" y="0" width="235" height="325" rx="42" fill="url(#cardGrad2)" filter="url(#cardShadow)" />
      <rect x="0" y="0" width="235" height="325" rx="42" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.75" />
    </g>

    <!-- Glow Behind Front Card -->
    <g transform="translate(160, 245) rotate(1)">
      <rect x="-10" y="-10" width="280" height="360" rx="52" fill="#B57CFF" opacity="0.7" filter="url(#purpleGlow)" />
    </g>

    <!-- Card 1 (Frontmost / Leftmost - Prominent White Card) -->
    <g transform="translate(170, 250) rotate(1)">
      <rect x="0" y="0" width="260" height="340" rx="48" fill="url(#frontCardGrad)" filter="url(#cardShadow)" />
      <rect x="0" y="0" width="260" height="340" rx="48" fill="none" stroke="#FFFFFF" stroke-width="4" opacity="0.9" />

      <!-- Graduation Cap Icon on Front Card -->
      <g transform="translate(130, 170)">
        <!-- Mortarboard Top Diamond -->
        <path d="M 0 -52 L 72 -14 L 0 24 L -72 -14 Z" fill="url(#capGrad)" />
        
        <!-- Skullcap Underneath -->
        <path d="M -44 5 C -44 32, 44 32, 44 5 L 44 -5 L -44 -5 Z" fill="url(#capGrad)" />

        <!-- Tassel String and Button -->
        <circle cx="0" cy="-14" r="6" fill="#180088" />
        <path d="M 0 -14 Q 50 -10, 52 18 L 52 42" stroke="#180088" stroke-width="5.5" stroke-linecap="round" fill="none" />
        <!-- Tassel Fringe Bulb -->
        <path d="M 46 42 L 58 42 L 55 64 L 49 64 Z" fill="#180088" />
      </g>
    </g>

  </g>
</svg>`;

// SVG 2: Maskable Icon (1024x1024 full bleed background, scaled elements inside 80% safe zone circle)
const maskableSvg = `<svg width="1024" height="1024" viewBox="0 0 1024 1024" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="mBgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3A02E5" />
      <stop offset="50%" stop-color="#2800C4" />
      <stop offset="100%" stop-color="#180088" />
    </linearGradient>

    <radialGradient id="mTopGlow" cx="25%" cy="20%" r="60%">
      <stop offset="0%" stop-color="#8052FF" stop-opacity="0.45" />
      <stop offset="100%" stop-color="#3A02E5" stop-opacity="0" />
    </radialGradient>

    <filter id="mPurpleGlow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="28" result="blur1" />
      <feMerge>
        <feMergeNode in="blur1" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>

    <filter id="mCardShadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="-8" dy="14" stdDeviation="16" flood-color="#08003A" flood-opacity="0.4" />
    </filter>

    <linearGradient id="mRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.8" />
      <stop offset="50%" stop-color="#D8B4FE" stop-opacity="0.5" />
      <stop offset="100%" stop-color="#818CF8" stop-opacity="0.2" />
    </linearGradient>

    <linearGradient id="mFrontCardGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="70%" stop-color="#FAF5FF" />
      <stop offset="100%" stop-color="#F3E8FF" />
    </linearGradient>

    <linearGradient id="mCardGrad2" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FAF5FF" />
      <stop offset="100%" stop-color="#E9D5FF" />
    </linearGradient>

    <linearGradient id="mCardGrad3" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F3E8FF" />
      <stop offset="100%" stop-color="#D8B4FE" />
    </linearGradient>

    <linearGradient id="mCardGrad4" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#E9D5FF" />
      <stop offset="100%" stop-color="#C084FC" />
    </linearGradient>

    <linearGradient id="mCardGrad5" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#D8B4FE" />
      <stop offset="100%" stop-color="#A855F7" />
    </linearGradient>

    <linearGradient id="mCapGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#2800B0" />
      <stop offset="100%" stop-color="#19007E" />
    </linearGradient>
  </defs>

  <!-- Full-bleed background for maskable adaptive clipping -->
  <rect width="1024" height="1024" fill="url(#mBgGrad)" />
  <rect width="1024" height="1024" fill="url(#mTopGlow)" />

  <!-- Scaled content inside 80% safe zone circle (center 512, 512, radius ~400) -->
  <g transform="translate(512, 512) scale(0.78) translate(-512, -512)">

    <!-- Orbital Ring Loop around base -->
    <g transform="translate(520, 560) rotate(-18)">
      <ellipse cx="0" cy="0" rx="360" ry="120" fill="none" stroke="url(#mRingGrad)" stroke-width="20" opacity="0.65" filter="url(#mCardShadow)" />
    </g>

    <!-- 3D Perspective Flashcard Stack -->
    <g transform="translate(100, 110) rotate(-10) skewX(-8)">

      <!-- Card 5 -->
      <g transform="translate(560, 210) rotate(14)">
        <rect x="0" y="0" width="220" height="310" rx="36" fill="url(#mCardGrad5)" opacity="0.85" filter="url(#mCardShadow)" />
        <rect x="0" y="0" width="220" height="310" rx="36" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.4" />
      </g>

      <!-- Card 4 -->
      <g transform="translate(470, 225) rotate(11)">
        <rect x="0" y="0" width="225" height="315" rx="38" fill="url(#mCardGrad4)" opacity="0.9" filter="url(#mCardShadow)" />
        <rect x="0" y="0" width="225" height="315" rx="38" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.5" />
      </g>

      <!-- Card 3 -->
      <g transform="translate(380, 240) rotate(8)">
        <rect x="0" y="0" width="230" height="320" rx="40" fill="url(#mCardGrad3)" opacity="0.95" filter="url(#mCardShadow)" />
        <rect x="0" y="0" width="230" height="320" rx="40" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.6" />
      </g>

      <!-- Card 2 -->
      <g transform="translate(290, 255) rotate(5)">
        <rect x="0" y="0" width="235" height="325" rx="42" fill="url(#mCardGrad2)" filter="url(#mCardShadow)" />
        <rect x="0" y="0" width="235" height="325" rx="42" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.75" />
      </g>

      <!-- Glow Behind Front Card -->
      <g transform="translate(160, 245) rotate(1)">
        <rect x="-10" y="-10" width="280" height="360" rx="52" fill="#B57CFF" opacity="0.7" filter="url(#mPurpleGlow)" />
      </g>

      <!-- Card 1 (Frontmost) -->
      <g transform="translate(170, 250) rotate(1)">
        <rect x="0" y="0" width="260" height="340" rx="48" fill="url(#mFrontCardGrad)" filter="url(#mCardShadow)" />
        <rect x="0" y="0" width="260" height="340" rx="48" fill="none" stroke="#FFFFFF" stroke-width="4" opacity="0.9" />

        <!-- Graduation Cap Icon -->
        <g transform="translate(130, 170)">
          <path d="M 0 -52 L 72 -14 L 0 24 L -72 -14 Z" fill="url(#mCapGrad)" />
          <path d="M -44 5 C -44 32, 44 32, 44 5 L 44 -5 L -44 -5 Z" fill="url(#mCapGrad)" />
          <circle cx="0" cy="-14" r="6" fill="#180088" />
          <path d="M 0 -14 Q 50 -10, 52 18 L 52 42" stroke="#180088" stroke-width="5.5" stroke-linecap="round" fill="none" />
          <path d="M 46 42 L 58 42 L 55 64 L 49 64 Z" fill="#180088" />
        </g>
      </g>

    </g>
  </g>
</svg>`;

// Write SVG files
fs.writeFileSync('public/icon.svg', mainSvg);
fs.writeFileSync('public/icon-maskable.svg', maskableSvg);

// Render function helper
function renderToPng(svgString, width, outputPath) {
  const resvg = new Resvg(svgString, {
    fitTo: { mode: 'width', value: width }
  });
  const pngData = resvg.render().asPng();
  fs.writeFileSync(outputPath, pngData);
  console.log(`Saved ${outputPath} (${width}x${width}, ${pngData.length} bytes)`);
}

// Generate all PNG assets
renderToPng(mainSvg, 512, 'public/pwa-512x512.png');
renderToPng(mainSvg, 192, 'public/pwa-192x192.png');
renderToPng(maskableSvg, 512, 'public/pwa-maskable-512x512.png');
renderToPng(maskableSvg, 192, 'public/pwa-maskable-192x192.png');
renderToPng(mainSvg, 180, 'public/apple-touch-icon.png');
renderToPng(mainSvg, 64, 'public/favicon.png');

console.log('All icons generated successfully!');
