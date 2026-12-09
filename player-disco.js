'use strict';

(() => {
  const overlay = document.getElementById('discoOverlay');
  const ball = overlay.querySelector('.disco-ball');
  const lights = overlay.querySelector('.disco-lights');
  const ballContext = ball.getContext('2d');
  const lightContext = lights.getContext('2d');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const rows = 16;
  const columns = 32;
  const source = { x: -0.46, y: 0.58, z: Math.sqrt(1 - 0.46 ** 2 - 0.58 ** 2) };
  let active = false;
  let frame = 0;
  let lastFrame = 0;
  let width = 0;
  let height = 0;

  function resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    lights.width = Math.round(width * scale);
    lights.height = Math.round(height * scale);
    lightContext.setTransform(scale, 0, 0, scale, 0, 0);
    ball.width = 300;
    ball.height = 300;
  }

  function point(latitude, longitude) {
    const ring = Math.cos(latitude);
    return { x: ring * Math.sin(longitude), y: Math.sin(latitude), z: ring * Math.cos(longitude) };
  }

  function glow(context, x, y, radius, alpha) {
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(235, 246, 255, ${alpha})`);
    gradient.addColorStop(0.25, `rgba(194, 222, 255, ${alpha * 0.42})`);
    gradient.addColorStop(1, 'rgba(170, 205, 255, 0)');
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  function draw(time) {
    const angle = motion.matches ? 0.6 : time * 0.00022;
    const center = 150;
    const radius = 147;
    const rect = ball.getBoundingClientRect();
    const screenX = rect.left + rect.width / 2;
    const screenY = rect.top + rect.height / 2;
    const screenRadius = rect.width / 2;
    const reflections = [];
    const glints = [];

    lightContext.clearRect(0, 0, width, height);
    ballContext.clearRect(0, 0, 300, 300);
    ballContext.save();
    ballContext.beginPath();
    ballContext.arc(center, center, radius, 0, Math.PI * 2);
    ballContext.clip();
    ballContext.fillStyle = '#0d121a';
    ballContext.fillRect(0, 0, 300, 300);

    for (let row = 0; row < rows; row++) {
      const lat = -Math.PI / 2 + (row + 0.5) * Math.PI / rows;
      const halfLat = Math.PI / rows * 0.46;
      for (let column = 0; column < columns; column++) {
        const lon = (column + 0.5) * Math.PI * 2 / columns + angle;
        const normal = point(lat, lon);
        if (normal.z <= 0) continue;

        const incidence = Math.max(0, normal.x * source.x + normal.y * source.y + normal.z * source.z);
        // The source vector points toward the lamp; reflect its incoming ray around the facet normal.
        const reflected = {
          x: 2 * incidence * normal.x - source.x,
          y: 2 * incidence * normal.y - source.y,
          z: 2 * incidence * normal.z - source.z,
        };
        const specular = incidence > 0 ? Math.pow(Math.max(0, reflected.z), 34) : 0;
        // mirror facets: each tile reflects a different part of a bright/dark environment
        const mirror = 0.5 + 0.5 * Math.sin(row * 12.9898 + column * 78.233 + angle * 0 + (row * column) * 0.37);
        const sky = Math.max(0, reflected.y * 0.5 + 0.5);
        const environment = 0.16 + 0.3 * normal.z + 0.28 * mirror * (0.4 + sky);
        const brightness = Math.min(1, environment + incidence * 0.3 + specular * 0.8);
        const shade = Math.round(Math.min(255, brightness * 255));
        const corners = [
          point(lat - halfLat, lon - Math.PI / columns * 0.92),
          point(lat - halfLat, lon + Math.PI / columns * 0.92),
          point(lat + halfLat, lon + Math.PI / columns * 0.92),
          point(lat + halfLat, lon - Math.PI / columns * 0.92),
        ];
        ballContext.beginPath();
        corners.forEach((corner, index) => {
          const x = center + corner.x * radius;
          const y = center - corner.y * radius;
          if (index === 0) ballContext.moveTo(x, y);
          else ballContext.lineTo(x, y);
        });
        ballContext.closePath();
        const facet = ballContext.createLinearGradient(
          center + corners[0].x * radius, center - corners[0].y * radius,
          center + corners[2].x * radius, center - corners[2].y * radius);
        facet.addColorStop(0, `rgb(${Math.min(255, shade + 40)}, ${Math.min(255, shade + 46)}, ${Math.min(255, shade + 56)})`);
        facet.addColorStop(1, `rgb(${Math.round(shade * 0.45)}, ${Math.round(shade * 0.5)}, ${Math.round(shade * 0.6)})`);
        ballContext.fillStyle = facet;
        ballContext.fill();

        const phase = Math.sin(row * 91.7 + column * 37.3) * 43758.5453;
        const seed = phase - Math.floor(phase);
        const flash = Math.pow(Math.max(0, Math.sin(time * (0.0009 + seed * 0.0016) + seed * 40)), 40);
        const sparkle = flash * Math.min(1, incidence * 1.4) * Math.min(1, normal.z * 1.6);
        if (sparkle > 0.12) {
          glints.push({ x: center + normal.x * radius, y: center - normal.y * radius, intensity: Math.min(1, sparkle) });
        }

        if (incidence > 0 && reflected.z > 0.12) {
          // Intersect the reflected ray with a plane in front of the sphere, representing the page.
          const distance = (3 - normal.z) / reflected.z;
          const x = screenX + (normal.x + reflected.x * distance) * screenRadius * 2.2;
          const y = screenY - (normal.y + reflected.y * distance) * screenRadius * 2.2;
          const attenuation = incidence / (1 + distance * distance * 0.055);
          if (x > -50 && x < width + 50 && y > -50 && y < height + 50 &&
              Math.hypot(x - screenX, y - screenY) > screenRadius * 1.15) {
            reflections.push({ x, y, attenuation });
          }
        }
      }
    }

    ballContext.restore();
    ballContext.strokeStyle = 'rgba(212, 229, 244, .45)';
    ballContext.lineWidth = 2;
    ballContext.beginPath();
    ballContext.arc(center, center, radius, 0, Math.PI * 2);
    ballContext.stroke();

    glints.forEach(glint => {
      glow(ballContext, glint.x, glint.y, 13, glint.intensity * 0.7);
      ballContext.strokeStyle = `rgba(255, 255, 255, ${glint.intensity * 0.8})`;
      ballContext.lineWidth = 1.2;
      const size = 5 + glint.intensity * 12;
      ballContext.beginPath();
      ballContext.moveTo(glint.x - size, glint.y);
      ballContext.lineTo(glint.x + size, glint.y);
      ballContext.moveTo(glint.x, glint.y - size);
      ballContext.lineTo(glint.x, glint.y + size);
      ballContext.stroke();
    });

    reflections.sort((a, b) => b.attenuation - a.attenuation);
    reflections.slice(0, 45).forEach(reflection => {
      glow(lightContext, reflection.x, reflection.y, 18 + reflection.attenuation * 18, reflection.attenuation * 0.28);
    });

    const brightest = glints.reduce((best, glint) => glint.intensity > best.intensity ? glint : best, { intensity: 0 });
    if (brightest.intensity > 0.2) {
      const intensity = (brightest.intensity - 0.2) / 0.8;
      const x = screenX + (brightest.x - center) / radius * screenRadius;
      const y = screenY + (brightest.y - center) / radius * screenRadius;
      glow(lightContext, x, y, 65 + intensity * 65, intensity * 0.34);
    }
  }

  function tick(time) {
    frame = 0;
    if (!active || document.hidden || motion.matches) return;
    if (time - lastFrame >= 1000 / 30) {
      draw(time);
      lastFrame = time;
    }
    frame = requestAnimationFrame(tick);
  }

  function update() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!active || document.hidden) return;
    resize();
    draw(performance.now());
    if (!motion.matches) frame = requestAnimationFrame(tick);
  }

  overlay.addEventListener('discochange', event => {
    active = event.detail.active;
    update();
  });
  addEventListener('resize', update);
  document.addEventListener('visibilitychange', update);
  motion.addEventListener('change', update);
  // when loaded after the overlay was already toggled on
  active = overlay.classList.contains('is-active');
  window.__discoReady = true;
  update();
})();
