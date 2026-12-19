// DOM overlay for the Star Map: numbered flag badges (1-4 / ✓) and the big planet label card.
// Lives inside the HUD element (under menus and fades) and is removed on dispose.

const CSS = `
.gm-layer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.gm-badge { position: absolute; left: 0; top: 0; width: 40px; height: 40px; margin: -20px 0 0 -20px;
  border-radius: 50%; background: #ffd84a; color: #1b1740; border: 3px solid #fff;
  display: flex; align-items: center; justify-content: center; font-size: 25px; font-weight: 800; line-height: 1;
  box-shadow: 0 3px 0 rgba(0,0,0,0.35), 0 0 14px rgba(255,216,74,0.55); will-change: transform; text-shadow: none; }
.gm-badge.done { background: #5fdc6a; color: #fff; box-shadow: 0 3px 0 rgba(0,0,0,0.35), 0 0 16px rgba(124,252,107,0.7); }
.gm-badge > span { display: block; padding-top: 3px; }
.gm-badge.stamp > span { animation: gm-stamp 0.7s cubic-bezier(.2,1.7,.4,1); }
@keyframes gm-stamp { 0% { transform: scale(3.2) rotate(-25deg); opacity: 0; } 60% { opacity: 1; } 100% { transform: scale(1) rotate(0); } }
.gm-card { position: absolute; left: 0; top: 0; will-change: transform; transition: opacity 0.18s ease; opacity: 0; z-index: 2; }
.gm-card.show { opacity: 1; }
.gm-card .in { transform: translate(-50%, -100%); min-width: 230px; padding: 6px 22px 10px; border-radius: 24px;
  background: rgba(255,255,255,0.96); color: #1b1740; text-align: center; white-space: nowrap;
  box-shadow: 0 6px 0 rgba(20,16,60,0.35), 0 0 30px rgba(255,255,255,0.25); position: relative; text-shadow: none; }
.gm-card.show .in { animation: gm-pop 0.32s cubic-bezier(.2,1.6,.4,1); transform-origin: 50% 100%; }
.gm-card.below .in { transform: translate(-50%, 0); transform-origin: 50% 0; }
@keyframes gm-pop { 0% { scale: 0.6; } 100% { scale: 1; } }
.gm-card .in::after { content: ''; position: absolute; left: 50%; bottom: -13px; margin-left: -13px;
  border: 13px solid transparent; border-bottom: 0; border-top-color: rgba(255,255,255,0.96); }
.gm-card.below .in::after { bottom: auto; top: -13px; border: 13px solid transparent; border-top: 0; border-bottom-color: rgba(255,255,255,0.96); }
.gm-arrow { position: absolute; left: 0; top: 0; width: 44px; height: 56px; margin: -56px 0 0 -22px; z-index: 1; will-change: transform;
  filter: drop-shadow(0 0 2px #fff) drop-shadow(0 0 2px #fff) drop-shadow(0 0 12px rgba(255,216,74,0.9)) drop-shadow(0 4px 0 rgba(0,0,0,0.3)); }
.gm-arrow::before { content: ''; position: absolute; inset: 0; background: linear-gradient(#fff6b0, #ffd84a 45%, #ff9f1c);
  clip-path: polygon(30% 0, 70% 0, 70% 50%, 100% 50%, 50% 100%, 0 50%, 30% 50%); }
.gm-card .kick { font-size: 15px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase; color: #8a6cff; }
.gm-card .name { font-size: 29px; font-weight: 800; line-height: 1.05; }
.gm-card .status { font-size: 21px; font-weight: 800; color: #ff4f9a; line-height: 1.2; }
.gm-card .status.done { color: #23a04a; }
.gm-card .go { display: inline-block; margin-top: 6px; padding: 3px 16px 1px; border-radius: 999px;
  background: #ffd84a; color: #1b1740; font-size: 19px; font-weight: 800; box-shadow: 0 3px 0 #c47a00; }
.gm-card .go b { display: inline-block; min-width: 26px; padding: 0 6px; margin-right: 6px; border-radius: 8px; background: #1b1740; color: #fff; font-size: 16px; }
.gm-hudcol { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
.gm-pop { animation: gm-bump 0.6s cubic-bezier(.2,1.8,.4,1); }
@keyframes gm-bump { 0% { transform: scale(1.6); color: #ffd84a; } 100% { transform: scale(1); } }
`;

export class MapLabels {
  constructor(parent) {
    this.style = document.createElement('style');
    this.style.textContent = CSS;
    document.head.appendChild(this.style);
    this.layer = document.createElement('div');
    this.layer.className = 'gm-layer';
    parent.appendChild(this.layer);
    this.badges = {};
    this.card = document.createElement('div');
    this.card.className = 'gm-card';
    this.card.innerHTML = '<div class="in"></div>';
    this.cardIn = this.card.firstChild;
    this.layer.appendChild(this.card);
    this.arrow = document.createElement('div');
    this.arrow.className = 'gm-arrow';
    this.layer.appendChild(this.arrow);
    this._cardKey = '';
    this.below = false;
  }

  addBadge(id) {
    const b = document.createElement('div');
    b.className = 'gm-badge';
    b.innerHTML = '<span></span>';
    this.layer.appendChild(b);
    this.badges[id] = { el: b, text: '', done: null };
    return b;
  }

  setBadge(id, text, done) {
    const b = this.badges[id];
    if (!b || (b.text === text && b.done === done)) return;
    b.text = text; b.done = done;
    b.el.firstChild.textContent = text;
    b.el.classList.toggle('done', done);
  }

  stamp(id) {
    const b = this.badges[id];
    if (!b) return;
    b.el.classList.remove('stamp');
    void b.el.offsetWidth;
    b.el.classList.add('stamp');
  }

  placeBadge(id, x, y, visible = true) {
    const b = this.badges[id];
    if (!b) return;
    b.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    b.el.style.display = visible ? '' : 'none';
  }

  showCard(html) {
    if (this._cardKey !== html) { this.cardIn.innerHTML = html; this._cardKey = html; }
    this.card.classList.remove('show');
    void this.card.offsetWidth;
    this.card.classList.add('show');
  }
  hideCard() { this.card.classList.remove('show'); }
  get cardShown() { return this.card.classList.contains('show'); }
  placeCard(x, y, below = false) {
    this.card.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    if (below !== this.below) { this.below = below; this.card.classList.toggle('below', below); }
  }
  placeArrow(x, y, scale, visible) {
    this.arrow.style.display = visible ? '' : 'none';
    if (visible) this.arrow.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(3)})`;
  }
  cardSize() { return { w: this.cardIn.offsetWidth, h: this.cardIn.offsetHeight }; }

  dispose() { this.layer.remove(); this.style.remove(); }
}
