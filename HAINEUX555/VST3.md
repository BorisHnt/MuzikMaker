# HAINEUX555 MINI VST3 — Windows x64

## Installation

1. Extraire le ZIP.
2. Copier le dossier entier `HAINEUX555 MINI.vst3` dans `C:\Program Files\Common Files\VST3`.
3. Relancer le scan des plug-ins dans le DAW et ouvrir **HAINEUX555 MINI** (constructeur **FUTSU**, version **0.1.0**) sur une piste instrument ou MIDI.

Certains hôtes acceptent aussi `%LOCALAPPDATA%\Programs\Common\VST3` pour une installation propre au compte Windows. Le module DLL x64 est dans le bundle et porte l'extension `.vst3`. Garder la structure du dossier.

[Emplacements VST3 sous Windows](https://steinbergmedia.github.io/vst3_dev_portal/pages/Technical+Documentation/Locations+Format/Plugin+Locations.html)

## Utilisation

Le plug-in reprend le moteur monophonique, les quatre oscillateurs, les neuf IC Effects et les vingt presets du MINI. Le panneau générique du DAW donne accès aux contrôles et au paramètre **Factory Preset**. La façade Penpot reste dans l'application standalone.

Les entrées MIDI prennent en charge notes, vélocité et pitch bend de ±2 demi-tons. Les contrôles sont automatisables et l'état du patch revient à la réouverture du projet. Les sorties mono et stéréo sont prises en charge. La sortie stéréo reproduit la même voix sur les deux canaux.

## Compilation et essais

Depuis le dossier source, lancer :

    powershell -NoProfile -ExecutionPolicy Bypass -File .\build-vst3.ps1

Le script utilise Zig 0.15.2 et les interfaces Steinberg VST3 3.8.0. Il vérifie l'archive officielle lors du téléchargement. Les options -Zig et -SdkIncludes permettent de choisir une installation locale. -OutputDirectory change le dossier du bundle. Le bundle sort dans build\vst3\package. La notice MIT de Steinberg se trouve dans le bundle.

Tests effectués sous Windows x64 :

- Chargement de la vraie DLL, MIDI à l'échantillon près, vélocité, liste des programmes, pitch bend, automation et rappel d'état.
- Sortie stéréo en flottant 32 bits à 48 kHz et sortie mono en flottant 64 bits à 44,1 kHz.
- pluginval au niveau 5, avec des blocs de 64 à 1 024 échantillons, à 44,1, 48 et 96 kHz.
- Hôte JUCE Pedalboard pour le MIDI et le rappel de preset, vérifié par comparaison du signal avant et après rechargement.
- Bancs DSP du MINI, presets et comparaisons ngspice.

[Interfaces Steinberg VST3](https://github.com/steinbergmedia/vst3_pluginterfaces) · [pluginval](https://github.com/Tracktion/pluginval)
