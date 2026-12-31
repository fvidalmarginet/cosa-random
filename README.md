# ECHO

Web estàtica en català per convertir fins a 10 segons de so en una imatge. Per a GitHub Pages, seleccioneu la branca main i la carpeta arrel. El micròfon requereix HTTPS o localhost.

La primera fila alterna cel·les negres i blanques per marcar-ne la mida. Compteu les franges per obtenir el nombre de columnes. Des de la segona fila fins a la separació, llegiu ASCII en grups de 8 bits i ignoreu els zeros finals. Totes les cel·les tenen la mateixa mida. Una fila blanca separa la capçalera del so. Indica la mida de la quadrícula, el sentit de lectura, la longitud exacta i el contenidor de l’àudio. El quadrat inferior ocupa tota l’amplada. Llegiu el centre de cada cel·la per files, de dalt a baix i d’esquerra a dreta. Negre equival a 1. Agrupeu els bits de vuit en vuit, començant pel més significatiu. Deseu els bytes indicats amb l’extensió de la capçalera.

La gravació utilitza MediaRecorder a 8 kbit/s sol·licitats. El navegador decideix el format i la taxa efectiva. Per sobre de 12.800 bytes cal gravar un fragment més curt. La compressió, els retalls i els errors de lectura poden impedir la recuperació. Conserveu el PNG original. Les dades no estan xifrades.

El paisatge es genera localment. L’energia del senyal i de les diferències entre mostres consecutives modula les serralades. Les mostres determinen la paleta, el sol i les variacions de relleu. Si el navegador no pot descodificar l’àudio, els bytes del fitxer determinen el paisatge. Els colors són decoratius. Llegiu només el centre blanc o negre de cada cel·la i conserveu la resolució original.
