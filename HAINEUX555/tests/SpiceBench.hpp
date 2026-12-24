#pragma once
#include "SpiceReference.hpp"

namespace spice_bench {

struct Stats { double rms, h1, h3, h5; };
inline Stats measure(const SpiceCase& fixture,haineux::AmpModel chip) {
    constexpr double edge=.25e-6;
    constexpr double tau=6.283185307179586;
    const auto periodSamples=static_cast<int>(std::lround(384000*fixture.period));
    const auto rate=periodSamples/fixture.period;
    haineux::OpAmp amp;
    amp.configure(chip,20,rate);
    double sum=0,square=0;
    std::array<double,3> real{},imag{};
    for (int cycle=0;cycle<16;++cycle) for (int i=0;i<periodSamples;++i) {
        const double t=(i+.5)/rate;
        const double high=std::min(std::clamp(t/edge,0.,1.),
                                   std::clamp((2*edge+fixture.width-t)/edge,0.,1.));
        const double out=std::clamp(amp.tick(fixture.low+(fixture.high-fixture.low)*high),
                                    -amp.limit(),amp.limit());
        if (cycle!=15) continue;
        sum+=out; square+=out*out;
        const double phase=tau*i/periodSamples;
        for (unsigned h=0;h<real.size();++h) {
            real[h]+=out*std::cos((2*h+1)*phase);
            imag[h]+=out*std::sin((2*h+1)*phase);
        }
    }
    const auto magnitude=[&](unsigned h){return 2*std::hypot(real[h],imag[h])/periodSamples;};
    return {std::sqrt(square/periodSamples-std::pow(sum/periodSamples,2)),
            magnitude(0),magnitude(1),magnitude(2)};
}

inline bool validate() {
    using namespace haineux;
    constexpr AmpModel previous[]{
        {100,1,.5,13.7,0},{100,3,13,13.5,0},{100,3,1,13.2,0},{89.54,1,.3,10.5,0}
    };
    constexpr const char* names[]{"LM741","TL072","NJM4558","K140UD7"};
    std::array<double,4> oldError{},newError{};
    std::array<unsigned,4> count{};
    const auto db=[](double measured,double reference){return 20*std::log10(measured/reference);};
    for (const auto& fixture : spiceCases) {
        if (fixture.targetHz!=1760 && fixture.targetHz!=7040) continue;
        const auto error=[&](Stats m){
            return std::pow(db(m.rms,fixture.rms),2)+std::pow(.6*db(m.h1,fixture.fundamental),2)
                 + std::pow(.3*db(m.h3,fixture.third),2)+std::pow(.15*db(m.h5,fixture.fifth),2);
        };
        const auto p=fixture.profile;
        const auto old=measure(fixture,previous[p]);
        const auto calibrated=measure(fixture,ampModels[p]);
        oldError[p]+=error(old);
        newError[p]+=error(calibrated);
        if (p==0 && fixture.targetHz==7040 && fixture.high>.4) {
            std::cout << "LM741 7040 Hz pushed (V RMS): " << old.rms << " -> "
                      << calibrated.rms << ", ngspice " << fixture.rms << '\n';
        }
        ++count[p];
    }
    for (unsigned p=0;p<count.size();++p) {
        const auto before=std::sqrt(oldError[p]/(4*count[p]));
        const auto after=std::sqrt(newError[p]/(4*count[p]));
        std::cout << names[p] << " SPICE holdout weighted error: " << before << " -> " << after << " dB\n";
        if (!std::isfinite(after) || after > .35 || (p==0 && after>=before*.5)) return false;
    }
    constexpr double measured[][5]{
        {54.64868344,436.30026750,1738.48434081,6899.48311675,13707.00190061},
        {54.90546464,439.13168127,1755.66438163,7019.00704192,14027.42512751}
    };
    constexpr double targets[]{55,440,1760,7040,14080};
    constexpr double sampleRate=384000;
    double worst=0;
    for (const bool kr : {false,true}) for (unsigned f=0;f<5;++f) {
        Timer555 timer;
        timer.prepare(sampleRate);
        const auto kind=kr ? TimerKind::kr1006 : TimerKind::ne555;
        timer.conditions(9,0,0,false,kind);
        const auto model=rawTimerCalibration(targets[f],kind);
        timer.configure(targets[f]*model.frequencyRatio,.52+model.dutyOffset);
        const int frames=static_cast<int>(sampleRate*.6);
        int first=-1,last=-1,edges=0;
        for (int i=0;i<frames;++i) {
            const auto tick=timer.tick();
            if (!tick.rising || i<frames/4) continue;
            if (first<0) first=i;
            last=i; edges+=tick.rising;
        }
        if (edges<2 || last<=first) return false;
        const double frequency=sampleRate*(edges-1)/(last-first);
        worst=std::max(worst,std::abs(1200*std::log2(frequency/measured[kr][f])));
    }
    std::cout << "RAW timer 9 V reference: worst frequency error " << worst << " cents\n";
    if (worst>=.04) return false;

    const auto amplitude=[](double frequency) {
        AudioDecimator filter;
        double square=0;
        for (int i=0;i<38400;++i) {
            filter.push(std::sin(6.283185307179586*frequency*i/384000));
            if (i>=3840 && i%8==7) square+=std::pow(filter.sample(),2);
        }
        return std::sqrt(2*square/4320);
    };
    const auto pass=amplitude(14080),stop=amplitude(30000);
    std::cout << "Decimator: 14.08 kHz gain " << 20*std::log10(pass)
              << " dB, 30 kHz rejection " << 20*std::log10(stop) << " dB\n";
    return std::abs(20*std::log10(pass)) < .05 && stop < .001;
}
}
