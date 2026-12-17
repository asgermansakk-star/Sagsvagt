#!/bin/sh
# Er der tid nok tilbage i robottens kørsel til en uploadbid? (17/12-2026)
# Brug: sh .github/scripts/uploadtid.sh <minutter bidden højst tager> "<bidens navn>"
# Skriver ok=true eller ok=false til $GITHUB_OUTPUT. Jobbet stoppes efter GRAENSE minutter (timeout-minutes i
# opdater-avisen.yml), og en bid, der stoppes midt i, gemmer intet. Derfor startes en bid kun, hvis den kan nå at blive
# færdig, og der stadig er RESERVE minutter til de øvrige filer, forsiderne og tjekket bagefter. Bidder, der springes
# over, lægges op i næste kørsel. Kendes starttidspunktet ikke, startes bidden.
# Reserven er 90 minutter, fordi "Upload øvrige filer" efter en stor ændring kan være 4.000-7.000 filer (~75 min).
GRAENSE=350
RESERVE=90
BEHOV=${1:?minutter mangler}
if [ -z "$JOBSTART" ]; then
  echo "ok=true" >> "$GITHUB_OUTPUT"
  exit 0
fi
BRUGT=$(( ( $(date +%s) - JOBSTART ) / 60 ))
TILBAGE=$(( GRAENSE - BRUGT ))
if [ "$TILBAGE" -ge $(( BEHOV + RESERVE )) ]; then
  echo "ok=true" >> "$GITHUB_OUTPUT"
else
  echo "ok=false" >> "$GITHUB_OUTPUT"
  echo "::warning::$2 springes over: $TILBAGE minutter tilbage af kørslen, bidden kan tage $BEHOV. Næste kørsel lægger den op."
fi
