#pragma once
#include "Controls.hpp"
#include "EffectCurves.hpp"
#include <vector>

namespace haineux {

enum class Ic : unsigned { pt2399, ad633, cd4069, cd40106, lm339, cd4066, diodes, lm13700, lm3900, count };
struct IcPanel { const wchar_t* name; const wchar_t* first; const wchar_t* second; const wchar_t* third; };
inline constexpr std::array<IcPanel,static_cast<unsigned>(Ic::count)> icPanels{{
    {L"PT2399 / DELAY",L"TIME",L"FEEDBACK",L"COLOR"},
    {L"AD633 / RING",L"RATE",L"OFFSET",L"CARRIER"},
    {L"CD4069UB / FUZZ",L"DRIVE",L"R. FEEDBACK",L"BIAS"},
    {L"CD40106B / SCHMITT",L"DRIVE",L"BIAS",L"HYST."},
    {L"LM339 / COMPARATOR",L"DRIVE",L"THRESHOLD",L"SLEW"},
    {L"CD4066B / SWITCH",L"RATE",L"DUTY",L"RON"},
    {L"DIODES / CLIP",L"DRIVE",L"ASYMMETRY",L"BIAS"},
    {L"LM13700 / OTA",L"DRIVE",L"IABC",L"DIODES"},
    {L"LM3900 / NORTON",L"DRIVE",L"BIAS",L"COLOR"}
}};

struct EffectParameters { double a,b,c; };
inline EffectParameters effectParameters(Ic ic,double a,double b,double c) noexcept {
    switch (ic) {
    case Ic::pt2399: return {.020+.50*a,std::min(b,.85),900+2600*c};
    case Ic::ad633: return {25+400*a,3*b,4*c};
    case Ic::cd4069: return {.25+1.5*a,2*b,(c-.5)*.6};
    case Ic::cd40106: return {.25+1.5*a,2+b,.2+.4*c};
    case Ic::lm339: return {.25+1.5*a,2.1+.8*b,1.2e-6+7e-6*c};
    case Ic::cd4066: return {57+160*a,.1+.8*b,50+150*c};
    case Ic::diodes: return {.25+1.5*a,2*b,(c-.5)*.6};
    case Ic::lm13700: return {.24*a,50+450*b,c};
    case Ic::lm3900: return {3.8*a,(b-.5)*2.,1000+12000*c};
    default: return {};
    }
}

class IcEffects {
public:
    void prepare(double rate,int factor) {
        fs=rate; fastRate=rate*factor;
        delay.assign(static_cast<std::size_t>(rate*.53)+4,0);
        fastFade=-std::expm1(-1/(.004*fastRate));
        slowFade=-std::expm1(-1/(.004*fs));
        timeSlew=-std::expm1(-1/(.020*fs));
        dcCoef=std::exp(-2*pi*9/fastRate);
        amountFast=amountSlow=0;
        requested=type; switchMix=1;
        resetState();
    }
    void configure(Ic kind,bool enabled,double mix,EffectParameters controls) noexcept {
        requested=kind;
        requestedMix=enabled ? mix : 0.;
        requestedParams=controls;
        if (kind==type) applyControls(controls,requestedMix);
        else if (target==0 && amountFast<1e-8 && amountSlow<1e-8) activate();
    }

    void advanceSwitch() noexcept {
        const double step=std::min(1.,1/(.004*fs));
        if (requested!=type) {
            switchMix=std::max(0.,switchMix-step);
            if (switchMix==0) activate();
        } else {
            switchMix=std::min(1.,switchMix+step);
        }
    }

    Ic currentType() const noexcept { return type; }

private:
    void activate() noexcept {
        type=requested;
        resetState();
        applyControls(requestedParams,requestedMix);
    }
    void applyControls(EffectParameters controls,double mix) noexcept {
        params=controls;
        target=mix;
        switch (type) {
        case Ic::ad633: case Ic::cd4066: phaseStep=params.a/fastRate; break;
        case Ic::lm339:
            up=-std::expm1(-1/(params.c*fastRate));
            down=-std::expm1(-1/(60*470e-12*fastRate));
            break;
        case Ic::lm3900: up=-std::expm1(-2*pi*params.c/fastRate); break;
        case Ic::pt2399:
            delaySamples=params.a*fs;
            if (written==0) delayPosition=delaySamples;
            delayTone=-std::expm1(-2*pi*params.c/fs);
            break;
        default: break;
        }
    }

public:
    // The analog branch runs before decimation. Input volts are taken at the IC input.
    double circuit(double input) noexcept {
        switch (type) {
        case Ic::ad633: return input*(params.b+params.c*std::sin(2*pi*advancePhase()))*.1;
        case Ic::cd4069: return curve(inverterCurves,params.b,input*params.a+params.c);
        case Ic::cd40106: {
            const double gate=input*params.a+params.b;
            if (gate>=2.5+params.c) state=0;
            if (gate<=2.5-params.c) state=5;
            return state;
        }
        case Ic::lm339: {
            const double gate=(input*params.a+2.5+state/47)/(1+1./47);
            const double sink=.5+.5*std::tanh((params.b-gate)/.018);
            const double goal=5/(1+10000./60*sink);
            state+=(goal>state ? up : down)*(goal-state);
            return state;
        }
        case Ic::cd4066: return advancePhase()<params.b ? input*10000/(10000+params.c) : 0.;
        case Ic::diodes: return curve(diodeCurves,params.b,input*params.a+params.c);
        case Ic::lm13700: return curve(otaCurves,params.c,input*params.a/.12)*(params.b/500);
        case Ic::lm3900:
            state+=up*(curve(nortonCurves,0,(input*params.a+params.b)/3.8)-state);
            return state;
        default: return input;
        }
    }
    double processAnalog(double volts) noexcept {
        if (type==Ic::pt2399 || (target==0 && amountFast<1e-8)) return volts;
        amountFast+=fastFade*(target-amountFast);
        // Attenuate the amplifier swing to the IC benches' nominal 1 V input.
        const double input=std::clamp(volts*.1,-3.,3.);
        const auto wet=circuit(input);
        dcState=wet-lastWet+dcCoef*dcState;
        lastWet=wet;
        if (std::abs(dcState)<1e-14) dcState=0;
        // Restore the nominal effect path level after the pad.
        return volts+switchMix*amountFast*(std::clamp(dcState*10,-24.,24.)-volts);
    }
    double processDelay(double volts) noexcept {
        if (type!=Ic::pt2399) return volts;
        if (target==0 && amountSlow<1e-8) {
            written=0;
            delayState=0;
            return volts;
        }
        amountSlow+=slowFade*(target-amountSlow);
        delayPosition+=timeSlew*(delaySamples-delayPosition);
        const auto samples=static_cast<std::size_t>(delayPosition);
        const double fraction=delayPosition-samples;
        double delayed=0;
        if (written>samples) {
            const auto idx=(writePos+delay.size()-samples)%delay.size();
            delayed=delay[idx]*(1-fraction)+delay[(idx+delay.size()-1)%delay.size()]*fraction;
        }
        delayState+=delayTone*(delayed-delayState);
        delay[writePos]=static_cast<float>(std::clamp(volts+params.b*delayState,-32.,32.));
        if (++writePos==delay.size()) writePos=0;
        written=std::min(written+1,delay.size());
        return volts+switchMix*amountSlow*(delayState-volts);
    }

private:
    template<std::size_t N>
    static double curve(const std::array<EffectCurve,N>& curves,double profile,double input) noexcept {
        const double position=(std::clamp(input,-1.,1.)+1)*32;
        const auto left=std::min(static_cast<unsigned>(position),63u);
        const double frac=position-left;
        const auto lo=static_cast<std::size_t>(profile);
        const auto hi=std::min(lo+1,N-1);
        const auto interpolate=[&](std::size_t row) {
            return curves[row][left]+frac*(curves[row][left+1]-curves[row][left]);
        };
        const double y=interpolate(lo);
        return y+(profile-lo)*(interpolate(hi)-y);
    }
    double advancePhase() noexcept {
        const double current=phase;
        phase+=phaseStep;
        if (phase>=1) phase-=1;
        return current;
    }
    void resetState() noexcept {
        phase=0; state=type==Ic::cd40106 || type==Ic::lm339 ? 5 : 0;
        dcState=lastWet=delayState=0;
        writePos=written=0;
    }

    static constexpr double pi=3.141592653589793;
    Ic type=Ic::pt2399,requested=Ic::pt2399;
    EffectParameters params{},requestedParams{};
    double switchMix=1,requestedMix=0;
    std::vector<float> delay;
    std::size_t writePos=0,written=0;
    double fs=48000,fastRate=384000;
    double phase=0,phaseStep=0,state=0,up=0,down=0;
    double target=0,amountFast=0,amountSlow=0,fastFade=0,slowFade=0;
    double dcCoef=0,dcState=0,lastWet=0,delayState=0,delayPosition=0,delaySamples=0,timeSlew=0,delayTone=0;
};

}
