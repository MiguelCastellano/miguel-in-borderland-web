# Miguel in Borderland — Web

[Abrir el juego](https://miguelcastellano.github.io/miguel-in-borderland-web/)

Concurso de cumpleaños para 6–12 personas. Ocho pruebas principales y una reserva, con estética de cartas y juegos de intuición, negociación y estrategia. Todo se responde desde los móviles.

## Entrar

1. En el ordenador conectado a la tele, abre el enlace y elige **Televisión**. La sala y su QR se crean automáticamente. Mantén esa pestaña abierta.
2. Para presentar, pulsa **Acceso del presentador** en la tele. Escanea tu QR e introduce la clave privada en el móvil. El mando incluye tu guion, equipos, salidas, revelaciones y marcador.
3. Cada jugador escanea el **QR público** y escribe su nombre. No necesita cuenta, instalar nada ni introducir la clave del presentador.
4. En Parejas, importa los nombres conectados y crea equipos a mano o por sorteo. Si sois siete, puede haber un trío con rotación de sus personas activas.
5. Lee la explicación y el ejemplo de cada prueba antes de dar la salida. Los jugadores envían sus decisiones; el presentador cierra, revela y guarda los puntos.
6. Si también compites mientras presentas, usa **Mi jugador** en tu mando.

## Conexión

Necesita internet, pero no el mismo wifi: los dispositivos pueden usar redes distintas. PeerJS/WebRTC conecta los navegadores. No hay que arrancar un servidor local ni usar Node. Algunas redes bloquean WebRTC; si ocurre, prueba otra conexión.

Si se corta una conexión, conserva la sala original. Recarga el móvil si hace falta. La televisión puede recuperar la misma sala al recargar: su copia vive en ese navegador. No crees una sala distinta para continuar la misma partida.

Los QR de jugadores y presentador son distintos. La clave privada no va en el QR público. Las partidas, nombres y claves de sala se generan durante el juego y no se publican en este repositorio. Los jugadores reciben sus datos de equipo y su propia respuesta; el estado privado requiere el rol presentador.

## Pruebas y final

1. La trampa matemática.
2. El pulso.
3. La subasta misteriosa.
4. El número perfecto.
5. El reloj humano.
6. El pacto.
7. La ruleta del oráculo.
8. La bóveda del Joker.

Reserva: El intervalo de confianza.

Cada juego reparte 3, 2 y 1 puntos por puesto, con empates compartidos y saltando posiciones. La final no vale doble. La proclamación incluye podio y desempate visual en los móviles si es necesario. Duración aproximada: 75–90 minutos con tres equipos.

## Bibliotecas

PeerJS 1.5.4 y QRCode.js 1.0.0. Sus licencias MIT están en [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
