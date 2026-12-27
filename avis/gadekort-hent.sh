#!/bin/sh
# Gaderne til avis/gadekort.mjs. Brug: sh avis/gadekort-hent.sh ud.json. Søerne (relationer) lægges til i hånden, hvis udsnittet skiftes
curl -s -A "map-render/1.0" --data-urlencode "data=[out:json][timeout:120][bbox:55.605,12.44,55.745,12.70];
(way[\"highway\"~\"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian)$\"];way[\"railway\"~\"^(rail|light_rail)$\"][\"service\"!~\".\"];way[\"natural\"=\"water\"][\"name\"];way[\"natural\"=\"coastline\"];);
out geom qt;" https://overpass-api.de/api/interpreter -o "$1"
