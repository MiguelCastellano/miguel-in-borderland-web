# Miguel in Borderland — Web

[Abrir el juego](https://miguelcastellano.github.io/miguel-in-borderland-web/)

Concurso de cumpleaños para 6–12 personas. Diez pruebas principales y una reserva. Se juega por parejas; con un número impar puede haber un trío que rota sus dos personas activas.

## Entrar

1. Abre el enlace en el ordenador conectado a la tele y elige **Televisión**. La sala y el QR se crean automáticamente. Mantén la pestaña abierta y el ordenador despierto.
2. En la televisión, pulsa **Acceso del presentador**. Escanea tu QR e introduce la clave privada en el móvil. El mando incluye guion, equipos, salidas, revelaciones y marcador.
3. Cada jugador escanea el QR público y escribe su nombre. No necesita cuenta, instalar nada ni introducir la clave privada.
4. En Parejas, importa los nombres conectados y crea equipos a mano o por sorteo. El primer integrante de cada pareja es su capitán; en los tríos rota entre pruebas. El móvil indica quién envía la respuesta conjunta.
5. La televisión muestra objetivo, reglas, ejemplo y puntuación antes de jugar. Gira la ruleta de puntos, resuelve las apuestas si corresponde y pulsa **Empezar prueba**.
6. Los puntos se guardan automáticamente al completar cada prueba. **Siguiente prueba** abre la explicación de la siguiente. Puedes revisar los puntos desde tu panel.
7. Si también compites mientras presentas, usa **Mi jugador** en tu mando.

## Ruleta de puntos

Base por puesto: **100 / 60 / 30**; del cuarto en adelante, **10**. Sin resultado válido: 0. Empates: mismo puesto, saltando posiciones. Dos primeros y un tercero reciben 100, 100 y 30 antes del evento.

Antes de cada prueba se gira una vez una ruleta con dos casillas Normal, una Corona y una Todo o nada. Su resultado se guarda y no cambia al recargar.

- **Normal (50 %):** puntuación habitual.
- **Corona (25 %):** +30 al primer puesto, incluidos empates.
- **Todo o nada (25 %):** cada capitán decide en secreto si arriesga 30. Si queda primero gana 30 extra; en cualquier otro puesto pierde 30 de esa prueba, con mínimo de 0. No se toca la puntuación anterior. No responder equivale a jugar normal. El presentador cierra las apuestas y da la salida.

## Orden

1. La trampa matemática: ocho preguntas, cuatro opciones y explicación de las respuestas.
2. El duelo del 21: todos contra todos, sumando 1, 2 o 3. Gana quien llega exactamente a 21. Hay 15 segundos por turno; sin respuesta se suma 1 automáticamente.
3. La subasta misteriosa.
4. La guerra de precios: cinco ventas, precio más bajo, reparto en los empates.
5. El reloj humano.
6. El pacto.
7. La ruleta del oráculo.
8. Las puertas: cuatro laberintos con una única solución, 40 segundos cada uno.
9. La conquista de las tres zonas: cinco repartos secretos de 100 unidades de energía.
10. La bóveda del Joker: se mantiene como cierre.

Reserva opcional: El intervalo de confianza. Duración orientativa: 95–115 minutos con tres equipos; con cuatro a seis, 115–150 minutos, según el ritmo de los duelos y explicaciones. Podéis saltaros pruebas.

En Clasificación, **Cerrar concurso y proclamar ganador** muestra el podio. Si hay empate en cabeza, solo esos equipos juegan un desempate visual en los móviles. Si persiste, se repite.

## Conexión y guardado

Necesita internet. Para la partida, el mismo wifi es la opción más fiable. Usar redes distintas o datos móviles depende de la conexión directa o de un servicio TURN de retransmisión operativo; no está garantizado con los servidores predeterminados. PeerJS/WebRTC conecta los navegadores; no hay que arrancar un servidor local. Algunas redes bloquean WebRTC: si ocurre, probad otra conexión. Mantened abiertos y activos televisión y presentador. No bloqueéis ni suspendáis el ordenador.

Si se corta la conexión, conservad la sala original. Se puede recuperar al recargar la misma dirección de televisión; los móviles conservan su identidad en ese navegador. No creéis una sala nueva para continuar la misma partida. No borréis los datos del navegador. Exportad una copia desde el presentador si queréis conservarla.

Las partidas y claves se generan durante el juego y no se publican en GitHub. Este repositorio contiene únicamente la web pública.

Bibliotecas: PeerJS 1.5.4 y QRCode.js 1.0.0, licencias MIT en THIRD_PARTY_LICENSES.txt.

## Televisión y guion breve

La televisión se ajusta al tamaño de pantalla sin scroll. Si un resultado necesita más espacio, se reparte en páginas que cambian solas cada 12 segundos. El presentador puede usar «Página TV ›» y pausar o activar las páginas automáticas desde su móvil. El QR queda fuera del área de juego y se puede ampliar con «QR jugadores».

Desde «Tu guion», descarga «Guion breve (.md)» para tener frases y acciones por prueba. «Ir a los controles» evita recorrer las reglas para dar la salida o cerrar una ronda.

### Si aparece un error de negociación

El error «negotiation of connection … failed» se refiere a la conexión entre dispositivos. No se resuelve cambiando el nombre del jugador. Prueba el mismo wifi que la televisión y mantén su pestaña abierta. La aplicación muestra una pantalla de reintento antes del registro cuando no puede conectar. Los reintentos de un registro conservan su identificador para evitar jugadores duplicados si se pierde la confirmación.

### Activar retransmisión para datos móviles

En la televisión, abre «Conexión con datos». Crea una cuenta en Metered Open Relay y elige su plan gratuito. Genera una credencial TURN dedicada al juego. Copia el enlace de la API de esa credencial (tu aplicación .metered.live, ruta /api/v1/turn/credentials y apiKey de esa credencial). Pégalo en el panel y pulsa «Probar conexión». Solo se puede activar si la prueba obtiene una ruta de retransmisión. «Activar y reconectar sala» recarga la televisión manteniendo la sala. Después, presentador y jugadores deben volver a escanear los nuevos QR para recibir esa misma configuración.

El enlace se conserva en sessionStorage y viaja en el fragmento de los QR; no se guarda en GitHub ni se manda como parámetro al alojamiento estático. El proveedor recibe su propia clave al consultar la API de credenciales. La configuración requiere una cuenta y credencial válidas, y sigue sujeta a la cuota del servicio. No se da por verificado un operador móvil hasta probarlo desde un teléfono real.

### Móviles con resultados y clasificación

Cada equipo ve en su móvil el resultado de la ronda tras la revelación: acierto o fallo en el quiz, puertas y predicciones, y resultado propio en las demás pruebas. La clasificación general muestra puesto y puntos, se actualiza al terminar las pruebas y refleja correcciones manuales. Al abrir la siguiente ronda se oculta la explicación anterior.

Los móviles muestran una cuenta atrás en las rondas con límite. Al llegar a 00:00 se bloquean opciones y campos, aunque todavía no hayas pulsado revelar. El servidor rechaza también los envíos fuera de plazo. El reloj humano conserva su tiempo oculto como parte de sus reglas.

El modo local comparte los estilos del presentador y la televisión con la web, incluido QR público de jugadores, ampliación de QR y acceso privado del presentador. Escanear el QR local basta para escribir el nombre; la clave del presentador sigue separada. Mantén abierto `node server.mjs` y conecta los móviles al mismo wifi.
