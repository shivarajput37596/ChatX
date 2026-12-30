/* =====================================================================
   ChatX Built-In Animated GIF Library (Zero Broken Links, Instant Load)
   Stored as crisp animated SVG stickers + supports custom HTTPS .gif URLs
   ===================================================================== */
(function () {
  function makeAnimatedGifUrl(bg1, bg2, emoji, label, anim = 'bounce') {
    const motion = {
      bounce: `<animateTransform attributeName="transform" type="translate" values="0 0; 0 -8; 0 0" dur="0.9s" repeatCount="indefinite"/>`,
      pulse: `<animateTransform attributeName="transform" type="scale" values="1; 1.18; 1" additive="sum" dur="1.05s" repeatCount="indefinite"/>`,
      wiggle: `<animateTransform attributeName="transform" type="rotate" values="-10 0 0; 10 0 0; -10 0 0" dur="0.75s" repeatCount="indefinite"/>`,
      spin: `<animateTransform attributeName="transform" type="rotate" values="0 0 0; 360 0 0" dur="3.4s" repeatCount="indefinite"/>`,
      float: `<animateTransform attributeName="transform" type="translate" values="0 3; 0 -6; 0 3" dur="1.6s" repeatCount="indefinite"/>`
    }[anim] || '';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 150" width="220" height="150">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="220" height="150" rx="18" fill="url(#g)"/>
      <circle cx="34" cy="28" r="3" fill="#fff" opacity="0.7">
        <animate attributeName="opacity" values="0.2;0.9;0.2" dur="1.5s" repeatCount="indefinite"/>
      </circle>
      <circle cx="188" cy="36" r="4" fill="#fff" opacity="0.6">
        <animate attributeName="opacity" values="0.8;0.2;0.8" dur="1.9s" repeatCount="indefinite"/>
      </circle>
      <circle cx="176" cy="118" r="2.5" fill="#fff" opacity="0.7">
        <animate attributeName="opacity" values="0.3;1;0.3" dur="1.3s" repeatCount="indefinite"/>
      </circle>
      <g transform="translate(110 66)">
        <g>${motion}
          <text x="0" y="16" text-anchor="middle" font-size="56">${emoji}</text>
        </g>
      </g>
      <rect x="24" y="108" width="172" height="28" rx="14" fill="rgba(0,0,0,0.34)"/>
      <text x="110" y="127" text-anchor="middle" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="14" letter-spacing="0.8" fill="#ffffff">${label}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  window.CHATX_GIF_CATEGORIES = [
    { id: 'all', label: 'Trending' },
    { id: 'hi', label: 'Hi / Bye' },
    { id: 'love', label: 'Love' },
    { id: 'funny', label: 'Funny' },
    { id: 'party', label: 'Party' },
    { id: 'mood', label: 'Mood' }
  ];

  window.CHATX_GIFS = [
    { id: 'gif-hey', cat: 'hi', title: 'HEY THERE', tags: 'hi hello hey namaste wave', url: makeAnimatedGifUrl('#0891b2', '#7c3aed', '👋', 'HEY THERE!', 'wiggle') },
    { id: 'gif-gm', cat: 'hi', title: 'GOOD MORNING', tags: 'gm morning sun subah', url: makeAnimatedGifUrl('#f59e0b', '#ec4899', '☀️', 'GOOD MORNING', 'pulse') },
    { id: 'gif-gn', cat: 'hi', title: 'GOOD NIGHT', tags: 'gn night moon sleep', url: makeAnimatedGifUrl('#1e1b4b', '#312e81', '🌙', 'GOOD NIGHT', 'float') },
    { id: 'gif-bye', cat: 'hi', title: 'BYE BYE', tags: 'bye tata later cya', url: makeAnimatedGifUrl('#2563eb', '#ec4899', '✌️', 'SEE YOU SOON', 'wiggle') },

    { id: 'gif-love', cat: 'love', title: 'LOVE YOU', tags: 'love heart pyar cute', url: makeAnimatedGifUrl('#ec4899', '#9333ea', '💖', 'SO MUCH LOVE', 'pulse') },
    { id: 'gif-hug', cat: 'love', title: 'WARM HUG', tags: 'hug care sweet miss', url: makeAnimatedGifUrl('#f43f5e', '#f97316', '🤗', 'BIG HUG!', 'bounce') },
    { id: 'gif-kiss', cat: 'love', title: 'BLUSHING', tags: 'cute shy blush heart', url: makeAnimatedGifUrl('#db2777', '#6d28d9', '🥰', 'SO SWEET!', 'float') },
    { id: 'gif-thanks', cat: 'love', title: 'THANK YOU', tags: 'thanks thankyou shukriya', url: makeAnimatedGifUrl('#0d9488', '#22d3ee', '🙏', 'THANK YOU!', 'bounce') },

    { id: 'gif-lol', cat: 'funny', title: 'HAHA LOL', tags: 'lol haha funny laugh joke', url: makeAnimatedGifUrl('#f59e0b', '#ef4444', '🤣', 'HAHA LOL!', 'wiggle') },
    { id: 'gif-cool', cat: 'funny', title: 'TOO COOL', tags: 'cool swag boss hero', url: makeAnimatedGifUrl('#0ea5e9', '#6d28d9', '😎', 'TOO COOL!', 'float') },
    { id: 'gif-mind', cat: 'funny', title: 'MIND BLOWN', tags: 'wow omg shock crazy', url: makeAnimatedGifUrl('#7c3aed', '#ec4899', '🤯', 'MIND BLOWN!', 'pulse') },
    { id: 'gif-oops', cat: 'funny', title: 'OOPS SORRY', tags: 'oops sorry galti', url: makeAnimatedGifUrl('#f97316', '#db2777', '🙈', 'OOPS SORRY', 'wiggle') },

    { id: 'gif-party', cat: 'party', title: 'PARTY TIME', tags: 'party celebrate dance win', url: makeAnimatedGifUrl('#22d3ee', '#ec4899', '🎉', 'PARTY TIME!', 'bounce') },
    { id: 'gif-fire', cat: 'party', title: 'ON FIRE', tags: 'fire lit awesome op', url: makeAnimatedGifUrl('#ef4444', '#f59e0b', '🔥', 'PURE FIRE!', 'pulse') },
    { id: 'gif-clap', cat: 'party', title: 'BRAVO', tags: 'clap bravo congrats nice', url: makeAnimatedGifUrl('#10b981', '#0891b2', '👏', 'WELL DONE!', 'bounce') },
    { id: 'gif-star', cat: 'party', title: 'SUPERSTAR', tags: 'star legend best champ', url: makeAnimatedGifUrl('#8b5cf6', '#22d3ee', '🌟', 'SUPERSTAR!', 'spin') },

    { id: 'gif-sad', cat: 'mood', title: 'FEELING LOW', tags: 'sad cry upset miss', url: makeAnimatedGifUrl('#334155', '#1e1b4b', '🥺', 'MISS YOU...', 'float') },
    { id: 'gif-ok', cat: 'mood', title: 'OKAY DONE', tags: 'ok yes done thumbsup', url: makeAnimatedGifUrl('#059669', '#2563eb', '👍', 'OKAY DONE!', 'bounce') },
    { id: 'gif-coffee', cat: 'mood', title: 'CHAI TIME', tags: 'chai tea coffee chill', url: makeAnimatedGifUrl('#92400e', '#d97706', '☕', 'CHAI TIME!', 'float') },
    { id: 'gif-wait', cat: 'mood', title: 'THINKING', tags: 'wait hmm think', url: makeAnimatedGifUrl('#4f46e5', '#06b6d4', '🤔', 'HMMM...', 'wiggle') }
  ];
})();
