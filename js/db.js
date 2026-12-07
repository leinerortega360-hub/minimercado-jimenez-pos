/* ===== Base de datos local (IndexedDB) ===== */
const DB = (() => {
  const DB_NAME = 'minimercado_jimenez';
  const DB_VERSION = 1;
  let db = null;

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains('usuarios')) {
          const s = d.createObjectStore('usuarios', { keyPath: 'id', autoIncrement: true });
          s.createIndex('username', 'username', { unique: true });
        }
        if (!d.objectStoreNames.contains('productos')) {
          const s = d.createObjectStore('productos', { keyPath: 'id', autoIncrement: true });
          s.createIndex('codigo', 'codigo', { unique: false });
        }
        if (!d.objectStoreNames.contains('clientes')) {
          d.createObjectStore('clientes', { keyPath: 'id', autoIncrement: true });
        }
        if (!d.objectStoreNames.contains('proveedores')) {
          d.createObjectStore('proveedores', { keyPath: 'id', autoIncrement: true });
        }
        if (!d.objectStoreNames.contains('ventas')) {
          const s = d.createObjectStore('ventas', { keyPath: 'id', autoIncrement: true });
          s.createIndex('fecha', 'fecha', { unique: false });
        }
        if (!d.objectStoreNames.contains('creditos')) {
          const s = d.createObjectStore('creditos', { keyPath: 'id', autoIncrement: true });
          s.createIndex('clienteId', 'clienteId', { unique: false });
        }
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
    });
  }

  function tx(store, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      const result = fn(s);
      t.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
      t.onerror = () => reject(t.error);
    });
  }

  const getAll = (store) => tx(store, 'readonly', s => {
    const r = s.getAll();
    return new Promise(res => { r.onsuccess = () => res(r.result); });
  }).then(p => p);

  const get = (store, id) => tx(store, 'readonly', s => {
    const r = s.get(id);
    return new Promise(res => { r.onsuccess = () => res(r.result); });
  }).then(p => p);

  const add = (store, obj) => new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    const r = t.objectStore(store).add(obj);
    r.onsuccess = () => resolve(r.result);
    t.onerror = () => reject(t.error);
  });

  const put = (store, obj) => new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    const r = t.objectStore(store).put(obj);
    r.onsuccess = () => resolve(r.result);
    t.onerror = () => reject(t.error);
  });

  const del = (store, id) => new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    t.objectStore(store).delete(id);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });

  const STORES = ['usuarios', 'productos', 'clientes', 'proveedores', 'ventas', 'creditos'];

  async function exportAll() {
    const data = { _app: 'minimercado_jimenez', _fecha: new Date().toISOString() };
    for (const s of STORES) data[s] = await getAll(s);
    return data;
  }

  async function importAll(data) {
    for (const s of STORES) {
      if (!Array.isArray(data[s])) continue;
      await new Promise((resolve, reject) => {
        const t = db.transaction(s, 'readwrite');
        const os = t.objectStore(s);
        os.clear();
        for (const item of data[s]) os.put(item);
        t.oncomplete = resolve;
        t.onerror = () => reject(t.error);
      });
    }
  }

  return { open, getAll, get, add, put, del, exportAll, importAll };
})();
