/**
 * The ground: one drawing behind every page. It rises on Overview, sinks away behind lists and
 * settles low under Assistant. It moves on every frame, so it writes to the page directly
 * instead of going through React.
 */

import { clamp } from './format';
import { STYLES, stack, textOn } from './layers';
import { easeInOut, easeOut, isPhone, linear, mix, tween, windowHeight } from './motion';

const HEADER = () => document.querySelector('header')?.offsetHeight ?? 0;

/** How tall the ground is on Overview, under the header. */
export const overviewHeight = (height) =>
  isPhone() ? clamp(height * 0.56, 400, 470) : clamp(height - 326, 470, 680);

/** Where the ground should come to rest on a page. */
function resting(page, bare) {
  const phone = isPhone();
  const height = innerHeight;
  if (page === 'home') {
    const floor = overviewHeight(windowHeight());
    const roll = bare ? 12 : 0;
    const head = document.querySelector('.headline')?.getBoundingClientRect();
    const headClear = head ? Math.max(0, head.bottom - HEADER() + 18) : 185;
    // Keep the tallest rock peak comfortably below the headline (especially on "By year"!)
    const maxScale = Math.max(120, floor - headClear);
    const scale = Math.min(floor * (phone ? 0.44 : 0.56), maxScale);
    return { floor: floor + HEADER(), scale, gap: 3, roll };
  }
  if (page === 'sign-in') {
    return { floor: height, scale: height * (phone ? 0.31 : 0.43), gap: 3, roll: 0 };
  }
  if (page === 'assistant') {
    return {
      floor: phone ? height - 64 : height,
      scale: phone ? 84 : 131,
      gap: 2,
      roll: bare ? 5 : 0,
    };
  }
  return { floor: height + 30, scale: 0, gap: 0, roll: 0 };
}

const BELONGS = ['home', 'sign-in', 'assistant'];

class Ground {
  now = { floor: 0, scale: 0, gap: 0, roll: 0 };
  grown = Array(STYLES).fill(0);
  layers = null;
  drawn = [];
  stop = () => {};

  attach(svg) {
    this.svg = svg;
    this.groups = [...svg.querySelectorAll('g')];
    this.labels = [...svg.querySelectorAll('text')];
  }

  /** Move to a page, and to new sales if they changed. */
  go(page, layers, { names = [], bare = false, instant = false } = {}) {
    this.stop();
    const first = !this.layers;
    const goal = resting(page, bare);
    const from = first ? goal : { ...this.now };
    const comparable = this.layers?.[0].length === layers[0].length;
    const before = comparable ? this.layers : layers;
    const grownBefore = [...this.grown];
    const sinks = !BELONGS.includes(page);
    const labelled = page === 'home' && !isPhone() && !bare;
    const wait = first ? 100 : 0;
    const each = instant ? 1 : first ? 900 : sinks ? 340 : 720;
    const whole = each + wait * (STYLES - 1);

    this.page = page;
    this.svg.style.position = page === 'home' ? 'absolute' : 'fixed';
    this.svg.style.visibility = 'visible';
    this.highlight(null);
    this.names = names;
    this.showLabels(false);

    const draw = (t) => {
      const passed = t * whole;
      const moved = (sinks ? easeInOut : easeOut)(Math.min(1, passed / each));
      for (const key in goal) this.now[key] = mix(from[key], goal[key], moved);
      this.layers = layers.map((layer, n) => layer.map((v, i) => mix(before[n][i], v, moved)));
      this.grown = grownBefore.map((value, n) =>
        mix(value, 1, easeOut(clamp((passed - wait * n) / each, 0, 1))),
      );
      this.draw();
    };
    const done = () => {
      if (sinks) this.svg.style.visibility = 'hidden';
      this.showLabels(labelled);
    };
    this.stop = tween(whole, draw, { done, ease: linear });
  }

  draw() {
    const width = document.documentElement.clientWidth;
    const height = this.page === 'home' ? this.now.floor : Math.max(this.now.floor, innerHeight);
    this.svg.setAttribute('width', width);
    this.svg.setAttribute('height', Math.max(height, 1));
    this.drawn = stack(this.layers, { width, ...this.now, grown: this.grown });
    // On a phone the menu bar covers the floor. Fill what is under it.
    if (height > this.now.floor) this.drawn[0].area = `${this.drawn[0].line}V${height}H0Z`;
    this.drawn.forEach(({ area, line }, n) => {
      const [colour, pattern, edge] = this.groups[n].children;
      colour.setAttribute('d', area);
      pattern.setAttribute('d', area);
      edge.setAttribute('d', line);
    });
  }

  /** Name each layer at its left end, where it is thick enough to carry a name. */
  showLabels(visible) {
    const x = innerWidth <= 1000 ? 28 : 44;
    const head = document.querySelector('.headline')?.getBoundingClientRect();
    const safeY = head ? head.bottom + scrollY + 14 : 0;
    this.labels.forEach((label, n) => {
      const top = this.drawn[n]?.top[1] ?? this.drawn[n]?.top[0];
      const bottom = n ? (this.drawn[n - 1]?.top[1] ?? this.drawn[n - 1]?.top[0]) : this.now.floor;
      const midY = (top + bottom) / 2 + 5;
      const fits = visible && this.names[n] && bottom - top > 18 && midY > safeY;
      label.style.opacity = fits ? 1 : 0;
      if (!fits) return;
      label.textContent = this.names[n];
      label.setAttribute('x', x);
      label.setAttribute('y', midY);
      label.setAttribute('fill', textOn(n));
    });
  }

  /** The layer at a week and a height on the page, or null above the ground. */
  layerAt(week, y) {
    const n = this.drawn.findIndex((layer) => y >= layer.top[week]);
    return n < 0 ? null : n;
  }

  highlight(chosen) {
    this.groups.forEach((group, n) => {
      group.style.opacity = chosen === null || chosen === n ? 1 : 0.66;
    });
  }
}

export const ground = new Ground();
