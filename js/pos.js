/* ===== Módulo POS (ventas) ===== */
const POS = {
  productos: [],
  carrito: [], // { productoId, nombre, precio, costo, cantidad, stock }
};

VIEW_LOADERS.pos = async function () {
  POS.productos = await DB.getAll('productos');
  renderResultados('');
  renderCarrito();
};

/* ---------- Búsqueda / lector de código de barras ---------- */
function renderResultados(filtro) {
  const f = filtro.trim().toLowerCase();
  const lista = POS.productos
    .filter(p => !f || p.nombre.toLowerCase().includes(f) || (p.codigo || '').includes(f))
    .slice(0, 60);
  $('#pos-results').innerHTML = lista.length
    ? lista.map(p => `
        <div class="prod-card ${p.stock <= 0 ? 'out' : ''}" data-id="${p.id}">
          ${p.foto ? `<img class="p-img" src="${p.foto}" alt="">` : '<div class="p-img p-img-ph">🛒</div>'}
          <div class="p-name">${esc(p.nombre)}</div>
          <div class="p-price">${money(p.precioVenta)}</div>
          <div class="p-stock">Stock: ${p.stock}${p.codigo ? ' · ' + esc(p.codigo) : ''}</div>
        </div>`).join('')
    : '<p class="muted">No se encontraron productos.</p>';
}

$('#pos-search').addEventListener('input', (e) => renderResultados(e.target.value));

// Lector de código de barras: escribe el código y envía Enter
$('#pos-search').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const q = e.target.value.trim();
  if (!q) return;
  const porCodigo = POS.productos.find(p => p.codigo === q);
  const visibles = POS.productos.filter(p =>
    p.nombre.toLowerCase().includes(q.toLowerCase()) || (p.codigo || '').includes(q));
  const prod = porCodigo || (visibles.length === 1 ? visibles[0] : null);
  if (prod) {
    agregarAlCarrito(prod.id);
    e.target.value = '';
    renderResultados('');
  } else {
    toast('Producto no encontrado: ' + q, true);
    e.target.select();
  }
});

$('#pos-results').addEventListener('click', (e) => {
  const card = e.target.closest('.prod-card');
  if (card) agregarAlCarrito(Number(card.dataset.id));
});

/* ---------- Carrito ---------- */
function agregarAlCarrito(productoId) {
  const p = POS.productos.find(x => x.id === productoId);
  if (!p) return;
  if (p.stock <= 0) { toast('Sin stock: ' + p.nombre, true); return; }
  const item = POS.carrito.find(i => i.productoId === productoId);
  if (item) {
    if (item.cantidad >= p.stock) { toast('No hay más stock de ' + p.nombre, true); return; }
    item.cantidad++;
  } else {
    POS.carrito.push({ productoId, nombre: p.nombre, precio: p.precioVenta, costo: p.precioCompra || 0, cantidad: 1, stock: p.stock });
  }
  renderCarrito();
}

function cambiarCantidad(productoId, delta) {
  const item = POS.carrito.find(i => i.productoId === productoId);
  if (!item) return;
  item.cantidad += delta;
  if (item.cantidad <= 0) POS.carrito = POS.carrito.filter(i => i.productoId !== productoId);
  else if (item.cantidad > item.stock) { item.cantidad = item.stock; toast('Stock máximo alcanzado', true); }
  renderCarrito();
}

function totalCarrito() {
  return POS.carrito.reduce((s, i) => s + i.precio * i.cantidad, 0);
}

function renderCarrito() {
  $('#cart-items').innerHTML = POS.carrito.length
    ? POS.carrito.map(i => `
        <div class="cart-item">
          <div class="ci-top"><span>${esc(i.nombre)}</span><span>${money(i.precio)}</span></div>
          <div class="ci-bottom">
            <button class="qty-btn" data-id="${i.productoId}" data-d="-1">−</button>
            <span class="ci-qty">${i.cantidad}</span>
            <button class="qty-btn" data-id="${i.productoId}" data-d="1">+</button>
            <span class="ci-subtotal">${money(i.precio * i.cantidad)}</span>
          </div>
        </div>`).join('')
    : '<p class="muted">Carrito vacío. Escanee o busque un producto.</p>';
  $('#cart-total').textContent = money(totalCarrito());
}

$('#cart-items').addEventListener('click', (e) => {
  const btn = e.target.closest('.qty-btn');
  if (btn) cambiarCantidad(Number(btn.dataset.id), Number(btn.dataset.d));
});

$('#btn-vaciar').addEventListener('click', () => { POS.carrito = []; renderCarrito(); });

/* ---------- Cobro ---------- */
$('#btn-cobrar').addEventListener('click', abrirCobro);
document.addEventListener('keydown', (e) => {
  if (e.key === 'F2' && !$('#view-pos').classList.contains('hidden') && App.user) {
    e.preventDefault();
    abrirCobro();
  }
});

async function abrirCobro() {
  if (!POS.carrito.length) { toast('El carrito está vacío', true); return; }
  const total = totalCarrito();
  const clientes = await DB.getAll('clientes');
  openModal('Cobrar venta', `
    <div class="pay-total">${money(total)}</div>
    <div class="form-grid">
      <label>Forma de pago
        <select id="pay-metodo">
          <option value="efectivo">💵 Efectivo</option>
          <option value="transferencia">📱 Transferencia</option>
          <option value="fiado">📒 Fiado (crédito)</option>
        </select>
      </label>
      <label id="pay-recibido-wrap">Dinero recibido
        <input type="number" id="pay-recibido" min="0" step="50" placeholder="0">
      </label>
      <label id="pay-cliente-wrap" class="hidden">Cliente
        <select id="pay-cliente">
          <option value="">— Seleccione cliente —</option>
          ${clientes.map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}
        </select>
      </label>
      <div id="pay-cambio" class="pay-change"></div>
      <label style="display:flex;align-items:center;gap:8px">
        <input type="checkbox" id="pay-imprimir" checked style="width:auto;margin:0"> Imprimir recibo
      </label>
    </div>
    <div class="modal-actions">
      <button class="btn btn-outline" id="pay-cancel">Cancelar</button>
      <button class="btn btn-primary" id="pay-confirm">Confirmar venta</button>
    </div>`);

  const metodoSel = $('#pay-metodo');
  const recibidoInput = $('#pay-recibido');

  function actualizarCambio() {
    const esFiado = metodoSel.value === 'fiado';
    const esEfectivo = metodoSel.value === 'efectivo';
    $('#pay-cliente-wrap').classList.toggle('hidden', !esFiado);
    $('#pay-recibido-wrap').classList.toggle('hidden', !esEfectivo);
    if (esEfectivo) {
      const rec = Number(recibidoInput.value) || 0;
      const cambio = rec - total;
      $('#pay-cambio').textContent = rec ? `Cambio: ${money(cambio)}` : '';
      $('#pay-cambio').classList.toggle('neg', cambio < 0);
    } else {
      $('#pay-cambio').textContent = '';
    }
  }
  metodoSel.addEventListener('change', actualizarCambio);
  recibidoInput.addEventListener('input', actualizarCambio);
  recibidoInput.focus();

  $('#pay-cancel').onclick = closeModal;
  $('#pay-confirm').onclick = async () => {
    const metodo = metodoSel.value;
    const recibido = Number(recibidoInput.value) || 0;
    const clienteId = Number($('#pay-cliente').value) || null;
    if (metodo === 'efectivo' && recibido < total) { toast('El dinero recibido es insuficiente', true); return; }
    if (metodo === 'fiado' && !clienteId) { toast('Seleccione el cliente para el fiado', true); return; }
    await registrarVenta(metodo, recibido, clienteId, $('#pay-imprimir').checked);
  };
}

async function registrarVenta(metodo, recibido, clienteId, imprimir = true) {
  const total = totalCarrito();
  const venta = {
    fecha: new Date().toISOString(),
    items: POS.carrito.map(i => ({ productoId: i.productoId, nombre: i.nombre, precio: i.precio, costo: i.costo, cantidad: i.cantidad })),
    total,
    pago: metodo,
    recibido: metodo === 'efectivo' ? recibido : null,
    cambio: metodo === 'efectivo' ? recibido - total : null,
    clienteId,
    usuario: App.user.username,
  };
  const ventaId = await DB.add('ventas', venta);

  // Descontar stock
  for (const item of POS.carrito) {
    const p = await DB.get('productos', item.productoId);
    if (p) { p.stock = Math.max(0, p.stock - item.cantidad); await DB.put('productos', p); }
  }

  // Registrar fiado
  let clienteNombre = null;
  if (metodo === 'fiado' && clienteId) {
    const c = await DB.get('clientes', clienteId);
    if (c) {
      c.saldo = (c.saldo || 0) + total;
      await DB.put('clientes', c);
      clienteNombre = c.nombre;
      await DB.add('creditos', { clienteId, tipo: 'fiado', monto: total, fecha: venta.fecha, ventaId });
    }
  }

  closeModal();
  if (imprimir) imprimirRecibo({ ...venta, id: ventaId, clienteNombre });
  POS.carrito = [];
  POS.productos = await DB.getAll('productos');
  renderCarrito();
  renderResultados($('#pos-search').value);
  toast('✅ Venta registrada: ' + money(total));
  $('#pos-search').focus();
}

/* ---------- Recibo ---------- */
function imprimirRecibo(v) {
  const fecha = new Date(v.fecha);
  $('#receipt').innerHTML = `
    <h4>MINIMERCADO JIMENEZ</h4>
    <p class="r-center">Recibo de venta #${v.id}</p>
    <p class="r-center">${fecha.toLocaleDateString('es-CO')} ${fecha.toLocaleTimeString('es-CO')}</p>
    <p class="r-center">Atendió: ${esc(v.usuario)}</p>
    <hr>
    <table>
      ${v.items.map(i => `
        <tr><td colspan="2">${esc(i.nombre)}</td></tr>
        <tr><td>&nbsp;&nbsp;${i.cantidad} x ${money(i.precio)}</td><td class="r-right">${money(i.precio * i.cantidad)}</td></tr>`).join('')}
    </table>
    <hr>
    <table>
      <tr class="r-total"><td>TOTAL</td><td class="r-right">${money(v.total)}</td></tr>
      ${v.pago === 'efectivo' ? `
        <tr><td>Recibido</td><td class="r-right">${money(v.recibido)}</td></tr>
        <tr><td>Cambio</td><td class="r-right">${money(v.cambio)}</td></tr>` : ''}
      <tr><td>Pago</td><td class="r-right">${v.pago.toUpperCase()}</td></tr>
      ${v.clienteNombre ? `<tr><td>Cliente</td><td class="r-right">${esc(v.clienteNombre)}</td></tr>` : ''}
    </table>
    <hr>
    <p class="r-center">¡Gracias por su compra!</p>`;
  window.print();
}
