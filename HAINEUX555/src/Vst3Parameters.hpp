#pragma once
#include "Presets.hpp"
#include "pluginterfaces/base/ibstream.h"
#include "pluginterfaces/vst/ivsteditcontroller.h"
#include <atomic>
#include <cwchar>
#include <cstring>

namespace haineux::vst3 {
using namespace Steinberg;
using namespace Steinberg::Vst;

DECLARE_UID(processorId, 0xD555317A, 0x8B4347C9, 0xACC8CE92, 0x5550B8F2)
DECLARE_UID(controllerId, 0xD555317B, 0x8B4347C9, 0xACC8CE92, 0x5550B8F2)

inline constexpr ParamID programId=1000, pitchBendId=1001;
inline constexpr int programCount=static_cast<int>(factoryPresets.size());
inline constexpr int parameterCount=countParams+2;
inline constexpr char pluginName[]="HAINEUX555 MINI";
inline constexpr char version[]="3.1.0";

struct Parameter {
    const wchar_t* name;
    const wchar_t* unit=L"";
    int steps=0;
    bool logarithmic=false;
};

inline constexpr std::array<Parameter,countParams> parameters{{
    {L"Tune",L"st"},{L"Pulse",L"%"},{L"Oscillator Level",L"%"},
    {L"Amp Gain",L"dB"},{L"Amp Bias",L"mV"},{L"Amp Drive",L"%"},
    {L"Amp Tone",L"Hz",0,true},{L"Chaos",L"%"},{L"Temperature",L"C"},
    {L"Age",L"%"},{L"Quality",L"%"},{L"Attack",L"s",0,true},
    {L"Decay",L"s",0,true},{L"Sustain",L"%"},{L"Release",L"s",0,true},
    {L"Volume",L"dB"},{L"Pitch Mode",L"",2},{L"Amplifier",L"",3},
    {L"Oscillator",L"",3},{L"Power",L"",1},{L"Timer On",L"",1},
    {L"Amp On",L"",1},{L"Sag",L"",1},{L"Glitch",L"",1},
    {L"Mute",L"",1},{L"Output Tap",L"",1},{L"Bend Contact",L"",1},
    {L"IC Effect",L"",8},{L"FX On",L"",1},{L"FX Control 1",L"%"},
    {L"FX Control 2",L"%"},{L"FX Control 3",L"%"},{L"FX Mix",L"%"},
    {L"Oscillator Character",L"%"}
}};

inline bool equalId(const char* left,const char* right) noexcept {
    return left && right && std::memcmp(left,right,sizeof(TUID))==0;
}
inline void copyString(TChar* to,const wchar_t* from) noexcept {
    if (!to) return;
    unsigned i=0;
    for (;i<127 && from[i];++i) to[i]=static_cast<TChar>(from[i]);
    to[i]=0;
}
inline double normal(double x) noexcept {
    return std::isfinite(x) ? std::clamp(x,0.,1.) : 0.;
}
inline bool validParameter(ParamID id) noexcept {
    return id<countParams || id==programId || id==pitchBendId;
}
inline double toPlain(ParamID id,double value) noexcept {
    const auto x=normal(value);
    if (id==programId) return std::round(x*(programCount-1));
    if (id==pitchBendId) return x*4-2;
    if (id>=countParams) return x;
    const auto range=ranges[id];
    const auto& spec=parameters[id];
    if (spec.steps) return std::round(range.low+x*(range.high-range.low));
    if (spec.logarithmic) return range.low*std::pow(range.high/range.low,x);
    return range.low+x*(range.high-range.low);
}
inline double toNormal(ParamID id,double plain) noexcept {
    if (id==programId) return normal(plain/(programCount-1));
    if (id==pitchBendId) return normal((plain+2)/4);
    if (id>=countParams) return normal(plain);
    const auto range=ranges[id];
    const double value=limit(static_cast<P>(id),plain);
    return parameters[id].logarithmic ? std::log(value/range.low)/std::log(range.high/range.low)
                                     : (value-range.low)/(range.high-range.low);
}

struct Patch {
    Values knobs=defaults();
    int program=0;
    double pitchBend=0;
    double get(ParamID id) const noexcept {
        if (id==programId) return toNormal(id,program);
        if (id==pitchBendId) return toNormal(id,pitchBend);
        return id<countParams ? toNormal(id,knobs[id]) : 0.;
    }
    void set(ParamID id,double value) noexcept {
        const double plain=toPlain(id,value);
        if (id==programId) {
            program=static_cast<int>(plain);
            for (unsigned i=0;i<knobs.size();++i)
                if (presetControls(static_cast<P>(i))) knobs[i]=factoryPresets[program].knobs[i];
        } else if (id==pitchBendId) {
            pitchBend=plain;
        } else if (id<countParams) {
            knobs[id]=plain;
        }
    }
};

// Fixed little-endian state for Windows. Transient pitch bend stays with the
// performance; only the selected program and switch/knob values are recalled.
inline bool writeState(IBStream* stream,const Patch& patch) noexcept {
    if (!stream) return false;
    int32 versionAndProgram[]{0x48353535,1,patch.program};
    auto values=patch.knobs;
    for (auto block : {std::pair<void*,int32>{versionAndProgram,sizeof versionAndProgram},
                       {values.data(),static_cast<int32>(sizeof values)}}) {
        int32 written=0;
        if (stream->write(block.first,block.second,&written)!=kResultOk || written!=block.second) return false;
    }
    return true;
}
inline bool readState(IBStream* stream,Patch& patch) noexcept {
    if (!stream) return false;
    int32 header[3]{}, count=0;
    if (stream->read(header,sizeof header,&count)!=kResultOk || count!=sizeof header ||
        header[0]!=0x48353535 || header[1]!=1) return false;
    Patch next;
    if (stream->read(next.knobs.data(),sizeof next.knobs,&count)!=kResultOk ||
        count!=sizeof next.knobs) return false;
    next.program=std::clamp(header[2],0,programCount-1);
    for (unsigned i=0;i<countParams;++i) next.knobs[i]=limit(static_cast<P>(i),next.knobs[i]);
    patch=next;
    return true;
}

class PatchExchange {
public:
    PatchExchange() noexcept { publish(Patch{}); }
    void publish(const Patch& p) noexcept {
        revision.fetch_add(1);
        for (unsigned i=0;i<countParams;++i) vals[i].store(p.knobs[i]);
        program.store(p.program);
        bend.store(p.pitchBend);
        revision.fetch_add(1);
    }
    bool read(Patch& patch,unsigned& version) const noexcept {
        const auto start=revision.load();
        if (start&1) return false;
        Patch next;
        for (unsigned i=0;i<countParams;++i) next.knobs[i]=vals[i].load();
        next.program=program.load();
        next.pitchBend=bend.load();
        if (start!=revision.load()) return false;
        version=start;
        patch=next;
        return true;
    }
    unsigned latest() const noexcept { return revision.load(); }
private:
    std::array<std::atomic<double>,countParams> vals{};
    std::atomic<double> bend{0};
    std::atomic<int> program{0};
    std::atomic<unsigned> revision{0};
};

}
