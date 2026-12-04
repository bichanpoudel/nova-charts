/**
 * Emoji for the sticker picker. These are Unicode characters rendered by the
 * viewer's system emoji font; no image assets are bundled (see DECISIONS D38).
 */
export const EMOJI_GROUPS: ReadonlyArray<{ name: string; items: ReadonlyArray<[string, string]> }> = [
  {
    name: 'Markets',
    items: [
      ['📈', 'chart increasing up'], ['📉', 'chart decreasing down'], ['📊', 'bar chart'], ['💰', 'money bag'], ['💵', 'dollar banknote'],
      ['💶', 'euro banknote'], ['💷', 'pound banknote'], ['💴', 'yen banknote'], ['🪙', 'coin'], ['🏦', 'bank'], ['💹', 'chart yen'],
      ['💎', 'gem diamond hands'], ['🐂', 'ox bull'], ['🐻', 'bear'], ['🚀', 'rocket moon'], ['🌕', 'full moon'], ['🎯', 'target bullseye'],
      ['⚖️', 'balance scale'], ['🧾', 'receipt'], ['💳', 'credit card'], ['🏛️', 'classical building exchange'], ['⏳', 'hourglass'], ['🔔', 'bell alert'],
    ],
  },
  {
    name: 'Signals',
    items: [
      ['✅', 'check yes'], ['❌', 'cross no'], ['⚠️', 'warning caution'], ['⛔', 'no entry stop'], ['🛑', 'stop sign'], ['🟢', 'green circle buy'],
      ['🔴', 'red circle sell'], ['🟡', 'yellow circle'], ['🔵', 'blue circle'], ['⬆️', 'up arrow'], ['⬇️', 'down arrow'], ['↗️', 'up right arrow'],
      ['↘️', 'down right arrow'], ['🔁', 'repeat'], ['🔥', 'fire hot'], ['❄️', 'snowflake cold'], ['⚡', 'lightning volatility'], ['💥', 'collision breakout'],
      ['🎉', 'party'], ['👀', 'eyes watch'], ['❓', 'question'], ['❗', 'exclamation'], ['📌', 'pushpin'], ['📍', 'round pushpin'], ['🚩', 'triangular flag'],
      ['🏁', 'chequered flag'], ['⭐', 'star'], ['💡', 'light bulb idea'], ['🔒', 'locked'], ['🔓', 'unlocked'],
    ],
  },
  {
    name: 'Faces',
    items: [
      ['😀', 'grinning'], ['😃', 'smiley'], ['😄', 'smile'], ['😁', 'grin'], ['😅', 'sweat smile'], ['😂', 'joy'], ['🙂', 'slightly smiling'],
      ['😉', 'wink'], ['😊', 'blush'], ['😎', 'sunglasses cool'], ['🤔', 'thinking'], ['🤨', 'raised eyebrow'], ['😐', 'neutral'],
      ['😬', 'grimace'], ['😮', 'open mouth'], ['😱', 'scream'], ['😭', 'sob'], ['😤', 'triumph'], ['😡', 'angry'], ['🤯', 'mind blown'],
      ['🥳', 'partying'], ['😴', 'sleeping'], ['🤑', 'money mouth'], ['🤞', 'crossed fingers'], ['🙏', 'pray'],
    ],
  },
  {
    name: 'Hands',
    items: [
      ['👍', 'thumbs up'], ['👎', 'thumbs down'], ['👏', 'clap'], ['🙌', 'raised hands'], ['👌', 'ok'], ['✌️', 'victory'], ['🤝', 'handshake'],
      ['👉', 'point right'], ['👈', 'point left'], ['👆', 'point up'], ['👇', 'point down'], ['✋', 'raised hand'], ['💪', 'muscle strong'], ['🫡', 'salute'],
    ],
  },
  {
    name: 'Objects',
    items: [
      ['🕐', 'clock'], ['📅', 'calendar'], ['📰', 'newspaper news'], ['📣', 'megaphone'], ['🔍', 'magnifier'], ['🧲', 'magnet'], ['🛠️', 'tools'],
      ['🧭', 'compass'], ['🗓️', 'spiral calendar'], ['📝', 'memo note'], ['📎', 'paperclip'], ['🔑', 'key'], ['🏆', 'trophy'], ['🎲', 'die gamble'],
      ['🧨', 'firecracker'], ['⛽', 'fuel oil'], ['🛢️', 'oil drum'], ['🌾', 'wheat grain'], ['☕', 'coffee'], ['🥇', 'gold medal'], ['🥈', 'silver medal'],
    ],
  },
  {
    name: 'Nature',
    items: [
      ['☀️', 'sun'], ['🌙', 'moon'], ['🌧️', 'rain'], ['⛈️', 'storm'], ['🌊', 'wave'], ['🌋', 'volcano'], ['🌪️', 'tornado'], ['🦅', 'eagle'],
      ['🐢', 'turtle slow'], ['🐇', 'rabbit fast'], ['🦈', 'shark'], ['🐋', 'whale'], ['🦄', 'unicorn'], ['🐔', 'chicken'], ['🦊', 'fox'],
    ],
  },
];

export const ALL_EMOJI: ReadonlyArray<[string, string]> = EMOJI_GROUPS.flatMap((g) => g.items);

/** Monochrome symbols: drawn in the drawing colour (text presentation, U+FE0E). */
export const SYMBOLS: ReadonlyArray<[string, string]> = (
  [
    ['★', 'star filled'], ['☆', 'star outline'], ['✓', 'check tick'], ['✗', 'cross x'], ['✚', 'plus'], ['−', 'minus'],
    ['●', 'circle dot filled'], ['○', 'circle outline'], ['■', 'square filled'], ['□', 'square outline'], ['◆', 'diamond filled'], ['◇', 'diamond outline'],
    ['▲', 'triangle up filled buy'], ['△', 'triangle up outline'], ['▼', 'triangle down filled sell'], ['▽', 'triangle down outline'], ['▶', 'play right'], ['◀', 'left'],
    ['↑', 'arrow up'], ['↓', 'arrow down'], ['←', 'arrow left'], ['→', 'arrow right'], ['↗', 'arrow up right'], ['↘', 'arrow down right'],
    ['⇧', 'thick arrow up'], ['⇩', 'thick arrow down'], ['⚑', 'flag filled'], ['⚐', 'flag outline'], ['⚠', 'warning'], ['ⓘ', 'info'],
    ['✦', 'sparkle'], ['✱', 'asterisk'], ['♥', 'heart'], ['♦', 'diamond suit'], ['♣', 'club'], ['♠', 'spade'],
    ['☀', 'sun'], ['☾', 'moon'], ['⚡', 'lightning'], ['∞', 'infinity'], ['Σ', 'sigma sum'], ['Δ', 'delta change'],
    ['$', 'dollar'], ['€', 'euro'], ['£', 'pound'], ['¥', 'yen'], ['₿', 'bitcoin'], ['%', 'percent'],
  ] as Array<[string, string]>
).map(([s, n]) => [`${s}\uFE0E`, n]);
