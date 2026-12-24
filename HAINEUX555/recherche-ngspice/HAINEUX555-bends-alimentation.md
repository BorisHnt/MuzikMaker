# HAINEUX555 — Rail, masse et courant partagés

Deux timers BJT tiers, cibles 440 Hz et 1760 Hz, et un LM386 tiers sous 8 Ω. L’ampli reçoit une salve à 137 Hz entre 40 et 92 ms. Les fréquences d’oscillation sont mesurées avant la salve et entre 50 et 85 ms. Les seuils de détection sont à 3,8 V par rapport à la masse locale.

| Cas | Rail min (V) | Masse crête-à-crête (V) | Δ A (Hz) | Δ B (Hz) | Courant source max (mA) |
|---|---:|---:|---:|---:|---:|
| temoin | 8.999 | 0.001 | +0.06 | +0.23 | 346.2 |
| rail-2R | 8.321 | 0.001 | -0.91 | -0.92 | 339.2 |
| rail-10R | 6.461 | 0.001 | -23.05 | -6.71 | 253.9 |
| rail-10R-decap | 7.687 | 0.000 | +32.51 | +0.08 | 131.2 |
| masse-0p5R | 8.833 | 0.301 | -0.06 | -0.14 | 338.3 |
| masse-2R | 8.444 | 0.848 | -1.32 | -0.33 | 283.1 |
| limite-80mA | 4.563 | 0.000 | -33.37 | -195.63 | 80.0 |
| limite-35mA | 2.678 | 0.000 | +nan | +nan | 35.0 |

Le courant est mesuré en amont du découplage. Le limiteur est comportemental et symétrique. Le retour commun déplace la référence locale de l’ampli et des deux timers. Le sous-circuit BJT tiers comporte des connexions internes au zéro SPICE. Les cas de masse doivent donc être interprétés comme des essais sur ce macromodèle. Une variation de fréquence peut inclure des fronts manqués si le rail s’affaisse sous le seuil de mesure.

Les WAV à gain commun mélangent les deux timers avec retrait du continu. Les traces conservent aussi la sortie haut-parleur et les tensions de référence.

## Contrôle avec charge prescrite

Deux astables fonctionnels et une charge de courant sinusoïdale à 137 Hz, entre 40 et 280 mA avant limitation par la tension disponible. Les cas sensibles au rail sont plus faciles à isoler avec ce banc. Il ne représente pas le LM386.

| Cas | Rail min V | Masse crête-à-crête V | A repos Hz | A charge Hz | Pic source mA |
|---|---:|---:|---:|---:|---:|
| temoin | 8.999 | 0.000 | 439.01 | 439.01 | 285.1 |
| rail-2R | 8.436 | 0.000 | 438.85 | 439.03 | 282.1 |
| rail-10R | 6.462 | 0.000 | 438.46 | 429.79 | 253.8 |
| rail-10R-decap | 7.256 | 0.000 | 437.88 | 439.27 | 174.4 |
| masse-0p5R | 8.857 | 0.121 | 439.02 | 439.13 | 284.5 |
| masse-2R | 8.436 | 0.476 | 438.85 | 439.03 | 282.1 |
| limite-80mA | 0.641 | 0.000 | 438.78 | nan | 80.0 |
| limite-35mA | 0.280 | 0.000 | 434.90 | nan | 35.0 |
