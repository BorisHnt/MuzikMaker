#include "Mini.hpp"
#include "Vst3Parameters.hpp"
#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "pluginterfaces/vst/ivstcomponent.h"
#include "pluginterfaces/vst/ivstevents.h"
#include "pluginterfaces/vst/ivstmidicontrollers.h"
#include "pluginterfaces/vst/ivstparameterchanges.h"
#include "pluginterfaces/vst/ivstunits.h"
#include "pluginterfaces/vst/vstspeaker.h"
#include <limits>
#include <new>
#include <string>

namespace haineux::vst3 {
namespace {
class References {
public:
    uint32 add() noexcept { return ++refs; }
    uint32 drop() noexcept { return --refs; }
private:
    std::atomic<uint32> refs{1};
};

class Processor final : public IComponent, public IAudioProcessor {
public:
    tresult PLUGIN_API queryInterface(const TUID id,void** object) override {
        if (!object) return kInvalidArgument;
        *object=nullptr;
        if (equalId(id,IComponent_iid) || equalId(id,IPluginBase_iid) || equalId(id,FUnknown_iid))
            *object=static_cast<IComponent*>(this);
        else if (equalId(id,IAudioProcessor_iid)) *object=static_cast<IAudioProcessor*>(this);
        if (!*object) return kNoInterface;
        addRef();
        return kResultOk;
    }
    uint32 PLUGIN_API addRef() override { return refs.add(); }
    uint32 PLUGIN_API release() override {
        const auto count=refs.drop();
        if (!count) delete this;
        return count;
    }

    tresult PLUGIN_API initialize(FUnknown*) override { return kResultOk; }
    tresult PLUGIN_API terminate() override { return kResultOk; }
    tresult PLUGIN_API getControllerClassId(TUID id) override {
        std::memcpy(id,controllerId,sizeof(TUID));
        return kResultOk;
    }
    tresult PLUGIN_API setIoMode(IoMode) override { return kResultOk; }

    int32 PLUGIN_API getBusCount(MediaType type,BusDirection direction) override {
        return (type==kEvent && direction==kInput) || (type==kAudio && direction==kOutput) ? 1 : 0;
    }
    tresult PLUGIN_API getBusInfo(MediaType type,BusDirection direction,int32 index,BusInfo& info) override {
        if (index!=0 || getBusCount(type,direction)==0) return kInvalidArgument;
        info={};
        info.mediaType=type;
        info.direction=direction;
        info.channelCount=type==kEvent ? 16 : SpeakerArr::getChannelCount(arrangement);
        info.busType=kMain;
        info.flags=BusInfo::kDefaultActive;
        copyString(info.name,type==kEvent ? L"MIDI In" : L"Main Out");
        return kResultOk;
    }
    tresult PLUGIN_API getRoutingInfo(RoutingInfo&,RoutingInfo&) override { return kNotImplemented; }
    tresult PLUGIN_API activateBus(MediaType type,BusDirection direction,int32 index,TBool) override {
        return index==0 && getBusCount(type,direction)>0 ? kResultOk : kInvalidArgument;
    }
    tresult PLUGIN_API setActive(TBool value) override {
        if (value) {
            try {
                voice.prepare(rate);
            } catch (...) {
                active=false;
                return kOutOfMemory;
            }
            voice.setParameters(patch.knobs);
            voice.setBend(patch.pitchBend);
        } else {
            voice.allNotesOff();
        }
        active=value!=0;
        held.fill(0);
        return kResultOk;
    }
    tresult PLUGIN_API setState(IBStream* stream) override {
        Patch next;
        if (!readState(stream,next)) return kResultFalse;
        incoming.publish(next);
        return kResultOk;
    }
    tresult PLUGIN_API getState(IBStream* stream) override {
        for (int attempt=0;attempt<8;++attempt) {
            Patch current;
            unsigned version=0;
            const auto stateVersion=incoming.latest();
            if (stateVersion!=applied.load()) {
                if (!incoming.read(current,version)) continue;
            } else if (!published.read(current,version) || stateVersion!=incoming.latest()) continue;
            return writeState(stream,current) ? kResultOk : kResultFalse;
        }
        return kResultFalse;
    }

    tresult PLUGIN_API setBusArrangements(SpeakerArrangement*,int32 inputs,
                                         SpeakerArrangement* outputs,int32 count) override {
        if (inputs!=0 || count!=1 || !outputs ||
            (outputs[0]!=SpeakerArr::kMono && outputs[0]!=SpeakerArr::kStereo)) return kResultFalse;
        arrangement=outputs[0];
        return kResultTrue;
    }
    tresult PLUGIN_API getBusArrangement(BusDirection direction,int32 index,SpeakerArrangement& result) override {
        if (direction!=kOutput || index!=0) return kInvalidArgument;
        result=arrangement;
        return kResultOk;
    }
    tresult PLUGIN_API canProcessSampleSize(int32 size) override {
        return size==kSample32 || size==kSample64 ? kResultTrue : kResultFalse;
    }
    uint32 PLUGIN_API getLatencySamples() override { return 10; }
    tresult PLUGIN_API setupProcessing(ProcessSetup& setup) override {
        if (!std::isfinite(setup.sampleRate) || setup.sampleRate<8000 || setup.sampleRate>384000 ||
            canProcessSampleSize(setup.symbolicSampleSize)!=kResultTrue || setup.maxSamplesPerBlock<1)
            return kInvalidArgument;
        rate=setup.sampleRate;
        return kResultOk;
    }
    tresult PLUGIN_API setProcessing(TBool processing) override {
        if (!processing) {
            voice.allNotesOff();
            held.fill(0);
        }
        return kResultOk;
    }
    uint32 PLUGIN_API getTailSamples() override { return static_cast<uint32>(rate*60); }

    tresult PLUGIN_API process(ProcessData& data) override {
        if (data.numSamples<0 || data.numOutputs<0 || data.numOutputs>1 ||
            (data.numOutputs && !data.outputs) ||
            canProcessSampleSize(data.symbolicSampleSize)!=kResultTrue) return kInvalidArgument;
        bool dirty=applyPending();
        auto* output=data.numOutputs ? data.outputs : nullptr;
        bool quiet=true;

        std::array<QueueCursor,parameterCount> queues{};
        unsigned used=0;
        if (data.inputParameterChanges) {
            for (int32 i=0;i<data.inputParameterChanges->getParameterCount() && used<queues.size();++i) {
                auto* queue=data.inputParameterChanges->getParameterData(i);
                if (!queue || !validParameter(queue->getParameterId())) continue;
                auto& cursor=queues[used++];
                cursor.queue=queue;
                cursor.id=queue->getParameterId();
                cursor.next(data.numSamples);
            }
        }
        Event event{};
        int32 eventIndex=0;
        const auto pullEvent=[&] {
            while (data.inputEvents && eventIndex<data.inputEvents->getEventCount()) {
                if (data.inputEvents->getEvent(eventIndex++,event)==kResultOk) {
                    event.sampleOffset=std::clamp(event.sampleOffset,0,data.numSamples);
                    return true;
                }
            }
            return false;
        };
        bool hasEvent=pullEvent();
        for (int32 frame=0;;) {
            // Resolve program selection first when the host sends other parameters
            // at the same timestamp: those explicit values override the patch.
            for (const bool programs : {true,false}) for (unsigned i=0;i<used;++i) {
                auto& q=queues[i];
                if ((q.id==programId)!=programs) continue;
                while (q.offset<=frame) {
                    if (std::isfinite(q.value)) { patch.set(q.id,q.value); dirty=true; }
                    q.next(data.numSamples);
                }
            }
            if (dirty) {
                voice.setParameters(patch.knobs);
                voice.setBend(patch.pitchBend);
                published.publish(patch);
                if (pendingRevision) {
                    applied.store(pendingRevision);
                    pendingRevision=0;
                }
                dirty=false;
            }
            while (hasEvent && event.sampleOffset<=frame) {
                if (active) handleNote(event);
                hasEvent=pullEvent();
            }
            if (frame>=data.numSamples) break;
            auto next=hasEvent ? event.sampleOffset : data.numSamples;
            for (unsigned i=0;i<used;++i) next=std::min(next,queues[i].offset);
            render(output,data.symbolicSampleSize,frame,next-frame,quiet);
            frame=next;
        }
        if (output) output->silenceFlags=quiet ? (output->numChannels==2 ? 3u : 1u) : 0u;
        return kResultOk;
    }

private:
    struct QueueCursor {
        IParamValueQueue* queue=nullptr;
        ParamID id=0;
        int32 point=0;
        int32 offset=0;
        ParamValue value=0;
        void next(int32 length) {
            if (point<queue->getPointCount() && queue->getPoint(point++,offset,value)==kResultOk)
                offset=std::clamp(offset,0,length);
            else offset=std::numeric_limits<int32>::max();
        }
    };
    bool applyPending() noexcept {
        if (pendingRevision || incoming.latest()==applied.load()) return false;
        return incoming.read(patch,pendingRevision);
    }
    void handleNote(const Event& e) noexcept {
        if (e.busIndex!=0) return;
        if (e.type!=Event::kNoteOnEvent && e.type!=Event::kNoteOffEvent) return;
        const bool noteOn=e.type==Event::kNoteOnEvent;
        const int pitch=noteOn ? e.noteOn.pitch : e.noteOff.pitch;
        if (pitch<0 || pitch>=static_cast<int>(held.size())) return;
        const auto i=static_cast<unsigned>(pitch);
        if (noteOn && e.noteOn.velocity>0) {
            ++held[i];
            velocities[i]=e.noteOn.velocity;
            voice.noteOn(pitch);
        } else if (held[i]>0 && --held[i]==0) {
            voice.noteOff(pitch);
        }
        const int current=voice.activeNote();
        if (current>=0) voice.setVelocity(velocities[static_cast<unsigned>(current)]);
    }
    void render(AudioBusBuffers* bus,int32 size,int32 first,int32 count,bool& quiet) noexcept {
        std::array<float,256> block{};
        while (count>0) {
            const auto n=std::min(count,static_cast<int32>(block.size()));
            if (active) voice.render(block.data(),n,patch.knobs[capTap]>.5 ? Output::cap : Output::out);
            if (bus) {
                const auto channels=std::clamp(bus->numChannels,0,2);
                for (int32 c=0;c<channels;++c) {
                    if (size==kSample32 && bus->channelBuffers32 && bus->channelBuffers32[c])
                        std::copy_n(block.data(),n,bus->channelBuffers32[c]+first);
                    else if (size==kSample64 && bus->channelBuffers64 && bus->channelBuffers64[c])
                        std::copy_n(block.data(),n,bus->channelBuffers64[c]+first);
                }
            }
            quiet=quiet && std::all_of(block.begin(),block.begin()+n,[](float x){return x==0.f;});
            first+=n;
            count-=n;
        }
    }

    References refs;
    Voice voice;
    Patch patch;
    PatchExchange incoming,published;
    std::atomic<unsigned> applied{2};
    unsigned pendingRevision=0;
    SpeakerArrangement arrangement=SpeakerArr::kStereo;
    std::array<unsigned,128> held{};
    std::array<float,128> velocities{};
    double rate=48000;
    bool active=false;
};

class Controller final : public IEditController, public IMidiMapping, public IUnitInfo {
public:
    ~Controller() { if (handler) handler->release(); }
    tresult PLUGIN_API queryInterface(const TUID id,void** object) override {
        if (!object) return kInvalidArgument;
        *object=nullptr;
        if (equalId(id,IEditController_iid) || equalId(id,IPluginBase_iid) || equalId(id,FUnknown_iid))
            *object=static_cast<IEditController*>(this);
        else if (equalId(id,IMidiMapping_iid)) *object=static_cast<IMidiMapping*>(this);
        else if (equalId(id,IUnitInfo_iid)) *object=static_cast<IUnitInfo*>(this);
        if (!*object) return kNoInterface;
        addRef();
        return kResultOk;
    }
    uint32 PLUGIN_API addRef() override { return refs.add(); }
    uint32 PLUGIN_API release() override {
        const auto count=refs.drop();
        if (!count) delete this;
        return count;
    }

    tresult PLUGIN_API initialize(FUnknown*) override { return kResultOk; }
    tresult PLUGIN_API terminate() override { return setComponentHandler(nullptr); }
    tresult PLUGIN_API setComponentState(IBStream* stream) override {
        const auto previous=patch.knobs;
        const auto previousProgram=patch.program;
        if (!readState(stream,patch)) return kResultFalse;
        if (handler && (previous!=patch.knobs || previousProgram!=patch.program))
            handler->restartComponent(kParamValuesChanged);
        return kResultOk;
    }
    tresult PLUGIN_API setState(IBStream* stream) override { return setComponentState(stream); }
    tresult PLUGIN_API getState(IBStream* stream) override {
        return writeState(stream,patch) ? kResultOk : kResultFalse;
    }
    int32 PLUGIN_API getParameterCount() override { return parameterCount; }
    tresult PLUGIN_API getParameterInfo(int32 index,ParameterInfo& info) override {
        if (index<0 || index>=parameterCount) return kInvalidArgument;
        info={};
        const auto id=index==0 ? programId : index==parameterCount-1 ? pitchBendId : static_cast<ParamID>(index-1);
        info.id=id;
        info.unitId=kRootUnitId;
        if (id==programId) {
            copyString(info.title,L"Factory Preset");
            info.stepCount=programCount-1;
            info.flags=ParameterInfo::kCanAutomate|ParameterInfo::kIsProgramChange|ParameterInfo::kIsList;
        } else if (id==pitchBendId) {
            copyString(info.title,L"MIDI Pitch Bend");
            copyString(info.units,L"st");
            info.flags=ParameterInfo::kCanAutomate|ParameterInfo::kIsHidden;
            info.defaultNormalizedValue=.5;
        } else {
            const auto& spec=parameters[id];
            copyString(info.title,spec.name);
            copyString(info.units,spec.unit);
            info.stepCount=spec.steps;
            info.defaultNormalizedValue=toNormal(id,ranges[id].initial);
            info.flags=ParameterInfo::kCanAutomate|(spec.steps ? ParameterInfo::kIsList : 0);
        }
        std::copy_n(info.title,128,info.shortTitle);
        return kResultOk;
    }

    tresult PLUGIN_API getParamStringByValue(ParamID id,ParamValue value,String128 text) override {
        if (!validParameter(id)) return kInvalidArgument;
        const auto plain=toPlain(id,value);
        const auto item=static_cast<unsigned>(std::max(0.,plain));
        const wchar_t* labels=nullptr;
        constexpr const wchar_t* modes[]{L"Locked",L"Analog",L"Raw"};
        constexpr const wchar_t* amps[]{L"LM741",L"TL072",L"NJM4558",L"\u041a140\u0423\u04147"};
        if (id==programId) labels=factoryPresets[item].name;
        else if (id==timerProfile) labels=timerModels[item].name;
        else if (id==ampProfile) labels=amps[item];
        else if (id==fxType) labels=icPanels[item].name;
        else if (id==pitchMode) labels=modes[item];
        else if (id==capTap) labels=item ? L"CAP" : L"OUT";
        else if (id<countParams && parameters[id].steps) labels=item ? L"On" : L"Off";
        if (labels) {
            copyString(text,labels);
        } else {
            wchar_t buffer[48]{};
            const double scale=id==bias ? 1000 : id<countParams && parameters[id].unit[0]==L'%' ? 100 : 1;
            std::swprintf(buffer,48,L"%.4g",plain*scale);
            copyString(text,buffer);
        }
        return kResultOk;
    }
    tresult PLUGIN_API getParamValueByString(ParamID id,TChar* text,ParamValue& value) override {
        if (!validParameter(id) || !text) return kInvalidArgument;
        wchar_t buffer[128]{};
        unsigned i=0;
        for (;i<127 && text[i];++i) buffer[i]=static_cast<wchar_t>(text[i]);
        wchar_t* end=nullptr;
        double result=std::wcstod(buffer,&end);
        if (end!=buffer) {
            if (id==bias) result*=.001;
            else if (id<countParams && parameters[id].unit[0]==L'%') result*=.01;
            value=toNormal(id,result);
            return kResultOk;
        }
        const auto steps=id==programId ? programCount-1 : id<countParams ? parameters[id].steps : 0;
        for (int n=0;steps>0 && n<=steps;++n) {
            String128 label{};
            getParamStringByValue(id,double(n)/steps,label);
            if (i==std::char_traits<TChar>::length(label) && std::char_traits<TChar>::compare(text,label,i)==0) {
                value=double(n)/steps;
                return kResultOk;
            }
        }
        return kResultFalse;
    }
    ParamValue PLUGIN_API normalizedParamToPlain(ParamID id,ParamValue value) override { return toPlain(id,value); }
    ParamValue PLUGIN_API plainParamToNormalized(ParamID id,ParamValue value) override { return toNormal(id,value); }
    ParamValue PLUGIN_API getParamNormalized(ParamID id) override { return patch.get(id); }
    tresult PLUGIN_API setParamNormalized(ParamID id,ParamValue value) override {
        if (!validParameter(id) || !std::isfinite(value)) return kInvalidArgument;
        if (id==programId) {
            const auto previous=patch.knobs;
            patch.set(id,value);
            if (handler && previous!=patch.knobs) handler->restartComponent(kParamValuesChanged);
        } else {
            patch.set(id,value);
        }
        return kResultOk;
    }
    tresult PLUGIN_API setComponentHandler(IComponentHandler* next) override {
        if (next) next->addRef();
        if (handler) handler->release();
        handler=next;
        return kResultOk;
    }
    IPlugView* PLUGIN_API createView(FIDString) override { return nullptr; }
    tresult PLUGIN_API getMidiControllerAssignment(int32 bus,int16 channel,CtrlNumber type,ParamID& id) override {
        if (bus!=0 || channel<0 || channel>=16 || type!=kPitchBend) return kResultFalse;
        id=pitchBendId;
        return kResultOk;
    }

    int32 PLUGIN_API getUnitCount() override { return 1; }
    tresult PLUGIN_API getUnitInfo(int32 index,UnitInfo& info) override {
        if (index!=0) return kInvalidArgument;
        info={};
        info.id=kRootUnitId;
        info.parentUnitId=kNoParentUnitId;
        info.programListId=programId;
        copyString(info.name,L"HAINEUX555 MINI");
        return kResultOk;
    }
    int32 PLUGIN_API getProgramListCount() override { return 1; }
    tresult PLUGIN_API getProgramListInfo(int32 index,ProgramListInfo& info) override {
        if (index!=0) return kInvalidArgument;
        info={};
        info.id=programId;
        info.programCount=programCount;
        copyString(info.name,L"Factory Presets");
        return kResultOk;
    }
    tresult PLUGIN_API getProgramName(ProgramListID id,int32 index,String128 name) override {
        if (id!=programId || index<0 || index>=programCount) return kInvalidArgument;
        copyString(name,factoryPresets[static_cast<unsigned>(index)].name);
        return kResultOk;
    }
    tresult PLUGIN_API getProgramInfo(ProgramListID,int32,Steinberg::Vst::CString,String128) override { return kResultFalse; }
    tresult PLUGIN_API hasProgramPitchNames(ProgramListID,int32) override { return kResultFalse; }
    tresult PLUGIN_API getProgramPitchName(ProgramListID,int32,int16,String128) override { return kResultFalse; }
    UnitID PLUGIN_API getSelectedUnit() override { return kRootUnitId; }
    tresult PLUGIN_API selectUnit(UnitID id) override { return id==kRootUnitId ? kResultOk : kInvalidArgument; }
    tresult PLUGIN_API getUnitByBus(MediaType type,BusDirection dir,int32 bus,int32 channel,UnitID& id) override {
        if (type!=kEvent || dir!=kInput || bus!=0 || channel<0 || channel>=16) return kResultFalse;
        id=kRootUnitId;
        return kResultOk;
    }
    tresult PLUGIN_API setUnitProgramData(int32,int32,IBStream*) override { return kNotImplemented; }

private:
    References refs;
    Patch patch;
    IComponentHandler* handler=nullptr;
};

constexpr char manufacturer[]="FUTSU";

class Factory final : public IPluginFactory2 {
public:
    tresult PLUGIN_API queryInterface(const TUID id,void** object) override {
        if (!object) return kInvalidArgument;
        *object=nullptr;
        if (!equalId(id,IPluginFactory_iid) && !equalId(id,IPluginFactory2_iid) && !equalId(id,FUnknown_iid))
            return kNoInterface;
        *object=static_cast<IPluginFactory2*>(this);
        addRef();
        return kResultOk;
    }
    uint32 PLUGIN_API addRef() override { return refs.add(); }
    uint32 PLUGIN_API release() override {
        const auto count=refs.drop();
        if (!count) delete this;
        return count;
    }
    tresult PLUGIN_API getFactoryInfo(PFactoryInfo* info) override {
        if (!info) return kInvalidArgument;
        *info=PFactoryInfo(manufacturer,"https://github.com/BorisHnt/MuzikMaker","",PFactoryInfo::kUnicode);
        return kResultOk;
    }
    int32 PLUGIN_API countClasses() override { return 2; }
    tresult PLUGIN_API getClassInfo(int32 index,PClassInfo* info) override {
        if (!info || index<0 || index>1) return kInvalidArgument;
        *info=PClassInfo(index==0 ? processorId : controllerId,PClassInfo::kManyInstances,
                         index==0 ? kVstAudioEffectClass : kVstComponentControllerClass,
                         index==0 ? pluginName : "HAINEUX555 MINI Controller");
        return kResultOk;
    }
    tresult PLUGIN_API getClassInfo2(int32 index,PClassInfo2* info) override {
        if (!info || index<0 || index>1) return kInvalidArgument;
        *info=PClassInfo2(index==0 ? processorId : controllerId,PClassInfo::kManyInstances,
                          index==0 ? kVstAudioEffectClass : kVstComponentControllerClass,
                          index==0 ? pluginName : "HAINEUX555 MINI Controller",
                          index==0 ? kDistributable : 0, index==0 ? "Instrument|Synth" : "",
                          manufacturer,version,kVstVersionString);
        return kResultOk;
    }
    tresult PLUGIN_API createInstance(FIDString classId,FIDString interfaceId,void** object) override {
        if (!object) return kInvalidArgument;
        *object=nullptr;
        FUnknown* instance=nullptr;
        if (equalId(classId,processorId)) instance=static_cast<IComponent*>(new(std::nothrow) Processor);
        else if (equalId(classId,controllerId)) instance=static_cast<IEditController*>(new(std::nothrow) Controller);
        else return kNoInterface;
        if (!instance) return kOutOfMemory;
        const auto result=instance->queryInterface(interfaceId,object);
        instance->release();
        return result;
    }

private:
    References refs;
};
}
}

extern "C" __declspec(dllexport) Steinberg::IPluginFactory* PLUGIN_API GetPluginFactory() {
    return new(std::nothrow) haineux::vst3::Factory;
}
extern "C" __declspec(dllexport) bool InitDll() { return true; }
extern "C" __declspec(dllexport) bool ExitDll() { return true; }
