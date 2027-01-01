# ECHO

Web estàtica en català per convertir fins a 10 segons de so en una imatge. Per a GitHub Pages, seleccioneu la branca main i la carpeta arrel. El micròfon requereix HTTPS o localhost.

La primera fila alterna cel·les negres i blanques per marcar-ne la mida. Compteu les franges per obtenir el nombre de columnes. Des de la segona fila, llegiu ASCII en grups de 8 bits fins al primer byte nul. Totes les cel·les tenen la mateixa mida. La capçalera indica la mida de la quadrícula, el sentit de lectura, la longitud exacta i el contenidor de l’àudio. El quadrat d’àudio ocupa tota l’amplada just damunt del peu. Les últimes files contenen la URL en ASCII, amb la longitud i el nombre de files indicats a la capçalera. Una pista visible separa la capçalera del so. El peu continua enganxat a la quadrícula d’àudio. Llegiu el centre de cada cel·la per files, de dalt a baix i d’esquerra a dreta. Negre equival a 1. Agrupeu els bits de vuit en vuit, començant pel més significatiu. Deseu els bytes indicats amb l’extensió de la capçalera.

La gravació utilitza MediaRecorder a 8 kbit/s sol·licitats. El navegador decideix el format i la taxa efectiva. Per sobre de 12.800 bytes cal gravar un fragment més curt. La compressió, els retalls i els errors de lectura poden impedir la recuperació. Conserveu el PNG original. Les dades no estan xifrades.

El paisatge es genera localment. L’energia del senyal i de les diferències entre mostres consecutives modula les serralades. Les mostres determinen la paleta, el sol i les variacions de relleu. Si el navegador no pot descodificar l’àudio, els bytes del fitxer determinen el paisatge. Els colors són decoratius. Llegiu només el centre blanc o negre de cada cel·la i conserveu la resolució original.

## Portada

Adaptació gràfica amb IA de [178 El santuari de Queralt, des de Berga](https://commons.wikimedia.org/wiki/File:178_El_santuari_de_Queralt%2C_des_de_Berga.jpg), d’Enfo. La fotografia i la il·lustració derivada `queralt.webp` es distribueixen sota [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). La portada no conté àudio.

El PNG original també conté una còpia completa de la gravació al camp de text `AudioBase64`. Es pot recuperar descodificant aquest valor en Base64. Els camps `Description` i `PixelFormat` indiquen el format i com llegir els píxels. Les aplicacions que recomprimeixen les fotos poden eliminar aquestes metadades i malmetre els bits. Qualsevol persona amb el PNG pot accedir a la gravació.
