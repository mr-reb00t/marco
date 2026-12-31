<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-lockup-dark.svg">
  <img src="docs/logo-lockup-light.svg" width="240" alt="marco. Dos arcos, uno con el sol y otro con la luna, junto a la palabra marco">
</picture>

**El calendario familiar de pared que alojas tú.**<br>
Calendarios, tiempo, fotos, rutinas de los niños y Home Assistant en cualquier tele, tablet o pantalla con Raspberry Pi.

[![Última versión](https://img.shields.io/github/v/release/mr-reb00t/marco?label=versi%C3%B3n&color=ff5a4e)](https://github.com/mr-reb00t/marco/releases/latest)
[![Imagen de Docker: amd64, arm64, arm/v7](https://img.shields.io/badge/docker-amd64%20%C2%B7%20arm64%20%C2%B7%20armv7-2496ED?logo=docker&logoColor=white)](https://github.com/mr-reb00t/marco/pkgs/container/marco)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-green.svg)](LICENSE)

[English](README.md) · **Español**

<a href="https://github.com/mr-reb00t/marco/releases/download/media/marco-demo.mp4"><img src="docs/media/hero.webp" width="100%" alt="Marco en la pantalla del salón: el calendario Moderno con reloj, tiempo y vista mensual; llega un aviso de Home Assistant que dice que la lavadora ha terminado, luego una pantalla de Home Assistant, una tarjeta arrastrada al editor de pantallas y tarjetas de datos en directo"></a>

[▶ Ver el vídeo (1:40, en inglés)](https://github.com/mr-reb00t/marco/releases/download/media/marco-demo.mp4) · [Probar la demo](https://marcohome.app/es/#demo) · [Web](https://marcohome.app/es/)

</div>

Lo configuras desde el móvil y la pantalla solo lo muestra. Sin cuenta, sin suscripción, y tus datos se quedan en casa.

## Instalar

**Raspberry Pi OS, Debian o Ubuntu** (pregunta antes de cambiar nada)

```bash
curl -fsSL https://marcohome.app/install | bash
```

**Docker**

```bash
mkdir marco && cd marco
curl -fsSLO https://raw.githubusercontent.com/mr-reb00t/marco/main/docker-compose.yml
docker compose up -d
docker compose logs marco | grep setup   # tu enlace de configuración, de un solo uso
```

**Proxmox VE** (en la consola del host; crea un contenedor LXC pequeño)

```bash
bash -c "$(curl -fsSL https://marcohome.app/proxmox)"
```

**Raspberry Pi con su propia pantalla** (servidor y kiosco a pantalla completa en la misma Pi; después, reinicia)

```bash
curl -fsSL https://marcohome.app/install | bash -s -- --mode all
```

Abre el enlace de configuración que sale al final: te pide una contraseña, tu ciudad y tus calendarios, y te da el enlace de
tu pantalla.

**Actualizar:** *Actualizar ahora* en el panel o `marco update`. Con Docker, `docker compose pull && docker compose up -d`.

En inglés: [todas las opciones](docs/INSTALL.md) · [leer el script antes](docs/INSTALL.md#read-it-before-you-run-it) ·
[una Pi que solo muestra la pantalla](docs/INSTALL.md#b-server-elsewhere-the-pi-only-shows-it-kiosk-only) ·
[solución de problemas](docs/INSTALL.md#troubleshooting)

**¿Vienes de la 0.70?** Descarga una copia de tus ajustes antes de actualizar:
[de la 0.70 a la 1.0](docs/INSTALL.md#from-070-to-10) (en inglés).

**¿Sin servidor?** [Marco Cloud](https://app.marcohome.app/signup) (beta) es la misma aplicación alojada por nosotros, gratis
para familias y con los datos en la UE. No tiene Home Assistant, y puedes pasarte a tu propio servidor cuando quieras.

## Cómo se ve

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/display-custom-family.webp" alt="Una pantalla personalizada para la familia: la rutina de cada niño con estrellas, premios, cuentas atrás, las comidas de la semana, tareas y cumpleaños"><br><b>Familia:</b> rutinas, estrellas, premios y comidas</td>
    <td width="50%" valign="top"><img src="docs/screenshots/display-custom-home.webp" alt="Una pantalla personalizada con Home Assistant por estancias: luces, termostato, persiana, cámara, puerta, música, un gráfico de energía y sensores"><br><b>Home Assistant:</b> luces, clima, cámaras, energía</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/display-photoframe.webp" alt="Diseño Marco de fotos: una foto llena la pantalla, con la hora, el tiempo y el próximo evento en una esquina"><br><b>Marco de fotos:</b> tus fotos, con el día en una esquina</td>
    <td width="50%" valign="top"><img src="docs/screenshots/admin-builder-drag.webp" alt="El editor de pantallas: tarjetas arrastradas a una cuadrícula sobre la foto de una montaña, con la lista de tarjetas y los ajustes de la página"><br><b>Tu propia pantalla:</b> arrastra tarjetas a una cuadrícula</td>
  </tr>
</table>

[Más capturas en la guía (en inglés)](docs/GUIDE.md)

## Qué hace

| | |
|---|---|
| **Calendarios** | Google, Outlook / Microsoft 365, iCloud, CalDAV, Home Assistant y cualquier enlace iCal. Cumpleaños con la edad, cuentas atrás, alquiler vacacional. Marco puede escribir en los calendarios que elijas. |
| **Listas** | Tareas y compra por pasillos, en la pared y en cada móvil. También Todoist, Google Tasks, Microsoft To Do y las listas de Home Assistant. |
| **Pantallas** | 16 diseños listos (mes, semana, agenda, planificador, marco de fotos, uno sencillo para personas mayores...) o el tuyo, en horizontal o vertical. Alto contraste y letra más clara. Varias pantallas con un servidor. |
| **Táctil** | Añadir y mover eventos, cambiar las comidas, temporizadores de cocina y un menú rápido, con un PIN para lo que elijas. |
| **Familia** | Rutinas y tareas que dan estrellas, premios, paga, comidas de la semana (tuyas o de Mealie), turnos, el horario del cole, la basura y una página en cada móvil. |
| **Casa** | Tarjetas y controles de Home Assistant, una integración y una app para él, MQTT, cámaras en directo, avisos de timbre y movimiento a pantalla completa o en una esquina, mensajes con sonido. |
| **De un vistazo** | Tiempo con avisos oficiales, aire y polen, noticias, Spotify, trayectos, precio de la luz, deportes, bolsa y criptomonedas. |
| **Fotos** | Tu galería, una carpeta o un NAS, álbumes de Immich o un banco de imágenes, recortadas alrededor de las caras. También Live Photos y vídeos, incluso detrás del calendario. |
| **Privado** | Cada pantalla necesita su enlace privado o vincularse. Modo privado para visitas, modo noche, historial de cambios y copias automáticas. |

Funciona en una Raspberry Pi 4 o 5 (en una Pi 3, en un modo más ligero) y habla español, inglés, portugués, neerlandés, danés,
polaco, alemán, catalán, francés e italiano.

**Poco probado todavía en aparatos reales:** la app de Android, Marco como app de Home Assistant, escribir en calendarios de
Google, Outlook y CalDAV, los paneles de tinta electrónica y las fotos de un NAS. Tienen pruebas automáticas, pero
[aquí está con qué se ha probado cada cosa](docs/GUIDE.md#what-has-had-little-testing) (en inglés). Si usas alguna, cuéntanos qué tal.

## Documentación

En inglés: [Guía](docs/GUIDE.md) · [Integraciones](docs/INTEGRATIONS.md) · [Instalación](docs/INSTALL.md) ·
[Configuración](docs/CONFIGURATION.md) · [API y webhooks](docs/API.md) · [Arquitectura](docs/ARCHITECTURE.md) ·
[Cambios](CHANGELOG.md) · [Seguridad](SECURITY.md) · [Accesibilidad](ACCESSIBILITY.md)

## Contribuir y apoyar

Se agradecen avisos de errores, ideas, traducciones y pull requests: [abre una issue](https://github.com/mr-reb00t/marco/issues)
o lee [CONTRIBUTING.md](CONTRIBUTING.md) para ejecutarlo desde el código. Para preguntas, o para enseñar tu pantalla, están las
[conversaciones](https://github.com/mr-reb00t/marco/discussions).

Marco no tiene funciones de pago. Si quieres aportar algo, puedes
[patrocinarlo en GitHub](https://github.com/sponsors/mr-reb00t): va para los tokens de IA con los que se desarrolla Marco y para
el Worker de Cloudflare que mueve Marco Cloud.

## Licencia

[MIT](LICENSE) © 2026 Marco contributors. Datos del tiempo de [Open-Meteo](https://open-meteo.com/) y
[MET Norway](https://api.met.no/) (CC BY 4.0). Componentes de terceros y créditos: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
