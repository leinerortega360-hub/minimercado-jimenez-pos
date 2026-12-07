/* ===== Módulo Reportes ===== */
const REP = { ventas: [], desde: null, hasta: null };

VIEW_LOADERS.reportes = async function () {
  if (!REP.desde) rangoRapido('hoy');
  await cargarReporte();
};

function rangoRapido(tipo) {
  const hoy = new Date();
  const y = hoy.getFullYear(), m = hoy.getMonth(), d = hoy.getDate();
  if (tipo === 'hoy') {
    REP.desde = REP.hasta = hoyISO();
  } else if (tipo === 'semana') {
    const dia = (hoy.getDay() + 6) % 7; // lunes = 0
    REP.desde = new Date(y, m, d - dia).toISOString().slice(0, 10);
    REP.hasta = hoyISO();
  } else if (tipo === 'mes') {
    REP.desde = new Date(y, m, 1).toISOString().slice(0, 10);
    REP.hasta = hoyISO();
  }
  $('#rep-desde').value = REP.desde;
  $('#rep-hasta').value = REP.hasta;
}

$$('.rep-quick').forEach(b => b.addEventListener('click', async () => {
  rangoRapido(b.dataset.range);
  await cargarReporte();
}));

$('#btn-rep-aplicar').addEventListener('click', async () => {
  REP.desde = $('#rep-desde').value || hoyISO();
  REP.hasta = $('#rep-hasta').value || hoyISO();
  await cargarReporte();
});

async function cargarReporte() {
  const todas = await DB.getAll('ventas');
  REP.ventas = todas
    .filter(v => {
      const f = v.fecha.slice(0, 10);
      return f >= REP.desde && f <= REP.hasta;
    })
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  const total = REP.ventas.reduce((s, v) => s + v.total, 0);
  const ganancia = REP.ventas.reduce((s, v) =>
    s + v.items.reduce((si, it) => si + (it.precio - (it.costo || 0)) * it.cantidad, 0), 0);
  const efectivo = REP.ventas.filter(v => v.pago === 'efectivo').reduce((s, v) => s + v.total, 0);
  const fiado = REP.ventas.filter(v => v.pago === 'fiado').reduce((s, v) => s + v.total, 0);

  $('#rep-cards').innerHTML = `
    <div class="card c-ok"><div class="card-label">Total vendido</div><div class="card-value">${money(total)}</div></div>
    <div class="card"><div class="card-label"># Ventas</div><div class="card-value">${REP.ventas.length}</div></div>
    <div class="card c-ok"><div class="card-label">Ganancia</div><div class="card-value">${money(ganancia)}</div></div>
    <div class="card"><div class="card-label">En efectivo</div><div class="card-value">${money(efectivo)}</div></div>
    <div class="card c-warn"><div class="card-label">Fiado</div><div class="card-value">${money(fiado)}</div></div>`;

  $('#rep-tbody').innerHTML = REP.ventas.length ? REP.ventas.map(v => `
    <tr>
      <td>${v.id}</td>
      <td>${new Date(v.fecha).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}</td>
      <td>${v.items.reduce((s, i) => s + i.cantidad, 0)}</td>
      <td>${v.pago}</td>
      <td><b>${money(v.total)}</b></td>
      <td>${esc(v.usuario)}</td>
      <td><button class="btn-icon" data-reprint="${v.id}" title="Reimprimir recibo">🖨️</button></td>
    </tr>`).join('') : '<tr><td colspan="7" class="muted" style="padding:20px">Sin ventas en este período.</td></tr>';

  // Top productos
  const conteo = {};
  for (const v of REP.ventas) {
    for (const i of v.items) {
      conteo[i.nombre] = conteo[i.nombre] || { cantidad: 0, total: 0 };
      conteo[i.nombre].cantidad += i.cantidad;
      conteo[i.nombre].total += i.precio * i.cantidad;
    }
  }
  const top = Object.entries(conteo).sort((a, b) => b[1].cantidad - a[1].cantidad).slice(0, 15);
  $('#rep-top').innerHTML = top.length ? top.map(([nombre, d]) => `
    <div class="panel-item"><span>${esc(nombre)}</span><b>${d.cantidad} und. · ${money(d.total)}</b></div>`).join('')
    : '<p class="muted">Sin datos.</p>';
}

$('#rep-tbody').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-reprint]');
  if (!btn) return;
  const v = REP.ventas.find(x => x.id === Number(btn.dataset.reprint));
  if (!v) return;
  let clienteNombre = null;
  if (v.clienteId) {
    const c = await DB.get('clientes', v.clienteId);
    clienteNombre = c?.nombre || null;
  }
  imprimirRecibo({ ...v, clienteNombre });
});

$('#btn-rep-csv').addEventListener('click', () => {
  const filas = [['Venta', 'Fecha', 'Producto', 'Cantidad', 'Precio', 'Subtotal', 'Pago', 'Cajero']];
  for (const v of REP.ventas) {
    for (const i of v.items) {
      filas.push([v.id, v.fecha, i.nombre, i.cantidad, i.precio, i.precio * i.cantidad, v.pago, v.usuario]);
    }
  }
  const csv = filas.map(f => f.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ventas_${REP.desde}_a_${REP.hasta}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});
