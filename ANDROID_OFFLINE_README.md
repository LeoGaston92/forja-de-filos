# Forja de Filos — preparación Android offline

Este proyecto conserva el juego React/Three.js y añade una base Vite + Capacitor para empaquetarlo como aplicación Android.

## Modo sin conexión
- La integración remota con Google Playground fue desactivada; las llamadas de puntuación/host quedan sin efecto.
- Se retiró la carga de fuentes desde Google Fonts; se usan fuentes del sistema.
- La música de fondo remota se desactivó para evitar solicitudes de red. Los efectos de sonido sintetizados por Web Audio siguen siendo locales.
- No se encontraron archivos de audio/imagen descargables en el ZIP original; el proyecto genera la escena 3D mediante código.

## Compilar
Requisitos: Node.js 20+, Android Studio y Android SDK instalados.

```bash
npm install
npm run build
npx cap add android   # solo la primera vez
npx cap sync android
npx cap open android
```

En Android Studio: Build > Build Bundle(s) / APK(s) > Build APK(s).

## Importante
Esta es una primera preparación de empaquetado, no una APK validada. Hay que compilar y probar en un dispositivo Android, especialmente los controles táctiles, el rendimiento 3D y la persistencia de progreso. El proyecto fuente recibido no incluía package.json, index.html, hoja CSS ni configuración de compilación; se agregaron archivos base.
