/* ===== Módulo Configuración: usuarios y respaldos ===== */
const CFG = { usuarios: [] };

VIEW_LOADERS.config = async function () {
  CFG.usuarios = await DB.getAll('usuarios');
  renderUsuarios();
};

function renderUsuarios() {
  $('#usr-tbody').innerHTML = CFG.usuarios.map(u => `
    <tr>
      <td><b>${esc(u.username)}</b></td>
      <td>${esc(u.nombre)}</td>
      <td><span class="badge ${u.rol === 'admin' ? 'badge-ok' : 'badge-warn'}">${u.rol}</span></td>
      <td style="white-space:nowrap">
        <button class="btn-icon" data-act="edit" data-id="${u.id}" title="Editar">✏️</button>
        ${u.id !== App.user.id ? `<button class="btn-icon" data-act="del" data-id="${u.id}" title="Eliminar">🗑️</button>` : ''}
      </td>
    </tr>`).join('');
}

$('#btn-nuevo-usuario').addEventListener('click', () => formUsuario(null));

$('#usr-tbody').addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-icon');
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const u = CFG.usuarios.find(x => x.id === id);
  if (btn.dataset.act === 'edit') formUsuario(u);
  else if (btn.dataset.act === 'del') {
    const admins = CFG.usuarios.filter(x => x.rol === 'admin');
    if (u.rol === 'admin' && admins.length <= 1) { toast('Debe existir al menos un administrador', true); return; }
    if (await confirmar(`¿Eliminar al usuario "${u.username}"?`)) {
      await DB.del('usuarios', id);
      toast('Usuario eliminado');
      VIEW_LOADERS.config();
    }
  }
});

function formUsuario(u) {
  openModal(u ? 'Editar usuario' : 'Nuevo usuario', `
    <form id="usr-form" class="form-grid">
      <label>Usuario *<input type="text" id="uf-username" value="${esc(u?.username || '')}" required></label>
      <label>Nombre completo *<input type="text" id="uf-nombre" value="${esc(u?.nombre || '')}" required></label>
      <label>Rol
        <select id="uf-rol">
          <option value="cajero" ${u?.rol === 'cajero' ? 'selected' : ''}>Cajero</option>
          <option value="admin" ${u?.rol === 'admin' ? 'selected' : ''}>Administrador</option>
        </select>
      </label>
      <label>${u ? 'Nueva contraseña (dejar vacío para no cambiar)' : 'Contraseña *'}
        <input type="password" id="uf-pass" ${u ? '' : 'required'} minlength="4">
      </label>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="uf-cancel">Cancelar</button>
        <button type="submit" class="btn btn-primary">Guardar</button>
      </div>
    </form>`);
  $('#uf-cancel').onclick = closeModal;
  $('#usr-form').onsubmit = async (e) => {
    e.preventDefault();
    const username = $('#uf-username').value.trim();
    const pass = $('#uf-pass').value;
    const duplicado = CFG.usuarios.find(x => x.username.toLowerCase() === username.toLowerCase() && x.id !== u?.id);
    if (duplicado) { toast('Ya existe un usuario con ese nombre', true); return; }
    const obj = {
      username,
      nombre: $('#uf-nombre').value.trim(),
      rol: $('#uf-rol').value,
      passHash: pass ? await sha256(pass) : u.passHash,
    };
    if (u) { obj.id = u.id; await DB.put('usuarios', obj); toast('Usuario actualizado'); }
    else { await DB.add('usuarios', obj); toast('Usuario creado'); }
    closeModal();
    VIEW_LOADERS.config();
  };
  $('#uf-username').focus();
}

/* ---------- Catálogo de productos colombianos ---------- */
$('#btn-catalogo').addEventListener('click', async () => {
  const existentes = await DB.getAll('productos');
  const nombres = new Set(existentes.map(p => p.nombre.toLowerCase()));
  const codigos = new Set(existentes.map(p => p.codigo).filter(Boolean));
  const nuevos = CATALOGO_CO.filter(c => !nombres.has(c.nombre.toLowerCase()) && !codigos.has(c.codigo));
  if (!nuevos.length) { toast('El catálogo ya está cargado', true); return; }
  if (!(await confirmar(`Se agregarán ${nuevos.length} productos con stock 0 y precios aproximados. Luego debe ajustar el stock real de cada uno. ¿Continuar?`))) return;
  for (const c of nuevos) {
    await DB.add('productos', { ...c, stock: 0, stockMin: 5, vencimiento: null, proveedorId: null });
  }
  toast(`✅ ${nuevos.length} productos agregados al inventario`);
});

/* ---------- Respaldos ---------- */
$('#btn-backup').addEventListener('click', async () => {
  const data = await DB.exportAll();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `respaldo_minimercado_${hoyISO()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  localStorage.setItem('pos_ultimo_respaldo', new Date().toISOString());
  toast('Respaldo exportado ✅');
});

$('#btn-restore').addEventListener('click', () => $('#restore-file').click());

$('#restore-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data._app !== 'minimercado_jimenez') { toast('El archivo no es un respaldo válido', true); return; }
    if (!(await confirmar('Esto reemplazará TODOS los datos actuales con el respaldo. ¿Continuar?'))) return;
    await DB.importAll(data);
    toast('Respaldo restaurado ✅ Recargando…');
    setTimeout(() => location.reload(), 1200);
  } catch {
    toast('No se pudo leer el archivo de respaldo', true);
  } finally {
    e.target.value = '';
  }
});
