#pragma once
#include "Controls.hpp"
#include "CircuitModels.hpp"
#include "AudioDecimator.hpp"
#include "IcEffects.hpp"
#include <algorithm>
#include <array>
#include <cmath>

namespace haineux {
struct TimerSample { double out; double cap; int rising; };

class Timer555 {
public:
    Timer555() noexcept { update(); }
    void prepare(double rate) noexcept { sampleRate = rate; reset(); configure(frequency, duty); }
    void reset() noexcept { voltage=0; high=true; outVoltage=outHigh; }
    void configure(double hz, double pulse) noexcept {
        frequency = std::clamp(hz, 1.0, sampleRate * 0.4);
        duty = std::clamp(pulse, 0.05, 0.95);
        update();
    }
    void conditions(double volts,double offset,double leak,bool locked,TimerKind type,
                    double character=0,double dutyMod=0) noexcept {
        supply=volts; shift=offset; leakage=leak; lock=locked;
        kind=type; stylization=character; modulation=dutyMod;
        update();
    }
    TimerSample tick() noexcept {
        double remaining = 1.0 / sampleRate;
        double outIntegral = 0.0, capIntegral = 0.0;
        int rising = 0;
        for (int segment = 0; segment < 4 && remaining > 0; ++segment) {
            const auto target = high ? chargeTarget : dischargeTarget;
            const auto threshold = high ? upper : lower;
            const auto tau = high ? chargeTau : dischargeTau;
            const bool already = high ? voltage >= threshold : voltage <= threshold;
            const bool attainable = high ? target > threshold : target < threshold;
            const auto timeToEdge = already ? 0.0 : attainable
                ? tau * std::log((voltage - target) / (threshold - target)) : remaining + 1.0;
            const bool crosses = timeToEdge <= remaining;
            const auto interval = crosses ? timeToEdge : remaining;
            const auto falloff = -std::expm1(-interval / tau);
            outIntegral += integrateOut(interval);
            capIntegral += target * interval + (voltage - target) * tau * falloff;
            voltage += (target - voltage) * falloff;
            remaining -= interval;
            if (crosses) {
                high = !high;
                if (high) ++rising;
            }
        }
        // Bounded fallback for extreme transients when thresholds shift between samples.
        if (remaining > 0) {
            outIntegral += integrateOut(remaining);
            capIntegral += voltage * remaining;
        }
        return {outIntegral * sampleRate, capIntegral * sampleRate, rising};
    }
    double getFrequency() const noexcept { return frequency; }
private:
    double integrateOut(double interval) noexcept {
        const double target=high ? outHigh : outLow;
        const double tau=high ? riseTau : fallTau;
        if (tau<=0) {
            outVoltage=target;
            return target*interval;
        }
        const double start=outVoltage-target;
        const double decay=-std::expm1(-interval/tau);
        outVoltage-=start*decay;
        return target*interval+start*tau*decay;
    }

    void update() noexcept {
        const auto& model=timerModels[static_cast<unsigned>(kind)];
        upper=std::clamp(supply*2/3+shift,supply*.42,supply*.86);
        lower=upper*.5;
        chargeTarget=supply/(1+leakage);
        const double nominalDischarge=model.discharge+stylization*model.characterDischarge;
        dischargeTarget=nominalDischarge*supply/9/(1+leakage);
        outHigh=model.outHigh*supply/9;
        outLow=model.outLow*supply/9;
        riseTau=model.riseTime*stylization;
        fallTau=model.fallTime*stylization;
        const double dutyAmount=4*duty*(1-duty);
        const double shape=std::clamp(duty+dutyAmount*(stylization*model.dutyBias+modulation),.05,.95);
        double up=std::log(2.0), down=std::log((6-nominalDischarge)/(3-nominalDischarge));
        if(lock && leakage<.22 && chargeTarget>upper+.01) {
            up=std::log((chargeTarget-lower)/(chargeTarget-upper));
            down=std::log((upper-dischargeTarget)/(lower-dischargeTarget));
        }
        chargeTau=shape/(frequency*up*(1+leakage));
        dischargeTau=(1-shape)/(frequency*down*(1+leakage));
        // Compensate ordinary leakage in LOCKED. A short can still stop the timer.
        if(lock && leakage<.22 && chargeTarget>upper+.01) {
            chargeTau*=1+leakage;
            dischargeTau*=1+leakage;
        }
    }
    double sampleRate=48000, frequency=440, duty=.5, voltage=0, chargeTau=0, dischargeTau=0;
    double supply=9,shift=0,leakage=0,upper=6,lower=3,chargeTarget=9,dischargeTarget=.0191;
    double outHigh=8.5,outLow=.1,outVoltage=8.5,riseTau=0,fallTau=0,stylization=0,modulation=0;
    bool high=true,lock=true;
    TimerKind kind=TimerKind::kr1006;
};

enum class Output { out, cap };

class Voice {
public:
    void prepare(double rate) {
        effects.prepare(rate,ampSteps);
        couplingTimer.prepare(rate);
        couplingVoltage=0;
        fs=rate; timer.prepare(rate*ampSteps); count=0; stage=Stage::idle;
        env=previousInput=previousDc=capMix=ampState=toneState=0; amplifier.reset(); decimator.reset();
        ampMix=1; phase=0; clipped=false;
        outputGain=0; velocityGain=velocityTarget=1; rail=9; contact=0; sinceControl=0;
        random=555;
        dc = std::exp(-2*pi*12/(fs*ampSteps));
        smooth = -std::expm1(-1/(.004*fs));
        railSmooth = -std::expm1(-1/(.014*fs));
        cached.fill(-1e9); setParameters(v); updateCircuit(false);
    }
    void setParameters(const Values& input) noexcept {
        if(input==cached) return;
        for(unsigned i=0;i<countParams;++i) v[i]=limit(static_cast<P>(i),input[i]);
        cached=v;
        attackStep=1/(v[attackTime]*fs);
        decayStep=(1-v[sustain])/(v[decayTime]*fs);
        releaseFactor=std::exp(-10/(v[releaseTime]*fs));
        const auto ic=static_cast<Ic>(static_cast<unsigned>(v[fxType]));
        effects.configure(ic,v[fxOn]>.5,v[fxMix],effectParameters(ic,v[fxTime],v[fxFeedback],v[fxColor]));
        const auto& chip=ampModels[static_cast<unsigned>(v[ampProfile])];
        amplifier.configure(chip,std::pow(10.,v[gain]/20),fs*ampSteps);
        master=1.5*std::pow(10.,v[volume]/20)/16;
        toneCoef=-std::expm1(-2*pi*std::min(v[tone],fs*.45)/fs);
        if(!powered() && wasPowered) {timer.reset();couplingTimer.reset();couplingVoltage=0;rail=9;contact=0;}
        wasPowered=powered();
        if (timerKind()==TimerKind::ne556) couplingTimer.configure(6+18*v[chaos],.58);
        retune();
    }
    void setVelocity(double velocity) noexcept {
        velocityTarget=.2+.8*(std::isfinite(velocity) ? std::clamp(velocity,0.,1.) : 1.);
    }
    void setBend(double semitones) noexcept {
        bend=std::isfinite(semitones)?std::clamp(semitones,-2.,2.):0;
        retune();
    }
    void setPulse(double ratio) noexcept {auto p=v;p[pulse]=ratio;setParameters(p);}
    void noteOn(int note) noexcept {
        if(note<0||note>127) return;
        const bool start=count==0;
        erase(note); notes[count++]=note;
        if(start) {timer.reset();stage=Stage::attack;}
        retune();
    }
    void noteOff(int note) noexcept {erase(note);if(count)retune();else stage=Stage::release;}
    void allNotesOff() noexcept {count=0;stage=Stage::release;}
    int activeNote() const noexcept {return count?notes[count-1]:-1;}
    double frequency() const noexcept {return timer.getFrequency();}
    double railVoltage() const noexcept {return rail;}
    bool glitching() const noexcept {return contact>0;}
    bool clippingNow() const noexcept {return clipped;}
    void render(float* samples,int length,Output source,float* probe=nullptr) noexcept {
        for(int i=0;i<length;++i) {
            if(++sinceControl>=16){sinceControl=0;updateCircuit();}
            effects.advanceSwitch();
            if (powered() && timerKind()==TimerKind::ne556 && v[timerCharacter]>0) {
                const double control=couplingTimer.tick().cap;
                couplingVoltage+=smooth*(std::clamp((control-4.5)/1.5,-1.,1.)-couplingVoltage);
            }
            const bool running=powered();
            const double tap=source==Output::cap ? 1. : 0.;
            capMix+=smooth*(tap-capMix);
            const double inputScale=v[level]*(.012 + .118*v[drive]);
            const double ceiling=amplifier.limit(v[sag]>.5 ? rail/9. : 1.);
            clipped=false;
            ampMix+=smooth*((v[ampOn]>.5 ? 1. : 0.)-ampMix);
            double probeAverage=0;
            for (int step=0;step<ampSteps;++step) {
                const auto sample=running ? timer.tick() : TimerSample{0,0,0};
                const double mixed=sample.out+capMix*(sample.cap-sample.out);
                const double filtered=mixed-previousInput+dc*previousDc;
                previousInput=mixed;
                previousDc=std::abs(filtered)<1e-12 ? 0. : filtered;
                const double input=filtered*inputScale;

                probeAverage+=source==Output::cap ? sample.cap : sample.out;
                ampState=amplifier.tick(input+v[bias]);
                clipped |= v[ampOn] > .5 && std::abs(ampState) > ceiling;
                const double dry=input*20;
                decimator.push(effects.processAnalog(dry+ampMix*(std::clamp(ampState,-ceiling,ceiling)-dry)));
            }
            if (probe) probe[i]=static_cast<float>(probeAverage/ampSteps);
            toneState+=toneCoef*(decimator.sample()-toneState);
            if(std::abs(toneState)<1e-12) toneState=0;
            advanceEnvelope();
            const double on=powered()&&v[mute]<.5?master:0;
            outputGain+=smooth*(on-outputGain);
            velocityGain+=smooth*(velocityTarget-velocityGain);
            const double output=effects.processDelay(toneState*env*velocityGain);
            samples[i]=static_cast<float>(std::clamp(output*outputGain, -.95, .95));
        }
    }
private:
    static constexpr int ampSteps=AudioDecimator::factor;
    static constexpr double pi=3.141592653589793;
    enum class Stage {idle,attack,decay,sustain,release};
    TimerKind timerKind() const noexcept {
        return static_cast<TimerKind>(static_cast<unsigned>(v[timerProfile]));
    }
    bool powered() const noexcept{return v[power]>.5&&v[timerOn]>.5;}
    void erase(int n) noexcept {
        for(int i=0;i<count;++i)if(notes[i]==n){for(int j=i+1;j<count;++j)notes[j-1]=notes[j];--count;return;}
    }
    void retune() noexcept {
        if(count) {
            const double nominal=440*std::exp2((notes[count-1]-69+bend+v[tune])/12);
            const auto nominalSettings=v[pitchMode]>=1.5
                ? rawTimerCalibration(nominal,timerKind()) : TimerCalibration{1,0};
            timer.configure(std::min(nominal*nominalSettings.frequencyRatio,fs*.4),
                            v[pulse]+nominalSettings.dutyOffset);
        }
    }
    void updateCircuit(bool advance=true) noexcept {
        const double age=v[aging], poor=1-v[quality], heat=(v[temperature]-25)/100;
        const double r=v[sag]>.5?22+10*v[chaos]:.1+3*poor;
        const auto kind=timerKind();
        const auto& model=timerModels[static_cast<unsigned>(kind)];
        const double character=v[timerCharacter];
        const double load=.006+character*(model.staticLoad-.006+model.edgeLoad*(.4+v[chaos]));
        const double current=load+std::min(std::abs(ampState),amplifier.limit())*(v[ampOn]>.5?.009:0);
        rail+=std::min(1.,16*railSmooth)*(std::max(3.,9-r*current)-rail);
        if (advance) {
            random ^= random<<13; random ^= random>>17; random ^= random<<5;
            if(contact>0) contact=std::max(0,contact-16);
            else if(v[glitch]>.5&&(random/4294967296.)<(1+v[chaos]*12+poor*4)*16/fs)
                contact=static_cast<int>(fs*(.00035+.002*v[chaos]));
        }
        const double leak=.004*age+.013*poor + ((v[bendHeld]>.5||contact>0)?3.0:0.);
        const auto lfo=std::sin(phase);if (advance) phase+=2*pi*7*16/fs;if(phase>2*pi)phase-=2*pi;
        const double shift=.18*heat+.3*age+.18*poor+.55*v[chaos]*lfo;
        const double coupled=kind==TimerKind::ne556 ? character*couplingVoltage : 0.;
        timer.conditions(rail,shift+.85*coupled,leak,v[pitchMode]<.5,kind,character,.31*coupled);
    }
    void advanceEnvelope() noexcept {
        switch(stage) {
         case Stage::idle: break;
         case Stage::attack: env=std::min(1.,env+attackStep);if(env>=1)stage=Stage::decay;break;
         case Stage::decay: env=std::max(v[sustain],env-decayStep);if(env<=v[sustain])stage=Stage::sustain;break;
         case Stage::sustain: env+=smooth*(v[sustain]-env);break;
         case Stage::release: env*=releaseFactor;if(env<1e-10){env=0;stage=Stage::idle;}break;
        }
    }
    Timer555 timer,couplingTimer;
    double couplingVoltage=0;
    OpAmp amplifier;
    AudioDecimator decimator;
    IcEffects effects;
    std::array<int,128> notes{};
    Values v=defaults(),cached{};
    int count=0,sinceControl=0,contact=0;
    std::uint32_t random=555;
    Stage stage=Stage::idle;
    bool wasPowered=true,clipped=false;
    double fs=48000,bend=0,env=0,phase=0,rail=9,previousInput=0,previousDc=0;
    double capMix=0,ampMix=1,ampState=0,toneState=0,outputGain=0;
    double dc=0,smooth=0,railSmooth=0,attackStep=0,decayStep=0,releaseFactor=0;
    double master=0,toneCoef=0,velocityGain=1,velocityTarget=1;
};
}
