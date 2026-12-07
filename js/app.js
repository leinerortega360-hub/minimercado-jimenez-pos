/* ===== Núcleo: autenticación, navegación, utilidades, dashboard ===== */

const App = {
  user: null, // { id, username, nombre, rol }
};

/* ---------- Utilidades ---------- */
const fmtCOP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const money = (n) => fmtCOP.format(n || 0);
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoyISO = () => new Date().toISOString().slice(0, 10);

function toast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' err' : '');
  el.textContent = msg;
  $('#toast-container').appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Redimensiona una imagen a un máximo de `max` px y la devuelve como data URL JPEG
function redimensionarImagen(file, max = 300) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * escala));
      canvas.height = Math.max(1, Math.round(img.height * escala));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => { URL.revokeObjectURL(img.src); reject(new Error('imagen inválida')); };
    img.src = URL.createObjectURL(file);
  });
}

/* ---------- Modal genérico ---------- */
function openModal(title, bodyHTML) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyHTML;
  $('#modal-overlay').classList.remove('hidden');
}
function closeModal() {
  $('#modal-overlay').classList.add('hidden');
  $('#modal-body').innerHTML = '';
}
document.addEventListener('click', (e) => {
  if (e.target.id === 'modal-overlay') closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

function confirmar(msg) {
  return new Promise((resolve) => {
    openModal('Confirmar', `
      <p>${esc(msg)}</p>
      <div class="modal-actions">
        <button class="btn btn-outline" id="conf-no">Cancelar</button>
        <button class="btn btn-danger" id="conf-si">Sí, continuar</button>
      </div>`);
    $('#conf-si').onclick = () => { closeModal(); resolve(true); };
    $('#conf-no').onclick = () => { closeModal(); resolve(false); };
  });
}

/* ---------- Estado de productos (vencimiento / stock) ---------- */
function estadoProducto(p) {
  const hoy = hoyISO();
  if (p.vencimiento && p.vencimiento < hoy) return { badge: 'badge-danger', texto: '¡VENCIDO!' };
  if (p.vencimiento) {
    const dias = Math.ceil((new Date(p.vencimiento) - new Date(hoy)) / 86400000);
    if (dias <= 30) return { badge: 'badge-warn', texto: `Vence en ${dias} día${dias === 1 ? '' : 's'}` };
  }
  if (p.stock <= 0) return { badge: 'badge-danger', texto: 'Sin stock' };
  if (p.stock <= (p.stockMin ?? 5)) return { badge: 'badge-warn', texto: 'Stock bajo' };
  return { badge: 'badge-ok', texto: 'OK' };
}

/* ---------- Navegación ---------- */
const VIEW_LOADERS = {}; // cada módulo registra su cargador

function navegar(view) {
  $$('.view').forEach(v => v.classList.add('hidden'));
  $(`#view-${view}`).classList.remove('hidden');
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  if (VIEW_LOADERS[view]) VIEW_LOADERS[view]();
  if (view === 'pos') setTimeout(() => $('#pos-search').focus(), 50);
}

$$('.nav-btn').forEach(btn => btn.addEventListener('click', () => navegar(btn.dataset.view)));

/* ---------- Autenticación ---------- */
async function seedAdmin() {
  const usuarios = await DB.getAll('usuarios');
  if (usuarios.length === 0) {
    await DB.add('usuarios', {
      username: 'admin',
      passHash: await sha256('admin123'),
      nombre: 'Administrador',
      rol: 'admin',
    });
    $('#login-hint').classList.remove('hidden');
  }
}

function aplicarRol() {
  const esAdmin = App.user.rol === 'admin';
  $$('.admin-only').forEach(el => el.classList.toggle('hidden', !esAdmin));
}

async function login(username, pass) {
  const usuarios = await DB.getAll('usuarios');
  const hash = await sha256(pass);
  const u = usuarios.find(x => x.username.toLowerCase() === username.toLowerCase() && x.passHash === hash);
  if (!u) return false;
  App.user = { id: u.id, username: u.username, nombre: u.nombre, rol: u.rol };
  sessionStorage.setItem('pos_user', JSON.stringify(App.user));
  return true;
}

function mostrarApp() {
  $('#login-screen').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#user-info').textContent = `${App.user.nombre} (${App.user.rol})`;
  aplicarRol();
  navegar('dashboard');
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ok = await login($('#login-user').value.trim(), $('#login-pass').value);
  if (ok) {
    $('#login-error').classList.add('hidden');
    $('#login-form').reset();
    mostrarApp();
  } else {
    $('#login-error').classList.remove('hidden');
  }
});

$('#btn-logout').addEventListener('click', () => {
  sessionStorage.removeItem('pos_user');
  App.user = null;
  $('#app').classList.add('hidden');
  $('#login-screen').classList.remove('hidden');
  $('#login-user').focus();
});

/* ---------- Dashboard ---------- */
VIEW_LOADERS.dashboard = async function () {
  const [productos, ventas, clientes] = await Promise.all([
    DB.getAll('productos'), DB.getAll('ventas'), DB.getAll('clientes'),
  ]);
  const hoy = hoyISO();
  const ventasHoy = ventas.filter(v => v.fecha.slice(0, 10) === hoy);
  const totalHoy = ventasHoy.reduce((s, v) => s + v.total, 0);
  const gananciaHoy = ventasHoy.reduce((s, v) =>
    s + v.items.reduce((si, it) => si + (it.precio - (it.costo || 0)) * it.cantidad, 0), 0);
  const deudaTotal = clientes.reduce((s, c) => s + (c.saldo || 0), 0);
  const bajos = productos.filter(p => p.stock <= (p.stockMin ?? 5));
  const porVencer = productos.filter(p => {
    if (!p.vencimiento) return false;
    const dias = Math.ceil((new Date(p.vencimiento) - new Date(hoy)) / 86400000);
    return dias <= 30;
  }).sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));

  const esAdmin = App.user.rol === 'admin';

  // Alerta de respaldo: nunca realizado o con más de 7 días
  const ultimoRespaldo = localStorage.getItem('pos_ultimo_respaldo');
  const diasSinRespaldo = ultimoRespaldo
    ? Math.floor((Date.now() - new Date(ultimoRespaldo)) / 86400000)
    : null;
  const alertaRespaldo = (esAdmin && (diasSinRespaldo === null || diasSinRespaldo >= 7))
    ? `<div class="card c-danger"><div class="card-label">⚠️ Copia de seguridad</div>
         <div class="card-value" style="font-size:1em">${diasSinRespaldo === null ? 'Nunca ha exportado un respaldo' : `Hace ${diasSinRespaldo} días`}. Vaya a Configuración → Exportar respaldo.</div></div>`
    : '';

  $('#dash-cards').innerHTML = `${alertaRespaldo}
    <div class="card c-ok"><div class="card-label">Ventas de hoy</div><div class="card-value">${money(totalHoy)}</div></div>
    <div class="card"><div class="card-label"># Ventas hoy</div><div class="card-value">${ventasHoy.length}</div></div>
    ${esAdmin ? `<div class="card c-ok"><div class="card-label">Ganancia de hoy</div><div class="card-value">${money(gananciaHoy)}</div></div>` : ''}
    <div class="card c-warn"><div class="card-label">Fiados por cobrar</div><div class="card-value">${money(deudaTotal)}</div></div>
    <div class="card ${bajos.length ? 'c-danger' : ''}"><div class="card-label">Productos con stock bajo</div><div class="card-value">${bajos.length}</div></div>`;

  $('#dash-low-stock').innerHTML = bajos.length
    ? bajos.map(p => `<div class="panel-item"><span>${esc(p.nombre)}</span><b>${p.stock} und.</b></div>`).join('')
    : '<p class="muted">Todo en orden ✔</p>';

  $('#dash-expiring').innerHTML = porVencer.length
    ? porVencer.map(p => {
        const est = estadoProducto(p);
        return `<div class="panel-item"><span>${esc(p.nombre)}</span><span class="badge ${est.badge}">${p.vencimiento}</span></div>`;
      }).join('')
    : '<p class="muted">Sin productos próximos a vencer ✔</p>';
};

/* ---------- Inicio ---------- */
(async function init() {
  await DB.open();
  await seedAdmin();
  // Solicitar almacenamiento persistente para que el navegador no borre los datos
  if (navigator.storage && navigator.storage.persist) {
    try { await navigator.storage.persist(); } catch { /* no soportado */ }
  }
  const saved = sessionStorage.getItem('pos_user');
  if (saved) {
    App.user = JSON.parse(saved);
    mostrarApp();
  } else {
    $('#login-user').focus();
  }
})();
