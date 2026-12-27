#!/bin/zsh
# Shoppens billeder af kommuneplakaten: én fil pr. kommune og udgave, 800 px bred (assets/shop/kommuneplakat-<slug>-<udgave>.webp).
# Kilden er plakatgeneratoren (Agentfirma/fysisk-shop/kommuneplakat). Kan køres igen: laver kun dem, der mangler eller er ældre.
#   identitet/shop-plakater.sh [sti til kommuneplakat-mappen]
K=${1:-$HOME/Agentfirma/fysisk-shop/kommuneplakat}; UD=${0:A:h}/../assets/shop; mkdir -p $UD; n=0
for d in $K/alle/*(/); do
  g=${d:t}; s=$g
  case $g in koebenhavns) s=koebenhavn;; nordfyns) s=nordfyn;; vesthimmerlands) s=vesthimmerland;; esac
  for u in lys moerk; do
    kilde=$d/midt-$u.png
    [ $s = frederiksberg ] && [ -f $K/bedste/plakat-midt-$u.png ] && kilde=$K/bedste/plakat-midt-$u.png
    [ $s = koebenhavn ] && [ -f $K/koebenhavn/midt-$u.png ] && kilde=$K/koebenhavn/midt-$u.png
    maal=$UD/kommuneplakat-$s-$u.webp
    [ -f $kilde ] || continue
    [ -f $maal ] && [ $maal -nt $kilde ] && continue
    cwebp -quiet -q 62 -resize 800 0 $kilde -o $maal && n=$((n+1))
  done
done
echo "$n nye billeder, $(ls $UD/kommuneplakat-*-lys.webp 2>/dev/null | wc -l | tr -d ' ') kommuner i alt"
