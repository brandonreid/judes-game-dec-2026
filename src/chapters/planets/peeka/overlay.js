// The "1... 2... 3!" counting screen for hide-and-seek: a soft twilight dim (Peeka can still be seen
// scampering off behind it) with big golden numbers. Plain DOM, removed on dispose().
export class CountOverlay {
  constructor(root) {
    const el = this.el = document.createElement('div');
    el.style.cssText = [
      'position:absolute', 'inset:0', 'pointer-events:none', 'display:flex', 'flex-direction:column',
      'align-items:center', 'justify-content:center', 'gap:6px',
      'background:radial-gradient(ellipse at center, rgba(20,10,48,0.62) 0%, rgba(8,4,22,0.86) 100%)',
      'opacity:0', 'transition:opacity 0.35s ease',
    ].join(';');
    this.num = document.createElement('div');
    this.num.style.cssText = 'font-size:128px;font-weight:900;color:#FFD23F;text-shadow:0 0 28px rgba(255,210,63,0.75),0 6px 0 rgba(0,0,0,0.45);transition:transform 0.18s ease-out;transform:scale(1)';
    this.sub = document.createElement('div');
    this.sub.style.cssText = 'font-size:28px;font-weight:700;color:#BFEAFF;text-shadow:0 2px 0 rgba(0,0,0,0.5);opacity:0.95';
    el.append(this.num, this.sub);
    root.prepend(el); // under the HUD + captions
  }

  show(sub = '') {
    this.num.textContent = '';
    this.sub.textContent = sub;
    this.el.style.opacity = '1';
  }

  number(text) {
    this.num.textContent = text;
    this.num.style.transition = 'none';
    this.num.style.transform = 'scale(1.6)';
    void this.num.offsetWidth;
    this.num.style.transition = 'transform 0.22s ease-out';
    this.num.style.transform = 'scale(1)';
  }

  hide() { this.el.style.opacity = '0'; }

  dispose() { this.el.remove(); }
}
