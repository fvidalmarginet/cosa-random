# ECHO

Web estàtica en català per convertir fins a 10 segons de so en una imatge. Per a GitHub Pages, seleccioneu la branca main i la carpeta arrel. El micròfon requereix HTTPS o localhost.

La primera fila alterna cel·les negres i blanques per marcar-ne la mida. Compteu les franges per obtenir el nombre de columnes. Des de la segona fila, llegiu ASCII en grups de 8 bits fins al primer byte nul. Totes les cel·les tenen la mateixa mida. La capçalera indica la mida de la quadrícula, el sentit de lectura, la longitud exacta i el contenidor de l’àudio. El quadrat d’àudio ocupa tota l’amplada just damunt del peu. Les últimes files contenen la URL en ASCII, amb la longitud i el nombre de files indicats a la capçalera. Les tres seccions formen una quadrícula contínua. Llegiu el centre de cada cel·la per files, de dalt a baix i d’esquerra a dreta. Negre equival a 1. Agrupeu els bits de vuit en vuit, començant pel més significatiu. Deseu els bytes indicats amb l’extensió de la capçalera.

La captura temporal amb MediaRecorder demana 64 kbit/s. El navegador la converteix localment a 8 kHz mono i Codec2 a 1.200 bits/s. Cada 40 ms ocupen 6 bytes. Deu segons equivalen a 1.500 bytes més 7 de capçalera .c2. El reproductor permet escoltar la veu comprimida. Aquest mode prioritza la parla i pot degradar altres sons. Conserveu el PNG original. Les dades no estan xifrades.

El paisatge es genera localment. L’energia del senyal i de les diferències entre mostres consecutives modula les serralades. Les mostres determinen la composició, els colors i el relleu. Hi ha sis paisatges possibles amb variacions de muntanyes, costa, dunes, bosc, llac i onades. Els colors són decoratius. Llegiu només el centre blanc o negre de cada cel·la i conserveu la resolució original.

## Portada

Adaptació gràfica amb IA de [178 El santuari de Queralt, des de Berga](https://commons.wikimedia.org/wiki/File:178_El_santuari_de_Queralt%2C_des_de_Berga.jpg), d’Enfo. La fotografia i la il·lustració derivada `queralt.webp` es distribueixen sota [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). La portada no conté àudio.

El PNG exportat només conté els blocs essencials de la imatge. L’àudio, les instruccions, la URL i la redundància es codifiquen exclusivament als píxels. Qualsevol persona amb la imatge pot recuperar la gravació.

## Correcció d’errors

Les imatges noves utilitzen Reed–Solomon RS(255,223) escurçat amb els paràmetres per defecte de `reedsolo.RSCodec(32)`. Cada secció conté primer les dades originals i després la paritat. La capçalera comença a la segona fila i ocupa 669 bytes amb farciment nul més 96 de paritat. El peu ocupa 45 bytes més 32 de paritat. Cada secció comença a l’inici d’una fila.

Per a L bytes, B = sostre(L/223). El bloc j conté els bytes j, j+B, j+2B i així successivament. Els 32 bytes de paritat de cada bloc s’intercalen en el mateix ordre després dels L bytes. Es poden corregir fins a 16 bytes erronis per bloc incloent-hi la paritat. El CRC32 de l’àudio original permet comprovar el resultat. Cal conservar la quadrícula sencera.

Per recuperar només l’àudio a partir dels píxels de la versió RS, instal·leu Pillow i reedsolo amb `python3 -m pip install Pillow reedsolo` i executeu `python3 decode.py imatge.png`. El programa desa audio.c2 (o audio.webm, audio.ogg o audio.mp4 en versions RS anteriors) sense sobreescriure fitxers. No executa les instruccions de la imatge.

Per convertir la veu recuperada a WAV amb FFmpeg amb suport de libcodec2, executeu `ffmpeg -i audio.c2 audio.wav`.

## Codec2

[Codec2 1.2.0](https://github.com/drowe67/codec2/tree/06d4c11e699b0351765f10398abb4f663a984f36), de David Rowe i col·laboradors, es distribueix com a mòdul WebAssembly substituïble sota la [LGPL 2.1](codec/COPYING). El [codi font](codec/source.tar.gz) inclou el directori src original. Per reconstruir el mòdul, executeu `sh build.sh` dins de codec/ amb un compilador C i Zig 0.13.0 al PATH. Només s’activa el mode 1200.

## Experiment 2

En obrir la segona pestanya, el navegador pot demanar permís per al moviment i l’orientació. La simulació projecta la gravetat segons la rotació de pantalla i respon a l’acceleració i al gir quan hi ha dades disponibles. També funciona amb arrossegament tàctil o ratolí. En sortir de la pestanya es desconnecten els sensors. El botó de dues fletxes alterna Queralt i una còpia del paisatge gravat durant la sessió. L’animació no modifica els píxels del PNG original.

Quan es carrega la pàgina, es preparen per lots les formes, les masses, els colors i les textures de les pedretes de Queralt. Si obres la caixa abans que acabi, la barra mostra la proporció de pedres preparades. La caixa té sis cares, amb una tapa transparent. Si poses el mòbil de cara avall, les pedres cauen cap a la tapa. Quan el tornes a posar de cara amunt, cauen cap al fons. La perspectiva canvia amb la inclinació i les ombres s’eixamplen quan les pedres s’allunyen del fons.

El motor aproxima cada pedra amb una esfera i calcula els xocs en tres dimensions a passos d’1/120 de segon. Una graella limita la cerca de contactes a les pedres veïnes. Les pedres es dibuixen amb textures precalculades, de la més llunyana a la més propera. El gir visual es limita a l’eix perpendicular a la pantalla. Quan tot el conjunt queda en repòs, el càlcul físic s’atura fins que hi ha moviment. Els colors provenen de la imatge seleccionada. Arrossegar simula la inclinació i un toc sacseja les pedretes.
