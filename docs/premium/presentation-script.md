# Guion de presentación comercial para Daniel

## Abrir la demo

Desde `doctor-pc-demo`, ejecutar `npm run dev -- --hostname 127.0.0.1` y abrir [la vitrina de demostración](http://127.0.0.1:3000/demo). En PowerShell, usar `npm.cmd` si la política de ejecución bloquea `npm.ps1`. Si Next usa otro puerto, abrir `/demo` en la URL que imprime la terminal.

Para presentar sin el indicador de desarrollo de Next, ejecutar `npm run build` y luego `npm start -- --hostname 127.0.0.1`.

La vitrina de muestra se abre sin cuenta. Sus 12 productos son ejemplos editables con precios referenciales en CLP y stock ficticio. Una compra descuenta unidades durante la sesión de la página. Recargar restaura los valores de muestra. La ruta `/` conserva el acceso por cuenta y muestra la misma vitrina en **Tienda** para clientes y en **Ventas** para administración.

## Recorrido de 5 a 7 minutos

1. **Abrir la vitrina · 1 min.** Presentar catálogo, fotos pendientes y paso al carrito. Mostrar las ilustraciones referenciales y los datos de atención por completar.
2. **Encontrar un producto · 1 min.** Filtrar por Almacenamiento, buscar `SSD`, buscar un término sin coincidencias y recuperar el catálogo con **Limpiar filtros**. Mostrar la RAM DDR4 como ejemplo de producto sin stock.
3. **Simular la compra · 2 min.** Agregar un SSD, abrir **Ver carrito**, ajustar su cantidad y confirmar la compra simulada. Mostrar el mensaje de confirmación y el stock de muestra actualizado.
4. **Mostrar la vista móvil · 1 min.** Cambiar el navegador a 390 px de ancho. Usar **Ver catálogo** y **Ver carrito** para recorrer la página.
5. **Validar con Daniel · 1–2 min.** Resolver los datos de lanzamiento y acordar los primeros productos y canales de contacto.

## Preguntas para Daniel

- ¿Qué productos, marcas y modelos van en la primera vitrina? ¿Tienen SKU y ficha técnica?
- ¿Cuál es el precio final en CLP y el stock inicial de cada producto? ¿Quién mantendrá esos datos actualizados?
- ¿Puedes compartir el logotipo vigente y fotos propias, o autorizar por escrito las imágenes que podemos usar?
- ¿Cuál es la dirección exacta del local, su horario habitual y el horario de feriados?
- ¿Qué número de WhatsApp, correo o redes quieres mostrar? ¿Cuál será el contacto para ventas y cuál para servicio técnico?
- ¿Qué reparaciones quieren destacar y qué información necesita el cliente antes de llevar el equipo?

## Datos y recursos editables

- El catálogo de muestra vive en `src/app/demo/DemoStore.tsx`. Dirección, horario y WhatsApp se editan en `src/app/demo/page.tsx`.
- Las ilustraciones genéricas de categoría y portada son originales y se dibujan con CSS en `src/components/storefront.css`.
