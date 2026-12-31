"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const os_1 = __importDefault(require("os"));
const db_1 = require("./db");
const auth_1 = require("./auth");
const store_1 = require("./store");
const settings_1 = require("./settings");
const hwid_1 = require("./hwid");
const crypto_1 = require("./crypto");
const paths_1 = require("./paths");
const ticket_1 = require("./ticket");
const tcp_1 = require("./tcp");
let win = null;
let db;
let auth;
let store;
let tcpServer = null;
const masterLimiter = new crypto_1.RateLimiter();
const loginLimiter = new crypto_1.RateLimiter();
let hwidReset = false;
function checkHwid() {
    const current = (0, hwid_1.computeHwid)();
    const settings = (0, settings_1.loadSettings)();
    const sec = settings.security || {};
    const stored = sec.hwid;
    if (!stored) {
        sec.hwid = current;
        sec.last_hwid_check = (0, crypto_1.nowIso)();
        settings.security = sec;
        (0, settings_1.saveSettings)(settings);
        auth.audit(null, 'system', 'hwid_registered', 'HWID inicial registrado');
        return;
    }
    if (stored !== current) {
        auth.invalidateClientCredentials('system');
        sec.hwid = current;
        sec.last_hwid_check = (0, crypto_1.nowIso)();
        sec.hwid_reset_at = (0, crypto_1.nowIso)();
        settings.security = sec;
        settings.login = { remember: false, saved_username: '', saved_password: '' };
        (0, settings_1.saveSettings)(settings);
        auth.audit(null, 'system', 'hwid_mismatch', 'HWID diferente detectado: credenciales de cliente restablecidas');
        hwidReset = true;
    }
    else {
        sec.last_hwid_check = (0, crypto_1.nowIso)();
        settings.security = sec;
        (0, settings_1.saveSettings)(settings);
    }
}
function createWindow() {
    win = new electron_1.BrowserWindow({
        icon: path_1.default.join(__dirname, '..', 'assets', 'icon.ico'),
        width: 1440,
        height: 900,
        minWidth: 1100,
        minHeight: 720,
        title: 'Snack Pro',
        backgroundColor: '#ECF1F8',
        autoHideMenuBar: true,
        webPreferences: {
            preload: path_1.default.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
        },
    });
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl) {
        win.loadURL(devUrl);
    }
    else {
        win.loadFile(path_1.default.join(__dirname, '..', 'dist', 'index.html'));
    }
    win.webContents.on('did-finish-load', () => {
        if (hwidReset) {
            electron_1.dialog.showMessageBox(win, {
                type: 'warning',
                title: 'Verificación de equipo',
                message: 'Se detectó que Snack Pro se está ejecutando en un equipo diferente al autorizado.\n\nPor seguridad, las credenciales locales del cliente fueron restablecidas.\nLos datos comerciales NO fueron borrados.\n\nInicia sesión con la cuenta de administrador para configurar nuevamente el acceso.',
            });
        }
    });
}
function printHtmlSilently(html, deviceName) {
    return new Promise((resolve) => {
        const target = String(deviceName || '').trim();
        const used = target || 'impresora predeterminada';
        const w = new electron_1.BrowserWindow({
            show: false,
            width: 420,
            height: 900,
            webPreferences: { sandbox: false, contextIsolation: true, nodeIntegration: false },
        });
        let done = false;
        let timer;
        const finish = (ok, msg) => {
            if (done)
                return;
            done = true;
            if (timer)
                clearTimeout(timer);
            setTimeout(() => { try {
                if (!w.isDestroyed())
                    w.destroy();
            }
            catch { /* noop */ } }, 1500);
            resolve({ ok, msg });
        };
        timer = setTimeout(() => finish(false, 'La impresora no respondió a tiempo.'), 30000);
        // Se escribe el HTML a un archivo temporal para evitar límites del data URL y problemas de codificación.
        const tmpHtml = path_1.default.join(os_1.default.tmpdir(), `snackpro-ticket-${Date.now()}.html`);
        try {
            fs_1.default.writeFileSync(tmpHtml, html, 'utf-8');
        }
        catch (e) {
            finish(false, `No se pudo preparar el ticket: ${e?.message || e}`);
            return;
        }
        const cleanup = () => { try {
            fs_1.default.unlinkSync(tmpHtml);
        }
        catch { /* noop */ } };
        w.webContents.once('did-finish-load', () => {
            // Dar tiempo a que se rendericen las imágenes (logotipo) antes de imprimir.
            setTimeout(async () => {
                try {
                    // Esperar a que todas las imágenes (logotipo) terminen de cargar.
                    await w.webContents.executeJavaScript(`(async () => { const imgs = Array.from(document.images || []); await Promise.all(imgs.map(i => i.complete ? Promise.resolve() : new Promise(r => { i.onload = i.onerror = r; }))); await new Promise(r => setTimeout(r, 400)); })()`).catch(() => { });
                    const m = html.match(/@page\s*\{\s*size:\s*(\d+)mm\s+(\d+)mm/);
                    const pageW = m ? Number(m[1]) : 58;
                    const pageH = m ? Number(m[2]) : 120;
                    // Verificar que el contenido se cargó.
                    const len = await w.webContents.executeJavaScript('document.body ? document.body.innerHTML.length : 0').catch(() => 0);
                    if (!len || Number(len) < 10) {
                        finish(false, 'El ticket no se pudo renderizar.');
                        cleanup();
                        return;
                    }
                    w.webContents.print({ silent: true, printBackground: true, color: true, deviceName: target || undefined, pageSize: { width: pageW * 1000, height: pageH * 1000 }, margins: { marginType: 'none' } }, (success, failureReason) => { cleanup(); finish(success, success ? `Ticket enviado a "${used}".` : `No se pudo imprimir en "${used}": ${failureReason || 'sin detalle'}`); });
                }
                catch (e) {
                    cleanup();
                    finish(false, `No se pudo imprimir en "${used}": ${e?.message || e}`);
                }
            }, 1000);
        });
        w.webContents.on('did-fail-load', (_e, code, desc) => { cleanup(); finish(false, `No se pudo cargar el ticket: ${desc || code}`); });
        w.loadFile(tmpHtml).catch((e) => { cleanup(); finish(false, String(e?.message || e)); });
    });
}
async function listPrinters() {
    const { execFile } = require('child_process');
    const { promisify } = require('util');
    const execFileAsync = promisify(execFile);
    try {
        const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-Command', "Get-Printer | Select-Object -ExpandProperty Name"], { encoding: 'utf-8', timeout: 15000, windowsHide: true });
        const names = String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        return [...new Set(names)];
    }
    catch {
        return [];
    }
}
function userOrThrow() {
    if (!auth.currentUser)
        throw new Error('Sesión no iniciada.');
    return auth.currentUser;
}
function wrap(fn) {
    try {
        return fn();
    }
    catch (e) {
        throw new Error(e?.message || String(e));
    }
}
function registerIpc() {
    electron_1.ipcMain.handle('app:dbPath', () => db.path);
    electron_1.ipcMain.handle('app:dataDir', () => (0, paths_1.dataDir)());
    electron_1.ipcMain.handle('app:version', () => electron_1.app.getVersion());
    electron_1.ipcMain.handle('app:openFolder', (_e, p) => { electron_1.shell.openPath(p || (0, paths_1.dataDir)()); return true; });
    electron_1.ipcMain.handle('app:hwidReset', () => hwidReset);
    electron_1.ipcMain.handle('app:localIp', () => {
        const os = require('os');
        const nets = os.networkInterfaces();
        for (const name of Object.keys(nets)) {
            for (const net of nets[name] || []) {
                if (net.family === 'IPv4' && !net.internal)
                    return net.address;
            }
        }
        return '127.0.0.1';
    });
    electron_1.ipcMain.handle('dialog:image', async () => {
        const r = await electron_1.dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }] });
        return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
    });
    electron_1.ipcMain.handle('dialog:folder', async () => {
        const r = await electron_1.dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
        return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
    });
    electron_1.ipcMain.handle('dialog:backup', async () => {
        const r = await electron_1.dialog.showOpenDialog(win, { defaultPath: (0, paths_1.backupsDir)(), filters: [{ name: 'Base de datos', extensions: ['db'] }] });
        return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
    });
    electron_1.ipcMain.handle('dialog:saveCsv', async () => {
        const r = await electron_1.dialog.showSaveDialog(win, { defaultPath: 'Snack Pro_ventas.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] });
        return r.canceled || !r.filePath ? null : r.filePath;
    });
    electron_1.ipcMain.handle('settings:get', () => wrap(() => (0, settings_1.loadSettings)()));
    electron_1.ipcMain.handle('settings:saveSection', (_e, section, data) => wrap(() => {
        const s = (0, settings_1.loadSettings)();
        if (section === 'business')
            s.business = data;
        else if (section === 'ticket')
            s.business = { ...s.business, ...data };
        else if (section === 'printer')
            s.printer = data;
        else if (section === 'tax')
            s.tax = data;
        else if (section === 'notifications')
            s.notifications = { ...(s.notifications || {}), ...(data || {}) };
        else
            throw new Error('Sección inválida.');
        (0, settings_1.saveSettings)(s);
        store.audit('Configuración guardada', section, userOrThrow());
        return s;
    }));
    electron_1.ipcMain.handle('auth:login', (_e, username, password, remember) => {
        loginLimiter.check();
        let u;
        try {
            u = auth.authenticate(username, password);
        }
        catch (e) {
            const d = loginLimiter.fail();
            throw new Error(`${e?.message || e}\n\nEspera ${d} segundo(s) antes de intentar de nuevo.`);
        }
        loginLimiter.reset();
        const s = (0, settings_1.loadSettings)();
        // Mismo formato que Python (login.py): base64url( XOR(utf8, "Snack Pro-local-login") ).
        const key = Buffer.from('Snack Pro-local-login');
        const xored = Buffer.from([...Buffer.from(password, 'utf-8')].map((b, i) => b ^ key[i % key.length]));
        const encoded = xored.toString('base64').replaceAll('+', '-').replaceAll('/', '_');
        s.login = remember
            ? { remember: true, saved_username: username, saved_password: encoded }
            : { remember: false, saved_username: '', saved_password: '' };
        (0, settings_1.saveSettings)(s);
        return u;
    });
    electron_1.ipcMain.handle('auth:logout', () => wrap(() => { auth.logout(); return true; }));
    electron_1.ipcMain.handle('auth:recoverPassword', (_e, programmerKey, username, newPassword) => wrap(() => {
        if (String(programmerKey || '') !== '1208')
            throw new Error('Clave de programador incorrecta.');
        if (!newPassword || String(newPassword).length < 4)
            throw new Error('La contraseña debe tener al menos 4 caracteres.');
        const u = String(username || '').trim();
        if (!u)
            throw new Error('Indica el usuario.');
        const row = db.one('SELECT id FROM users WHERE lower(username)=lower(?)', [u]);
        if (!row)
            throw new Error('Usuario no encontrado.');
        auth.setPassword(row.id, String(newPassword), null);
        return true;
    }));
    electron_1.ipcMain.handle('auth:me', () => auth.currentUser);
    electron_1.ipcMain.handle('auth:savedLogin', () => {
        const s = (0, settings_1.loadSettings)();
        const login = s.login || {};
        let pw = '';
        if (login.saved_password) {
            try {
                const key = Buffer.from('Snack Pro-local-login');
                const b64 = String(login.saved_password).replaceAll('-', '+').replaceAll('_', '/');
                const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
                const raw = Buffer.from(padded, 'base64');
                pw = Buffer.from([...raw].map((b, i) => b ^ key[i % key.length])).toString('utf-8');
            }
            catch {
                pw = '';
            }
        }
        return { remember: !!login.remember, username: login.saved_username || '', password: pw };
    });
    electron_1.ipcMain.handle('store:listProducts', (_e, term) => wrap(() => store.listProducts(term || '')));
    electron_1.ipcMain.handle('store:listProductsAll', () => wrap(() => store.listProducts('', true)));
    electron_1.ipcMain.handle('store:getProduct', (_e, id) => wrap(() => store.getProduct(id)));
    electron_1.ipcMain.handle('store:saveProduct', (_e, data, id) => wrap(() => { store.saveProduct(data, id, userOrThrow()); return true; }));
    electron_1.ipcMain.handle('store:deleteProduct', (_e, id) => wrap(() => { store.deleteProduct(id, userOrThrow()); return true; }));
    electron_1.ipcMain.handle('store:listContacts', (_e, table) => wrap(() => store.listContacts(table)));
    electron_1.ipcMain.handle('store:saveContact', (_e, table, data, id) => wrap(() => { store.saveContact(table, data, id, userOrThrow()); return true; }));
    electron_1.ipcMain.handle('store:deleteContact', (_e, table, id) => wrap(() => { store.deleteContact(table, id, userOrThrow()); return true; }));
    electron_1.ipcMain.handle('store:checkout', (_e, cart, opts) => wrap(() => store.checkout(cart, { ...opts, user: userOrThrow() })));
    electron_1.ipcMain.handle('store:listSales', (_e, limit) => wrap(() => store.listSales(limit || 200)));
    electron_1.ipcMain.handle('store:saleDetail', (_e, id) => wrap(() => store.saleDetail(id)));
    electron_1.ipcMain.handle('store:cancelSale', (_e, id, reason) => wrap(() => { store.cancelSale(id, reason, userOrThrow()); return true; }));
    electron_1.ipcMain.handle('store:stockMove', (_e, pid, qty, kind, notes) => wrap(() => { store.stockMove(pid, qty, kind, notes, userOrThrow()); return true; }));
    electron_1.ipcMain.handle('store:addStock', (_e, pid, qty, expiry, notes) => wrap(() => store.addStock(pid, qty, expiry, notes, userOrThrow())));
    electron_1.ipcMain.handle('store:expiryAlerts', (_e, days) => wrap(() => store.expiryAlerts(days || 30)));
    electron_1.ipcMain.handle('store:listMovements', (_e, limit) => wrap(() => store.listMovements(limit || 500)));
    electron_1.ipcMain.handle('store:purchase', (_e, supplier, ref, pid, qty, cost, expiry) => wrap(() => { store.purchase(supplier, ref, pid, qty, cost, userOrThrow(), expiry); return true; }));
    electron_1.ipcMain.handle('store:listPurchases', (_e, limit) => wrap(() => store.listPurchases(limit || 300)));
    electron_1.ipcMain.handle('store:purchaseSuggestions', (_e, limit) => wrap(() => store.purchaseSuggestions(limit || 200)));
    electron_1.ipcMain.handle('store:openCash', (_e, amount) => wrap(() => store.openCash(amount, userOrThrow())));
    electron_1.ipcMain.handle('store:cashMove', (_e, kind, amount, desc) => wrap(() => { store.cashMove(kind, amount, desc, userOrThrow()); return true; }));
    electron_1.ipcMain.handle('store:cashSummary', () => wrap(() => store.cashSummary()));
    electron_1.ipcMain.handle('store:closeCash', (_e, counted) => wrap(() => store.closeCash(counted, userOrThrow())));
    electron_1.ipcMain.handle('store:listCashMovements', (_e, sessionId) => wrap(() => store.listCashMovements(sessionId)));
    electron_1.ipcMain.handle('store:dashboard', () => wrap(() => store.dashboardMetrics()));
    electron_1.ipcMain.handle('store:salesByDay', (_e, limit) => wrap(() => store.salesByDay(limit || 30)));
    electron_1.ipcMain.handle('store:raw', (_e, q, args) => wrap(() => store.rawRows(q, args || [])));
    electron_1.ipcMain.handle('store:backup', (_e, suffix) => wrap(() => { const p = store.backup(suffix || 'manual'); store.audit('Respaldo manual', p, userOrThrow()); return p; }));
    electron_1.ipcMain.handle('store:backupFull', (_e, destDir, suffix) => wrap(() => {
        if (!destDir)
            throw new Error('Selecciona una carpeta de destino.');
        const p = store.backupFull(destDir, suffix || 'manual');
        store.audit('Respaldo completo', p, userOrThrow());
        return p;
    }));
    electron_1.ipcMain.handle('store:restoreFull', (_e, srcDir) => wrap(() => {
        if (!srcDir || !require('fs').existsSync(srcDir))
            throw new Error('No se encontró la carpeta de respaldo.');
        if (!require('fs').existsSync(require('path').join(srcDir, 'snackpro.db')))
            throw new Error('El respaldo no contiene la base de datos.');
        userOrThrow();
        const pre = store.backup('antes_de_restaurar');
        auth.logout();
        db.close();
        const fs = require('fs');
        const path = require('path');
        fs.copyFileSync(path.join(srcDir, 'snackpro.db'), (0, paths_1.dbPath)());
        const cfgSrc = path.join(srcDir, 'config.json');
        if (fs.existsSync(cfgSrc))
            fs.copyFileSync(cfgSrc, (0, paths_1.configPath)());
        const logoFiles = fs.readdirSync(srcDir).filter((f) => f.startsWith('business_logo.'));
        if (logoFiles.length) {
            const destLogo = path.join((0, paths_1.dataDir)(), logoFiles[0]);
            fs.copyFileSync(path.join(srcDir, logoFiles[0]), destLogo);
            try {
                const s = (0, settings_1.loadSettings)();
                s.business = s.business || {};
                s.business.logo_path = destLogo;
                s.ticket = s.ticket || {};
                s.ticket.logo_path = destLogo;
                (0, settings_1.saveSettings)(s);
            }
            catch { /* noop */ }
        }
        db = new db_1.DB((0, paths_1.dbPath)());
        auth = new auth_1.AuthService(db);
        store = new store_1.StoreService(db);
        if (tcpServer) {
            tcpServer.db = db;
            tcpServer.store = store;
            tcpServer.auth = auth;
        }
        return pre;
    }));
    electron_1.ipcMain.handle('store:restoreFullByMaster', (_e, programmerKey, srcDir) => {
        if (String(programmerKey || '') !== '1208')
            throw new Error('Clave de programador incorrecta.');
        if (!srcDir || !require('fs').existsSync(srcDir))
            throw new Error('No se encontró la carpeta de respaldo.');
        if (!require('fs').existsSync(require('path').join(srcDir, 'snackpro.db')))
            throw new Error('El respaldo no contiene la base de datos.');
        const pre = store.backup('antes_de_restaurar');
        auth.logout();
        db.close();
        const fs = require('fs');
        const path = require('path');
        fs.copyFileSync(path.join(srcDir, 'snackpro.db'), (0, paths_1.dbPath)());
        const cfgSrc = path.join(srcDir, 'config.json');
        if (fs.existsSync(cfgSrc))
            fs.copyFileSync(cfgSrc, (0, paths_1.configPath)());
        const logoFiles = fs.readdirSync(srcDir).filter((f) => f.startsWith('business_logo.'));
        if (logoFiles.length) {
            const destLogo = path.join((0, paths_1.dataDir)(), logoFiles[0]);
            fs.copyFileSync(path.join(srcDir, logoFiles[0]), destLogo);
            try {
                const s = (0, settings_1.loadSettings)();
                s.business = s.business || {};
                s.business.logo_path = destLogo;
                s.ticket = s.ticket || {};
                s.ticket.logo_path = destLogo;
                (0, settings_1.saveSettings)(s);
            }
            catch { /* noop */ }
        }
        db = new db_1.DB((0, paths_1.dbPath)());
        auth = new auth_1.AuthService(db);
        store = new store_1.StoreService(db);
        if (tcpServer) {
            tcpServer.db = db;
            tcpServer.store = store;
            tcpServer.auth = auth;
        }
        return pre;
    });
    electron_1.ipcMain.handle('store:exportCsv', (_e, filePath) => wrap(() => store.exportSalesCsv(filePath)));
    electron_1.ipcMain.handle('store:restoreBackup', (_e, srcPath) => wrap(() => {
        if (!srcPath || !fs_1.default.existsSync(srcPath))
            throw new Error('No se encontró el archivo de respaldo.');
        userOrThrow();
        const pre = store.backup('antes_de_restaurar');
        auth.logout();
        // Se cierra la base antes de reemplazar el archivo para no dañarlo.
        db.close();
        fs_1.default.copyFileSync(srcPath, (0, paths_1.dbPath)());
        db = new db_1.DB((0, paths_1.dbPath)());
        auth = new auth_1.AuthService(db);
        store = new store_1.StoreService(db);
        if (tcpServer) {
            tcpServer.db = db;
            tcpServer.store = store;
            tcpServer.auth = auth;
        }
        return pre;
    }));
    electron_1.ipcMain.handle('store:demoCounts', () => wrap(() => store.demoCounts()));
    electron_1.ipcMain.handle('store:seedDemo', () => wrap(() => store.seedDemoData(userOrThrow())));
    electron_1.ipcMain.handle('store:clearDemo', () => wrap(() => store.clearDemoData(userOrThrow())));
    electron_1.ipcMain.handle('store:resetBusiness', () => wrap(() => store.resetBusinessData(userOrThrow())));
    electron_1.ipcMain.handle('users:list', () => wrap(() => auth.listUsers()));
    electron_1.ipcMain.handle('users:create', (_e, data) => wrap(() => { auth.createUser({ ...data, actor: userOrThrow() }); return true; }));
    electron_1.ipcMain.handle('users:update', (_e, id, data) => wrap(() => { auth.updateUser(id, { ...data, actor: userOrThrow() }); return true; }));
    electron_1.ipcMain.handle('users:setPassword', (_e, id, pw) => wrap(() => { auth.setPassword(id, pw, userOrThrow()); return true; }));
    electron_1.ipcMain.handle('users:delete', (_e, id) => wrap(() => { auth.deleteUser(id, userOrThrow()); return true; }));
    electron_1.ipcMain.handle('security:masterState', () => {
        const s = (0, settings_1.loadSettings)();
        return { initialized: !!s.security?.master_key_initialized, hash: s.security?.master_key_hash || '' };
    });
    electron_1.ipcMain.handle('security:initMaster', (_e, key) => wrap(() => {
        if (!/^\d{4}$/.test(String(key || '')))
            throw new Error('La clave maestra debe ser exactamente 4 digitos.');
        const s = (0, settings_1.loadSettings)();
        s.security = { ...s.security, master_key_hash: (0, crypto_1.hashMasterKey)(key), master_key_initialized: true };
        (0, settings_1.saveSettings)(s);
        store.audit('Clave maestra configurada', 'Inicialización', userOrThrow());
        return true;
    }));
    electron_1.ipcMain.handle('security:verifyMaster', (_e, key) => {
        if (!/^\d{4}$/.test(String(key || '')))
            throw new Error('La clave maestra debe ser exactamente 4 digitos.');
        masterLimiter.check();
        const s = (0, settings_1.loadSettings)();
        const ok = (0, crypto_1.verifyMasterKey)(key, s.security?.master_key_hash || '');
        if (!ok) {
            const d = masterLimiter.fail();
            store.audit('Panel secreto - clave incorrecta', 'Intento fallido', auth.currentUser);
            throw new Error(`Clave maestra incorrecta.\n\nEspera ${d} segundo(s) antes de intentarlo otra vez.`);
        }
        masterLimiter.reset();
        store.audit('Panel secreto abierto', 'Acceso autorizado', auth.currentUser);
        return true;
    });
    electron_1.ipcMain.handle('security:changeMaster', (_e, current, next, programmerKey) => wrap(() => {
        if (String(programmerKey || '') !== '1208')
            throw new Error('Clave de programador incorrecta.');
        const s = (0, settings_1.loadSettings)();
        if (!(0, crypto_1.verifyMasterKey)(current, s.security?.master_key_hash || ''))
            throw new Error('La clave actual es incorrecta.');
        if (!/^\d{4}$/.test(String(next || '')))
            throw new Error('La nueva clave debe ser exactamente 4 digitos.');
        s.security = { ...s.security, master_key_hash: (0, crypto_1.hashMasterKey)(next), master_key_initialized: true };
        (0, settings_1.saveSettings)(s);
        store.audit('Clave maestra cambiada', 'Cambio autorizado', userOrThrow());
        return true;
    }));
    electron_1.ipcMain.handle('security:verifyProgrammer', (_e, key) => {
        return String(key || '') === '1208';
    });
    // --- red / meseros ---
    electron_1.ipcMain.handle('network:get', () => wrap(() => (0, settings_1.loadSettings)().network || { port: 5510, token: '1208' }));
    electron_1.ipcMain.handle('network:save', (_e, data) => wrap(() => {
        const s = (0, settings_1.loadSettings)();
        s.network = { port: Number(data?.port || 5510), token: String(data?.token || '1208').trim() };
        (0, settings_1.saveSettings)(s);
        if (tcpServer) {
            tcpServer.reloadConfig();
        }
        store.audit('Red configurada', `Puerto ${s.network.port}`, userOrThrow());
        return s.network;
    }));
    electron_1.ipcMain.handle('network:start', async () => {
        if (!tcpServer)
            tcpServer = new tcp_1.TcpServer(db, store, auth);
        tcpServer.reloadConfig();
        return await tcpServer.start();
    });
    electron_1.ipcMain.handle('network:stop', () => { if (tcpServer)
        tcpServer.stop(); return true; });
    electron_1.ipcMain.handle('network:status', () => ({ running: !!tcpServer?.running, port: tcpServer?.port || (0, settings_1.loadSettings)().network?.port || 5510 }));
    electron_1.ipcMain.handle('waiters:list', () => wrap(() => store.listWaiters(false)));
    electron_1.ipcMain.handle('waiters:save', (_e, data) => wrap(() => store.saveWaiter(data)));
    electron_1.ipcMain.handle('waiters:delete', (_e, id) => wrap(() => { store.deleteWaiter(id); return true; }));
    electron_1.ipcMain.handle('tables:list', () => wrap(() => store.listTables(false)));
    electron_1.ipcMain.handle('tables:save', (_e, data) => wrap(() => store.saveTable(data)));
    electron_1.ipcMain.handle('comandas:list', (_e, opts) => wrap(() => store.listComandas(opts || {})));
    electron_1.ipcMain.handle('comandas:get', (_e, id) => wrap(() => store.getComanda(id)));
    electron_1.ipcMain.handle('comandas:setStatus', (_e, id, status) => wrap(() => store.setComandaStatus(id, status, userOrThrow())));
    electron_1.ipcMain.handle('comandas:charge', (_e, id, payment, received) => wrap(() => store.chargeComanda(id, payment, received, userOrThrow())));
    electron_1.ipcMain.handle('printer:list', async () => listPrinters());
    electron_1.ipcMain.handle('printer:openDrawer', async () => {
        try {
            const pr = (0, settings_1.loadSettings)().printer || {};
            const r = await (0, ticket_1.sendEscposWin32)(String(pr.name || ''), (0, ticket_1.openDrawerBytes)());
            return r.ok ? { ok: true, msg: 'Cajón abierto.' } : { ok: false, msg: r.msg };
        }
        catch (e) {
            throw new Error(e?.message || String(e));
        }
    });
    electron_1.ipcMain.handle('printer:print', async (_e, payload) => {
        const s = payload.settings || (0, settings_1.loadSettings)();
        const pr = s.printer || {};
        const mode = String(pr.mode || 'gdi').toLowerCase();
        const logoPathRaw = String(s?.business?.logo_path || s?.ticket?.logo_path || '').trim();
        const hasLogo = !!logoPathRaw && fs_1.default.existsSync(logoPathRaw);
        // Si hay logotipo, se usa ESC/POS con imagen raster (más fiable en impresoras térmicas).
        if (hasLogo) {
            const data = (0, ticket_1.buildEscposBytes)(payload.text, s, logoPathRaw);
            const r = await (0, ticket_1.sendEscposWin32)(pr.name || '', data);
            if (r.ok)
                return r;
        }
        if (mode === 'escpos') {
            const data = (0, ticket_1.buildEscposBytes)(payload.text, s, logoPathRaw);
            return await (0, ticket_1.sendEscposWin32)(pr.name || '', data);
        }
        // GDI: se imprime sin diálogo en la impresora elegida, con hoja del ancho del ticket.
        const printLogo = pr.print_logo !== false || !!logoPathRaw;
        let logoPath = printLogo ? logoPathRaw : '';
        // Convertir el logotipo a PNG para que GDI+ lo pueda dibujar (webp/otros formatos no son soportados por System.Drawing).
        if (logoPath && fs_1.default.existsSync(logoPath)) {
            try {
                const img = electron_1.nativeImage.createFromPath(logoPath);
                if (!img.isEmpty()) {
                    const pngPath = path_1.default.join(os_1.default.tmpdir(), `snackpro-logo-${Date.now()}.png`);
                    fs_1.default.writeFileSync(pngPath, img.toPNG());
                    logoPath = pngPath;
                }
            }
            catch { /* se intenta con la ruta original */ }
        }
        const res = await (0, ticket_1.printTicketGdiWin32)(String(pr.name || ''), payload.text, (0, ticket_1.paperWidthMm)(s), Number(pr.font_size || 14), Number(pr.margin_mm ?? 2), logoPath);
        if (logoPath && !fs_1.default.existsSync(logoPath)) {
            return { ok: res.ok, msg: `${res.msg} (Logo no incluido: archivo no encontrado)` };
        }
        return res;
    });
    electron_1.ipcMain.handle('ticket:build', (_e, payload) => wrap(() => (0, ticket_1.buildTicketText)(payload)));
}
// Modo portable: todos los datos (incluyendo los internos de Electron) se guardan en la carpeta del ejecutable.
if (process.env.PORTABLE_EXECUTABLE_DIR) {
    const portableData = (0, paths_1.dataDir)();
    electron_1.app.setPath('userData', portableData);
    electron_1.app.setPath('sessionData', portableData);
    electron_1.app.setPath('logs', portableData);
}
let tray = null;
function createSplash() {
    const w = new electron_1.BrowserWindow({
        width: 360,
        height: 360,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        resizable: false,
        show: true,
        webPreferences: { sandbox: false, contextIsolation: true, nodeIntegration: false },
    });
    const svg = fs_1.default.readFileSync(path_1.default.join(__dirname, '..', 'assets', 'logo-snack-pro.svg'), 'utf-8');
    const html = '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden;display:flex;align-items:center;justify-content:center;height:100vh;}svg{width:300px;height:auto;}</style></head><body>' + svg + '</body></html>';
    w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    return w;
}
async function ensureFirewall(port) {
    if (process.platform !== 'win32')
        return;
    const { execSync } = require('child_process');
    try {
        const out = execSync(`netsh advfirewall firewall show rule name="SnackPro TCP ${port}"`, { encoding: 'utf-8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
        if (out && String(out).includes('SnackPro TCP'))
            return;
    }
    catch { /* regla no existe */ }
    let allow = false;
    try {
        const r = await electron_1.dialog.showMessageBox(win, {
            type: 'question',
            buttons: ['Permitir', 'Ahora no'],
            defaultId: 0,
            title: 'Permiso de red',
            message: `Para que meseros y cocina se conecten por WiFi, Snack Pro necesita permitir conexiones entrantes en el puerto ${port}.\n\n¿Agregar la regla al Firewall de Windows? (requiere permisos de administrador)`,
        });
        allow = r.response === 0;
    }
    catch {
        allow = false;
    }
    if (!allow)
        return;
    try {
        const { exec } = require('child_process');
        const { promisify } = require('util');
        const execAsync = promisify(exec);
        if (isWindowsAdmin()) {
            await execAsync(`netsh advfirewall firewall add rule name="SnackPro TCP ${port}" dir=in action=allow protocol=tcp localport=${port} profile=any`, { windowsHide: true, timeout: 30000 });
        }
        else {
            const ps = `Start-Process -FilePath netsh -ArgumentList 'advfirewall firewall add rule name="SnackPro TCP ${port}" dir=in action=allow protocol=tcp localport=${port} profile=any' -Verb RunAs -Wait`;
            await execAsync(`powershell -NoProfile -Command "${ps}"`, { windowsHide: true, timeout: 60000 });
        }
    }
    catch (e) {
        console.error('Firewall rule failed', e);
        try {
            electron_1.dialog.showMessageBox(win, { type: 'warning', title: 'Firewall', message: 'No se pudo agregar la regla automáticamente. Ejecuta Snack Pro como administrador una vez o agrega la regla manualmente.' });
        }
        catch { /* noop */ }
    }
}
function isWindowsAdmin() {
    if (process.platform !== 'win32')
        return true;
    try {
        const { execSync } = require('child_process');
        execSync('net session', { stdio: 'ignore' });
        return true;
    }
    catch {
        return false;
    }
}
electron_1.app.whenReady().then(() => {
    if (electron_1.app.isPackaged && process.platform === 'win32' && !isWindowsAdmin()) {
        try {
            const { spawn } = require('child_process');
            const args = process.argv.slice(1);
            const ps = `Start-Process -FilePath "${process.execPath}" -ArgumentList "${args.map(a => '"' + a + '"').join(' ')}" -Verb RunAs`;
            spawn('powershell.exe', ['-NoProfile', '-Command', ps], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
        }
        catch { /* noop */ }
        electron_1.app.quit();
        return;
    }
    db = new db_1.DB((0, paths_1.dbPath)());
    auth = new auth_1.AuthService(db);
    store = new store_1.StoreService(db);
    checkHwid();
    // Clave maestra por defecto: 1208 (no visible al usuario). Solo se inicializa una vez.
    try {
        const s = (0, settings_1.loadSettings)();
        if (!s?.security?.master_key_initialized) {
            s.security = { ...(s.security || {}), master_key_hash: (0, crypto_1.hashMasterKey)('1208'), master_key_initialized: true };
            (0, settings_1.saveSettings)(s);
        }
    }
    catch { /* noop */ }
    try {
        electron_1.app.setAppUserModelId('com.snackpro.app');
    }
    catch { /* noop */ }
    registerIpc();
    tcpServer = new tcp_1.TcpServer(db, store, auth);
    const splash = createSplash();
    createWindow();
    tcpServer.start().then(() => { setTimeout(() => { try {
        ensureFirewall(tcpServer.port);
    }
    catch { /* noop */ } }, 3000); }).catch(() => { });
    setTimeout(() => { try {
        splash.close();
    }
    catch { /* noop */ } }, 1500);
    // Tray
    try {
        const iconPath = path_1.default.join(__dirname, '..', 'assets', 'icon-256.png');
        const trayIcon = electron_1.nativeImage.createFromPath(iconPath);
        tray = new electron_1.Tray(trayIcon.isEmpty() ? path_1.default.join(__dirname, '..', 'assets', 'icon.ico') : iconPath);
        tray.setToolTip('Snack Pro');
        const menu = electron_1.Menu.buildFromTemplate([
            { label: 'Mostrar Snack Pro', click: () => { if (win) {
                    win.show();
                    win.focus();
                }
                else
                    createWindow(); } },
            { type: 'separator' },
            { label: 'Salir', click: () => electron_1.app.quit() },
        ]);
        tray.setContextMenu(menu);
        tray.on('double-click', () => { if (win) {
            win.show();
            win.focus();
        } });
    }
    catch (e) {
        console.error('Tray error:', e);
    }
    electron_1.app.on('activate', () => { if (electron_1.BrowserWindow.getAllWindows().length === 0)
        createWindow(); });
});
electron_1.app.on('window-all-closed', () => {
    if (process.platform !== 'darwin')
        electron_1.app.quit();
});
