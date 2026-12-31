"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeHwid = computeHwid;
exports.hwidMatches = hwidMatches;
const crypto_1 = __importDefault(require("crypto"));
const os_1 = __importDefault(require("os"));
const child_process_1 = require("child_process");
function run(args) {
    try {
        const out = (0, child_process_1.execFileSync)('powershell', args, {
            encoding: 'utf-8', timeout: 8000, windowsHide: true,
        });
        return String(out || '').trim();
    }
    catch {
        return '';
    }
}
function windowsMachineGuid() {
    const ps = "(Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Cryptography' -Name MachineGuid -ErrorAction SilentlyContinue).MachineGuid";
    return run(['-NoProfile', '-Command', ps]);
}
function windowsUuid() {
    const ps = '(Get-CimInstance -Class Win32_ComputerSystemProduct -ErrorAction SilentlyContinue).UUID';
    return run(['-NoProfile', '-Command', ps]);
}
// Réplica exacta de platform.platform() de Python en Windows 10/11:
// devuelve "Windows-10-<release>-SP0".
function pythonPlatform() {
    if (process.platform !== 'win32')
        return `${process.platform}-${os_1.default.release()}`;
    return `Windows-10-${os_1.default.release()}-SP0`;
}
function pythonMachine() {
    const arch = os_1.default.arch();
    const map = { x64: 'AMD64', arm64: 'ARM64', ia32: 'x86' };
    return map[arch] || arch;
}
function computeHwid() {
    const isWin = process.platform === 'win32';
    const machineGuid = isWin ? windowsMachineGuid() : '';
    const productUuid = isWin ? windowsUuid() : '';
    const machine = pythonMachine();
    const platform = pythonPlatform();
    let stable = [machineGuid, productUuid, machine, platform].map(v => String(v || '')).join('|');
    if (!stable.replaceAll('|', ''))
        stable = 'unknown';
    return crypto_1.default.createHash('sha256').update(stable, 'utf-8').digest('hex');
}
function hwidMatches(stored, current = null) {
    if (!stored)
        return false;
    return stored === (current || computeHwid());
}
