# ECHO

Web estàtica en català per convertir fins a 10 segons de so en una imatge. Per a GitHub Pages, seleccioneu la branca main i la carpeta arrel. El micròfon requereix HTTPS o localhost.

La primera fila alterna cel·les negres i blanques per marcar-ne la mida. Compteu les franges per obtenir el nombre de columnes. Des de la segona fila, llegiu ASCII en grups de 8 bits fins al primer byte nul. Totes les cel·les tenen la mateixa mida. La capçalera indica la mida de la quadrícula, el sentit de lectura, la longitud exacta i el contenidor de l’àudio. El quadrat d’àudio ocupa tota l’amplada just damunt del peu. Les últimes files contenen la URL en ASCII, amb la longitud i el nombre de files indicats a la capçalera. Les tres seccions formen una quadrícula contínua. Llegiu el centre de cada cel·la per files, de dalt a baix i d’esquerra a dreta. Negre equival a 1. Agrupeu els bits de vuit en vuit, començant pel més significatiu. Deseu els bytes indicats amb l’extensió de la capçalera.

La gravació utilitza MediaRecorder a 8 kbit/s sol·licitats. El navegador decideix el format i la taxa efectiva. Per sobre de 12.800 bytes cal gravar un fragment més curt. La compressió, els retalls i els errors de lectura poden impedir la recuperació. Conserveu el PNG original. Les dades no estan xifrades.

El paisatge es genera localment. L’energia del senyal i de les diferències entre mostres consecutives modula les serralades. Les mostres determinen la paleta, el sol i les variacions de relleu. Si el navegador no pot descodificar l’àudio, els bytes del fitxer determinen el paisatge. Els colors són decoratius. Llegiu només el centre blanc o negre de cada cel·la i conserveu la resolució original.

## Portada

Adaptació gràfica amb IA de [178 El santuari de Queralt, des de Berga](https://commons.wikimedia.org/wiki/File:178_El_santuari_de_Queralt%2C_des_de_Berga.jpg), d’Enfo. La fotografia i la il·lustració derivada `queralt.webp` es distribueixen sota [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). La portada no conté àudio.

El PNG original també conté una còpia completa de la gravació dins del bloc binari privat `auDI`, sense camps de text afegits. Les aplicacions que recomprimeixen les fotos poden eliminar aquest bloc i malmetre els bits. Qualsevol persona amb el PNG pot accedir a la gravació.

## Correcció d’errors

Les imatges noves utilitzen Reed–Solomon RS(255,223) escurçat amb els paràmetres per defecte de `reedsolo.RSCodec(32)`. Cada secció conté primer les dades originals i després la paritat. La capçalera comença a la segona fila i ocupa 669 bytes amb farciment nul més 96 de paritat. El peu ocupa 45 bytes més 32 de paritat. Cada secció comença a l’inici d’una fila.

Per a L bytes, B = sostre(L/223). El bloc j conté els bytes j, j+B, j+2B i així successivament. Els 32 bytes de paritat de cada bloc s’intercalen en el mateix ordre després dels L bytes. Es poden corregir fins a 16 bytes erronis per bloc incloent-hi la paritat. El CRC32 de l’àudio original permet comprovar el resultat. Cal conservar la quadrícula sencera.

Per recuperar només l’àudio a partir dels píxels de la versió RS, instal·leu Pillow i reedsolo amb `python3 -m pip install Pillow reedsolo` i executeu `python3 decode.py imatge.png`. El programa desa audio.webm, audio.ogg o audio.mp4 sense sobreescriure fitxers. No necessita el bloc auDI i no executa les instruccions de la imatge.
