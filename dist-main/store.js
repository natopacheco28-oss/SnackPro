"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StoreService = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const paths_1 = require("./paths");
const settings_1 = require("./settings");
const crypto_1 = require("./crypto");
// Caducidad opcional en formato AAAA-MM-DD; se guarda por lote en el movimiento.
function normDate(v) {
    const s = String(v || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s))
        return '';
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? s : '';
}
// Fecha/hora local con desplazamiento de días, mismo formato que nowIso().
function demoDate(daysAgo, hour, minute = 0) {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, minute, 0, 0);
    const pad = (n) => String(n).padStart(2, '0');
    const tzMin = -d.getTimezoneOffset();
    const sign = tzMin >= 0 ? '+' : '-';
    const abs = Math.abs(tzMin);
    const off = `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${off}`;
}
const DEMO_PRODUCTS = [
    ['TEST-001', '750300000001', 'Papas fritas 100 g', 'Snacks', 8, 18, 30, 5, 'Pza'],
    ['TEST-002', '750300000002', 'Papas a la francesa', 'Snacks', 12, 25, 20, 4, 'Pza'],
    ['TEST-003', '750300000003', 'Alitas (6 pz)', 'Alitas', 35, 65, 15, 3, 'Pza'],
    ['TEST-004', '750300000004', 'Alitas (12 pz)', 'Alitas', 60, 110, 10, 2, 'Pza'],
    ['TEST-005', '750300000005', 'Boneless 250 g', 'Pollo', 40, 75, 12, 3, 'Pza'],
    ['TEST-006', '750300000006', 'Nuggets 8 pz', 'Pollo', 25, 45, 18, 4, 'Pza'],
    ['TEST-007', '750300000007', 'Hot dog sencillo', 'Hot Dogs', 15, 30, 25, 5, 'Pza'],
    ['TEST-008', '750300000008', 'Hot dog especial', 'Hot Dogs', 25, 45, 18, 4, 'Pza'],
    ['TEST-009', '750300000009', 'Hamburguesa sencilla', 'Hamburguesas', 35, 65, 14, 3, 'Pza'],
    ['TEST-010', '750300000010', 'Hamburguesa con queso', 'Hamburguesas', 45, 80, 12, 3, 'Pza'],
    ['TEST-011', '750300000011', 'Refresco 600 ml', 'Bebidas', 11, 18, 40, 8, 'Pza'],
    ['TEST-012', '750300000012', 'Agua natural 1 L', 'Bebidas', 8, 14, 50, 10, 'Pza'],
];
class StoreService {
    db;
    constructor(db) {
        this.db = db;
    }
    seedDemoIfEmpty() {
        if (this.db.scalar('SELECT COUNT(*) FROM products'))
            return;
        const demo = [
            ['DEMO-001', '750000000001', 'Agua natural 1 L', 'Bebidas', 8, 14, 30, 5, 'Pza'],
            ['DEMO-002', '750000000002', 'Refresco 600 ml', 'Bebidas', 11, 18, 24, 5, 'Pza'],
            ['DEMO-003', '750000000003', 'Galletas surtidas', 'Abarrotes', 9, 16, 20, 4, 'Pza'],
            ['DEMO-004', '750000000004', 'Detergente 850 g', 'Limpieza', 25, 39, 12, 3, 'Pza'],
        ];
        this.db.transaction(() => {
            for (const [sku, barcode, name, cat, cost, price, stock, minStock, unit] of demo) {
                this.db.execute('INSERT INTO products(sku,barcode,name,category,cost,price,stock,min_stock,unit,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,?)', [sku, barcode, name, cat, cost, price, stock, minStock, unit, (0, crypto_1.nowIso)()]);
                const pid = this.db.scalar('SELECT id FROM products WHERE sku=?', [sku]);
                this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id) VALUES(?,?,?,?,?,?,NULL)', [(0, crypto_1.nowIso)(), pid, 'Inicial', stock, 'Alta', 'Existencia inicial']);
            }
        });
    }
    audit(action, detail = '', user) {
        this.db.execute('INSERT INTO audit_log(created_at,user_id,username,action,detail) VALUES(?,?,?,?,?)', [(0, crypto_1.nowIso)(), user?.id ?? null, user?.username ?? null, action, detail]);
    }
    // --- products ---
    listProducts(term = '', includeInactive = false) {
        const t = `%${String(term || '').toLowerCase()}%`;
        let q = "SELECT * FROM products WHERE (lower(name) LIKE ? OR lower(sku) LIKE ? OR lower(COALESCE(barcode,'')) LIKE ?)";
        const args = [t, t, t];
        if (!includeInactive)
            q += ' AND active=1';
        q += ' ORDER BY name LIMIT 500';
        return this.db.rows(q, args);
    }
    getProduct(pid) { return this.db.one('SELECT * FROM products WHERE id=?', [pid]); }
    saveProduct(d, pid = null, user) {
        if (!d.sku || !d.name)
            throw new Error('SKU y nombre son obligatorios.');
        const price = Number(d.price || 0);
        if (price < 0)
            throw new Error('El precio no puede ser negativo.');
        const f = {
            sku: String(d.sku || '').trim(),
            barcode: String(d.barcode || '').trim() || null,
            name: String(d.name || '').trim(),
            description: String(d.description || '').trim(),
            category: String(d.category || 'General').trim() || 'General',
            cost: Number(d.cost || 0),
            price,
            stock: Number(d.stock || 0),
            min_stock: Number(d.min_stock || 0),
            unit: String(d.unit || 'Pza').trim() || 'Pza',
            image_path: String(d.image_path || ''),
            active: d.active === false || d.active === 0 ? 0 : 1,
        };
        this.db.transaction(() => {
            if (pid) {
                const old = this.db.one('SELECT * FROM products WHERE id=?', [pid]);
                if (!old)
                    throw new Error('Producto no encontrado.');
                this.db.execute('UPDATE products SET sku=?,barcode=?,name=?,description=?,category=?,cost=?,price=?,stock=?,min_stock=?,unit=?,image_path=?,active=?,updated_at=? WHERE id=?', [f.sku, f.barcode, f.name, f.description, f.category, f.cost, f.price, f.stock, f.min_stock, f.unit, f.image_path, f.active, (0, crypto_1.nowIso)(), pid]);
                const diff = f.stock - Number(old.stock);
                if (Math.abs(diff) > 1e-9) {
                    this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id) VALUES(?,?,?,?,?,?,?)', [(0, crypto_1.nowIso)(), pid, 'Ajuste', diff, 'Edición', 'Cambio desde ficha', user?.id ?? null]);
                }
            }
            else {
                const newId = this.db.execute('INSERT INTO products(sku,barcode,name,description,category,cost,price,stock,min_stock,unit,image_path,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', [f.sku, f.barcode, f.name, f.description, f.category, f.cost, f.price, f.stock, f.min_stock, f.unit, f.image_path, f.active, (0, crypto_1.nowIso)()]);
                if (Math.abs(f.stock) > 1e-9) {
                    this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id) VALUES(?,?,?,?,?,?,?)', [(0, crypto_1.nowIso)(), newId, 'Inicial', f.stock, 'Alta', 'Existencia inicial', user?.id ?? null]);
                }
            }
        });
        this.audit('Producto guardado', f.name, user);
    }
    deleteProduct(pid, user) {
        const p = this.getProduct(pid);
        if (!p)
            throw new Error('Producto no encontrado.');
        const refs = this.db.scalar('SELECT COUNT(*) FROM sale_items WHERE product_id=?', [pid]);
        const refs2 = this.db.scalar('SELECT COUNT(*) FROM purchase_items WHERE product_id=?', [pid]);
        if (refs || refs2) {
            this.db.execute('UPDATE products SET active=0, updated_at=? WHERE id=?', [(0, crypto_1.nowIso)(), pid]);
            this.audit('Producto desactivado', p.name, user);
        }
        else {
            this.db.execute('DELETE FROM products WHERE id=?', [pid]);
            this.audit('Producto eliminado', p.name, user);
        }
    }
    // --- contacts ---
    listContacts(table) {
        if (!['customers', 'suppliers'].includes(table))
            throw new Error('Tabla inválida');
        return this.db.rows(`SELECT * FROM ${table} WHERE active=1 ORDER BY name`);
    }
    saveContact(table, d, cid = null, user) {
        if (!['customers', 'suppliers'].includes(table))
            throw new Error('Tabla inválida');
        const name = String(d.name || '').trim();
        if (!name)
            throw new Error('El nombre es obligatorio.');
        const vals = [name, d.phone || '', d.email || '', d.address || '', d.notes || ''];
        this.db.transaction(() => {
            if (cid) {
                this.db.execute(`UPDATE ${table} SET name=?,phone=?,email=?,address=?,notes=? WHERE id=?`, [...vals, cid]);
            }
            else {
                this.db.execute(`INSERT INTO ${table}(name,phone,email,address,notes,created_at,active) VALUES(?,?,?,?,?,?,1)`, [...vals, (0, crypto_1.nowIso)()]);
            }
        });
        this.audit(`${table.slice(0, -1)} guardado`, name, user);
    }
    deleteContact(table, cid, user) {
        if (!['customers', 'suppliers'].includes(table))
            throw new Error('Tabla inválida');
        const row = this.db.one(`SELECT name FROM ${table} WHERE id=?`, [cid]);
        if (!row)
            throw new Error('Registro no encontrado.');
        this.db.execute(`UPDATE ${table} SET active=0 WHERE id=?`, [cid]);
        this.audit(`${table.slice(0, -1)} desactivado`, row.name, user);
    }
    // --- sales ---
    checkout(cart, opts) {
        const { payment, received, customer = null, discount = 0, taxRate = 0, taxIncluded = true, user, notes = '' } = opts;
        if (!cart.length)
            throw new Error('El carrito está vacío.');
        let result = null;
        this.db.transaction(() => {
            const subtotal = cart.reduce((s, x) => s + Number(x.price) * Number(x.quantity), 0);
            if (discount < 0 || discount > subtotal)
                throw new Error('Descuento inválido.');
            const taxable = Math.max(0, subtotal - Number(discount));
            let tax = 0;
            let total;
            if (taxRate && taxRate > 0) {
                if (taxIncluded) {
                    tax = Math.round((taxable - taxable / (1 + taxRate)) * 100) / 100;
                    total = Math.round(taxable * 100) / 100;
                }
                else {
                    tax = Math.round(taxable * taxRate * 100) / 100;
                    total = Math.round((taxable + tax) * 100) / 100;
                }
            }
            else {
                total = Math.round(taxable * 100) / 100;
            }
            for (const x of cart) {
                const p = this.db.one('SELECT * FROM products WHERE id=? AND active=1', [x.id]);
                if (!p)
                    throw new Error('Producto no disponible: ' + String(x.name || ''));
                if (Number(p.stock) < Number(x.quantity))
                    throw new Error('Existencia insuficiente: ' + x.name);
            }
            if (payment === 'Efectivo' && Number(received) < total)
                throw new Error('El efectivo recibido no cubre el total.');
            const change = payment === 'Efectivo' ? Math.max(0, Number(received) - total) : 0;
            const sid = this.db.execute('INSERT INTO sales(ticket,created_at,customer_id,user_id,subtotal,discount,tax,total,payment_method,received,change_due,status,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', [null, (0, crypto_1.nowIso)(), customer ?? null, user?.id ?? null, subtotal, Number(discount), tax, total, payment, Number(received), change, 'Completada', notes]);
            const ticket = 'SP-' + String(sid).padStart(5, '0');
            this.db.execute('UPDATE sales SET ticket=? WHERE id=?', [ticket, sid]);
            for (const x of cart) {
                const p = this.db.one('SELECT * FROM products WHERE id=?', [x.id]);
                const line = Number(x.price) * Number(x.quantity);
                this.db.execute('INSERT INTO sale_items(sale_id,product_id,sku,name,quantity,unit_price,cost,line_total) VALUES(?,?,?,?,?,?,?,?)', [sid, p.id, p.sku, p.name, Number(x.quantity), Number(x.price), Number(p.cost), line]);
                this.db.execute('UPDATE products SET stock=stock-? WHERE id=?', [Number(x.quantity), p.id]);
                this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id) VALUES(?,?,?,?,?,?,?)', [(0, crypto_1.nowIso)(), p.id, 'Venta', -Number(x.quantity), ticket, 'Salida por venta', user?.id ?? null]);
            }
            const cash = this.db.one("SELECT id FROM cash_sessions WHERE status='Abierta' ORDER BY id DESC LIMIT 1");
            if (cash && payment === 'Efectivo') {
                this.db.execute('INSERT INTO cash_movements(session_id,created_at,movement_type,amount,description,user_id) VALUES(?,?,?,?,?,?)', [cash.id, (0, crypto_1.nowIso)(), 'Venta', total, ticket, user?.id ?? null]);
            }
            const sale = this.db.one('SELECT * FROM sales WHERE id=?', [sid]);
            const items = this.db.rows('SELECT * FROM sale_items WHERE sale_id=?', [sid]);
            result = { ticket, total, change, tax, sale, items };
        });
        this.audit('Venta', result.ticket, user);
        return result;
    }
    listSales(limit = 200) {
        return this.db.rows("SELECT s.*, c.name as customer_name, u.username as cashier FROM sales s LEFT JOIN customers c ON c.id=s.customer_id LEFT JOIN users u ON u.id=s.user_id ORDER BY s.id DESC LIMIT ?", [limit]);
    }
    saleDetail(saleId) {
        const sale = this.db.one('SELECT s.*, c.name as customer_name FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.id=?', [saleId]);
        const items = this.db.rows('SELECT * FROM sale_items WHERE sale_id=?', [saleId]);
        return { sale, items };
    }
    cancelSale(saleId, reason, user) {
        const r = String(reason || '').trim();
        if (!r)
            throw new Error('Debes indicar el motivo de cancelación.');
        this.db.transaction(() => {
            const sale = this.db.one('SELECT * FROM sales WHERE id=?', [saleId]);
            if (!sale)
                throw new Error('Venta no encontrada.');
            if (sale.status === 'Cancelada')
                throw new Error('La venta ya está cancelada.');
            const items = this.db.rows('SELECT * FROM sale_items WHERE sale_id=?', [saleId]);
            for (const it of items) {
                this.db.execute('UPDATE products SET stock=stock+? WHERE id=?', [Number(it.quantity), it.product_id]);
                this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id) VALUES(?,?,?,?,?,?,?)', [(0, crypto_1.nowIso)(), it.product_id, 'Cancelación', Number(it.quantity), sale.ticket, r, user?.id ?? null]);
            }
            this.db.execute("UPDATE sales SET status='Cancelada', cancel_reason=? WHERE id=?", [r, saleId]);
        });
        this.audit('Venta cancelada', `${reason} - ${r}`, user);
    }
    // --- inventory / purchases ---
    stockMove(pid, qty, kind, notes = '', user) {
        this.db.transaction(() => {
            const p = this.db.one('SELECT * FROM products WHERE id=?', [pid]);
            if (!p)
                throw new Error('Producto no encontrado.');
            const newStock = Number(p.stock) + Number(qty);
            if (newStock < -1e-9)
                throw new Error('La existencia no puede quedar negativa.');
            this.db.execute('UPDATE products SET stock=? WHERE id=?', [newStock, pid]);
            this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id) VALUES(?,?,?,?,?,?,?)', [(0, crypto_1.nowIso)(), pid, kind, Number(qty), 'Manual', notes, user?.id ?? null]);
        });
        this.audit('Movimiento inventario', `${kind} ${qty} producto ${pid}`, user);
    }
    // Suma existencia a un producto y guarda la caducidad opcional del lote que entra.
    addStock(pid, qty, expiry = '', notes = '', user) {
        const q = Number(qty);
        if (!Number.isFinite(q) || q <= 0)
            throw new Error('La cantidad a agregar debe ser mayor que cero.');
        const exp = normDate(expiry);
        let newStock = 0;
        this.db.transaction(() => {
            const p = this.db.one('SELECT * FROM products WHERE id=?', [pid]);
            if (!p)
                throw new Error('Producto no encontrado.');
            newStock = Number(p.stock || 0) + q;
            this.db.execute('UPDATE products SET stock=?, updated_at=? WHERE id=?', [newStock, (0, crypto_1.nowIso)(), pid]);
            this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id,expiry_date) VALUES(?,?,?,?,?,?,?,?)', [(0, crypto_1.nowIso)(), pid, 'Entrada', q, 'Stock', notes, user?.id ?? null, exp]);
        });
        this.audit('Stock agregado', `${pid} +${q}${exp ? ` cad. ${exp}` : ''}`, user);
        return newStock;
    }
    listMovements(limit = 500) {
        return this.db.rows('SELECT m.created_at,p.sku,p.name,m.movement_type,m.quantity,m.reference,m.notes,m.expiry_date,u.username FROM stock_movements m JOIN products p ON p.id=m.product_id LEFT JOIN users u ON u.id=m.user_id ORDER BY m.id DESC LIMIT ?', [limit]);
    }
    purchase(supplier, ref, pid, qty, cost, user, expiry = '') {
        if (!Number.isFinite(Number(qty)) || Number(qty) <= 0)
            throw new Error('La cantidad debe ser mayor que cero.');
        this.db.transaction(() => {
            const p = this.db.one('SELECT * FROM products WHERE id=?', [pid]);
            if (!p)
                throw new Error('Producto no encontrado.');
            const total = Number(qty) * Number(cost);
            const oid = this.db.execute("INSERT INTO purchases(supplier_id,created_at,reference,total,status,notes,user_id) VALUES(?,?,?,?, 'Recibida','',?)", [supplier ?? null, (0, crypto_1.nowIso)(), ref, total, user?.id ?? null]);
            this.db.execute('INSERT INTO purchase_items(purchase_id,product_id,quantity,unit_cost,line_total) VALUES(?,?,?,?,?)', [oid, pid, Number(qty), Number(cost), total]);
            const exp = normDate(expiry);
            this.db.execute('UPDATE products SET stock=stock+?, cost=? WHERE id=?', [Number(qty), Number(cost), pid]);
            this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id,expiry_date) VALUES(?,?,?,?,?,?,?,?)', [(0, crypto_1.nowIso)(), pid, 'Compra', Number(qty), ref, 'Recepción de compra', user?.id ?? null, exp]);
        });
        this.audit('Compra registrada', ref || String(pid), user);
    }
    listPurchases(limit = 300) {
        return this.db.rows("SELECT p.id,p.created_at,p.reference,COALESCE(s.name,'Sin proveedor') supplier,p.total,p.status FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.id DESC LIMIT ?", [limit]);
    }
    // Sugerencias de compra: productos con existencia en el mínimo o por debajo.
    // La cantidad sugerida rellena al doble del mínimo (regla simple de resurtido).
    purchaseSuggestions(limit = 200) {
        const rows = this.db.rows('SELECT id,sku,name,category,unit,cost,stock,min_stock FROM products WHERE active=1 AND stock<=min_stock ORDER BY (stock-min_stock) ASC, name LIMIT ?', [limit]);
        const round = (n) => Math.round(n * 1000) / 1000;
        return rows.map(r => {
            const stock = Number(r.stock || 0);
            const min = Number(r.min_stock || 0);
            const target = Math.max(min * 2, min + 1);
            const suggested = Math.max(1, round(target - stock));
            return {
                ...r,
                stock,
                min_stock: min,
                target: round(target),
                suggested,
                est_cost: round(suggested * Number(r.cost || 0)),
            };
        });
    }
    // Aviso de caducidad: usa las fechas de los lotes que entraron (movimientos),
    // no una fecha del producto. Descuenta lo que salió lote por lote, del más viejo
    // al más nuevo, para que un lote ya vendido no siga avisando.
    expiryAlerts(days = 30) {
        const limit = Math.max(0, Math.floor(Number(days) || 0));
        const lots = new Map();
        // Lotes que gastó cada movimiento de salida, para devolverlos si se cancela.
        const used = new Map();
        // Solo se leen los movimientos de productos activos con existencia.
        const movs = this.db.rows(`SELECT product_id AS pid, quantity AS q, movement_type AS t,
              COALESCE(reference,'') AS r, COALESCE(expiry_date,'') AS d
         FROM stock_movements
        WHERE product_id IN (SELECT id FROM products WHERE active=1 AND stock>0)
        ORDER BY id`);
        for (const mv of movs) {
            const pid = Number(mv.pid);
            const q = Number(mv.q) || 0;
            const d = String(mv.d || '');
            const ref = String(mv.r || '');
            const key = `${pid}|${ref}`;
            if (!lots.has(pid))
                lots.set(pid, []);
            const list = lots.get(pid);
            const giveBack = (need) => {
                for (let i = list.length - 1; i >= 0 && need > 1e-9; i--) {
                    const add = Math.min(need, list[i].qty - list[i].left);
                    if (add > 0) {
                        list[i].left += add;
                        need -= add;
                    }
                }
                return need;
            };
            if (q > 0 && String(mv.t || '') === 'Cancelación') {
                // Venta cancelada: la cantidad vuelve a los mismos lotes que se gastaron.
                let back = q;
                for (const u of used.get(key) || []) {
                    const add = Math.min(back, list[u.i].qty - list[u.i].left);
                    if (add > 0) {
                        list[u.i].left += add;
                        back -= add;
                    }
                }
                giveBack(back);
                used.delete(key);
            }
            else if (q > 0) {
                // Toda entrada es un lote; sin fecha queda como lote sin caducidad.
                list.push({ d: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '', qty: q, left: q });
            }
            else if (q < 0) {
                let outq = -q;
                const taken = [];
                for (let i = 0; i < list.length && outq > 1e-9; i++) {
                    const take = Math.min(list[i].left, outq);
                    if (take > 0) {
                        list[i].left -= take;
                        outq -= take;
                        taken.push({ i, take });
                    }
                }
                if (ref && taken.length)
                    used.set(key, (used.get(key) || []).concat(taken));
            }
        }
        // Lote más viejo con existencia y con fecha, por producto.
        const oldest = new Map();
        for (const [pid, list] of lots) {
            for (const lot of list) {
                if (lot.d && lot.left > 1e-9 && lot.d < (oldest.get(pid) || '9999-12-31'))
                    oldest.set(pid, lot.d);
            }
        }
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const until = new Date(today);
        until.setDate(until.getDate() + limit);
        const rows = [];
        for (const p of this.db.rows('SELECT id,sku,name,unit,stock FROM products WHERE active=1 AND stock>0')) {
            const d = oldest.get(Number(p.id));
            if (!d)
                continue;
            const [y, m, dd] = d.split('-').map(Number);
            const exp = new Date(y, m - 1, dd);
            if (exp.getTime() > until.getTime())
                continue;
            rows.push({ ...p, expiry_date: d, days_left: Math.round((exp.getTime() - today.getTime()) / 86400000) });
        }
        rows.sort((a, b) => (a.expiry_date === b.expiry_date ? String(a.name).localeCompare(String(b.name)) : a.expiry_date < b.expiry_date ? -1 : 1));
        return rows.slice(0, 200);
    }
    // --- cash ---
    openCash(amount, user) {
        const open = this.db.one("SELECT id FROM cash_sessions WHERE status='Abierta' ORDER BY id DESC LIMIT 1");
        if (open)
            throw new Error('Ya hay una caja abierta.');
        const id = this.db.execute("INSERT INTO cash_sessions(opened_at,opening_amount,status,opened_by,notes) VALUES(?,?, 'Abierta',?,'')", [(0, crypto_1.nowIso)(), Number(amount), user?.id ?? null]);
        this.audit('Caja abierta', `Fondo ${amount}`, user);
        return id;
    }
    cashMove(kind, amount, desc, user) {
        const s = this.db.one("SELECT id FROM cash_sessions WHERE status='Abierta' ORDER BY id DESC LIMIT 1");
        if (!s)
            throw new Error('No hay caja abierta.');
        this.db.execute('INSERT INTO cash_movements(session_id,created_at,movement_type,amount,description,user_id) VALUES(?,?,?,?,?,?)', [s.id, (0, crypto_1.nowIso)(), kind, Number(amount), desc, user?.id ?? null]);
        this.audit('Movimiento caja', `${kind} ${amount} ${desc}`, user);
    }
    cashSummary() {
        const s = this.db.one("SELECT * FROM cash_sessions WHERE status='Abierta' ORDER BY id DESC LIMIT 1");
        if (!s)
            return null;
        const moves = this.db.rows('SELECT movement_type,amount FROM cash_movements WHERE session_id=?', [s.id]);
        const salesCash = moves.filter(m => m.movement_type === 'Venta').reduce((a, m) => a + Number(m.amount), 0);
        const entradas = moves.filter(m => m.movement_type === 'Entrada').reduce((a, m) => a + Number(m.amount), 0);
        const retiros = moves.filter(m => ['Retiro', 'Salida'].includes(m.movement_type)).reduce((a, m) => a + Number(m.amount), 0);
        const expected = Number(s.opening_amount || 0) + salesCash + entradas - retiros;
        return { ...s, expected, sales_cash: salesCash, entradas, retiros };
    }
    closeCash(counted, user) {
        let out = null;
        this.db.transaction(() => {
            const s = this.db.one("SELECT id,opening_amount FROM cash_sessions WHERE status='Abierta' ORDER BY id DESC LIMIT 1");
            if (!s)
                throw new Error('No hay caja abierta.');
            const ms = this.db.rows('SELECT movement_type,amount FROM cash_movements WHERE session_id=?', [s.id]);
            const expected = Number(s.opening_amount) + ms.reduce((a, m) => a + (['Venta', 'Entrada'].includes(m.movement_type) ? Number(m.amount) : -Number(m.amount)), 0);
            const diff = Number(counted) - expected;
            this.db.execute("UPDATE cash_sessions SET closed_at=?,closing_amount=?,expected_amount=?,difference=?,status='Cerrada',closed_by=? WHERE id=?", [(0, crypto_1.nowIso)(), Number(counted), expected, diff, user?.id ?? null, s.id]);
            out = { expected, diff };
        });
        this.audit('Caja cerrada', `Contado ${counted} diff ${out.diff}`, user);
        return out;
    }
    listCashMovements(sessionId) {
        return this.db.rows('SELECT created_at,movement_type,amount,description FROM cash_movements WHERE session_id=? ORDER BY id DESC', [sessionId]);
    }
    // --- dashboard / reports ---
    dashboardMetrics() {
        const num = (q) => Number(this.db.scalar(q) || 0);
        return {
            sales_today: num("SELECT COALESCE(SUM(total),0) FROM sales WHERE date(created_at)=date('now','localtime') AND status='Completada'"),
            tickets_today: Math.trunc(num("SELECT COUNT(*) FROM sales WHERE date(created_at)=date('now','localtime') AND status='Completada'")),
            products: Math.trunc(num('SELECT COUNT(*) FROM products WHERE active=1')),
            inventory_value: num('SELECT COALESCE(SUM(stock*cost),0) FROM products WHERE active=1'),
            low_stock: Math.trunc(num('SELECT COUNT(*) FROM products WHERE active=1 AND stock<=min_stock')),
        };
    }
    topProducts(limit = 10) {
        return this.db.rows("SELECT name, SUM(quantity) as qty, SUM(line_total) as total FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.status='Completada' GROUP BY name ORDER BY qty DESC LIMIT ?", [limit]);
    }
    salesByDay(limit = 30) {
        return this.db.rows("SELECT date(created_at) as day, COUNT(*) tickets, SUM(total) total FROM sales WHERE status='Completada' GROUP BY date(created_at) ORDER BY day DESC LIMIT ?", [limit]);
    }
    // --- extras ---
    rawRows(q, args = []) { return this.db.rows(q, args); }
    backup(suffix = 'manual') {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        const name = `Snack Pro_respaldo_${stamp}_${suffix}.db`;
        const dest = path_1.default.join((0, paths_1.backupsDir)(), name);
        const escaped = dest.replaceAll("'", "''");
        this.db.db.exec(`VACUUM INTO '${escaped}'`);
        this.audit('Respaldo creado', dest, null);
        return dest;
    }
    backupFull(destDir, suffix = 'manual') {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        const folder = path_1.default.join(destDir, `SnackPro_respaldo_${stamp}_${suffix}`);
        fs_1.default.mkdirSync(folder, { recursive: true });
        // Base de datos completa.
        const dbDest = path_1.default.join(folder, 'snackpro.db');
        const escaped = dbDest.replaceAll("'", "''");
        this.db.db.exec(`VACUUM INTO '${escaped}'`);
        // Configuración (negocio, ticket, impresora, etc.).
        try {
            if (fs_1.default.existsSync((0, paths_1.configPath)()))
                fs_1.default.copyFileSync((0, paths_1.configPath)(), path_1.default.join(folder, 'config.json'));
        }
        catch { /* noop */ }
        // Logotipo del negocio.
        try {
            const s = (0, settings_1.loadSettings)();
            const logo = String(s?.business?.logo_path || s?.ticket?.logo_path || '').trim();
            if (logo && fs_1.default.existsSync(logo)) {
                const ext = path_1.default.extname(logo) || '.png';
                fs_1.default.copyFileSync(logo, path_1.default.join(folder, 'business_logo' + ext));
            }
        }
        catch { /* noop */ }
        // Manifiesto.
        try {
            fs_1.default.writeFileSync(path_1.default.join(folder, 'manifest.json'), JSON.stringify({ created_at: (0, crypto_1.nowIso)(), contents: ['snackpro.db', 'config.json', 'business_logo.*'] }, null, 2), 'utf-8');
        }
        catch { /* noop */ }
        this.audit('Respaldo completo creado', folder, null);
        return folder;
    }
    // --- meseros (waiters) ---
    listWaiters(activeOnly = true) {
        let q = 'SELECT id,name,role,pin_hash,active,created_at FROM waiters';
        if (activeOnly)
            q += ' WHERE active=1';
        q += ' ORDER BY name';
        return this.db.rows(q).map((r) => ({ ...r, needs_pin: !!r.pin_hash }));
    }
    saveWaiter(d) {
        const name = String(d?.name || '').trim();
        if (!name)
            throw new Error('El nombre del mesero es obligatorio.');
        const role = String(d?.role || 'mesero').trim() || 'mesero';
        const pin = String(d?.pin || '').trim();
        if (d?.id) {
            if (pin)
                this.db.execute('UPDATE waiters SET name=?,role=?,pin_hash=? WHERE id=?', [name, role, (0, crypto_1.hashPassword)(pin), d.id]);
            else
                this.db.execute('UPDATE waiters SET name=?,role=? WHERE id=?', [name, role, d.id]);
            if (d?.active !== undefined)
                this.db.execute('UPDATE waiters SET active=? WHERE id=?', [d.active ? 1 : 0, d.id]);
            return Number(d.id);
        }
        const id = this.db.execute('INSERT INTO waiters(name,role,pin_hash,active,created_at) VALUES(?,?,?,?,?)', [name, role, pin ? (0, crypto_1.hashPassword)(pin) : null, 1, (0, crypto_1.nowIso)()]);
        return id;
    }
    deleteWaiter(id) {
        this.db.execute('UPDATE waiters SET active=0 WHERE id=?', [id]);
    }
    verifyWaiterPin(id, pin) {
        const r = this.db.one('SELECT pin_hash FROM waiters WHERE id=? AND active=1', [id]);
        if (!r)
            return false;
        if (!r.pin_hash)
            return true;
        return (0, crypto_1.verifyPassword)(pin, r.pin_hash);
    }
    // --- mesas de restaurante ---
    listTables(activeOnly = true) {
        let q = 'SELECT * FROM restaurant_tables';
        if (activeOnly)
            q += ' WHERE active=1';
        q += ' ORDER BY name';
        return this.db.rows(q);
    }
    saveTable(d) {
        const name = String(d?.name || '').trim();
        if (!name)
            throw new Error('El nombre de la mesa es obligatorio.');
        const seats = Math.max(1, Number(d?.seats || 4));
        if (d?.id) {
            this.db.execute('UPDATE restaurant_tables SET name=?,seats=?,active=? WHERE id=?', [name, seats, d?.active === false ? 0 : 1, d.id]);
            return Number(d.id);
        }
        const id = this.db.execute('INSERT INTO restaurant_tables(name,seats,active,created_at) VALUES(?,?,1,?)', [name, seats, (0, crypto_1.nowIso)()]);
        return id;
    }
    // --- comandas ---
    newComanda(d) {
        let waiterId = d?.waiter_id ?? null;
        if (d?.waiter && d?.pin !== undefined) {
            const w = this.db.one('SELECT id FROM waiters WHERE name=? AND active=1', [String(d.waiter)]);
            if (w) {
                if (!this.verifyWaiterPin(w.id, String(d.pin || '')))
                    throw new Error('PIN de mesero incorrecto.');
                waiterId = w.id;
            }
        }
        let customerId = d?.customer_id ?? null;
        let customerName = '';
        let customerPhone = '';
        let customerPoints = 0;
        if (d?.customer) {
            const c = d.customer;
            const name = String(c?.name || '').trim();
            if (name) {
                const existing = this.db.one('SELECT id FROM customers WHERE name=?', [name]);
                if (existing)
                    customerId = existing.id;
                else
                    customerId = this.db.execute('INSERT INTO customers(name,phone,created_at,active) VALUES(?,?,?,1)', [name, String(c?.phone || ''), (0, crypto_1.nowIso)()]);
                const row = this.db.one('SELECT name,phone,points FROM customers WHERE id=?', [customerId]);
                customerName = row?.name || name;
                customerPhone = row?.phone || String(c?.phone || '');
                customerPoints = Number(row?.points || 0);
            }
        }
        else if (customerId) {
            const row = this.db.one('SELECT name,phone,points FROM customers WHERE id=?', [customerId]);
            customerName = row?.name || '';
            customerPhone = row?.phone || '';
            customerPoints = Number(row?.points || 0);
        }
        const tableName = String(d?.table || d?.table_name || '').trim();
        const note = String(d?.note || '').trim();
        const items = Array.isArray(d?.items) ? d.items : [];
        const itemsText = items.map((x) => `${x.qty || 1} ${x.name || ''}`).join(', ');
        const id = this.db.execute('INSERT INTO comandas(folio,table_name,note,status,waiter_id,created_by_id,created_by_role,customer_id,customer_name,customer_phone,customer_points,items_text,device,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [null, tableName, note, 'pendiente', waiterId, d?.user_id ?? null, d?.role ?? null, customerId, customerName, customerPhone, customerPoints, itemsText, String(d?.device || ''), (0, crypto_1.nowIso)(), (0, crypto_1.nowIso)()]);
        const folio = 'CM-' + String(id).padStart(5, '0');
        this.db.execute('UPDATE comandas SET folio=? WHERE id=?', [folio, id]);
        for (const it of items) {
            const pid = it?.product_id ?? null;
            const name = String(it?.name || '').trim();
            if (!name)
                continue;
            const qty = Number(it?.qty || 1);
            const up = Number(it?.unit_price || 0);
            this.db.execute('INSERT INTO comanda_items(comanda_id,product_id,name,qty,note,unit_price,line_total) VALUES(?,?,?,?,?,?,?)', [id, pid, name, qty, String(it?.note || ''), up, up * qty]);
        }
        const customer = customerId ? { id: customerId, name: customerName, points: customerPoints } : undefined;
        return { id, folio, message: 'Comanda creada.', customer };
    }
    listComandas(opts = {}) {
        const status = opts?.status;
        const sinceId = Number(opts?.since_id || 0);
        const excludeDelivered = !!opts?.exclude_delivered;
        let q = 'SELECT * FROM comandas';
        const args = [];
        const where = [];
        if (status) {
            where.push('status=?');
            args.push(status);
        }
        if (sinceId > 0) {
            where.push('id>?');
            args.push(sinceId);
        }
        if (excludeDelivered) {
            where.push("status NOT IN ('entregada','cancelada')");
        }
        if (where.length)
            q += ' WHERE ' + where.join(' AND ');
        q += ' ORDER BY id DESC LIMIT ' + (sinceId > 0 ? 80 : 5000);
        const rows = this.db.rows(q, args);
        return rows.map((r) => ({
            ...r,
            items: this.db.rows('SELECT * FROM comanda_items WHERE comanda_id=?', [r.id]),
        }));
    }
    getComanda(id) {
        const r = this.db.one('SELECT * FROM comandas WHERE id=?', [id]);
        if (!r)
            return null;
        r.items = this.db.rows('SELECT * FROM comanda_items WHERE comanda_id=?', [id]);
        return r;
    }
    setComandaStatus(id, status, actor) {
        const valid = ['pendiente', 'en_preparacion', 'lista', 'entregada', 'cancelada'];
        if (!valid.includes(status))
            throw new Error('Estado inválido.');
        const r = this.db.one('SELECT folio FROM comandas WHERE id=?', [id]);
        if (!r)
            throw new Error('Comanda no encontrada.');
        this.db.execute('UPDATE comandas SET status=?,updated_at=?,kitchen_id=?,kitchen_user=? WHERE id=?', [status, (0, crypto_1.nowIso)(), actor?.id ?? null, actor?.name ?? null, id]);
        return { id, folio: r.folio, status, message: 'Estado actualizado.' };
    }
    chargeComanda(id, payment, received, user) {
        const c = this.getComanda(id);
        if (!c)
            throw new Error('Comanda no encontrada.');
        const cart = (c.items || []).map((it) => ({ id: it.product_id, name: it.name, price: Number(it.unit_price || 0), quantity: Number(it.qty || 1) }));
        if (!cart.length)
            throw new Error('La comanda no tiene productos.');
        // validar stock
        for (const x of cart) {
            if (x.id) {
                const p = this.db.one('SELECT stock,price FROM products WHERE id=? AND active=1', [x.id]);
                if (!p)
                    throw new Error('Producto no disponible: ' + x.name);
                if (Number(p.stock) < Number(x.quantity))
                    throw new Error('Existencia insuficiente: ' + x.name);
                if (!x.price)
                    x.price = Number(p.price);
            }
        }
        const res = this.checkout(cart, { payment, received, customer: c.customer_id || null, discount: 0, taxRate: 0, taxIncluded: true, user, notes: 'Comanda ' + c.folio });
        this.db.execute('UPDATE comandas SET status=?,sale_id=?,updated_at=? WHERE id=?', ['entregada', res.sale?.id ?? null, (0, crypto_1.nowIso)(), id]);
        return res;
    }
    exportSalesCsv(filePath) {
        const rows = this.db.rows('SELECT ticket,created_at,subtotal,discount,tax,total,payment_method,status,cancel_reason FROM sales ORDER BY id DESC');
        const header = rows.length ? Object.keys(rows[0]) : ['ticket'];
        const esc = (v) => {
            const s = v === null || v === undefined ? '' : String(v);
            return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
        };
        const lines = [header.join(','), ...rows.map(r => header.map(h => esc(r[h])).join(','))];
        fs_1.default.writeFileSync(filePath, '\ufeff' + lines.join('\r\n'), 'utf-8');
        return filePath;
    }
    // --- datos de prueba (panel interno, Ctrl+P) ---
    demoCounts() {
        const n = (q) => Number(this.db.scalar(q) || 0);
        return {
            products: n("SELECT COUNT(*) FROM products WHERE sku LIKE 'TEST-%'"),
            sales: n("SELECT COUNT(*) FROM sales WHERE notes LIKE '%[DEMO]%'"),
            customers: n("SELECT COUNT(*) FROM customers WHERE phone LIKE '%DEMO%' OR name LIKE '% DEMO'"),
            suppliers: n("SELECT COUNT(*) FROM suppliers WHERE phone LIKE '%DEMO%' OR name LIKE '% DEMO'"),
            purchases: n("SELECT COUNT(*) FROM purchases WHERE reference LIKE 'TEST-%'"),
        };
    }
    // Carga datos de prueba sin borrar nada. Es seguro tocarlo varias veces:
    // los productos DEMO no se duplican y la caja abierta no se repite.
    seedDemoData(user) {
        const before = this.demoCounts();
        const created = { products: 0, customers: 0, suppliers: 0, purchases: 0, sales: 0, cash_opened: false };
        this.db.transaction(() => {
            const now = (0, crypto_1.nowIso)();
            const pidBySku = new Map();
            for (const [sku, barcode, name, cat, cost, price, stock, minStock, unit] of DEMO_PRODUCTS) {
                let pid = this.db.scalar('SELECT id FROM products WHERE sku=?', [sku]);
                if (!pid) {
                    pid = this.db.execute('INSERT INTO products(sku,barcode,name,category,cost,price,stock,min_stock,unit,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,?)', [sku, barcode, name, cat, cost, price, stock, minStock, unit, now]);
                    this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id) VALUES(?,?,?,?,?,?,?)', [now, pid, 'Inicial', stock, 'DEMO', 'Existencia inicial de prueba', user?.id ?? null]);
                    created.products += 1;
                }
                pidBySku.set(sku, Number(pid));
            }
            const suppliers = [
                ['Distribuidora del Centro DEMO', '9991002001', 'contacto@distdemo.mx', 'Av. Las Américas 120', 'Proveedor de abarrotes (demo)'],
                ['Bebidas del Sureste DEMO', '9991002002', 'ventas@bebidassur.mx', 'Periférico 45', 'Refrescos y agua (demo)'],
            ];
            const supByName = new Map();
            for (const [name, phone, email, address, notes] of suppliers) {
                let id = this.db.scalar('SELECT id FROM suppliers WHERE name=?', [name]);
                if (!id) {
                    id = this.db.execute('INSERT INTO suppliers(name,phone,email,address,notes,created_at,active) VALUES(?,?,?,?,?,?,1)', [name, phone + ' DEMO', email, address, notes, now]);
                    created.suppliers += 1;
                }
                supByName.set(name, Number(id));
            }
            const customers = [
                ['Cliente Mostrador DEMO', '9991003001'],
                ['María González DEMO', '9991003002'],
                ['Juan Pérez DEMO', '9991003003'],
            ];
            const custByName = new Map();
            for (const [name, phone] of customers) {
                let id = this.db.scalar('SELECT id FROM customers WHERE name=?', [name]);
                if (!id) {
                    id = this.db.execute('INSERT INTO customers(name,phone,email,address,notes,credit_limit,balance,created_at,active) VALUES(?,?,?,?,?,0,0,?,1)', [name, phone + ' DEMO', '', '', 'Cliente de prueba', now]);
                    created.customers += 1;
                }
                custByName.set(name, Number(id));
            }
            // Compras demo (solo si no existen).
            const purchases = [
                ['TEST-2026-001', 0, 'TEST-007', 10, 13],
                ['TEST-2026-002', 1, 'TEST-001', 12, 16],
                ['TEST-2026-003', 0, 'TEST-008', 8, 22],
            ];
            for (const [ref, supIdx, sku, qty, cost] of purchases) {
                if (this.db.scalar('SELECT id FROM purchases WHERE reference=?', [ref]))
                    continue;
                const pid = pidBySku.get(sku);
                const total = qty * cost;
                const oid = this.db.execute("INSERT INTO purchases(supplier_id,created_at,reference,total,status,notes,user_id) VALUES(?,?,?,?, 'Recibida','Compra de prueba',?)", [supByName.get(String(suppliers[supIdx][0])) ?? null, demoDate(1, 10, 0), ref, total, user?.id ?? null]);
                this.db.execute('INSERT INTO purchase_items(purchase_id,product_id,quantity,unit_cost,line_total) VALUES(?,?,?,?,?)', [oid, pid, qty, cost, total]);
                this.db.execute('UPDATE products SET stock=stock+?, cost=? WHERE id=?', [qty, cost, pid]);
                this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id) VALUES(?,?,?,?,?,?,?)', [demoDate(1, 10, 0), pid, 'Compra', qty, ref, 'Recepción de compra de prueba', user?.id ?? null]);
                created.purchases += 1;
            }
            // Caja demo: se abre solo si no hay una abierta.
            let cashId = this.db.scalar("SELECT id FROM cash_sessions WHERE status='Abierta' ORDER BY id DESC LIMIT 1");
            if (!cashId) {
                cashId = this.db.execute("INSERT INTO cash_sessions(opened_at,opening_amount,status,opened_by,notes) VALUES(?,500,'Abierta',?,'Caja de prueba')", [demoDate(0, 8, 0), user?.id ?? null]);
                created.cash_opened = true;
                this.db.execute('INSERT INTO cash_movements(session_id,created_at,movement_type,amount,description,user_id) VALUES(?,?,?,?,?,?)', [cashId, demoDate(0, 8, 0), 'Entrada', 200, 'Fondo inicial de prueba', user?.id ?? null]);
            }
            // Ventas demo con fechas pasadas: hoy (2), ayer (2) y hace 3 dias (1).
            const salesSpec = [
                { days: 0, hour: 9, items: [['TEST-001', 2], ['TEST-003', 1]], payment: 'Efectivo', customer: 1 },
                { days: 0, hour: 12, items: [['TEST-007', 3], ['TEST-009', 1], ['TEST-012', 1]], payment: 'Tarjeta', customer: 2 },
                { days: 1, hour: 10, items: [['TEST-006', 2], ['TEST-010', 1]], payment: 'Efectivo', customer: 3 },
                { days: 1, hour: 17, items: [['TEST-011', 1], ['TEST-005', 2], ['TEST-008', 1]], payment: 'Transferencia', customer: null },
                { days: 3, hour: 11, items: [['TEST-002', 1], ['TEST-004', 1]], payment: 'Efectivo', customer: null },
            ];
            let made = 0;
            for (const spec of salesSpec) {
                made += 1;
                const ticket = 'SP-DEMO-' + String(made).padStart(3, '0');
                if (this.db.scalar('SELECT id FROM sales WHERE ticket=?', [ticket]))
                    continue;
                const when = demoDate(spec.days, spec.hour, 15);
                let subtotal = 0;
                const lines = [];
                for (const [sku, qty] of spec.items) {
                    const prod = this.db.one('SELECT * FROM products WHERE sku=?', [sku]);
                    if (!prod)
                        throw new Error('Falta el producto de prueba ' + sku);
                    const lineTotal = Number(prod.price) * Number(qty);
                    subtotal += lineTotal;
                    lines.push({ prod, qty: Number(qty), lineTotal });
                }
                const total = Math.round(subtotal * 100) / 100;
                const isCash = spec.payment === 'Efectivo';
                const received = isCash ? Math.ceil(total / 10) * 10 + 5 : total;
                const change = isCash ? Math.round((received - total) * 100) / 100 : 0;
                const custId = spec.customer ? custByName.get(String(customers[spec.customer - 1][0])) ?? null : null;
                const sid = this.db.execute('INSERT INTO sales(ticket,created_at,customer_id,user_id,subtotal,discount,tax,total,payment_method,received,change_due,status,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', [ticket, when, custId, user?.id ?? null, Math.round(subtotal * 100) / 100, 0, 0, total, spec.payment, received, change, 'Completada', '[DEMO] Venta de prueba']);
                for (const ln of lines) {
                    this.db.execute('INSERT INTO sale_items(sale_id,product_id,sku,name,quantity,unit_price,cost,line_total) VALUES(?,?,?,?,?,?,?,?)', [sid, ln.prod.id, ln.prod.sku, ln.prod.name, ln.qty, Number(ln.prod.price), Number(ln.prod.cost), ln.lineTotal]);
                    this.db.execute('UPDATE products SET stock=stock-? WHERE id=?', [ln.qty, ln.prod.id]);
                    this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id) VALUES(?,?,?,?,?,?,?)', [when, ln.prod.id, 'Venta', -ln.qty, ticket, 'Salida por venta de prueba', user?.id ?? null]);
                }
                if (isCash) {
                    this.db.execute('INSERT INTO cash_movements(session_id,created_at,movement_type,amount,description,user_id) VALUES(?,?,?,?,?,?)', [cashId, when, 'Venta', total, ticket, user?.id ?? null]);
                }
                created.sales += 1;
            }
            // Un movimiento manual para ver Inventario con variedad.
            const adjPid = pidBySku.get('TEST-004');
            if (adjPid && !this.db.scalar("SELECT id FROM stock_movements WHERE reference='TEST-AJUSTE'")) {
                this.db.execute('UPDATE products SET stock=stock+2 WHERE id=?', [adjPid]);
                this.db.execute('INSERT INTO stock_movements(created_at,product_id,movement_type,quantity,reference,notes,user_id) VALUES(?,?,?,?,?,?,?)', [demoDate(0, 13, 0), adjPid, 'Ajuste', 2, 'TEST-AJUSTE', 'Ajuste de conteo de prueba', user?.id ?? null]);
            }
        });
        const after = this.demoCounts();
        this.audit('Datos de prueba cargados', 'Productos demo: ' + after.products + ', ventas demo: ' + after.sales, user);
        return { before, after, created };
    }
    // Borra SOLO lo de prueba y deja tus datos reales intactos.
    clearDemoData(user) {
        const backupPath = this.backup('antes_de_borrar_demo');
        const removed = this.demoCounts();
        this.db.transaction(() => {
            const demoSaleIds = this.db.rows("SELECT id FROM sales WHERE notes LIKE '%[DEMO]%'").map((r) => r.id);
            const demoProductIds = this.db.rows("SELECT id FROM products WHERE sku LIKE 'TEST-%'").map((r) => r.id);
            for (const sid of demoSaleIds)
                this.db.execute('DELETE FROM sale_items WHERE sale_id=?', [sid]);
            this.db.execute("DELETE FROM cash_movements WHERE description LIKE 'SP-DEMO-%' OR description='Fondo inicial de prueba'");
            this.db.execute("DELETE FROM sales WHERE notes LIKE '%[DEMO]%'");
            this.db.execute("DELETE FROM purchase_items WHERE purchase_id IN (SELECT id FROM purchases WHERE reference LIKE 'TEST-%')");
            this.db.execute("DELETE FROM purchases WHERE reference LIKE 'TEST-%'");
            this.db.execute("DELETE FROM stock_movements WHERE reference LIKE 'TEST%' OR reference LIKE 'SP-DEMO-%'");
            for (const pid of demoProductIds)
                this.db.execute('DELETE FROM stock_movements WHERE product_id=?', [pid]);
            this.db.execute("DELETE FROM products WHERE sku LIKE 'TEST-%'");
            this.db.execute("DELETE FROM customers WHERE phone LIKE '%DEMO%' OR name LIKE '% DEMO'");
            this.db.execute("DELETE FROM suppliers WHERE phone LIKE '%DEMO%' OR name LIKE '% DEMO'");
            const open = this.db.one("SELECT * FROM cash_sessions WHERE status='Abierta' ORDER BY id DESC LIMIT 1");
            if (open && open.notes === 'Caja de prueba') {
                const moves = Number(this.db.scalar('SELECT COUNT(*) FROM cash_movements WHERE session_id=?', [open.id]) || 0);
                if (moves === 0)
                    this.db.execute("UPDATE cash_sessions SET status='Cerrada', closed_at=? WHERE id=?", [(0, crypto_1.nowIso)(), open.id]);
            }
        });
        this.audit('Datos de prueba eliminados', 'Respaldo previo: ' + backupPath, user);
        return { backupPath, removed };
    }
    resetBusinessData(user) {
        const backupPath = this.backup('antes_de_reset');
        this.db.transaction(() => {
            for (const table of ['sale_items', 'sales', 'purchase_items', 'purchases', 'stock_movements', 'cash_movements', 'cash_sessions', 'products', 'customers', 'suppliers', 'audit_log']) {
                this.db.execute(`DELETE FROM ${table}`);
            }
            try {
                this.db.execute("DELETE FROM sqlite_sequence WHERE name IN ('sale_items','sales','purchase_items','purchases','stock_movements','cash_movements','cash_sessions','products','customers','suppliers','audit_log')");
            }
            catch { /* noop */ }
            this.db.execute('DELETE FROM settings');
            this.db.execute("INSERT INTO settings(key,value) VALUES('business_name','Snack Pro')");
            this.db.execute('DELETE FROM users WHERE is_system=0');
            this.db.execute("UPDATE users SET password_hash=?, role='developer', display_name='Administrador', active=1, is_system=1, must_change_password=0, updated_at=? WHERE lower(username)=lower('nato')", [(0, crypto_1.hashPassword)('1208'), (0, crypto_1.nowIso)()]);
        });
        this.audit('Reset de datos', `Backup previo: ${backupPath}`, user);
        return backupPath;
    }
}
exports.StoreService = StoreService;
