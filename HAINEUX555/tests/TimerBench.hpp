#pragma once

namespace timer_bench {
using namespace haineux;
constexpr double tau=6.283185307179586, sampleRate=48000;

struct Metrics { double secondRatio, sidebandVolts; };

inline Metrics measure(TimerKind kind,double character,Output tap) {
    Voice voice;
    voice.prepare(sampleRate);
    auto p=defaults();
    p[timerProfile]=static_cast<unsigned>(kind);
    p[timerCharacter]=character;
    p[pulse]=.5;
    voice.setParameters(p);
    voice.noteOn(69);
    std::array<float,480> samples{}, probe{};
    for (int warm=0;warm<60;++warm)
        voice.render(samples.data(),static_cast<int>(samples.size()),tap,probe.data());
    constexpr std::array<double,4> frequencies{440,880,434,446};
    std::array<double,4> real{},imag{};
    for (int block=0;block<100;++block) {
        voice.render(samples.data(),static_cast<int>(samples.size()),tap,probe.data());
        for (unsigned i=0;i<probe.size();++i) {
            const double time=(block*probe.size()+i)/sampleRate;
            for (unsigned j=0;j<frequencies.size();++j) {
                real[j]+=probe[i]*std::cos(tau*frequencies[j]*time);
                imag[j]+=probe[i]*std::sin(tau*frequencies[j]*time);
            }
        }
    }
    const auto magnitude=[&](unsigned i){return 2*std::hypot(real[i],imag[i])/sampleRate;};
    return {magnitude(1)/magnitude(0),magnitude(2)+magnitude(3)};
}

inline bool validate(bool csv=false) {
    constexpr const char* names[]{"NE555","KR1006VI1","TLC555","NE556"};
    std::array<double,4> strong{};
    if (csv) std::cout << "timer,tap,character,note_hz,h2_over_h1,sideband_434_plus_446_v\n";
    for (unsigned i=0;i<timerModels.size();++i) {
        for (const auto tap : {Output::out,Output::cap}) {
            for (double character : {0.,.65,1.}) {
                const auto metrics=measure(static_cast<TimerKind>(i),character,tap);
                if (!std::isfinite(metrics.secondRatio) || !std::isfinite(metrics.sidebandVolts)) return false;
                if (csv) {
                    std::cout << names[i] << ',' << (tap==Output::out ? "OUT" : "CAP") << ',' << character
                              << ",440," << metrics.secondRatio << ',' << metrics.sidebandVolts << '\n';
                }
                if (tap==Output::out && character==1) strong[i]=metrics.secondRatio;
                if (i==static_cast<unsigned>(TimerKind::ne556) && tap==Output::out) {
                    if (character==0 && metrics.sidebandVolts>.02) return false;
                    if (character==1 && metrics.sidebandVolts<.15) return false;
                    if (!csv && character==1)
                        std::cout << "NE556 6 Hz coupling, two nearest sidebands " << metrics.sidebandVolts << " V\n";
                }
            }
        }
    }
    if (!csv) {
        std::cout << "Character 100%, OUT H2/H1:";
        for (auto ratio : strong) std::cout << ' ' << ratio;
        std::cout << '\n';
    }
    return strong[2]>strong[1]+.05 && strong[1]>strong[0]+.10;
}
}
