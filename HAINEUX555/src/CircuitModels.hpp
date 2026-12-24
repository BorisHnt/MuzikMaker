#pragma once
#include <algorithm>
#include <array>
#include <cmath>

namespace haineux {

struct AmpModel {
    double openLoopDb;
    double gbwMHz;
    double slewVPerUs;
    double swingVolts;
    double offsetVolts;
};

// Gain-bandwidth and slew fitted to the LM741 and NJM4558 SPICE
// controls. TL072 retains the nominal dynamic parameters. K140UD7 uses the campaign's dominant-pole envelope.
inline constexpr std::array<AmpModel,4> ampModels{{
    {100, .85954, .32073, 13.7, .0011},
    {100, 3, 13, 13.5, .0000115},
    {100, 2.98945, 1.11782, 13.2, -.00605},
    {89.54, 1, .3, 10.5, 0}
}};

class OpAmp {
public:
    void reset() noexcept { voltage=0; }
    void configure(AmpModel chip,double gain,double rate) noexcept {
        amplifierGain=gain/(1+gain/std::pow(10.,chip.openLoopDb/20));
        offset=chip.offsetVolts;
        increment=chip.slewVPerUs*1e6/rate;
        poleRate=6.283185307179586*chip.gbwMHz*1e6/(std::max(1.,gain)*rate);
        poleStep=-std::expm1(-poleRate);
        slewBoundary=increment/poleRate;
        swing=chip.swingVolts;
    }
    double tick(double input) noexcept {
        const double error=(input+offset)*amplifierGain-voltage;
        const double magnitude=std::abs(error);
        if (magnitude<=slewBoundary) {
            voltage+=poleStep*error;
        } else {
            const double slewTime=(magnitude-slewBoundary)/increment;
            const double distance=slewTime>=1 ? increment
                : increment*slewTime-slewBoundary*std::expm1(-poleRate*(1-slewTime));
            voltage+=std::copysign(distance,error);
        }
        return voltage;
    }
    double limit(double railFraction=1) const noexcept {
        return swing*std::clamp(railFraction,.35,1.);
    }
private:
    double voltage=0,amplifierGain=1,offset=0,increment=1,poleRate=1,poleStep=.632,slewBoundary=1,swing=13;
};

enum class TimerKind : unsigned { ne555, kr1006, tlc555, ne556, count };

struct TimerModel {
    const wchar_t* name;
    const wchar_t* circuit;
    double outLow, outHigh, discharge;
    double staticLoad, edgeLoad;
    double dutyBias, characterDischarge, riseTime, fallTime;
};

// Nominal voltage endpoints at 9 V. The first two profiles follow the local
// SPICE benches. TLC555 and the NE556 application use topology-based estimates.
// The last four fields define deliberate, optional exaggerations.
inline constexpr std::array<TimerModel,static_cast<unsigned>(TimerKind::count)> timerModels{{
    {L"NE555",L"BJT / FRONTS MOUS",.0185,7.98,.0190998,.006,.003,-.085,.06,19e-6,2.1e-6},
    {L"\u041a\u04201006\u0412\u04181",L"ALFA / RAMPE ASYM.",.1,8.5,.019062,.006,.002,.22,.48,2.2e-6,6.8e-6},
    {L"TLC555",L"CMOS / PULSE FIN",.012,8.96,.008,.00025,.0002,-.26,0,0,0},
    {L"NE556",L"DOUBLE / CONT",.0185,7.98,.0190998,.009,.004,0,.035,3e-6,2e-6}
}};

struct TimerCalibration { double frequencyRatio, dutyOffset; };

inline TimerCalibration rawTimerCalibration(double frequency,TimerKind kind) noexcept {
    if (kind==TimerKind::tlc555) return {1,0};
    const bool kr=kind==TimerKind::kr1006;
    constexpr double targets[]{55,440,1760,7040,14080};
    constexpr double bjtHz[]{54.64868344,436.30026750,1738.48434081,6899.48311675,13707.00190061};
    constexpr double krHz[]{54.90546464,439.13168127,1755.66438163,7019.00704192,14027.42512751};
    constexpr double bjtDuty[]{.520916518,.520800650,.520523227,.520045783,.519720145};
    constexpr double krDuty[]{.522600554,.522591767,.522608083,.522608613,.522592681};
    const auto& measuredHz=kr ? krHz : bjtHz;
    const auto& measuredDuty=kr ? krDuty : bjtDuty;
    unsigned right=1;
    while (right<4 && frequency>targets[right]) ++right;
    const auto left=right-1;
    const double position=std::log(std::clamp(frequency,targets[left],targets[right])/targets[left])
        /std::log(targets[right]/targets[left]);
    const double ratio=measuredHz[left]/targets[left];
    return {ratio+position*(measuredHz[right]/targets[right]-ratio),
            measuredDuty[left]+position*(measuredDuty[right]-measuredDuty[left])-.52};
}
}
