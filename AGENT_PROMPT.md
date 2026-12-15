# Prompt maestro — SnackPro

Trabaja directamente en esta repo y convierte el prototipo en un producto comercial terminado. No te limites a dar recomendaciones: inspecciona, implementa, prueba y documenta los cambios.

## Skill obligatoria
Ejecuta `npx skills@latest add emilkowalski/skills`, localiza y lee las instrucciones instaladas. Aplica esa skill de Emil Kowalski al diseño de cada pantalla: jerarquía, tipografía, espaciado, composición, estados, microinteracciones y acabado. Si falla la instalación, informa el error y continúa sin fingir que la utilizaste.

## Stack no negociable
TypeScript estricto + React 18 + Tailwind CSS + Electron + electron-vite. SQLite local definitivo. No Python, no servidor web obligatorio, no dependencia de internet. Interfaz en español de México y moneda MXN. Tema claro moderno, elegante, táctil, responsive a 1366x768 y 1920x1080; no usar tema oscuro por defecto.

## Funciones requeridas
1. Usuarios, login local, roles propietario/administrador/cajero/cocina, permisos validados también en main y bitácora.
2. Dashboard: ventas, utilidad estimada, ticket promedio, órdenes, gastos, alertas y comparativas.
3. POS: catálogo con imágenes, categorías, búsqueda, variantes, tamaños, modificadores, extras, ingredientes removibles, notas, combos, descuentos autorizados, impuestos configurables, local/para llevar, efectivo/tarjeta/transferencia/pago mixto, cambio, suspender/recuperar, cancelar/devolver con auditoría.
4. Comandas: folios, mesa/modalidad, notas, estados pendiente/preparando/listo/entregado/cancelado y pantalla de cocina.
5. Recetas/costeo: ingredientes, g/kg/ml/l/pieza/porción, conversiones, cantidades, costo por porción, margen y precio sugerido; descontar insumos en cada venta.
6. Inventario: ingredientes, empaques, productos terminados, stock mínimo, lotes, caducidad, entradas/salidas, mermas, conteos, ajustes e historial.
7. Compras y proveedores: órdenes, recepción parcial/total, actualización de costos y cuentas por pagar.
8. Caja/turnos: apertura, fondo, entradas, retiros, arqueo, diferencias y cierre por cajero.
9. Clientes: historial, puntos/recompensas opcionales y crédito/fiado configurable con controles.
10. Gastos, categorías, comprobantes y recurrencias.
11. Reportes por periodo/producto/categoría/empleado: margen, costos, mermas, gastos y utilidad; exportar CSV/PDF.
12. Configuración comercial, logo, dirección, teléfono, impuestos, tickets 58/80 mm, impresoras, moneda, unidades, horarios.
13. Backup y restauración SQLite con validación y confirmación.

## Arquitectura y seguridad
Separar renderer, dominio/servicios, persistencia SQLite e IPC tipado. Migraciones versionadas, transacciones y foreign keys. Renderer nunca accede directamente a Node ni SQL. Mantener contextIsolation=true y nodeIntegration=false; preload expone solo métodos explícitos. Validar todos los argumentos IPC con esquemas (Zod recomendado). Dinero en centavos enteros o decimal seguro. Evitar stock negativo salvo permiso explícito. Cada botón debe funcionar o estar claramente deshabilitado. Datos demo deben identificarse y no mezclarse con ventas reales.

## Prioridades
Fase 1: SQLite, migraciones, configuración, usuarios, POS, ventas, caja y tickets.
Fase 2: recetas, costos, inventario, mermas, compras y proveedores.
Fase 3: comandas/cocina, clientes, gastos y reportes.
Fase 4: backup, permisos/auditoría, pruebas, accesibilidad, pulido y empaquetado.

## Calidad y entrega
Añade pruebas de cálculos, venta, inventario, recetas y caja. Añade GitHub Actions para typecheck/build y artefacto Windows sin publicar releases automáticamente. Documenta instalación y soporte. Deben pasar `npm install`, `npm run typecheck`, `npm run build` y `npm run dist:win`. Una venta debe persistir al reiniciar; inventario/receta/caja deben actualizarse atómicamente. No declares terminado lo que no esté implementado y probado. Al final informa diagnóstico, archivos, funciones reales, pruebas y pendientes.

## Forma de trabajo
Primero diagnostica el repositorio; después implementa sin solicitar aprobación para decisiones técnicas ordinarias. No hagas solo un plan. Corrige errores y deja el proyecto ejecutable localmente.