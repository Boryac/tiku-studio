export function mountFluidBackdrop(canvas: HTMLCanvasElement, getTheme: () => 'iridescent' | 'dark') {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let rafId = 0;
  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let pointerX = 0.5;
  let pointerY = 0.35;
  let targetX = 0.5;
  let targetY = 0.35;

  const orbs = [
    { x: 0.18, y: 0.22, r: 0.38, vx: 0.00018, vy: 0.00013, colorLight: 'rgba(0, 0, 255, 0.13)', colorDark: 'rgba(88, 125, 185, 0.13)' },
    { x: 0.82, y: 0.18, r: 0.34, vx: -0.00015, vy: 0.00016, colorLight: 'rgba(0, 184, 255, 0.16)', colorDark: 'rgba(65, 151, 161, 0.09)' },
    { x: 0.72, y: 0.82, r: 0.36, vx: -0.00013, vy: -0.00014, colorLight: 'rgba(216, 255, 43, 0.16)', colorDark: 'rgba(118, 110, 174, 0.10)' },
    { x: 0.24, y: 0.78, r: 0.30, vx: 0.00016, vy: -0.00012, colorLight: 'rgba(123, 44, 255, 0.10)', colorDark: 'rgba(166, 114, 100, 0.05)' },
  ];

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const onPointerMove = (e: PointerEvent) => {
    targetX = e.clientX / Math.max(1, width);
    targetY = e.clientY / Math.max(1, height);
  };

  const render = () => {
    const isDark = getTheme() === 'dark';
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = isDark ? '#10151D' : '#F4F5F8';
    ctx.fillRect(0, 0, width, height);

    pointerX += (targetX - pointerX) * 0.035;
    pointerY += (targetY - pointerY) * 0.035;

    const maxDim = Math.max(width, height);
    for (let i = 0; i < orbs.length; i++) {
      const orb = orbs[i];
      if (!reducedMotion) {
        orb.x += orb.vx;
        orb.y += orb.vy;
        if (orb.x < 0.05 || orb.x > 0.95) orb.vx *= -1;
        if (orb.y < 0.05 || orb.y > 0.95) orb.vy *= -1;
      }
      const influence = i === 0 ? 0.08 : -0.04;
      const cx = (orb.x + (pointerX - 0.5) * influence) * width;
      const cy = (orb.y + (pointerY - 0.5) * influence) * height;
      const rad = orb.r * maxDim;

      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      grad.addColorStop(0, isDark ? orb.colorDark : orb.colorLight);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!reducedMotion) {
      rafId = requestAnimationFrame(render);
    }
  };

  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  render();

  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onPointerMove);
  };
}
