"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULTS = void 0;
exports.loadSettings = loadSettings;
exports.saveSettings = saveSettings;
exports.updateSettings = updateSettings;
const fs_1 = __importDefault(require("fs"));
const paths_1 = require("./paths");
exports.DEFAULTS = {
    business: {
        name: 'Snack Pro', slogan: '', address: '', phone: '', whatsapp: '', email: '',
        rfc: '', tax_regime: '', currency: 'MXN', thank_you: '¡Gracias por su compra!',
        ticket_footer: '', logo_path: '',
    },
    printer: {
        name: '', mode: 'gdi', paper_width_mm: 58, margin_mm: 2, font_size: 14,
        print_logo: true, auto_print: true, open_cash_drawer: false,
    },
    tax: { enabled: false, rate: 0, included_in_price: true },
    notifications: { low_stock: true, expiry: true },
    security: { hwid: '', master_key_hash: '', master_key_initialized: false, last_hwid_check: '' },
    app: { db_version: 0, installed_at: '' },
    login: { remember: false, saved_username: '', saved_password: '' },
    network: { port: 5510, token: '1208' },
};
function merge(defaults, data) {
    const out = JSON.parse(JSON.stringify(defaults));
    for (const [k, v] of Object.entries(data || {})) {
        if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object') {
            out[k] = merge(out[k], v);
        }
        else {
            out[k] = v;
        }
    }
    return out;
}
function loadSettings() {
    const p = (0, paths_1.configPath)();
    let data = {};
    if (fs_1.default.existsSync(p)) {
        try {
            data = JSON.parse(fs_1.default.readFileSync(p, 'utf-8'));
        }
        catch {
            data = {};
        }
    }
    const merged = merge(exports.DEFAULTS, data);
    if (JSON.stringify(merged) !== JSON.stringify(data))
        saveSettings(merged);
    return merged;
}
function saveSettings(data) {
    fs_1.default.writeFileSync((0, paths_1.configPath)(), JSON.stringify(data, null, 2), 'utf-8');
}
function updateSettings(patch) {
    const data = merge(loadSettings(), patch);
    saveSettings(data);
    return data;
}
