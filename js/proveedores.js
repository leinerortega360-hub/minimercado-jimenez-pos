/* ===== Módulo Proveedores ===== */
const PROV = { proveedores: [] };

VIEW_LOADERS.proveedores = async function () {
  PROV.proveedores = await DB.getAll('proveedores');
  renderProveedores();
};

function renderProveedores() {
  $('#prov-tbody').innerHTML = PROV.proveedores.length ? PROV.proveedores.map(p => `
    <tr>
      <td><b>${esc(p.nombre)}</b></td>
      <td>${esc(p.contacto || '—')}</td>
      <td>${esc(p.telefono || '—')}</td>
      <td>${esc(p.notas || '—')}</td>
      <td style="white-space:nowrap">
        <button class="btn-icon" data-act="edit" data-id="${p.id}" title="Editar">✏️</button>
        <button class="btn-icon" data-act="del" data-id="${p.id}" title="Eliminar">🗑️</button>
      </td>
    </tr>`).join('') : '<tr><td colspan="5" class="muted" style="padding:20px">No hay proveedores registrados.</td></tr>';
}

$('#btn-nuevo-proveedor').addEventListener('click', () => formProveedor(null));

$('#prov-tbody').addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-icon');
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const p = PROV.proveedores.find(x => x.id === id);
  if (btn.dataset.act === 'edit') formProveedor(p);
  else if (btn.dataset.act === 'del') {
    if (await confirmar(`¿Eliminar al proveedor "${p.nombre}"?`)) {
      await DB.del('proveedores', id);
      toast('Proveedor eliminado');
      VIEW_LOADERS.proveedores();
    }
  }
});

function formProveedor(p) {
  openModal(p ? 'Editar proveedor' : 'Nuevo proveedor', `
    <form id="prov-form" class="form-grid">
      <label>Nombre / Empresa *<input type="text" id="prf-nombre" value="${esc(p?.nombre || '')}" required></label>
      <label>Persona de contacto<input type="text" id="prf-contacto" value="${esc(p?.contacto || '')}"></label>
      <label>Teléfono<input type="tel" id="prf-tel" value="${esc(p?.telefono || '')}"></label>
      <label>Notas<textarea id="prf-notas" rows="2">${esc(p?.notas || '')}</textarea></label>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="prf-cancel">Cancelar</button>
        <button type="submit" class="btn btn-primary">Guardar</button>
      </div>
    </form>`);
  $('#prf-cancel').onclick = closeModal;
  $('#prov-form').onsubmit = async (e) => {
    e.preventDefault();
    const obj = {
      nombre: $('#prf-nombre').value.trim(),
      contacto: $('#prf-contacto').value.trim(),
      telefono: $('#prf-tel').value.trim(),
      notas: $('#prf-notas').value.trim(),
    };
    if (!obj.nombre) return;
    if (p) { obj.id = p.id; await DB.put('proveedores', obj); toast('Proveedor actualizado'); }
    else { await DB.add('proveedores', obj); toast('Proveedor creado'); }
    closeModal();
    VIEW_LOADERS.proveedores();
  };
  $('#prf-nombre').focus();
}
