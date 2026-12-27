// Admin texts, keyed by the Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de, ca].
// ROWS_DEVICES feeds EN and PT (i18n-dict.ts); the other exports are spread into NL, DA, PL, DE and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
  // screens whose address looks like one from outside the home (components/DisplayAccess.tsx OutsideCallout)
  ['Parece de fuera de casa', 'Looks like outside', 'Parece de fora de casa', 'Lijkt van buiten', 'Ligner udefra', 'Wygląda na spoza domu', 'Wirkt wie von außen', 'Sembla de fora de casa'],
  [
    'No muestra las imágenes del timbre, del movimiento ni de las cámaras.',
    'It does not show the pictures of the doorbell, of motion or of the cameras.',
    'Não mostra as imagens da campainha, do movimento nem das câmaras.',
    'Het toont de beelden van de deurbel, van beweging en van de camera’s niet.',
    'Den viser ikke billederne fra dørklokken, ved bevægelse eller fra kameraerne.',
    'Nie pokazuje obrazów z dzwonka, alertów ruchu ani kamer.',
    'Er zeigt die Bilder der Türklingel, bei Bewegung und der Kameras nicht.',
    'No mostra les imatges del timbre, del moviment ni de les càmeres.',
  ],
  [
    'Estas pantallas no muestran las imágenes del timbre, del movimiento ni de las cámaras, porque su dirección parece de fuera de casa: {names}.',
    'These screens do not show the pictures of the doorbell, of motion or of the cameras, because their address looks like one from outside the home: {names}.',
    'Estes ecrãs não mostram as imagens da campainha, do movimento nem das câmaras, porque o seu endereço parece de fora de casa: {names}.',
    'Deze schermen tonen de beelden van de deurbel, van beweging en van de camera’s niet, omdat hun adres van buiten lijkt te komen: {names}.',
    'Disse skærme viser ikke billederne fra dørklokken, ved bevægelse eller fra kameraerne, fordi deres adresse ligner en udefra: {names}.',
    'Te ekrany nie pokazują obrazów z dzwonka, alertów ruchu ani kamer, bo ich adres wygląda na adres spoza domu: {names}.',
    'Diese Bildschirme zeigen die Bilder der Türklingel, bei Bewegung und der Kameras nicht, weil ihre Adresse wie eine von außen aussieht: {names}.',
    'Aquestes pantalles no mostren les imatges del timbre, del moviment ni de les càmeres, perquè la seva adreça sembla de fora de casa: {names}.',
  ],
  [
    'Pasa detrás de un proxy. También cuando Marco va en Docker y la pantalla está en el mismo ordenador, y con Docker Desktop o Docker sin root: Marco no puede saber si están en casa. Si lo están, desactiva esta opción y guarda.',
    'It happens behind a proxy. Also when Marco runs in Docker and the screen is on the same computer, and with Docker Desktop or rootless Docker: Marco cannot tell whether they are at home. If they are, turn this off and save.',
    'Acontece atrás de um proxy. Também quando o Marco corre em Docker e o ecrã está no mesmo computador, e com o Docker Desktop ou o Docker sem root: o Marco não consegue saber se estão em casa. Se estiverem, desativa esta opção e guarda.',
    'Dat gebeurt achter een proxy. Ook als Marco in Docker draait en het scherm op dezelfde computer staat, en met Docker Desktop of Docker zonder root: Marco kan niet weten of ze thuis zijn. Zijn ze dat, zet dit dan uit en sla op.',
    'Det sker bag en proxy. Også når Marco kører i Docker og skærmen er på samme computer, og med Docker Desktop eller Docker uden root: Marco kan ikke vide, om de er hjemme. Er de det, så slå dette fra og gem.',
    'Tak jest za proxy. Także gdy Marco działa w Dockerze, a ekran jest na tym samym komputerze, oraz z Docker Desktop lub Dockerem bez roota: Marco nie może wiedzieć, czy są w domu. Jeśli są, wyłącz tę opcję i zapisz.',
    'Das passiert hinter einem Proxy. Auch wenn Marco in Docker läuft und der Bildschirm am selben Computer hängt, und mit Docker Desktop oder Docker ohne Root: Marco kann nicht wissen, ob sie zu Hause sind. Wenn ja, schalte das aus und speichere.',
    'Passa darrere d’un proxy. També quan Marco va en Docker i la pantalla és al mateix ordinador, i amb Docker Desktop o Docker sense root: Marco no pot saber si són a casa. Si hi són, desactiva aquesta opció i desa.',
  ],
  [
    'Si la desactivas, cualquier pantalla con su enlace privado ve esas imágenes, también desde fuera de casa.',
    'If you turn it off, any screen with its private link sees those pictures, from outside the home too.',
    'Se a desativares, qualquer ecrã com o seu link privado vê essas imagens, também fora de casa.',
    'Zet je dit uit, dan ziet elk scherm met zijn privélink die beelden, ook van buiten.',
    'Slår du det fra, ser alle skærme med deres private link de billeder, også udefra.',
    'Po wyłączeniu każdy ekran ze swoim prywatnym linkiem widzi te obrazy, także spoza domu.',
    'Wenn du das ausschaltest, sieht jeder Bildschirm mit seinem privaten Link diese Bilder, auch von außen.',
    'Si la desactives, qualsevol pantalla amb el seu enllaç privat veu aquestes imatges, també des de fora de casa.',
  ],
  [
    'Estas pantallas llegan desde fuera de casa sin clave, y así nunca muestran las imágenes del timbre, del movimiento ni de las cámaras: {names}. Para verlas ahí, ábrelas con su enlace privado y desactiva «Cámaras solo en la red de casa».',
    'These screens come from outside the home without a key, and that way they never show the pictures of the doorbell, of motion or of the cameras: {names}. To see them there, open the screens with their private link and turn off “Cameras on the home network only”.',
    'Estes ecrãs chegam de fora de casa sem chave, e assim nunca mostram as imagens da campainha, do movimento nem das câmaras: {names}. Para as ver aí, abre os ecrãs com o seu link privado e desativa «Câmaras só na rede de casa».',
    'Deze schermen komen van buiten zonder sleutel, en zo tonen ze de beelden van de deurbel, van beweging en van de camera’s nooit: {names}. Wil je ze daar zien, open de schermen dan met hun privélink en zet ‘Camera’s alleen op het thuisnetwerk’ uit.',
    'Disse skærme kommer udefra uden nøgle, og så viser de aldrig billederne fra dørklokken, ved bevægelse eller fra kameraerne: {names}. Vil du se dem der, så åbn skærmene med deres private link, og slå »Kameraer kun på hjemmenetværket« fra.',
    'Te ekrany łączą się spoza domu bez klucza, a wtedy nigdy nie pokazują obrazów z dzwonka, alertów ruchu ani kamer: {names}. Aby je tam widzieć, otwórz ekrany ich prywatnym linkiem i wyłącz „Kamery tylko w sieci domowej”.',
    'Diese Bildschirme kommen von außen ohne Schlüssel, und so zeigen sie die Bilder der Türklingel, bei Bewegung und der Kameras nie: {names}. Um sie dort zu sehen, öffne die Bildschirme mit ihrem privaten Link und schalte „Kameras nur im Heimnetz“ aus.',
    'Aquestes pantalles arriben des de fora de casa sense clau, i així no mostren mai les imatges del timbre, del moviment ni de les càmeres: {names}. Per veure-les allà, obre-les amb el seu enllaç privat i desactiva «Càmeres només a la xarxa de casa».',
  ],
];

export const ROWS_DEVICES: [string, string, string][] = ROWS.map((r) => [r[0], r[1], r[2]]);
const col = (i: number): Record<string, string> => Object.fromEntries(ROWS.map((r) => [r[0], r[i]]));
export const NL_DEVICES = col(3);
export const DA_DEVICES = col(4);
export const PL_DEVICES = col(5);
export const DE_DEVICES = col(6);
export const CA_DEVICES = col(7);
