"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const crypto_1 = require("./crypto");
class AuthService {
    db;
    currentUser = null;
    constructor(db) {
        this.db = db;
        this.ensureBootstrap();
    }
    ensureBootstrap() {
        const row = this.db.one("SELECT id, role, is_system FROM users WHERE lower(username)=lower(?)", ['nato']);
        if (row) {
            if (row.is_system && row.role !== 'developer') {
                this.db.execute("UPDATE users SET role='developer', updated_at=? WHERE id=?", [(0, crypto_1.nowIso)(), row.id]);
            }
            return;
        }
        const anyUser = this.db.scalar('SELECT COUNT(*) FROM users');
        if (anyUser)
            return;
        this.db.execute('INSERT INTO users(username,password_hash,role,display_name,active,is_system,must_change_password,created_at) VALUES(?,?,?,?,1,1,0,?)', ['nato', (0, crypto_1.hashPassword)('1208'), 'developer', 'Administrador', (0, crypto_1.nowIso)()]);
        this.audit(null, 'nato', 'bootstrap', 'Cuenta inicial de administrador creada');
    }
    authenticate(username, password) {
        const u = String(username || '').trim();
        const row = this.db.one('SELECT * FROM users WHERE lower(username)=lower(?)', [u]);
        if (!row || !row.active)
            throw new Error('Usuario o contraseña incorrectos.');
        if (!(0, crypto_1.verifyPassword)(password || '', row.password_hash))
            throw new Error('Usuario o contraseña incorrectos.');
        const user = {
            id: row.id, username: row.username, role: row.role,
            display_name: row.display_name || row.username,
            active: !!row.active, is_system: !!row.is_system,
        };
        this.currentUser = user;
        this.audit(user.id, user.username, 'login', 'Inicio de sesión');
        return user;
    }
    logout() {
        if (this.currentUser)
            this.audit(this.currentUser.id, this.currentUser.username, 'logout', 'Cierre de sesión');
        this.currentUser = null;
    }
    listUsers() {
        return this.db.rows('SELECT id,username,role,display_name,active,is_system,created_at,updated_at FROM users ORDER BY role, username');
    }
    createUser(opts) {
        const username = String(opts.username || '').trim();
        const displayName = String(opts.display_name || '').trim() || username;
        if (username.length < 3)
            throw new Error('El usuario debe tener al menos 3 caracteres.');
        if ((opts.password || '').length < 4)
            throw new Error('La contraseña debe tener al menos 4 caracteres.');
        if (!['admin', 'cashier', 'developer'].includes(opts.role))
            throw new Error('Rol inválido.');
        const exists = this.db.one('SELECT id FROM users WHERE lower(username)=lower(?)', [username]);
        if (exists)
            throw new Error('Ese nombre de usuario ya existe.');
        const cols = this.cols();
        const extraCols = [];
        const extraVals = [];
        if (cols.has('name')) {
            extraCols.push('name');
            extraVals.push(displayName);
        }
        if (cols.has('pass_hash')) {
            extraCols.push('pass_hash');
            extraVals.push('');
        }
        if (cols.has('pass_salt')) {
            extraCols.push('pass_salt');
            extraVals.push('');
        }
        const extraPh = extraCols.length ? ',' + extraCols.map(() => '?').join(',') : '';
        const extraNames = extraCols.length ? ',' + extraCols.join(',') : '';
        this.db.execute(`INSERT INTO users(username,password_hash,role,display_name${extraNames},active,is_system,created_at) VALUES(?,?,?,?${extraPh},1,0,?)`, [username, (0, crypto_1.hashPassword)(opts.password), opts.role, displayName, ...extraVals, (0, crypto_1.nowIso)()]);
        this.audit(opts.actor?.id ?? null, opts.actor?.username ?? null, 'user_create', `Usuario creado: ${username} (${opts.role})`);
    }
    updateUser(userId, opts) {
        const row = this.db.one('SELECT * FROM users WHERE id=?', [userId]);
        if (!row)
            throw new Error('Usuario no encontrado.');
        if (row.is_system && opts.role !== 'developer')
            throw new Error('La cuenta de administrador no puede cambiar de rol.');
        if (row.is_system && !opts.active)
            throw new Error('La cuenta de administrador no puede desactivarse.');
        if (!['admin', 'cashier', 'developer'].includes(opts.role))
            throw new Error('Rol inválido.');
        const dn = String(opts.display_name || '').trim() || row.username;
        const cols = this.cols();
        if (cols.has('name')) {
            this.db.execute('UPDATE users SET display_name=?, name=?, role=?, active=?, updated_at=? WHERE id=?', [dn, dn, opts.role, opts.active ? 1 : 0, (0, crypto_1.nowIso)(), userId]);
        }
        else {
            this.db.execute('UPDATE users SET display_name=?, role=?, active=?, updated_at=? WHERE id=?', [dn, opts.role, opts.active ? 1 : 0, (0, crypto_1.nowIso)(), userId]);
        }
        this.audit(opts.actor?.id ?? null, opts.actor?.username ?? null, 'user_update', `Usuario actualizado: ${row.username}`);
    }
    setPassword(userId, newPassword, actor) {
        const row = this.db.one('SELECT * FROM users WHERE id=?', [userId]);
        if (!row)
            throw new Error('Usuario no encontrado.');
        if (!newPassword || newPassword.length < 4)
            throw new Error('La contraseña debe tener al menos 4 caracteres.');
        this.db.execute('UPDATE users SET password_hash=?, updated_at=? WHERE id=?', [(0, crypto_1.hashPassword)(newPassword), (0, crypto_1.nowIso)(), userId]);
        this.audit(actor?.id ?? null, actor?.username ?? null, 'user_password', `Contraseña actualizada: ${row.username}`);
    }
    deleteUser(userId, actor) {
        const row = this.db.one('SELECT * FROM users WHERE id=?', [userId]);
        if (!row)
            throw new Error('Usuario no encontrado.');
        if (row.is_system)
            throw new Error('La cuenta de administrador no se puede eliminar.');
        if (actor && actor.id === userId)
            throw new Error('No puedes eliminar tu propia sesión activa.');
        this.db.execute('DELETE FROM users WHERE id=?', [userId]);
        this.audit(actor?.id ?? null, actor?.username ?? null, 'user_delete', `Usuario eliminado: ${row.username}`);
    }
    invalidateClientCredentials(actorName = 'system') {
        const users = this.db.rows('SELECT username FROM users WHERE is_system=0');
        this.db.transaction(() => {
            this.db.execute('DELETE FROM users WHERE is_system=0');
            this.db.execute("UPDATE users SET password_hash=?, role='developer', display_name='Administrador', active=1, is_system=1, must_change_password=0, updated_at=? WHERE lower(username)=lower('nato')", [(0, crypto_1.hashPassword)('1208'), (0, crypto_1.nowIso)()]);
            this.db.execute('INSERT INTO audit_log(created_at,user_id,username,action,detail) VALUES(?,?,?,?,?)', [(0, crypto_1.nowIso)(), null, actorName, 'hwid_reset_users', `Credenciales de cliente invalidadas (${users.length} usuarios); acceso nato restablecido`]);
        });
    }
    audit(userId, username, action, detail = '') {
        this.db.execute('INSERT INTO audit_log(created_at,user_id,username,action,detail) VALUES(?,?,?,?,?)', [(0, crypto_1.nowIso)(), userId, username, action, detail]);
    }
    cols() {
        try {
            return this.db.cols('users');
        }
        catch {
            return new Set();
        }
    }
}
exports.AuthService = AuthService;
