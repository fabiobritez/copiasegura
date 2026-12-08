/*
 * Copia Segura
 * Copyright (C) 2026 Fabio Britez
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/*
 * sample.js - A made-up document, drawn from code.
 *
 * It has two uses. On the cover it shows what a protected copy looks like
 * before anyone is asked to load their own document. And it can be loaded into
 * the tool as a practice photo, so the whole flow can be tried, and the site
 * verified, without touching a real ID.
 *
 * Drawn on a canvas instead of shipped as an image so that there is no binary
 * to audit: what the card contains is readable right here. It imitates no real
 * document and every value on it is a placeholder.
 */

// The card is designed on a 1000-unit wide canvas with the ID-1 proportion
// (85.6 x 54 mm). Everything below is expressed in those units.
const SAMPLE_WIDTH = 1000;
const SAMPLE_HEIGHT = 631;

// What a careful user would cover on this card, in card units. The cover
// animation uses them; the tool itself never proposes zones (Decision 6).
const SAMPLE_ZONES = [
  { x: 40, y: 472, width: 920, height: 138 },  // barcode
  { x: 668, y: 166, width: 296, height: 48 },  // "trámite" number
  { x: 668, y: 262, width: 296, height: 92 },  // signature
];

function drawSampleCard(ctx, width) {
  const unit = width / SAMPLE_WIDTH;
  const W = SAMPLE_WIDTH;
  const H = SAMPLE_HEIGHT;

  ctx.save();
  ctx.scale(unit, unit);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  ctx.fillStyle = '#f6f9fc';
  ctx.fillRect(0, 0, W, H);

  // Fine wavy lines, the way security printing fills the background of a card.
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    const base = 112 + i * 21;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 10) {
      const y = base + Math.sin(x / 58 + i * 0.55) * 9 + Math.sin(x / 17 + i) * 2.5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = i % 2 ? 'rgba(116,172,223,0.30)' : 'rgba(116,172,223,0.17)';
    ctx.stroke();
  }

  ctx.fillStyle = '#74acdf';
  ctx.fillRect(0, 0, W, 104);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 40px system-ui, sans-serif';
  ctx.fillText('DOCUMENTO DE EJEMPLO', 50, 67);
  ctx.font = '600 21px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('MUESTRA SIN VALOR', 950, 62);
  ctx.textAlign = 'left';

  // Photo: a silhouette, clipped to its box.
  ctx.save();
  ctx.beginPath();
  ctx.rect(50, 138, 236, 300);
  ctx.clip();
  ctx.fillStyle = '#cdd9e5';
  ctx.fillRect(50, 138, 236, 300);
  ctx.fillStyle = '#9db1c4';
  ctx.beginPath();
  ctx.arc(168, 248, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(168, 446, 108, 112, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const field = (label, value, x, y) => {
    ctx.fillStyle = '#5d6e80';
    ctx.font = '500 19px system-ui, sans-serif';
    ctx.fillText(label, x, y + 18);
    if (!value) return;
    ctx.fillStyle = '#15222f';
    ctx.font = '700 33px system-ui, sans-serif';
    ctx.fillText(value, x, y + 52);
  };

  field('Apellido', 'MUESTRA', 320, 150);
  field('Nombre', 'JUANA INÉS', 320, 232);
  field('Documento', '00.000.000', 320, 314);
  field('Fecha de nacimiento', '01 ENE 1990', 320, 396);

  field('Trámite N.º', '00123456789', 680, 150);
  field('Firma', '', 680, 232);
  field('Vencimiento', '01 ENE 2040', 680, 396);

  // Signature: one continuous scribble.
  ctx.strokeStyle = '#1d2f45';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(690, 325);
  ctx.bezierCurveTo(705, 262, 735, 268, 728, 318);
  ctx.bezierCurveTo(722, 352, 760, 282, 778, 300);
  ctx.bezierCurveTo(796, 318, 782, 344, 806, 316);
  ctx.bezierCurveTo(824, 294, 838, 338, 860, 312);
  ctx.bezierCurveTo(880, 288, 902, 322, 940, 290);
  ctx.stroke();

  // Barcode in the manner of a PDF417: rows of modules between two solid
  // guards. A fixed seed keeps the pattern identical on every run.
  let seed = 7;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = '#10161d';
  ctx.fillRect(50, 482, 22, 118);
  ctx.fillRect(928, 482, 22, 118);
  for (let row = 0; row < 15; row++) {
    for (let col = 0; col < 168; col++) {
      if (random() < 0.5) ctx.fillRect(82 + col * 5, 482 + row * 8, 5, 8);
    }
  }

  ctx.restore();
}

/*
 * The practice photo: the card lying on a table, slightly crooked, so that
 * the framing step has something to straighten.
 */
function makeSamplePhoto() {
  const photo = document.createElement('canvas');
  photo.width = 1600;
  photo.height = 1200;
  const ctx = photo.getContext('2d');

  const table = ctx.createLinearGradient(0, 0, 1600, 1200);
  table.addColorStop(0, '#9b866c');
  table.addColorStop(1, '#6d5a47');
  ctx.fillStyle = table;
  ctx.fillRect(0, 0, 1600, 1200);
  ctx.strokeStyle = 'rgba(60, 44, 30, 0.16)';
  ctx.lineWidth = 2;
  for (let y = 40; y < 1200; y += 74) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(500, y + 16, 1100, y - 14, 1600, y + 8);
    ctx.stroke();
  }

  const cardWidth = 1120;
  const cardHeight = Math.round((cardWidth * SAMPLE_HEIGHT) / SAMPLE_WIDTH);
  const card = document.createElement('canvas');
  card.width = cardWidth;
  card.height = cardHeight;
  drawSampleCard(card.getContext('2d'), cardWidth);

  ctx.translate(800, 600);
  ctx.rotate(-0.075);
  ctx.translate(-cardWidth / 2, -cardHeight / 2);

  const corner = 40;
  const outline = () => {
    ctx.beginPath();
    ctx.moveTo(corner, 0);
    ctx.arcTo(cardWidth, 0, cardWidth, cardHeight, corner);
    ctx.arcTo(cardWidth, cardHeight, 0, cardHeight, corner);
    ctx.arcTo(0, cardHeight, 0, 0, corner);
    ctx.arcTo(0, 0, cardWidth, 0, corner);
    ctx.closePath();
  };

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#f6f9fc';
  outline();
  ctx.fill();
  ctx.restore();

  outline();
  ctx.clip();
  ctx.drawImage(card, 0, 0);

  card.width = 0;
  return photo;
}

/*
 * Cover animation, played once: the bars cover the sensitive fields and then
 * the watermark settles over the whole card. The watermark is drawn by the
 * same drawWatermark() the export uses, so the cover shows the real output and
 * not an artist's impression of it.
 *
 * mark = { line1, code }. Returns a function that repaints the final state,
 * for when the canvas changes size.
 */
function playCover(canvas, mark) {
  const ctx = canvas.getContext('2d');
  const card = document.createElement('canvas');
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const BAR_START = 700;
  const BAR_GAP = 330;
  const BAR_TIME = 380;
  const MARK_START = BAR_START + BAR_GAP * SAMPLE_ZONES.length + 250;
  const MARK_TIME = 700;
  const END = MARK_START + MARK_TIME;

  const clamp = (v) => Math.max(0, Math.min(1, v));
  const ease = (v) => 1 - Math.pow(1 - v, 3);

  let drawnWidth = 0;

  function resize() {
    const cssWidth = canvas.clientWidth;
    if (!cssWidth) return false; // hidden: nothing to measure
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(cssWidth * dpr);
    if (width === drawnWidth) return true;
    drawnWidth = width;
    canvas.width = width;
    canvas.height = Math.round((width * SAMPLE_HEIGHT) / SAMPLE_WIDTH);
    card.width = canvas.width;
    card.height = canvas.height;
    drawSampleCard(card.getContext('2d'), card.width);
    return true;
  }

  function paint(time) {
    const unit = canvas.width / SAMPLE_WIDTH;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(card, 0, 0);

    SAMPLE_ZONES.forEach((zone, i) => {
      const progress = ease(clamp((time - BAR_START - i * BAR_GAP) / BAR_TIME));
      if (progress <= 0) return;
      ctx.fillStyle = '#0f172a'; // the same fill redact.js burns in
      ctx.fillRect(zone.x * unit, zone.y * unit, zone.width * unit * progress, zone.height * unit);
    });

    const strength = clamp((time - MARK_START) / MARK_TIME);
    if (strength > 0) {
      drawWatermark(ctx, canvas.width, canvas.height, {
        line1: mark.line1,
        code: mark.code,
        opacity: 0.3 * strength,
      });
    }
  }

  function final() {
    if (resize()) paint(END);
  }

  if (!resize()) return final;

  if (still || !window.requestAnimationFrame) {
    paint(END);
    return final;
  }

  let start = 0;
  function tick(now) {
    if (!start) start = now;
    const time = now - start;
    paint(time);
    if (time < END) requestAnimationFrame(tick);
  }
  paint(0);
  requestAnimationFrame(tick);
  return final;
}
