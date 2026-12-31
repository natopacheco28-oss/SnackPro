"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const api = {
    invoke: (channel, ...args) => electron_1.ipcRenderer.invoke(channel, ...args),
    dbPath: () => electron_1.ipcRenderer.invoke('app:dbPath'),
    dataDir: () => electron_1.ipcRenderer.invoke('app:dataDir'),
    pickImage: () => electron_1.ipcRenderer.invoke('dialog:image'),
    pickBackup: () => electron_1.ipcRenderer.invoke('dialog:backup'),
    saveCsv: () => electron_1.ipcRenderer.invoke('dialog:saveCsv'),
    openFolder: (p) => electron_1.ipcRenderer.invoke('app:openFolder', p),
    loadPrinters: () => electron_1.ipcRenderer.invoke('printer:list'),
    printTicket: (payload) => electron_1.ipcRenderer.invoke('printer:print', payload),
};
electron_1.contextBridge.exposeInMainWorld('snackpro', api);
