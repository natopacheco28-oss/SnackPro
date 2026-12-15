declare global {
  interface Window { snackpro: any; }
}

export async function invoke<T = any>(channel: string, ...args: any[]): Promise<T> {
  try {
    return await window.snackpro.invoke(channel, ...args);
  } catch (e: any) {
    const msg = String(e?.message || e || 'Error');
    // Electron antepone "Error invoking remote method 'x': Error: ..."
    const m = msg.split(': Error: ').pop() || msg;
    throw new Error(m.split('\n').slice(-1)[0] && m.includes('Error:') ? m.replace(/^.*?: Error: /, '') : m);
  }
}

export const api = {
  invoke,
  dbPath: () => window.snackpro.dbPath(),
  dataDir: () => window.snackpro.dataDir(),
  pickImage: () => window.snackpro.pickImage(),
  pickBackup: () => window.snackpro.pickBackup(),
  saveCsv: () => window.snackpro.saveCsv(),
  openFolder: (p: string) => window.snackpro.openFolder(p),
  loadPrinters: () => window.snackpro.loadPrinters(),
  printTicket: (payload: any) => window.snackpro.printTicket(payload),
};
