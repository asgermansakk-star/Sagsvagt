#!/bin/zsh
# Sektorkortenes frie fotos (avis/sektor-fotos.json): beskærer til 3:2 og gemmer assets/sektorer/<slug>-480.webp og -960.webp.
#   identitet/frie-sektorfotos.sh <mappe>
# <mappe> har ét billede pr. sektor, <slug>.jpg, mindst 1280 px bredt: filen fra Wikimedia Commons, som står under "titel"
# i avis/sektor-fotos.json (hentet som 1280 px-udgave fra filens side). Billederne ligger ikke i repoet i fuld størrelse.
ROD=${0:A:h}/..; IND=${1:?mappe med <slug>.jpg}; T=$(mktemp -d)
for s in $(python3 -I -c "import json,sys;print(' '.join(json.load(open(sys.argv[1]))['fotos']))" $ROD/avis/sektor-fotos.json); do
  [ -f $IND/$s.jpg ] || { echo "MANGLER $s.jpg"; continue; }
  for w in 480 960; do
    h=$((w*2/3)); maks=$((w*110)); q=72
    ffmpeg -v error -y -i $IND/$s.jpg -vf "crop='min(iw,ih*3/2)':'min(ih,iw*2/3)',scale=${w}:${h}:flags=lanczos" $T/$s-$w.png
    while :; do cwebp -quiet -q $q $T/$s-$w.png -o $ROD/assets/sektorer/$s-$w.webp; [ $(stat -f%z $ROD/assets/sektorer/$s-$w.webp) -le $maks ] || [ $q -le 40 ] && break; q=$((q-6)); done
  done
  echo "$s q$q"
done
rm -rf $T
