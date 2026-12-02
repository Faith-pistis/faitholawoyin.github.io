(() => {
  const byId = (id) => document.getElementById(id);
  const controls = {
    gap: byId('gapControl'), source: byId('sourceControl'), noise: byId('noiseControl'),
    drift: byId('driftControl'), feedback: byId('feedbackControl')
  };
  const palette = { raw: '#ad9bff', corrected: '#64e1ff', grid: 'rgba(183,204,235,.13)', text: '#95a9ca' };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const gapOutput = byId('gapOutput');
  const svgGapLabel = byId('svgGapLabel');
  const diaphragm = byId('diaphragm');
  const gapArrow = byId('gapArrow');
  const emitBeam = byId('emitBeam');
  const returnBeam = byId('returnBeam');
  const receiverCanvas = byId('receiverChart');
  const adcCanvas = byId('adcChart');

  const noiseAt = (i, seed) => {
    const x = Math.sin((i + 1) * 127.1 + seed * 311.7) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  };

  function drawChart(canvas, series, options) {
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width < 4) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(bounds.width * dpr);
    const height = Math.round(bounds.height * dpr);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = bounds.width, h = bounds.height;
    const m = { left: 47, right: 9, top: 16, bottom: 25 };
    const pw = w - m.left - m.right, ph = h - m.top - m.bottom;
    const yMin = options.min, yMax = options.max;
    const y = (v) => m.top + (1 - (v - yMin) / (yMax - yMin)) * ph;
    ctx.clearRect(0, 0, w, h);
    ctx.font = '11px Inter, sans-serif';
    ctx.lineWidth = 1;
    for (let t = 0; t <= 4; t += 1) {
      const yy = m.top + ph * t / 4;
      ctx.beginPath(); ctx.moveTo(m.left, yy); ctx.lineTo(w - m.right, yy);
      ctx.strokeStyle = palette.grid; ctx.stroke();
      const value = yMax - (yMax - yMin) * t / 4;
      ctx.fillStyle = palette.text; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(options.tick(value), m.left - 7, yy);
    }
    if (yMin < 0 && yMax > 0) {
      ctx.beginPath(); ctx.moveTo(m.left, y(0)); ctx.lineTo(w - m.right, y(0));
      ctx.strokeStyle = 'rgba(224,237,255,.28)'; ctx.stroke();
    }
    if (options.thresholds) options.thresholds.forEach((threshold) => {
      const yy = y(threshold);
      ctx.beginPath(); ctx.setLineDash([5, 5]); ctx.moveTo(m.left, yy); ctx.lineTo(w - m.right, yy);
      ctx.strokeStyle = 'rgba(255,190,112,.75)'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    });
    ctx.fillStyle = palette.text; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ['0', '150', '300', '450', '600 μs'].forEach((label, i) => {
      const xx = m.left + pw * i / 4;
      ctx.fillText(label, xx, h - m.bottom + 7);
    });
    series.forEach((line) => {
      ctx.beginPath();
      line.values.forEach((v, i) => {
        const xx = m.left + pw * i / (line.values.length - 1);
        const yy = y(v);
        if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
      });
      ctx.strokeStyle = line.color; ctx.lineWidth = line.width || 1.8;
      ctx.globalAlpha = line.alpha || 1; ctx.stroke(); ctx.globalAlpha = 1;
    });
  }

  function setGeometry(gap, coupling) {
    const x = 431 + gap * 45;
    diaphragm.setAttribute('x', x.toFixed(1));
    gapArrow.setAttribute('x2', (x - 10).toFixed(1));
    emitBeam.setAttribute('d', `M260 85 Q350 ${75 - coupling * 30} ${x - 17} 83`);
    returnBeam.setAttribute('d', `M260 109 Q350 ${119 + coupling * 30} ${x - 17} 103`);
    emitBeam.setAttribute('opacity', String(0.12 + coupling * 0.56));
    returnBeam.setAttribute('opacity', String(0.12 + coupling * 0.56));
    gapArrow.setAttribute('x1', '286');
    svgGapLabel.setAttribute('x', String((286 + x - 10) / 2));
  }

  function update() {
    const gap = Number(controls.gap.value);
    const sourcePct = Number(controls.source.value);
    const noise = Number(controls.noise.value);
    const driftPct = Number(controls.drift.value);
    const feedback = controls.feedback.checked;
    const coupling = Math.exp(-0.5 * ((gap - 1.05) / 0.58) ** 2);
    const sourceNow = sourcePct / 100 * (1 + driftPct / 100);
    const drive = feedback ? clamp(1 / sourceNow, 0.55, 1.8) : 1;
    const correctedSource = sourceNow * drive;
    const rawAmplitude = 110 * coupling * sourceNow;
    const correctedAmplitude = 110 * coupling * (feedback ? correctedSource : sourceNow);
    const count = 481;
    const rawRx = [], correctedRx = [], rawAdc = [], correctedAdc = [];
    const seed = 2 + Math.round(gap * 100) + sourcePct + noise * 10 + driftPct * 3;
    for (let i = 0; i < count; i += 1) {
      const phase = i / (count - 1) * Math.PI * 2 * 18;
      const n1 = noise * noiseAt(i, seed);
      const n2 = n1;
      const a1 = rawAmplitude * Math.sin(phase) + n1;
      const a2 = correctedAmplitude * Math.sin(phase) + n2;
      rawRx.push(a1); correctedRx.push(a2);
      rawAdc.push(1.65 + a1 * 0.009);
      correctedAdc.push(1.65 + a2 * 0.009);
    }
    drawChart(receiverCanvas, [
      { values: rawRx, color: palette.raw, alpha: feedback ? .68 : 1, width: 1.7 },
      { values: correctedRx, color: palette.corrected, width: 1.9 }
    ], { min: -190, max: 190, tick: (v) => `${Math.round(v)}` });
    drawChart(adcCanvas, [
      { values: rawAdc, color: palette.raw, alpha: feedback ? .68 : 1, width: 1.7 },
      { values: correctedAdc, color: palette.corrected, width: 1.9 }
    ], { min: 0, max: 3.3, tick: (v) => v.toFixed(1), thresholds: [0.45, 2.85] });

    gapOutput.value = `${gap.toFixed(2)} mm`;
    svgGapLabel.textContent = `${gap.toFixed(2)} mm`;
    byId('sourceOutput').value = `${sourcePct}%`;
    byId('noiseOutput').value = `${noise.toFixed(1)} mV RMS`;
    byId('driftOutput').value = `${driftPct > 0 ? '+' : ''}${driftPct}%`;
    byId('feedbackState').textContent = feedback ? 'ON' : 'OFF';
    byId('feedbackState').style.color = feedback ? '#75efc5' : '#b5c2d7';
    byId('rawPowerReadout').textContent = `${(sourceNow * coupling * 100).toFixed(0)}%`;
    byId('driveReadout').textContent = `${drive.toFixed(2)}×`;
    const peakToPeak = Math.max(...correctedAdc) - Math.min(...correctedAdc);
    const adcStatus = byId('adcStatus');
    byId('adcReadout').textContent = `${peakToPeak.toFixed(2)} V`;
    const clipped = Math.min(...correctedAdc) <= 0.45 || Math.max(...correctedAdc) >= 2.85;
    adcStatus.textContent = clipped ? 'outside 0.45–2.85 V target' : 'within 0.45–2.85 V target';
    adcStatus.classList.toggle('out-of-range', clipped);
    setGeometry(gap, coupling);
  }

  Object.values(controls).forEach((control) => control.addEventListener('input', update));
  byId('resetModel').addEventListener('click', () => {
    controls.gap.value = '1.0'; controls.source.value = '100'; controls.noise.value = '4';
    controls.drift.value = '0'; controls.feedback.checked = true; update();
  });
  window.addEventListener('resize', update, { passive: true });
  const year = byId('year'); if (year) year.textContent = new Date().getFullYear();
  update();
})();
