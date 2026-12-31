"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.APP_NAME = void 0;
exports.isPortable = isPortable;
exports.dataDir = dataDir;
exports.dbPath = dbPath;
exports.configPath = configPath;
exports.backupsDir = backupsDir;
exports.userLogoPath = userLogoPath;
const os_1 = __importDefault(require("os"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
exports.APP_NAME = 'SnackPro';
function isPortable() {
    return !!process.env.PORTABLE_EXECUTABLE_DIR;
}
function dataDir() {
    let root;
    if (process.env.PORTABLE_EXECUTABLE_DIR) {
        root = process.env.PORTABLE_EXECUTABLE_DIR;
    }
    else {
        root = process.env.LOCALAPPDATA || path_1.default.join(os_1.default.homedir(), '.local', 'share');
        root = path_1.default.join(root, exports.APP_NAME);
    }
    fs_1.default.mkdirSync(root, { recursive: true });
    return root;
}
function dbPath() { return path_1.default.join(dataDir(), 'snackpro.db'); }
function configPath() { return path_1.default.join(dataDir(), 'config.json'); }
function backupsDir() {
    const dir = path_1.default.join(dataDir(), 'backups');
    fs_1.default.mkdirSync(dir, { recursive: true });
    return dir;
}
function userLogoPath() { return path_1.default.join(dataDir(), 'business_logo.png'); }
