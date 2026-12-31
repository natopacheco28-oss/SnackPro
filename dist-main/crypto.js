"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RateLimiter = exports.PBKDF_ITERATIONS = void 0;
exports.nowIso = nowIso;
exports.hashPassword = hashPassword;
exports.verifyPassword = verifyPassword;
exports.hashMasterKey = hashMasterKey;
exports.verifyMasterKey = verifyMasterKey;
const crypto_1 = __importDefault(require("crypto"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
exports.PBKDF_ITERATIONS = 200_000;
function nowIso() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const tzMin = -d.getTimezoneOffset();
    const sign = tzMin >= 0 ? '+' : '-';
    const abs = Math.abs(tzMin);
    const off = `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${off}`;
}
function hashPassword(password) {
    if (!password)
        throw new Error('La contraseña es obligatoria.');
    return bcryptjs_1.default.hashSync(password, 12);
}
function verifyPassword(password, hashed) {
    if (!hashed)
        return false;
    try {
        return bcryptjs_1.default.compareSync(password || '', hashed);
    }
    catch {
        return false;
    }
}
function hashMasterKey(key) {
    if (!key)
        throw new Error('La clave maestra es obligatoria.');
    const salt = crypto_1.default.randomBytes(16);
    const dk = crypto_1.default.pbkdf2Sync(key, salt, exports.PBKDF_ITERATIONS, 32, 'sha256');
    return `pbkdf2_sha256$${exports.PBKDF_ITERATIONS}$${salt.toString('hex')}$${dk.toString('hex')}`;
}
function verifyMasterKey(key, stored) {
    try {
        const [algo, itersStr, saltHex, hashHex] = String(stored || '').split('$');
        if (algo !== 'pbkdf2_sha256')
            return false;
        const dk = crypto_1.default.pbkdf2Sync(key || '', Buffer.from(saltHex, 'hex'), parseInt(itersStr, 10), 32, 'sha256');
        const a = Buffer.from(dk.toString('hex'));
        const b = Buffer.from(hashHex);
        return a.length === b.length && crypto_1.default.timingSafeEqual(a, b);
    }
    catch {
        return false;
    }
}
class RateLimiter {
    failures = 0;
    nextAllowed = 0;
    check() {
        const remaining = this.nextAllowed - Date.now() / 1000;
        if (remaining > 0)
            throw new Error(`Espera ${Math.floor(remaining) + 1} segundos antes de intentar de nuevo.`);
    }
    fail() {
        this.failures += 1;
        const delay = Math.min(60, 2 ** Math.min(this.failures - 1, 6));
        this.nextAllowed = Date.now() / 1000 + delay;
        return delay;
    }
    reset() { this.failures = 0; this.nextAllowed = 0; }
}
exports.RateLimiter = RateLimiter;
