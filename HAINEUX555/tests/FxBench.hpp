#pragma once
#include <iomanip>
#include <string>

namespace fx_bench {
using namespace haineux;
constexpr double tau=6.283185307179586;

struct Reference {
    Ic ic;
    const char* name;
    EffectParameters controls;
    double inputPeak,referenceRms;
};
constexpr Reference cases[]{
    {Ic::ad633,"AD633-offset0",{125,0,2},1,.100005},
    {Ic::ad633,"AD633-offset1.5",{125,1.5,2},1,.145767},
    {Ic::ad633,"AD633-offset3",{125,3,2},1,.234502},
    {Ic::cd4069,"CD4069UB-Rf100k",{1,0,0},1,.587791},
    {Ic::cd4069,"CD4069UB-Rf470k",{1,1,0},1,1.591037},
    {Ic::cd4069,"CD4069UB-Rf1Meg",{1,2,0},1,1.841120},
    {Ic::cd40106,"CD40106B-bias2",{1,2,.4},1,2.304427},
    {Ic::cd40106,"CD40106B-bias2.5",{1,2.5,.4},1,2.499031},
    {Ic::cd40106,"CD40106B-bias3",{1,3,.4},1,2.302264},
    {Ic::lm339,"LM339-threshold2.1",{1,2.1,4.7e-6},1,2.403933},
    {Ic::lm339,"LM339-threshold2.5",{1,2.5,4.7e-6},1,2.474367},
    {Ic::lm339,"LM339-threshold2.9",{1,2.9,4.7e-6},1,2.361181},
    {Ic::cd4066,"CD4066B-duty20",{137,.2,125},1,.312936},
    {Ic::cd4066,"CD4066B-duty50",{137,.5,125},1,.493067},
    {Ic::cd4066,"CD4066B-duty75",{137,.75,125},1,.604411},
    {Ic::diodes,"Diodes-1plus-1moins",{1,0,0},1,.390858},
    {Ic::diodes,"Diodes-1plus-2moins",{1,1,0},1,.505219},
    {Ic::diodes,"Diodes-1plus-3moins",{1,2,0},1,.534946},
    {Ic::lm13700,"LM13700-I50-D0",{1,50,0},.005,.034077},
    {Ic::lm13700,"LM13700-I500-D0",{1,500,0},.12,4.146330},
    {Ic::lm13700,"LM13700-I500-D500",{1,500,1},.12,.752274},
    {Ic::lm3900,"LM3900-V0.4",{.4,0,1e6},1,.256520},
    {Ic::lm3900,"LM3900-V2.1",{2.1,0,1e6},1,1.346732},
    {Ic::lm3900,"LM3900-V3.8",{3.8,0,1e6},1,2.150643}
};

inline bool compare(bool csv) {
    constexpr double rate=48000;
    constexpr int factor=8, total=96000, start=3840;
    double worst=0;
    if (csv) std::cout << "case,input_hz,input_peak_v,output_rms_ac_v,spice_rms_ac_v,delta_db,seed,status\n";
    for (const auto& reference : cases) {
        IcEffects fx;
        fx.prepare(rate,factor);
        fx.configure(reference.ic,true,1,reference.controls);
        double sum=0,square=0;
        for (int i=0;i<total;++i) {
            const double value=fx.circuit(reference.inputPeak*std::sin(tau*440*i/(rate*factor)));
            if (i>=start) {sum+=value; square+=value*value;}
        }
        const double count=total-start;
        const double rms=std::sqrt(std::max(0.,square/count-std::pow(sum/count,2)));
        const double db=20*std::log10(rms/reference.referenceRms);
        if (!std::isfinite(db)) return false;
        worst=std::max(worst,std::abs(db));
        if (csv) std::cout << reference.name << ",440," << reference.inputPeak << ',' << rms << ','
                           << reference.referenceRms << ',' << db << ",555,compared\n";
    }
    if (!csv) std::cout << "24 IC checks against SPICE, largest AC RMS delta " << worst << " dB\n";
    return worst<2;
}

inline bool validate() {
    // At 100% wet an impulse returns at the delay time and again through feedback.
    IcEffects echo;
    echo.prepare(48000,8);
    echo.configure(Ic::pt2399,true,1,{.120,.4,2200});
    for (int i=0;i<12000;++i) echo.processDelay(0);
    double early=0,first=0,second=0;
    for (int i=0;i<12000;++i) {
        const auto v=std::abs(echo.processDelay(i==0 ? 1 : 0));
        if (i<5760) early=std::max(early,v);
        else if (i<11520) first=std::max(first,v);
        else second=std::max(second,v);
    }
    if (early>.001 || first<.1 || second<.01 || first<second) return false;

    std::array<float,256> block{};
    unsigned renders=0;
    for (double rate : {44100.,48000.,96000.}) {
        for (unsigned ic=0;ic<icPanels.size();++ic) {
            for (double freq : {55.,440.,1760.,7040.,14080.}) {
                for (double corner : {0.,.5,1.}) {
                    for (auto tap : {Output::out,Output::cap}) {
                        Voice voice;
                        voice.prepare(rate);
                        auto p=defaults();
                        p[fxType]=ic; p[fxOn]=1;
                        p[fxTime]=p[fxFeedback]=p[fxColor]=p[fxMix]=corner;
                        p[drive]=corner; p[gain]=12+14*corner;
                        const auto pitch=69+12*std::log2(freq/440);
                        const auto note=std::clamp(static_cast<int>(std::round(pitch)),0,127);
                        p[tune]=pitch-note;
                        voice.setParameters(p);
                        voice.noteOn(note);
                        for (const int len : {13,256,256,67}) {
                            voice.render(block.data(),len,tap);
                            for (int i=0;i<len;++i)
                                if (!std::isfinite(block[i]) || std::abs(block[i])>.951f) return false;
                        }
                        ++renders;
                    }
                }
            }
        }
    }

    Voice dry,bypass;
    dry.prepare(48000);
    bypass.prepare(48000);
    dry.noteOn(69);
    bypass.noteOn(69);
    auto p=defaults();
    std::array<float,256> compareBlock{};
    for (unsigned ic=0;ic<icPanels.size();++ic) {
        p[fxType]=ic;
        p[fxOn]=(ic%2==0);
        p[fxMix]=0;
        bypass.setParameters(p);
        dry.render(block.data(),static_cast<int>(block.size()),Output::out);
        bypass.render(compareBlock.data(),static_cast<int>(compareBlock.size()),Output::out);
        if (block!=compareBlock) return false;
    }

    IcEffects transition;
    transition.prepare(48000,8);
    transition.configure(Ic::cd4069,true,.8,{1,2,0});
    for (int i=0;i<2000;++i) {
        transition.advanceSwitch();
        for (int j=0;j<8;++j) transition.processAnalog(1.0);
    }
    transition.configure(Ic::ad633,true,.8,{125,0,2});
    for (int i=0;i<190;++i) transition.advanceSwitch();
    if (transition.currentType()!=Ic::cd4069) return false;
    for (int i=0;i<8;++i) transition.advanceSwitch();
    if (transition.currentType()!=Ic::ad633) return false;
    std::cout << renders << " IC integration combinations, bypass, echo tail and model transition passed\n";
    return true;
}
}
