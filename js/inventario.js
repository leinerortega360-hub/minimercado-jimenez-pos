/* ===== Módulo Inventario ===== */
const INV = { productos: [], proveedores: [] };

VIEW_LOADERS.inventario = async function () {
  [INV.productos, INV.proveedores] = await Promise.all([DB.getAll('productos'), DB.getAll('proveedores')]);
  renderInventario();
};

function renderInventario() {
  const f = $('#inv-search').value.trim().toLowerCase();
  const esAdmin = App.user.rol === 'admin';
  const lista = INV.productos
    .filter(p => !f || p.nombre.toLowerCase().includes(f) || (p.codigo || '').includes(f) || (p.categoria || '').toLowerCase().includes(f))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));

  $('#inv-tbody').innerHTML = lista.length ? lista.map(p => {
    const est = estadoProducto(p);
    return `<tr>
      <td>${esc(p.codigo || '—')}</td>
      <td class="td-prod">${p.foto ? `<img class="inv-thumb" src="${p.foto}" alt="">` : '<span class="inv-thumb inv-thumb-ph">🛒</span>'}<b>${esc(p.nombre)}</b></td>
      <td>${esc(p.categoria || '—')}</td>
      ${esAdmin ? `<td>${money(p.precioCompra)}</td>` : ''}
      <td>${money(p.precioVenta)}</td>
      <td>${p.stock}</td>
      <td>${p.vencimiento || '—'}</td>
      <td><span class="badge ${est.badge}">${est.texto}</span></td>
      ${esAdmin ? `<td style="white-space:nowrap">
        <button class="btn-icon" data-act="edit" data-id="${p.id}" title="Editar">✏️</button>
        <button class="btn-icon" data-act="del" data-id="${p.id}" title="Eliminar">🗑️</button>
      </td>` : ''}
    </tr>`;
  }).join('') : `<tr><td colspan="9" class="muted" style="padding:20px">No hay productos. ${esAdmin ? 'Use «+ Nuevo producto» para empezar.' : ''}</td></tr>`;
}

$('#inv-search').addEventListener('input', renderInventario);

$('#btn-nuevo-producto').addEventListener('click', () => formProducto(null));

$('#inv-tbody').addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-icon');
  if (!btn) return;
  const id = Number(btn.dataset.id);
  if (btn.dataset.act === 'edit') {
    formProducto(INV.productos.find(p => p.id === id));
  } else if (btn.dataset.act === 'del') {
    const p = INV.productos.find(x => x.id === id);
    if (await confirmar(`¿Eliminar el producto "${p.nombre}"?`)) {
      await DB.del('productos', id);
      toast('Producto eliminado');
      VIEW_LOADERS.inventario();
    }
  }
});

function formProducto(p) {
  let fotoActual = p?.foto || null;
  openModal(p ? 'Editar producto' : 'Nuevo producto', `
    <form id="prod-form" class="form-grid">
      <label>Código de barras (opcional)
        <input type="text" id="pf-codigo" value="${esc(p?.codigo || '')}" placeholder="Escanee el código aquí">
      </label>
      <label>Nombre *
        <input type="text" id="pf-nombre" value="${esc(p?.nombre || '')}" required>
      </label>
      <div class="form-row2">
        <label>Categoría
          <input type="text" id="pf-categoria" value="${esc(p?.categoria || '')}" placeholder="Lácteos, Aseo…">
        </label>
        <label>Proveedor
          <select id="pf-proveedor">
            <option value="">—</option>
            ${INV.proveedores.map(pr => `<option value="${pr.id}" ${p?.proveedorId === pr.id ? 'selected' : ''}>${esc(pr.nombre)}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="form-row2">
        <label>Precio compra *
          <input type="number" id="pf-compra" min="0" step="50" value="${p?.precioCompra ?? ''}" required>
        </label>
        <label>Precio venta *
          <input type="number" id="pf-venta" min="0" step="50" value="${p?.precioVenta ?? ''}" required>
        </label>
      </div>
      <div class="form-row2">
        <label>Stock actual *
          <input type="number" id="pf-stock" min="0" value="${p?.stock ?? 0}" required>
        </label>
        <label>Stock mínimo (alerta)
          <input type="number" id="pf-stockmin" min="0" value="${p?.stockMin ?? 5}">
        </label>
      </div>
      <label>Fecha de vencimiento (opcional)
        <input type="date" id="pf-vence" value="${p?.vencimiento || ''}">
      </label>
      <label>Foto (opcional)
        <input type="file" id="pf-foto" accept="image/*">
      </label>
      <div id="pf-foto-preview" class="pf-preview"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="pf-cancel">Cancelar</button>
        <button type="submit" class="btn btn-primary">Guardar</button>
      </div>
    </form>`);

  $('#pf-cancel').onclick = closeModal;

  function renderPreviewFoto() {
    $('#pf-foto-preview').innerHTML = fotoActual
      ? `<img src="${fotoActual}" alt="Foto del producto"> <button type="button" class="btn btn-sm btn-outline" id="pf-quitar-foto">Quitar foto</button>`
      : '';
    const btn = $('#pf-quitar-foto');
    if (btn) btn.onclick = () => { fotoActual = null; $('#pf-foto').value = ''; renderPreviewFoto(); };
  }
  renderPreviewFoto();

  $('#pf-foto').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      fotoActual = await redimensionarImagen(file, 300);
      renderPreviewFoto();
    } catch {
      toast('No se pudo leer la imagen', true);
    }
  });

  $('#prod-form').onsubmit = async (e) => {
    e.preventDefault();
    const obj = {
      codigo: $('#pf-codigo').value.trim(),
      nombre: $('#pf-nombre').value.trim(),
      categoria: $('#pf-categoria').value.trim(),
      proveedorId: Number($('#pf-proveedor').value) || null,
      precioCompra: Number($('#pf-compra').value) || 0,
      precioVenta: Number($('#pf-venta').value) || 0,
      stock: Number($('#pf-stock').value) || 0,
      stockMin: Number($('#pf-stockmin').value) || 0,
      vencimiento: $('#pf-vence').value || null,
      foto: fotoActual,
    };
    if (!obj.nombre) return;
    if (p) { obj.id = p.id; await DB.put('productos', obj); toast('Producto actualizado'); }
    else { await DB.add('productos', obj); toast('Producto creado'); }
    closeModal();
    VIEW_LOADERS.inventario();
  };
  $('#pf-codigo').focus();
}
