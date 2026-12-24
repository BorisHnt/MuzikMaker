#pragma once
#include "IcEffects.hpp"
#include "CircuitModels.hpp"

namespace haineux {

enum PresetSection : unsigned { sounds, oscillator, characterLab, effectGallery, sectionCount };
inline constexpr std::array<const wchar_t*,sectionCount> presetSections{{
    L"Sons essentiels",L"Comparatif oscillateurs",L"Ampli et bending",L"IC Effects"
}};

struct FactoryPreset {
    const wchar_t* name;
    Values knobs;
    bool postScope=false;
    PresetSection section=sounds;
};

inline constexpr auto factoryPresets=[] {
    const auto make=[](const wchar_t* name,PresetSection section,bool post=true) {
        return FactoryPreset{name,defaults(),post,section};
    };
    const auto ic=[&](const wchar_t* name,Ic kind,double a,double b,double c,double mix) {
        auto patch=make(name,effectGallery);
        auto& p=patch.knobs;
        p[fxOn]=1;
        p[fxType]=static_cast<unsigned>(kind);
        p[fxTime]=a; p[fxFeedback]=b; p[fxColor]=c; p[fxMix]=mix;
        return patch;
    };

    auto clean=make(L"Cr\u00e9neau clair",sounds,false);

    auto velvet=make(L"CAP velours",sounds,false);
    auto& v=velvet.knobs;
    v[capTap]=1; v[pulse]=.50; v[ampProfile]=1; v[timerCharacter]=0;
    v[gain]=17; v[tone]=1700; v[attackTime]=.04; v[sustain]=.82; v[releaseTime]=.35;

    auto ramp=make(L"Rampe 90 %",sounds,false);
    auto& r=ramp.knobs;
    r[capTap]=1; r[pulse]=.90; r[drive]=.70; r[timerCharacter]=0;
    r[gain]=20; r[tone]=11000; r[sustain]=.83;

    auto impulse=make(L"Impulsion courte",sounds,false);
    auto& i=impulse.knobs;
    i[timerProfile]=0; i[pulse]=.13; i[ampProfile]=0; i[drive]=.55; i[gain]=18;
    i[attackTime]=.0015; i[decayTime]=.065; i[sustain]=.24; i[releaseTime]=.055;

    const auto osc=[&](const wchar_t* name,TimerKind kind) {
        auto patch=make(name,oscillator);
        auto& p=patch.knobs;
        p[timerProfile]=static_cast<unsigned>(kind);
        p[timerCharacter]=1; p[pulse]=.5; p[tone]=12000; p[gain]=17;
        return patch;
    };

    auto bench=make(L"LM741 pouss\u00e9",characterLab);
    auto& b=bench.knobs;
    b[timerCharacter]=0; b[ampProfile]=0;
    b[drive]=1; b[gain]=26; b[level]=1; b[tone]=16000;

    auto sagging=make(L"Rail fatigu\u00e9",characterLab);
    auto& s=sagging.knobs;
    s[ampProfile]=3; s[pitchMode]=1; s[pulse]=.36; s[drive]=.84; s[gain]=26;
    s[sag]=1; s[chaos]=.64; s[quality]=.70; s[tone]=4300;

    auto contact=make(L"Faux contact",characterLab);
    auto& c=contact.knobs;
    c[timerProfile]=0; c[ampProfile]=0; c[pitchMode]=2; c[capTap]=1;
    c[pulse]=.79; c[drive]=.77; c[gain]=25; c[glitch]=1;
    c[chaos]=.80; c[quality]=.46; c[aging]=.60;

    auto echo=ic(L"\u00c9cho court",Ic::pt2399,.18,.4,.5,.5);
    echo.knobs[releaseTime]=.06;

    auto ring=ic(L"Anneau 125 Hz",Ic::ad633,.25,0,.5,.85);
    ring.knobs[capTap]=1; ring.knobs[gain]=26; ring.knobs[drive]=.68; ring.knobs[pulse]=.8;

    auto fuzz=ic(L"Fuzz CMOS",Ic::cd4069,.80,1,.5,.78);
    fuzz.knobs[gain]=23; fuzz.knobs[drive]=.9;

    auto schmitt=ic(L"Schmitt / fronts durs",Ic::cd40106,.80,.5,.23,.90);
    schmitt.knobs[capTap]=1; schmitt.knobs[gain]=32; schmitt.knobs[drive]=.90;
    schmitt.knobs[attackTime]=.012; schmitt.knobs[timerCharacter]=0;

    auto comparator=ic(L"Seuil d\u00e9cal\u00e9",Ic::lm339,.88,.92,.6,.77);
    comparator.knobs[pulse]=.25; comparator.knobs[gain]=27; comparator.knobs[drive]=.7;

    auto chopped=ic(L"Hachage CMOS",Ic::cd4066,.50,.29,.50,.94);
    chopped.knobs[pulse]=.21; chopped.knobs[drive]=.59;

    auto diodes=ic(L"Diodes asym\u00e9triques",Ic::diodes,.85,1,.37,.80);
    diodes.knobs[capTap]=1; diodes.knobs[gain]=28; diodes.knobs[drive]=.91;

    auto ota=ic(L"OTA comprim\u00e9e",Ic::lm13700,.62,.92,.04,.77);
    ota.knobs[capTap]=1; ota.knobs[pulse]=.64; ota.knobs[gain]=20; ota.knobs[drive]=.80;

    auto norton=ic(L"Norton mordant",Ic::lm3900,.91,.74,.35,.80);
    norton.knobs[capTap]=1; norton.knobs[pulse]=.73; norton.knobs[gain]=25;
    norton.knobs[drive]=.82; norton.knobs[decayTime]=.092;

    return std::array{
        clean,velvet,ramp,impulse,
        osc(L"NE555 / BJT",TimerKind::ne555),
        osc(L"\u041a\u04201006\u0412\u04181 / rampe",TimerKind::kr1006),
        osc(L"TLC555 / CMOS",TimerKind::tlc555),
        osc(L"NE556 / CONT",TimerKind::ne556),
        bench,sagging,contact,
        echo,ring,fuzz,schmitt,comparator,chopped,diodes,ota,norton
    };
}();

constexpr bool presetControls(P param) noexcept {
    return param!=volume && param!=mute && param!=power && param!=bendHeld;
}

}
