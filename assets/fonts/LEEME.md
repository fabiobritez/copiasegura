# Tipografía

El sitio usa **Atkinson Hyperlegible Next**, diseñada para el Braille Institute con el objetivo de
que cada letra se distinga de las parecidas (el cero de la O, la ele de la i mayúscula). Se publica
bajo la SIL Open Font License 1.1; el texto completo de la licencia está en [OFL.txt](OFL.txt).

Se sirve desde el propio sitio, como cualquier otro archivo: no hay ninguna petición a terceros.

| Archivo | Origen | SHA-256 |
|---|---|---|
| `atkinson-latin.woff2` | `files/atkinson-hyperlegible-next-latin-wght-normal.woff2` del paquete `@fontsource-variable/atkinson-hyperlegible-next` 5.3.1 | `18b2a1a39a2fa298b0ba5390aca68462669826c90925656f1c1f6796e0e1bbaf` |
| `OFL.txt` | `ofl/atkinsonhyperlegiblenext/OFL.txt` del repositorio `google/fonts` | `aca6a428580965d2297d1b718042dd427c2a9443ece3b0d02d758e161e0c4030` |

Es la versión variable (eje de peso, de 200 a 800) recortada a caracteres latinos, que cubre el
español. Los caracteres que no trae, como las flechas y las tildes de verificación, los pone la
letra del sistema.

Para comprobar que el archivo no fue alterado:

```
sha256sum assets/fonts/atkinson-latin.woff2
```
