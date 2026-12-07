/* ===== Módulo Clientes y fiados ===== */
const CLI = { clientes: [] };

VIEW_LOADERS.clientes = async function () {
  CLI.clientes = await DB.getAll('clientes');
  renderClientes();
};

function renderClientes() {
  const f = $('#cli-search').value.trim().toLowerCase();
  const lista = CLI.clientes
    .filter(c => !f || c.nombre.toLowerCase().includes(f) || (c.telefono || '').includes(f))
    .sort((a, b) => (b.saldo || 0) - (a.saldo || 0));

  $('#cli-tbody').innerHTML = lista.length ? lista.map(c => `
    <tr>
      <td><b>${esc(c.nombre)}</b></td>
      <td>${esc(c.telefono || '—')}</td>
      <td>${esc(c.direccion || '—')}</td>
      <td>${c.saldo > 0 ? `<span class="badge badge-danger">${money(c.saldo)}</span>` : '<span class="badge badge-ok">Al día</span>'}</td>
      <td style="white-space:nowrap">
        ${c.saldo > 0 ? `<button class="btn btn-sm btn-primary" data-act="abono" data-id="${c.id}">💰 Abonar</button>` : ''}
        <button class="btn-icon" data-act="historial" data-id="${c.id}" title="Historial">📜</button>
        <button class="btn-icon" data-act="edit" data-id="${c.id}" title="Editar">✏️</button>
        <button class="btn-icon" data-act="del" data-id="${c.id}" title="Eliminar">🗑️</button>
      </td>
    </tr>`).join('') : '<tr><td colspan="5" class="muted" style="padding:20px">No hay clientes registrados.</td></tr>';
}

$('#cli-search').addEventListener('input', renderClientes);
$('#btn-nuevo-cliente').addEventListener('click', () => formCliente(null));

$('#cli-tbody').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const c = CLI.clientes.find(x => x.id === id);
  if (btn.dataset.act === 'edit') formCliente(c);
  else if (btn.dataset.act === 'abono') formAbono(c);
  else if (btn.dataset.act === 'historial') verHistorial(c);
  else if (btn.dataset.act === 'del') {
    if (c.saldo > 0) { toast('No se puede eliminar: el cliente tiene deuda pendiente', true); return; }
    if (await confirmar(`¿Eliminar al cliente "${c.nombre}"?`)) {
      await DB.del('clientes', id);
      toast('Cliente eliminado');
      VIEW_LOADERS.clientes();
    }
  }
});

function formCliente(c) {
  openModal(c ? 'Editar cliente' : 'Nuevo cliente', `
    <form id="cli-form" class="form-grid">
      <label>Nombre *<input type="text" id="cf-nombre" value="${esc(c?.nombre || '')}" required></label>
      <label>Teléfono<input type="tel" id="cf-tel" value="${esc(c?.telefono || '')}"></label>
      <label>Dirección<input type="text" id="cf-dir" value="${esc(c?.direccion || '')}"></label>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="cf-cancel">Cancelar</button>
        <button type="submit" class="btn btn-primary">Guardar</button>
      </div>
    </form>`);
  $('#cf-cancel').onclick = closeModal;
  $('#cli-form').onsubmit = async (e) => {
    e.preventDefault();
    const obj = {
      nombre: $('#cf-nombre').value.trim(),
      telefono: $('#cf-tel').value.trim(),
      direccion: $('#cf-dir').value.trim(),
      saldo: c?.saldo || 0,
    };
    if (!obj.nombre) return;
    if (c) { obj.id = c.id; await DB.put('clientes', obj); toast('Cliente actualizado'); }
    else { await DB.add('clientes', obj); toast('Cliente creado'); }
    closeModal();
    VIEW_LOADERS.clientes();
  };
  $('#cf-nombre').focus();
}

function formAbono(c) {
  openModal(`Abono de ${c.nombre}`, `
    <p>Deuda actual: <b>${money(c.saldo)}</b></p>
    <form id="abono-form" class="form-grid" style="margin-top:10px">
      <label>Valor del abono *
        <input type="number" id="ab-monto" min="1" max="${c.saldo}" step="50" required>
      </label>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="ab-cancel">Cancelar</button>
        <button type="submit" class="btn btn-primary">Registrar abono</button>
      </div>
    </form>`);
  $('#ab-cancel').onclick = closeModal;
  $('#abono-form').onsubmit = async (e) => {
    e.preventDefault();
    const monto = Number($('#ab-monto').value) || 0;
    if (monto <= 0 || monto > c.saldo) { toast('Valor de abono inválido', true); return; }
    c.saldo -= monto;
    await DB.put('clientes', c);
    await DB.add('creditos', { clienteId: c.id, tipo: 'abono', monto, fecha: new Date().toISOString() });
    closeModal();
    toast(`Abono registrado: ${money(monto)}. Saldo: ${money(c.saldo)}`);
    VIEW_LOADERS.clientes();
  };
  $('#ab-monto').focus();
}

async function verHistorial(c) {
  const todos = await DB.getAll('creditos');
  const movs = todos.filter(m => m.clienteId === c.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
  openModal(`Historial de ${c.nombre}`, `
    <p>Deuda actual: <b>${money(c.saldo)}</b></p>
    <div class="panel-list" style="margin-top:12px">
      ${movs.length ? movs.map(m => `
        <div class="panel-item">
          <span>${new Date(m.fecha).toLocaleDateString('es-CO')} — ${m.tipo === 'fiado' ? '📒 Fiado' : '💰 Abono'}</span>
          <b style="color:${m.tipo === 'fiado' ? 'var(--danger)' : 'var(--ok)'}">${m.tipo === 'fiado' ? '+' : '−'}${money(m.monto)}</b>
        </div>`).join('') : '<p class="muted">Sin movimientos.</p>'}
    </div>
    <div class="modal-actions">
      <button class="btn btn-outline" id="hist-close">Cerrar</button>
    </div>`);
  $('#hist-close').onclick = closeModal;
}
