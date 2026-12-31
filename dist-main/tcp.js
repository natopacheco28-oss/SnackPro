"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TcpServer = void 0;
const net_1 = __importDefault(require("net"));
const crypto_1 = __importDefault(require("crypto"));
const settings_1 = require("./settings");
function menuVersion(products, categories) {
    const payload = JSON.stringify({ products: products.map(p => ({ id: p.id, name: p.name, price: p.price, category: p.category, category_id: p.category_id ?? null, image_available: !!p.image_path, image_id: p.image_path || '' })), categories });
    return crypto_1.default.createHash('sha1').update(payload).digest('hex').slice(0, 16);
}
function categoriesFrom(products) {
    const set = new Map();
    for (const p of products) {
        const c = String(p.category || 'General').trim() || 'General';
        if (!set.has(c))
            set.set(c, set.size + 1);
    }
    const out = [...set.keys()].map((name, i) => ({ id: i + 1, name, sort: i }));
    out.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
    return out;
}
class TcpServer {
    server = null;
    port;
    token;
    db;
    store;
    auth;
    devices = new Map();
    running = false;
    constructor(db, store, auth) {
        this.db = db;
        this.store = store;
        this.auth = auth;
        const s = (0, settings_1.loadSettings)();
        this.port = Number(s?.network?.port || 5510);
        this.token = String(s?.network?.token || '1208').trim();
    }
    reloadConfig() {
        const s = (0, settings_1.loadSettings)();
        this.port = Number(s?.network?.port || 5510);
        this.token = String(s?.network?.token || '1208').trim();
    }
    start() {
        return new Promise((resolve) => {
            if (this.server) {
                resolve({ ok: true, port: this.port, msg: 'Ya estaba iniciado.' });
                return;
            }
            this.reloadConfig();
            const srv = net_1.default.createServer((socket) => this.handleSocket(socket));
            srv.on('error', (e) => { this.server = null; this.running = false; console.error('TCP error', e); resolve({ ok: false, port: this.port, msg: String(e?.message || e) }); });
            srv.listen(this.port, '0.0.0.0', () => {
                this.server = srv;
                this.running = true;
                resolve({ ok: true, port: this.port, msg: 'Servidor TCP iniciado.' });
            });
            srv.on('listening', () => { });
        });
    }
    stop() {
        try {
            this.server?.close();
        }
        catch { /* noop */ }
        this.server = null;
        this.running = false;
    }
    send(socket, obj) {
        try {
            socket.write(JSON.stringify(obj) + '\n');
        }
        catch { /* noop */ }
        try {
            socket.end();
        }
        catch { /* noop */ }
    }
    handleSocket(socket) {
        let buf = '';
        socket.setTimeout(10000);
        socket.on('data', (chunk) => {
            buf += chunk.toString('utf-8');
            if (buf.includes('\n')) {
                const line = buf.split('\n')[0];
                socket.removeAllListeners('data');
                this.dispatch(socket, line);
            }
        });
        socket.on('timeout', () => { try {
            socket.destroy();
        }
        catch { /* noop */ } });
        socket.on('error', () => { try {
            socket.destroy();
        }
        catch { /* noop */ } });
    }
    checkToken(req) {
        const t = String(req?.token || '').trim();
        return t === this.token;
    }
    dispatch(socket, line) {
        let req = {};
        try {
            req = JSON.parse(line);
        }
        catch {
            this.send(socket, { ok: false, message: 'JSON inválido.' });
            return;
        }
        if (!req || typeof req !== 'object' || Array.isArray(req)) {
            this.send(socket, { ok: false, message: 'Petición inválida.' });
            return;
        }
        const action = String(req.action || '');
        if (!this.checkToken(req) && action !== '') {
            // token required for all actions including ping/login per contract
            if (action !== 'ping') {
                // still allow? contract says token required always
            }
        }
        // Token check for all actions
        if (!this.checkToken(req)) {
            this.send(socket, { ok: false, message: 'PIN incorrecto.' });
            return;
        }
        const role = String(req.role || 'mesero');
        try {
            const result = this.runAction(action, req, socket);
            this.send(socket, result);
        }
        catch (e) {
            this.send(socket, { ok: false, message: String(e?.message || e) });
        }
    }
    runAction(action, req, socket) {
        const products = this.store.listProducts('');
        const available = products.filter((p) => p.active !== 0 && p.active !== false);
        const cats = categoriesFrom(available);
        const mv = menuVersion(available, cats.map(c => c.name));
        switch (action) {
            case 'ping':
                return { ok: true, app: 'Restaurante Pro', version: '1.0.0', role: req.role || 'mesero', protocol: 2, menu_version: mv };
            case 'register_device': {
                const r = String(req.role || 'mesero');
                const ip = (socket.remoteAddress || '').replace('::ffff:', '');
                if (req.waiter) {
                    const name = String(req.waiter).trim();
                    let w = this.db.one('SELECT id,name FROM waiters WHERE name=? AND active=1', [name]);
                    if (!w) {
                        const id = this.store.saveWaiter({ name, role: r, pin: req.pin ? String(req.pin) : '' });
                        w = this.db.one('SELECT id,name FROM waiters WHERE id=?', [id]);
                    }
                    else if (req.pin !== undefined && req.pin !== null && String(req.pin).trim() !== '' && !this.store.verifyWaiterPin(w.id, String(req.pin))) {
                        throw new Error('PIN incorrecto.');
                    }
                    this.devices.set(ip, { role: r, ip, waiter: w.id });
                    return { ok: true, message: 'Dispositivo registrado.', waiter: { id: w.id, name: w.name } };
                }
                this.devices.set(ip, { role: r, ip });
                return { ok: true, message: 'Dispositivo registrado.' };
            }
            case 'waiters': {
                const list = this.store.listWaiters(true);
                return { ok: true, waiters: list.map((w) => ({ id: w.id, name: w.name, role: w.role, needs_pin: !!w.pin_hash })) };
            }
            case 'register_waiter': {
                const name = String(req.name || req.waiter || '').trim();
                if (!name)
                    throw new Error('Nombre requerido.');
                const role = String(req.role || 'mesero').trim() || 'mesero';
                const id = this.store.saveWaiter({ name, role, pin: req.pin ? String(req.pin) : '' });
                const w = this.db.one('SELECT id,name,role FROM waiters WHERE id=?', [id]);
                return { ok: true, waiter: w, message: 'Mesero registrado.' };
            }
            case 'login': {
                const r = String(req.role || 'mesero');
                if (req.user || req.waiter) {
                    const name = String(req.user || req.waiter).trim();
                    let w = this.db.one('SELECT id,name,role,pin_hash FROM waiters WHERE name=? AND active=1', [name]);
                    if (!w) {
                        const id = this.store.saveWaiter({ name, role: r, pin: req.pin ? String(req.pin) : '' });
                        w = this.db.one('SELECT id,name,role,pin_hash FROM waiters WHERE id=?', [id]);
                    }
                    else if (w.pin_hash && !verifyPinSafe(req.pin, w.pin_hash)) {
                        throw new Error('PIN incorrecto.');
                    }
                    return { ok: true, user: { id: w.id, name: w.name, role: w.role }, protocol: 2, menu_version: mv };
                }
                const hasStaff = this.store.listWaiters(true).some((w) => w.role === r || r === 'mesero');
                if (!hasStaff) {
                    return { ok: true, user: { id: 0, name: 'Libre', role: r }, protocol: 2, menu_version: mv, free_mode: true };
                }
                throw new Error('Credenciales requeridas.');
            }
            case 'menu': {
                return {
                    ok: true,
                    products: available.map((p) => ({ id: p.id, name: p.name, price: Number(p.price), category: p.category, category_id: null, image_available: !!p.image_path, image_id: p.image_path || '' })),
                    categories: cats,
                    menu_version: mv,
                    count: available.length,
                };
            }
            case 'categories':
                return { ok: true, categories: cats };
            case 'product_image': {
                const pid = Number(req.product_id);
                const p = this.db.one('SELECT image_path FROM products WHERE id=?', [pid]);
                if (!p || !p.image_path)
                    throw new Error('Imagen no disponible.');
                const fs = require('fs');
                if (!fs.existsSync(p.image_path))
                    throw new Error('Imagen no disponible.');
                const data = fs.readFileSync(p.image_path).toString('base64');
                return { ok: true, product_id: pid, image_base64: data };
            }
            case 'new_comanda': {
                const res = this.store.newComanda(req);
                return { ok: true, ...res };
            }
            case 'comandas': {
                const rows = this.store.listComandas({ status: req.status, since_id: req.since_id, exclude_delivered: req.exclude_delivered });
                const snapshot = Number(req.since_id || 0) <= 0 && !!req.exclude_delivered;
                const out = { ok: true, comandas: rows, menu_version: mv };
                if (snapshot) {
                    out.full = true;
                    out.count = rows.length;
                }
                return out;
            }
            case 'set_status': {
                const id = Number(req.id);
                const st = String(req.status);
                const actor = req.user_id ? { id: req.user_id, name: req.user || '' } : undefined;
                const res = this.store.setComandaStatus(id, st, actor);
                return { ok: true, ...res };
            }
            case 'tables':
                return { ok: true, tables: this.store.listTables(true) };
            case 'add_table': {
                const id = this.store.saveTable({ name: req.name, seats: req.seats });
                const t = this.db.one('SELECT * FROM restaurant_tables WHERE id=?', [id]);
                return { ok: true, table: t, message: 'Mesa creada.' };
            }
            case 'set_table': {
                const id = Number(req.id);
                const existing = this.db.one('SELECT * FROM restaurant_tables WHERE id=?', [id]);
                if (!existing)
                    throw new Error('Mesa no encontrada.');
                this.store.saveTable({ id, name: req.name ?? existing.name, seats: req.seats ?? existing.seats, active: req.active ?? existing.active });
                const t = this.db.one('SELECT * FROM restaurant_tables WHERE id=?', [id]);
                return { ok: true, table: t, message: 'Mesa actualizada.' };
            }
            case 'customers': {
                const search = String(req.search || '').toLowerCase();
                let rows = this.db.rows('SELECT id,name,phone,points FROM customers WHERE active=1 ORDER BY name LIMIT 300');
                if (search)
                    rows = rows.filter((c) => String(c.name || '').toLowerCase().includes(search) || String(c.phone || '').includes(search));
                return { ok: true, customers: rows.map((c) => ({ id: c.id, name: c.name, phone: c.phone, points: Number(c.points || 0) })) };
            }
            case 'user_status': {
                const uid = Number(req.user_id || 0);
                const r = String(req.role || 'mesero');
                if (uid === 0) {
                    const hasStaff = this.store.listWaiters(true).length > 0;
                    return { ok: true, user_id: 0, role: r, registered: !hasStaff, active: !hasStaff };
                }
                const w = this.db.one('SELECT id,active FROM waiters WHERE id=?', [uid]);
                if (w)
                    return { ok: true, user_id: uid, role: r, registered: true, active: !!w.active };
                const u = this.db.one('SELECT id,active FROM users WHERE id=?', [uid]);
                if (u)
                    return { ok: true, user_id: uid, role: r, registered: true, active: !!u.active };
                return { ok: true, user_id: uid, role: r, registered: false, active: false };
            }
            case 'reset_user_data': {
                if (String(req.developer_pin || '') !== '1208')
                    throw new Error('PIN incorrecto.');
                const uid = Number(req.user_id || 0);
                if (uid <= 0)
                    throw new Error('user_id inválido.');
                // delete comandas created by this user
                const ids = this.db.rows('SELECT id FROM comandas WHERE created_by_id=? AND created_by_role=?', [uid, req.role]).map((r) => r.id);
                for (const cid of ids) {
                    this.db.execute('DELETE FROM comanda_items WHERE comanda_id=?', [cid]);
                    this.db.execute('DELETE FROM comandas WHERE id=?', [cid]);
                }
                return { ok: true, deleted: true, user_id: uid, role: req.role, deleted_count: ids.length, message: 'Datos eliminados.' };
            }
            case 'sync': {
                if (req.menu_version && String(req.menu_version) === mv) {
                    return { ok: true, changed: false, menu_version: mv };
                }
                return { ok: true, changed: true, menu_version: mv, products: available.map((p) => ({ id: p.id, name: p.name, price: Number(p.price), category: p.category, category_id: null, image_available: !!p.image_path, image_id: p.image_path || '' })), categories: cats, count: available.length };
            }
            case 'image': {
                const pid = Number(req.product_id);
                const size = Math.min(512, Math.max(64, Number(req.size || 256)));
                const p = this.db.one('SELECT image_path FROM products WHERE id=?', [pid]);
                if (!p || !p.image_path)
                    throw new Error('Imagen no disponible.');
                const fs = require('fs');
                if (!fs.existsSync(p.image_path))
                    throw new Error('Imagen no disponible.');
                const nativeImage = require('electron').nativeImage;
                const img = nativeImage.createFromPath(p.image_path);
                if (img.isEmpty())
                    throw new Error('Imagen no disponible.');
                const resized = img.resize({ width: size, height: size, quality: 'good' });
                const data = resized.toJPEG(80).toString('base64');
                return { ok: true, product_id: pid, image_id: p.image_path, mime: 'image/jpeg', size, data };
            }
            case 'images': {
                const ids = Array.isArray(req.product_ids) ? req.product_ids.slice(0, 30) : [];
                const size = Math.min(512, Math.max(64, Number(req.size || 256)));
                const images = [];
                const missing = [];
                const deferred = [];
                for (const pid of ids) {
                    const p = this.db.one('SELECT image_path FROM products WHERE id=?', [Number(pid)]);
                    if (!p || !p.image_path) {
                        missing.push(Number(pid));
                        continue;
                    }
                    const fs = require('fs');
                    if (!fs.existsSync(p.image_path)) {
                        missing.push(Number(pid));
                        continue;
                    }
                    const nativeImage = require('electron').nativeImage;
                    const img = nativeImage.createFromPath(p.image_path);
                    if (img.isEmpty()) {
                        missing.push(Number(pid));
                        continue;
                    }
                    const resized = img.resize({ width: size, height: size, quality: 'good' });
                    images.push({ product_id: Number(pid), image_id: p.image_path, mime: 'image/jpeg', size, data: resized.toJPEG(80).toString('base64') });
                }
                return { ok: true, images, missing, deferred, max_batch: 30 };
            }
            default:
                throw new Error('Acción no soportada.');
        }
    }
}
exports.TcpServer = TcpServer;
function verifyPinSafe(pin, hash) {
    try {
        const bcrypt = require('bcryptjs');
        return bcrypt.compareSync(String(pin || ''), hash);
    }
    catch {
        return false;
    }
}
