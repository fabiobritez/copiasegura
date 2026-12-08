/*
 * Copia Segura
 * Copyright (C) 2026 Fabio Britez
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/*
 * main.js - Flow orchestration.
 *
 * Five-step state machine: 1 Load · 2 Frame · 3 Protect · 4 Mark · 5
 * Download. This module only coordinates: native-resolution safety lives in
 * editor.js, irreversibility in redact.js, and final-file hygiene in export.js.
 */


const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const editor = new Editor($('#canvas'));
const redactor = new Redactor();

// Set once the cover animation has run: repaints the sample card when the
// canvas changes size.
let repaintCover = null;

const state = {
  step: 1,
  template: TEMPLATES[0],
  zones: [],           // proposed/manual zones not applied yet (master coords)
  appliedZones: [],    // zones already burned in, aligned with the redactor stack
  manualCount: 0,
  burnedCount: 0,   // zones burned into the current master
  drag: null,          // rectangle in progress {x0,y0,x1,y1} (master coords)
  corners: null,       // 4 framing points (master coords)
  activeCorner: -1,    // index of the corner being dragged
  grabOffset: null,    // finger-to-corner distance, so it does not jump on grab
  watermark: { recipient: '', purpose: '', date: '', code: null, opacity: 0.28 },
  codeRequest: 0,      // to discard hash computations that arrive late
  cornersMoved: false, // a corner was dragged and the crop not applied yet
  cropped: false,      // the photo was straightened: there is an original to go back to
  sample: false,       // the practice document, not a photo of the user
  downloaded: false,   // do not nag on exit if the work is already saved
};

const STEP_NAMES = ['Cargar', 'Encuadrar', 'Tapar', 'Marcar', 'Descargar'];

/* ================= navigation ================= */

function goToStep(n) {
  const changed = state.step !== n;
  state.step = n;
  // The cover gives way to the workspace once editing starts: the canvas needs
  // the room.
  document.body.classList.toggle('working', n > 1);
  $$('.step').forEach((section) => {
    section.hidden = Number(section.dataset.step) !== n;
  });
  $$('#steps li').forEach((item, i) => {
    const step = i + 1;
    item.classList.toggle('active', step === n);
    item.classList.toggle('done', step < n);
    // aria-current tells the screen reader which step the user is on.
    if (step === n) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
    // A finished step is a way back. Step 1 is not: going back there means
    // discarding the photo, and that has its own button.
    item.querySelector('button').disabled = !(step < n && step > 1);
  });
  paintStepLabel(n);
  $('#sampleBanner').hidden = !(state.sample && n > 1);
  $('#noZonesConfirm').hidden = true;
  $('#hideActions').hidden = false;

  // There is a single canvas and it travels to the active step, so the photo is
  // always ABOVE the controls instead of requiring a scroll to see it.
  const canvasArea = $('#canvasArea');
  const slot = document.querySelector('.step[data-step="' + n + '"] .canvas-slot');
  if (slot) {
    slot.appendChild(canvasArea);
    canvasArea.hidden = false;
  } else {
    canvasArea.hidden = true;
  }

  if (n === 2) {
    if (!state.corners) state.corners = editor.initialCorners();
    refreshFrameTools();
  }
  if (n === 3) {
    refreshGuide();
    refreshZoneList();
  }
  if (n === 4) recomputeCode();
  if (n === 5) refreshFinalPreview();

  if (n >= 2 && n <= 4) {
    editor.fitView();
    renderCurrent();
  }
  if (n === 1 && repaintCover) repaintCover();

  if (changed) {
    // A new step starts at its top, and its heading takes the focus so that a
    // screen reader announces where the user landed.
    window.scrollTo(0, 0);
    const heading = document.querySelector('.step[data-step="' + n + '"] [tabindex="-1"]');
    if (heading) heading.focus({ preventScroll: true });
  }
}

// On a phone the five names do not fit, so the bar shows this instead.
function paintStepLabel(n) {
  const label = $('#stepLabel');
  label.textContent = '';
  const name = document.createElement('strong');
  name.textContent = STEP_NAMES[n - 1];
  const position = document.createElement('span');
  position.textContent = 'Paso ' + n + ' de ' + STEP_NAMES.length;
  label.appendChild(name);
  label.appendChild(document.createTextNode(' ')); // read as two words, not one
  label.appendChild(position);
}

$$('#steps button').forEach((button) => {
  button.addEventListener('click', () => goToStep(Number(button.dataset.go)));
});

/* ================= render ================= */

function watermarkText() {
  const w = state.watermark;
  return [w.recipient, w.purpose, w.date]
    .map((t) => t.trim())
    .filter(Boolean)
    .join(' · ');
}

function renderCurrent() {
  if (!editor.loaded) return;
  const guides = {};
  if (state.step === 2) {
    guides.corners = state.corners;
  } else if (state.step === 3) {
    guides.zones = state.zones;
    guides.dragRect = state.drag;
  } else if (state.step === 4) {
    const line1 = watermarkText();
    if (line1 || state.watermark.code) {
      guides.watermark = (ctx, width, height) =>
        drawWatermark(ctx, width, height, {
          line1,
          code: state.watermark.code,
          opacity: state.watermark.opacity,
        });
    }
  }
  editor.render(guides);
}

/* ================= step 1 · load ================= */

async function loadFile(file, isSample) {
  if (!file || !file.type.startsWith('image/')) {
    notify('Ese archivo no es una imagen. Elegí una foto en JPG o PNG.');
    return;
  }
  try {
    await editor.loadFile(file);
  } catch (e) {
    notify('No se pudo abrir esa imagen. Probá con otra foto, en JPG o PNG.');
    return;
  }
  state.sample = Boolean(isSample);
  resetEditing();
  goToStep(2);
}

/*
 * The practice document goes through exactly the same path as a real photo:
 * it is encoded to a file and loaded like any other, so trying the tool with
 * it exercises the same code.
 */
function loadSample() {
  const photo = makeSamplePhoto();
  photo.toBlob((blob) => {
    photo.width = 0;
    if (!blob) {
      notify('No se pudo generar el documento de ejemplo en este navegador.');
      return;
    }
    loadFile(new File([blob], 'ejemplo.png', { type: 'image/png' }), true);
  }, 'image/png');
}

function resetEditing() {
  state.zones = [];
  state.burnedCount = 0;
  state.appliedZones = [];
  state.downloaded = false;
  state.drag = null;
  state.corners = editor.initialCorners();
  state.cornersMoved = false;
  state.cropped = false;
  redactor.clear();
  $('#btnUndo').disabled = true;
  $('#downloadDone').hidden = true;
  $('#downloadMsg').textContent = '';
}

/*
 * The field never keeps the chosen photo. A browser that finds the same file
 * already selected fires `cancel` instead of `change`, and the page would sit
 * on the cover as if nothing had been picked. That happens when the browser
 * restores the field on its own after coming back to the page, so the field is
 * emptied both after reading the file and right before opening the picker.
 */
$('#fileInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) loadFile(file);
});

const dropZone = $('#uploadZone');
dropZone.addEventListener('click', () => {
  const input = $('#fileInput');
  input.value = '';
  input.click();
});
// relatedTarget is null when the pointer leaves the window altogether.
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) dropZone.classList.remove('dragover');
});

// The whole cover accepts the drop, not only the dashed frame: a photo that
// misses it by a few pixels would otherwise make the browser leave the page
// to display the file.
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (state.step === 1) dropZone.classList.add('dragover');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (state.step === 1 && e.dataTransfer.files.length) loadFile(e.dataTransfer.files[0]);
});

// Pasting works too: a photo copied from a chat or a screenshot tool.
document.addEventListener('paste', (e) => {
  if (state.step !== 1 || !e.clipboardData) return;
  const image = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
  if (image) loadFile(image);
});

$('#btnSample').addEventListener('click', loadSample);
$('#btnUseOwn').addEventListener('click', resetAll);

/* ================= step 2 · frame ================= */

/*
 * Rotating or straightening warps the master, so zone coordinates and the undo
 * stack no longer match it and are discarded. `burnedCount` is not: those
 * pixels are still covered in the transformed image.
 */
function invalidateGeometry() {
  state.zones = [];
  state.appliedZones = [];
  state.corners = editor.initialCorners();
  state.cornersMoved = false;
  redactor.clear();
  $('#btnUndo').disabled = true;
}

/*
 * The buttons of the framing step say what will happen. "Continue" becomes
 * "crop and continue" once a corner was moved, because that is what it does:
 * someone who places the four corners and moves on expects the crop, and
 * silently dropping it would send them to the next step with the wrong image.
 */
function refreshFrameTools() {
  $('#btnContinue2').textContent = state.cornersMoved ? 'Recortar y continuar' : 'Continuar';
  $('#btnStraighten').disabled = !state.cornersMoved && state.cropped;
  // There is something to go back to after a crop, and also after a redaction:
  // the original is the photo from before both.
  $('#btnRestore').disabled = !(state.cropped || state.burnedCount > 0);
}

$('#btnRotate').addEventListener('click', () => {
  editor.rotate90();
  invalidateGeometry();
  refreshFrameTools();
  renderCurrent();
});

/*
 * Straightens with the current corners. `then` runs only if it worked.
 */
function straighten(then) {
  if (!state.corners) return;
  const buttons = [$('#btnStraighten'), $('#btnContinue2')];
  buttons.forEach((b) => (b.disabled = true));
  $('#btnStraighten').textContent = 'Enderezando…';

  // One frame so the browser paints the pending state before the computation,
  // which blocks the thread for a few hundred ms on large photos.
  requestAnimationFrame(() => {
    setTimeout(() => {
      const ok = editor.applyCorners(state.corners);
      buttons.forEach((b) => (b.disabled = false));
      $('#btnStraighten').textContent = 'Enderezar y recortar';
      if (!ok) {
        notify(
          'No se pudo recortar con esas esquinas. Fijate que no estén encimadas ' +
            'ni cruzadas: tienen que formar un cuadrilátero alrededor del documento.'
        );
        return;
      }
      invalidateGeometry();
      state.cropped = true;
      // The image already IS the cropped document, so the handles go to the
      // four tips instead of floating inside.
      state.corners = editor.edgeCorners();
      refreshFrameTools();
      renderCurrent();
      if (then) then();
    }, 0);
  });
}

$('#btnStraighten').addEventListener('click', () => straighten());

$('#btnRestore').addEventListener('click', () => {
  // Unlike rotating, this restores the canvas from before any redaction, so
  // the burned pixels are genuinely gone.
  editor.restoreFraming();
  state.burnedCount = 0;
  state.cropped = false;
  invalidateGeometry();
  refreshFrameTools();
  renderCurrent();
});

$('#btnChangeImage').addEventListener('click', resetAll);
$('#btnContinue2').addEventListener('click', () => {
  if (state.cornersMoved) straighten(() => goToStep(3));
  else goToStep(3);
});

/* ================= step 3 · protect ================= */

/*
 * The document type lives here and not in the framing step because this is
 * where it changes something: the guidance on what to cover.
 */
function buildTemplateList() {
  const list = $('#templateList');
  for (const t of TEMPLATES) {
    const label = document.createElement('label');
    label.className = 'template-card';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'template';
    radio.value = t.id;
    radio.checked = t.id === state.template.id;
    radio.addEventListener('change', () => {
      // Only the guidance changes. The zones already marked stay: they belong
      // to the photo, not to the kind of document.
      state.template = templateById(t.id);
      refreshGuide();
    });
    const name = document.createElement('span');
    name.textContent = t.name;
    label.appendChild(radio);
    label.appendChild(name);
    list.appendChild(label);
  }
}

/*
 * Guidance on what to cover is text, not rectangles: seven DNI series with
 * different layouts circulate, and a misplaced rectangle that the user confirms
 * without looking is the worst possible failure of this tool.
 */
function refreshGuide() {
  // The single most important item stays ALWAYS visible; the rest goes in the
  // disclosure. Inside a closed <details> many people would never read it.
  $('#keyText').textContent = state.template.key;
  $('#templateHint').textContent = state.template.description;
  paintGuide($('#coverList'), state.template.hide);
  paintGuide($('#keepList'), state.template.keep);
}

function paintGuide(list, entries) {
  list.textContent = '';
  // The title is always on screen and the reason opens on demand: the list is
  // a checklist first and an explanation second.
  for (const entry of entries) {
    const item = document.createElement('li');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    const title = document.createElement('span');
    title.className = 'guide-title';
    title.textContent = entry.title;
    summary.appendChild(title);
    if (entry.critical) {
      const tag = document.createElement('span');
      tag.className = 'guide-tag';
      tag.textContent = 'Imprescindible';
      summary.appendChild(tag);
    }
    const detail = document.createElement('p');
    detail.textContent = entry.detail;
    details.appendChild(summary);
    details.appendChild(detail);
    item.appendChild(details);
    list.appendChild(item);
  }
}


function updateCounter() {
  const marked = state.zones.filter((z) => z.active).length;
  const total = marked + state.burnedCount;
  const counter = $('#zoneCount');
  counter.textContent = total;
  counter.classList.toggle('zero', total === 0);
  $('#btnUndo').disabled = redactor.availableSteps === 0;
}

function refreshZoneList() {
  const list = $('#zoneList');
  list.textContent = '';
  if (!state.zones.length) {
    const empty = document.createElement('li');
    empty.className = 'zone-empty';
    empty.textContent =
      state.burnedCount > 0
        ? 'Ya tapaste ' + state.burnedCount +
          (state.burnedCount === 1 ? ' zona' : ' zonas') +
          '. Si falta alguna, arrastrá sobre la foto para marcarla.'
        : 'Todavía no marcaste ninguna. Arrastrá sobre la foto, empezando por el código de barras.';
    list.appendChild(empty);
    updateCounter();
    return;
  }
  for (const zone of state.zones) {
    const item = document.createElement('li');
    item.className = 'zone-item';

    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = zone.active;
    box.addEventListener('change', () => {
      zone.active = box.checked;
      renderCurrent();
    });
    const name = document.createElement('span');
    name.textContent = zone.label;
    label.appendChild(box);
    label.appendChild(name);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove';
    remove.setAttribute('aria-label', 'Quitar ' + zone.label);
    remove.textContent = '✕';
    remove.addEventListener('click', () => {
      state.zones = state.zones.filter((z) => z.id !== zone.id);
      refreshZoneList();
      renderCurrent();
    });

    item.appendChild(label);
    item.appendChild(remove);
    list.appendChild(item);
  }
  updateCounter();
}

function fillMode() {
  const chosen = $$('input[name="fillMode"]').find((r) => r.checked);
  return chosen ? chosen.value : 'solid';
}

function applyRedaction() {
  const active = state.zones.filter((z) => z.active);
  if (!active.length) return false;
  redactor.apply(editor.master, active, fillMode());
  state.appliedZones.push(...active);
  state.burnedCount += active.length;
  state.zones = state.zones.filter((z) => !z.active);
  $('#btnUndo').disabled = false;
  refreshZoneList();
  renderCurrent();
  return true;
}

/*
 * Undo restores the last hidden zone and puts it back in the list as marked, so
 * it can be adjusted and applied again.
 */
$('#btnUndo').addEventListener('click', () => {
  if (redactor.undo(editor.master)) {
    state.burnedCount = Math.max(0, state.burnedCount - 1);
    const zone = state.appliedZones.pop();
    if (zone) {
      zone.active = true;
      state.zones.push(zone);
    }
  }
  refreshZoneList();
  renderCurrent();
});

$('#btnBack3').addEventListener('click', () => goToStep(2));
$('#btnContinue3').addEventListener('click', () => {
  // Safety belt: pending zones are burned in here, so nobody moves on believing
  // they covered something that was still only an outline.
  applyRedaction();

  // Without this question, someone can walk the whole flow without hiding
  // anything and download the full document believing it is protected. It is
  // the most expensive mistake a user of this tool can make, so it is asked on
  // screen, with the two answers as buttons, instead of in a notice that goes
  // away on its own.
  if (state.burnedCount === 0) {
    $('#noZonesConfirm').hidden = false;
    $('#hideActions').hidden = true;
    $('#btnStayHide').focus();
    return;
  }
  goToStep(4);
});

function closeNoZonesConfirm() {
  $('#noZonesConfirm').hidden = true;
  $('#hideActions').hidden = false;
}

$('#btnStayHide').addEventListener('click', closeNoZonesConfirm);
$('#btnSkipHide').addEventListener('click', () => goToStep(4));

/* ================= step 4 · mark ================= */

async function recomputeCode() {
  const line1 = watermarkText();
  const request = ++state.codeRequest;
  // The button says what moving on means: with the fields empty there is no
  // mark, and the user should not find that out in the next step.
  $('#btnContinue4').textContent = line1 ? 'Continuar' : 'Seguir sin marca';
  if (!line1) {
    state.watermark.code = null;
    $('#codeOutput').textContent = '-';
    renderCurrent();
    return;
  }
  const code = await copyCode(
    state.watermark.recipient.trim(),
    state.watermark.purpose.trim(),
    state.watermark.date.trim()
  );
  if (request !== state.codeRequest) return; // arrived late: something changed
  state.watermark.code = code;
  $('#codeOutput').textContent = code;
  renderCurrent();
}

function bindWatermarkField(selector, key) {
  $(selector).addEventListener('input', (e) => {
    state.watermark[key] = e.target.value;
    recomputeCode();
  });
}
bindWatermarkField('#fieldRecipient', 'recipient');
bindWatermarkField('#fieldPurpose', 'purpose');
bindWatermarkField('#fieldDate', 'date');

$('#rangeOpacity').addEventListener('input', (e) => {
  state.watermark.opacity = Number(e.target.value) / 100;
  renderCurrent();
});

$('#btnBack4').addEventListener('click', () => goToStep(3));
$('#btnContinue4').addEventListener('click', () => goToStep(5));

/* ================= step 5 · download ================= */

function finalOptions() {
  const line1 = watermarkText();
  const withWatermark = $('#checkWatermark').checked && line1;
  return {
    grayscale: $('#checkGrayscale').checked,
    watermark: withWatermark
      ? { line1, code: state.watermark.code, opacity: state.watermark.opacity }
      : null,
  };
}

function refreshFinalPreview() {
  const line1 = watermarkText();
  $('#checkWatermark').disabled = !line1;
  if (!line1) $('#checkWatermark').checked = false;
  $('#codeRow').hidden = !(line1 && state.watermark.code);
  $('#finalCode').textContent = state.watermark.code || '';

  const composed = composeFinal(editor.master, finalOptions());
  const finalView = $('#finalCanvas');
  const container = finalView.parentElement;
  const scale = Math.min(
    1,
    Math.max(200, container.clientWidth) / composed.width,
    Math.round(window.innerHeight * 0.55) / composed.height
  );
  const dpr = window.devicePixelRatio || 1;
  const cssWidth = Math.round(composed.width * scale);
  const cssHeight = Math.round(composed.height * scale);
  finalView.width = Math.round(cssWidth * dpr);
  finalView.height = Math.round(cssHeight * dpr);
  finalView.style.width = cssWidth + 'px';
  finalView.style.height = cssHeight + 'px';
  const ctx = finalView.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.drawImage(composed, 0, 0, cssWidth, cssHeight);
  composed.width = 0; // release the preview composition buffer
}

$('#checkGrayscale').addEventListener('change', refreshFinalPreview);
$('#checkWatermark').addEventListener('change', refreshFinalPreview);

$('#btnDownload').addEventListener('click', async () => {
  const chosen = $$('input[name="format"]').find((r) => r.checked);
  const format = chosen ? chosen.value : 'png';
  const composed = composeFinal(editor.master, finalOptions());
  try {
    const name = await download(composed, format);
    state.downloaded = true;
    $('#downloadMsg').textContent =
      'Se descargó como ' + name + '. Abrilo y revisalo antes de mandarlo.';
    $('#downloadDone').hidden = false;
  } catch (e) {
    notify('No se pudo generar el archivo: ' + e.message);
  } finally {
    composed.width = 0;
  }
});

$('#btnBack5').addEventListener('click', () => goToStep(4));
$('#btnReset').addEventListener('click', resetAll);

// Copying needs a secure context. Opened from a local file there is none, so
// the button is removed instead of left there to fail.
if (navigator.clipboard && navigator.clipboard.writeText) {
  $('#btnCopyCode').addEventListener('click', () => {
    const button = $('#btnCopyCode');
    navigator.clipboard.writeText(state.watermark.code || '').then(
      () => {
        button.textContent = 'Copiado';
        setTimeout(() => (button.textContent = 'Copiar'), 2000);
      },
      () => notify('No se pudo copiar. Seleccioná el código y copialo a mano.')
    );
  });
} else {
  $('#btnCopyCode').hidden = true;
}

/* ================= shared ================= */

function resetAll() {
  state.manualCount = 0;
  state.burnedCount = 0;
  editor.reset();
  redactor.clear();
  state.zones = [];
  state.appliedZones = [];
  state.drag = null;
  state.corners = null;
  state.cornersMoved = false;
  state.cropped = false;
  state.sample = false;
  state.activeCorner = -1;
  state.watermark = { recipient: '', purpose: '', date: todayDate(), code: null, opacity: 0.28 };
  state.downloaded = false;
  $('#fileInput').value = '';
  $('#fieldRecipient').value = '';
  $('#fieldPurpose').value = '';
  $('#fieldDate').value = todayDate();
  $('#rangeOpacity').value = 28;
  $('#codeOutput').textContent = '-';
  $('#downloadMsg').textContent = '';
  $('#downloadDone').hidden = true;
  goToStep(1);
}

/*
 * Floating notice. A fixed toast rather than a banner at the top of the page:
 * most of the interaction happens scrolled down, where a top banner would land
 * off screen.
 */
function notify(message) {
  const notice = $('#notice');
  notice.textContent = '';
  const text = document.createElement('span');
  text.textContent = message;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'notice-close';
  close.setAttribute('aria-label', 'Cerrar aviso');
  close.textContent = '✕';
  close.addEventListener('click', () => {
    notice.hidden = true;
  });
  notice.appendChild(text);
  notice.appendChild(close);
  notice.hidden = false;
  clearTimeout(notify._timer);
  // 7 s: the safety messages are long and must be readable to the end.
  notify._timer = setTimeout(() => {
    notice.hidden = true;
  }, 7000);
}

function todayDate() {
  const today = new Date();
  const dd = String(today.getDate()).padStart(2, '0');
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  return dd + '/' + mm + '/' + today.getFullYear();
}

/* ---------- pointer interaction on the view ----------
 *
 * Two deliberately distinct behaviours, one per step:
 *   Step 2 (framing) -> drag the four corners of the quadrilateral.
 *   Step 3 (hiding)  -> drag to draw new rectangles.
 */

const viewCanvas = $('#canvas');

/*
 * Grab radius of a handle, in screen pixels. Noticeably larger than the drawn
 * circle (13 px) because nobody hits the exact vertex, least of all with a
 * finger, which also covers the point it is aiming at.
 */
const GRAB_RADIUS =
  window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 48 : 34;

function nearestCorner(event) {
  if (!state.corners) return -1;
  const box = viewCanvas.getBoundingClientRect();
  const px = event.clientX - box.left;
  const py = event.clientY - box.top;

  // Never grab two corners at once: the radius is capped below half the shortest
  // side, so even a small quadrilateral stays unambiguous.
  let shortestSide = Infinity;
  for (let i = 0; i < 4; i++) {
    const a = state.corners[i];
    const b = state.corners[(i + 1) % 4];
    shortestSide = Math.min(shortestSide, Math.hypot(b.x - a.x, b.y - a.y) * editor.scale);
  }
  const radius = Math.min(GRAB_RADIUS, Math.max(16, shortestSide * 0.45));

  let best = -1;
  let bestDistance = radius;
  state.corners.forEach((q, i) => {
    const d = Math.hypot(q.x * editor.scale - px, q.y * editor.scale - py);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  });
  return best;
}

viewCanvas.addEventListener('pointerdown', (e) => {
  if (!editor.loaded || (state.step !== 2 && state.step !== 3)) return;
  e.preventDefault();
  viewCanvas.setPointerCapture(e.pointerId);

  if (state.step === 2) {
    state.activeCorner = nearestCorner(e);
    if (state.activeCorner >= 0) {
      // Keeping the finger-to-corner offset avoids a jump on grab and, more
      // importantly, leaves the corner VISIBLE while it is moved: under the
      // finger it cannot be aligned with anything.
      const p = editor.masterPoint(e);
      const q = state.corners[state.activeCorner];
      state.grabOffset = { x: q.x - p.x, y: q.y - p.y };
    }
    // Grabbing nothing does nothing, silently: the instruction is already on
    // screen and a red banner on every missed tap annoys more than it helps.
    return;
  }

  const p = editor.masterPoint(e);
  state.drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
  renderCurrent();
});

viewCanvas.addEventListener('pointermove', (e) => {
  if (state.step === 2) {
    if (state.activeCorner < 0) return;
    const p = editor.masterPoint(e);
    const d = state.grabOffset || { x: 0, y: 0 };
    state.corners[state.activeCorner] = editor.clampToMaster({
      x: p.x + d.x,
      y: p.y + d.y,
    });
    if (!state.cornersMoved) {
      state.cornersMoved = true;
      refreshFrameTools();
    }
    renderCurrent();
    return;
  }

  if (!state.drag) return;
  const p = editor.masterPoint(e);
  state.drag.x1 = p.x;
  state.drag.y1 = p.y;
  renderCurrent();
});

viewCanvas.addEventListener('pointerup', () => {
  if (state.step === 2) {
    state.activeCorner = -1;
    state.grabOffset = null;
    return;
  }

  if (!state.drag) return;
  const a = state.drag;
  const rect = {
    x: Math.min(a.x0, a.x1),
    y: Math.min(a.y0, a.y1),
    width: Math.abs(a.x1 - a.x0),
    height: Math.abs(a.y1 - a.y0),
  };
  state.drag = null;

  if (rect.width >= 8 && rect.height >= 8) {
    state.manualCount++;
    state.zones.push({
      id: state.manualCount,
      label: 'Zona ' + state.manualCount,
      level: 'manual',
      source: 'manual',
      active: true,
      rect,
    });
    refreshZoneList();
    closeNoZonesConfirm(); // the question no longer applies: there is a zone
  }
  renderCurrent();
});

viewCanvas.addEventListener('pointercancel', () => {
  state.drag = null;
  state.activeCorner = -1;
  state.grabOffset = null;
  renderCurrent();
});

/* ---------- startup ---------- */

window.addEventListener('resize', () => {
  if (state.step === 1 && repaintCover) repaintCover();
  if (!editor.loaded) return;
  if (state.step >= 2 && state.step <= 4) {
    editor.fitView();
    renderCurrent();
  } else if (state.step === 5) {
    refreshFinalPreview();
  }
});

window.addEventListener('beforeunload', (e) => {
  // Only nag when there is work that would be lost. After downloading, the
  // result is already on the user's disk.
  if (editor.loaded && !state.downloaded && !state.sample) e.preventDefault();
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    /* without the SW the app still works; only offline mode is lost */
  });
}

buildTemplateList();
state.watermark.date = todayDate();
$('#fieldDate').value = state.watermark.date;
goToStep(1);

// The cover shows a protected copy of the sample document, marked with the
// same example the form suggests in step 4.
copyCode('Inmobiliaria San Martín', 'Garantía de alquiler', todayDate()).then((code) => {
  repaintCover = playCover($('#coverCanvas'), {
    line1: 'Inmobiliaria San Martín · Garantía de alquiler · ' + todayDate(),
    code,
  });
});
