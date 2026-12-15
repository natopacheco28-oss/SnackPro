# SnackPro
Sistema de punto de venta y administración para snack bars.

**Stack:** TypeScript, React 19, Tailwind CSS 4, Electron, electron-vite, Zustand, Lucide y Recharts.

## Ejecutar localmente
Requisitos: Node.js 20+ y npm.

```bash
npm install
npm run dev
```

## Verificar y empaquetar Windows
```bash
npm run typecheck
npm run build
npm run dist:win
```

El instalador x64 se genera en `release/`.

## Estado
Prototipo inicial con navegación, resumen, POS, carrito, cobro de demostración e inventario de muestra. La persistencia actual usa Zustand persist en almacenamiento local del renderer. **No es todavía un producto comercial terminado.** El agente debe implementar SQLite mediante IPC seguro, migraciones, usuarios, recetas, inventario real, comandas, caja, compras, reportes, pruebas y CI siguiendo `AGENT_PROMPT.md`.
