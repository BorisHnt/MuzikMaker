#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include "Vst3Parameters.hpp"
#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "pluginterfaces/vst/ivstcomponent.h"
#include "pluginterfaces/vst/ivstevents.h"
#include "pluginterfaces/vst/ivstmidicontrollers.h"
#include "pluginterfaces/vst/ivstparameterchanges.h"
#include "pluginterfaces/vst/ivstunits.h"
#include <iostream>

using namespace haineux::vst3;

template<class Interface>
class HostObject : public Interface {
public:
    tresult PLUGIN_API queryInterface(const TUID id,void** out) override {
        if (!out) return kInvalidArgument;
        *out=nullptr;
        if (!equalId(id,FUnknown_iid)) return kNoInterface;
        *out=static_cast<Interface*>(this);
        return kResultOk;
    }
    uint32 PLUGIN_API addRef() override { return 1; }
    uint32 PLUGIN_API release() override { return 1; }
};

class MemoryStream final : public HostObject<IBStream> {
public:
    tresult PLUGIN_API read(void* output,int32 size,int32* bytes) override {
        const auto count=std::min<int32>(size,static_cast<int32>(data.size()-at));
        std::memcpy(output,data.data()+at,count);
        at+=count;
        if (bytes) *bytes=count;
        return kResultOk;
    }
    tresult PLUGIN_API write(void* input,int32 size,int32* bytes) override {
        const auto end=at+static_cast<std::size_t>(size);
        if (end>data.size()) data.resize(end);
        std::memcpy(data.data()+at,input,size);
        at=end;
        if (bytes) *bytes=size;
        return kResultOk;
    }
    tresult PLUGIN_API seek(int64 pos,int32 mode,int64* result) override {
        if (mode==kIBSeekCur) pos+=at;
        else if (mode==kIBSeekEnd) pos+=data.size();
        if (pos<0 || static_cast<std::size_t>(pos)>data.size()) return kInvalidArgument;
        at=static_cast<std::size_t>(pos);
        return tell(result);
    }
    tresult PLUGIN_API tell(int64* value) override {
        if (value) *value=at;
        return kResultOk;
    }
private:
    std::vector<char> data;
    std::size_t at=0;
};

class Events final : public HostObject<IEventList> {
public:
    int32 PLUGIN_API getEventCount() override { return count; }
    tresult PLUGIN_API getEvent(int32 index,Event& out) override {
        if (index!=0 || !count) return kInvalidArgument;
        out=event;
        return kResultOk;
    }
    tresult PLUGIN_API addEvent(Event& in) override { event=in; count=1; return kResultOk; }
    Event event{};
    int32 count=1;
};

class Point final : public HostObject<IParamValueQueue> {
public:
    ParamID PLUGIN_API getParameterId() override { return id; }
    int32 PLUGIN_API getPointCount() override { return 1; }
    tresult PLUGIN_API getPoint(int32 index,int32& at,ParamValue& out) override {
        if (index!=0) return kInvalidArgument;
        at=offset; out=value;
        return kResultOk;
    }
    tresult PLUGIN_API addPoint(int32 at,ParamValue v,int32& index) override {
        offset=at; value=v; index=0;
        return kResultOk;
    }
    ParamID id=0;
    ParamValue value=0;
    int32 offset=0;
};

class Changes final : public HostObject<IParameterChanges> {
public:
    int32 PLUGIN_API getParameterCount() override { return count; }
    IParamValueQueue* PLUGIN_API getParameterData(int32 index) override {
        return index>=0 && index<count ? &points[index] : nullptr;
    }
    IParamValueQueue* PLUGIN_API addParameterData(const ParamID& id,int32& index) override {
        if (count>=static_cast<int32>(points.size())) return nullptr;
        points[count].id=id; index=count++;
        return &points[index];
    }
    std::array<Point,3> points{};
    int32 count=0;
};

class Handler final : public HostObject<IComponentHandler> {
public:
    tresult PLUGIN_API beginEdit(ParamID) override { return kResultOk; }
    tresult PLUGIN_API performEdit(ParamID,ParamValue) override { return kResultOk; }
    tresult PLUGIN_API endEdit(ParamID) override { return kResultOk; }
    tresult PLUGIN_API restartComponent(int32 f) override { flags|=f; return kResultOk; }
    int32 flags=0;
};
template<class T>
struct Ptr {
    T* value=nullptr;
    ~Ptr() { if (value) value->release(); }
    T* operator->() const { return value; }
    void** out() { return reinterpret_cast<void**>(&value); }
};
struct Module {
    HMODULE value=nullptr;
    ~Module() { if (value) FreeLibrary(value); }
};

template<class Function>
Function findExport(HMODULE module,const char* name) {
    const auto address=GetProcAddress(module,name);
    Function function=nullptr;
    static_assert(sizeof function==sizeof address);
    std::memcpy(&function,&address,sizeof function);
    return function;
}
bool check(bool good,const char* label) {
    if (!good) std::cerr << "Failed: " << label << '\n';
    return good;
}

int main(int argc,char** argv) {
    if (argc!=2) return 1;
    Module module{LoadLibraryA(argv[1])};
    if (!check(module.value!=nullptr,"LoadLibrary")) return 2;
    const auto init=findExport<bool(*)()>(module.value,"InitDll");
    const auto exit=findExport<bool(*)()>(module.value,"ExitDll");
    const auto factoryEntry=findExport<IPluginFactory*(*)()>(module.value,"GetPluginFactory");
    if (!check(init && exit && factoryEntry && init(),"VST3 module entry points")) return 3;
    {
        Ptr<IPluginFactory> factory{factoryEntry()};
        Ptr<IPluginFactory2> factory2;
        if (!check(factory.value && factory->countClasses()==2 &&
                    factory->queryInterface(IPluginFactory2_iid,factory2.out())==kResultOk,"factory")) return 4;
        PFactoryInfo factoryInfo{};
        if (!check(factory->getFactoryInfo(&factoryInfo)==kResultOk &&
                   std::string(factoryInfo.vendor)=="FUTSU","manufacturer in factory metadata")) return 24;
        PClassInfo2 info{};
        for (int32 index=0;index<factory->countClasses();++index) {
            if (!check(factory2->getClassInfo2(index,&info)==kResultOk &&
                       std::string(info.vendor)=="FUTSU" && std::string(info.version)=="0.1.0",
                       "manufacturer and version in class metadata")) return 25;
        }
        if (!check(factory2->getClassInfo2(0,&info)==kResultOk &&
                   std::string(info.subCategories)=="Instrument|Synth","instrument category")) return 5;

        Ptr<IComponent> component;
        if (!check(factory->createInstance(info.cid,IComponent_iid,component.out())==kResultOk &&
                   component->initialize(nullptr)==kResultOk,"processor registration")) return 6;
        Ptr<IAudioProcessor> audio;
        if (!check(component->queryInterface(IAudioProcessor_iid,audio.out())==kResultOk,"processor interface")) return 7;
        BusInfo bus{};
        if (!check(component->getBusCount(kAudio,kInput)==0 &&
                   component->getBusInfo(kEvent,kInput,0,bus)==kResultOk &&
                   bus.channelCount==16,"MIDI input bus")) return 8;
        TUID controllerClass{};
        Handler handler;
        Ptr<IEditController> controller;
        if (!check(component->getControllerClassId(controllerClass)==kResultOk &&
                   factory->createInstance(controllerClass,IEditController_iid,controller.out())==kResultOk &&
                   controller->initialize(nullptr)==kResultOk &&
                   controller->getParameterCount()==parameterCount,"controller and parameter map")) return 9;
        for (int32 i=0;i<parameterCount;++i) {
            ParameterInfo p{};
            String128 label{};
            if (!check(controller->getParameterInfo(i,p)==kResultOk && p.title[0] &&
                       controller->getParamStringByValue(p.id,p.defaultNormalizedValue,label)==kResultOk &&
                       label[0],"every parameter has a useful label and value")) return 10;
        }
        Ptr<IUnitInfo> units;
        ProgramListInfo programs{};
        if (!check(controller->queryInterface(IUnitInfo_iid,units.out())==kResultOk &&
                   units->getProgramListInfo(0,programs)==kResultOk &&
                   programs.programCount==programCount,"20 shared factory presets")) return 11;
        for (int32 i=0;i<programCount;++i) {
            String128 name{};
            if (!check(units->getProgramName(programs.id,i,name)==kResultOk && name[0],"preset names")) return 12;
        }
        Ptr<IMidiMapping> midi;
        ParamID bend=0;
        if (!check(controller->queryInterface(IMidiMapping_iid,midi.out())==kResultOk &&
                   midi->getMidiControllerAssignment(0,0,kPitchBend,bend)==kResultOk &&
                   bend==pitchBendId,"MIDI pitch bend mapping")) return 13;

        SpeakerArrangement stereo=SpeakerArr::kStereo;
        ProcessSetup setup{kRealtime,kSample32,1024,48000};
        if (!check(audio->setBusArrangements(nullptr,0,&stereo,1)==kResultOk &&
                   audio->setupProcessing(setup)==kResultOk &&
                   component->setActive(true)==kResultOk && audio->setProcessing(true)==kResultOk,
                   "activate stereo float32")) return 14;
        std::array<float,1024> left{},right{};
        Sample32* channels[]{left.data(),right.data()};
        AudioBusBuffers buffer;
        buffer.numChannels=2;
        buffer.channelBuffers32=channels;
        Events events;
        events.event.sampleOffset=64;
        events.event.type=Event::kNoteOnEvent;
        events.event.noteOn.pitch=69;
        events.event.noteOn.velocity=.75f;
        ProcessData data;
        data.numSamples=1024;
        data.numOutputs=1;
        data.outputs=&buffer;
        data.inputEvents=&events;
        if (!check(audio->process(data)==kResultOk && left==right && buffer.silenceFlags==0 &&
                   std::all_of(left.begin(),left.begin()+64,[](float x){return x==0.f;}) &&
                   std::any_of(left.begin()+64,left.end(),[](float x){return std::isfinite(x) && std::abs(x)>.001f;}),
                   "audible MIDI note starts at the correct offset")) return 15;
        events.event.sampleOffset=53;
        events.event.type=Event::kNoteOffEvent;
        events.event.noteOff.pitch=69;
        if (!check(audio->process(data)==kResultOk,"MIDI release")) return 16;
        data.inputEvents=nullptr;
        for (int i=0;i<32;++i) audio->process(data);
        if (!check(buffer.silenceFlags==3 && left.back()==0,"release reaches silence")) return 17;

        Changes changes;
        changes.count=3;
        changes.points[0].id=haineux::pulse; changes.points[0].value=toNormal(haineux::pulse,.75);
        changes.points[1].id=programId; changes.points[1].value=toNormal(programId,7);
        changes.points[2].id=pitchBendId; changes.points[2].value=.75;
        data.numSamples=0;
        data.inputParameterChanges=&changes;
        if (!check(audio->process(data)==kResultOk,"flush program and automation")) return 18;
        MemoryStream state;
        controller->setComponentHandler(&handler);
        if (!check(component->getState(&state)==kResultOk && state.seek(0,IBStream::kIBSeekSet,nullptr)==kResultOk &&
                   controller->setComponentState(&state)==kResultOk &&
                   (handler.flags&kParamValuesChanged) &&
                   std::abs(controller->getParamNormalized(haineux::pulse)-changes.points[0].value)<1e-12 &&
                   std::abs(controller->getParamNormalized(programId)-changes.points[1].value)<1e-12,
                   "host state restores preset plus edit")) return 19;

        audio->setProcessing(false);
        component->setActive(false);
        component->terminate();
        controller->terminate();

        Ptr<IComponent> another;
        Ptr<IAudioProcessor> doubleAudio;
        if (!check(factory->createInstance(info.cid,IComponent_iid,another.out())==kResultOk &&
                   another->initialize(nullptr)==kResultOk &&
                   another->queryInterface(IAudioProcessor_iid,doubleAudio.out())==kResultOk &&
                   state.seek(0,IBStream::kIBSeekSet,nullptr)==kResultOk && another->setState(&state)==kResultOk,
                   "independent second plug-in instance reads saved state")) return 20;
        SpeakerArrangement mono=SpeakerArr::kMono;
        setup.sampleRate=44100; setup.symbolicSampleSize=kSample64;
        if (!check(doubleAudio->setBusArrangements(nullptr,0,&mono,1)==kResultOk &&
                   doubleAudio->setupProcessing(setup)==kResultOk && another->setActive(true)==kResultOk &&
                   doubleAudio->setProcessing(true)==kResultOk,"activate mono float64")) return 21;
        std::array<double,1024> doubleBlock{};
        Sample64* doubleChannels[]{doubleBlock.data()};
        buffer.numChannels=1;
        buffer.channelBuffers64=doubleChannels;
        events.event.sampleOffset=0;
        events.event.type=Event::kNoteOnEvent;
        events.event.noteOn.pitch=69;
        events.event.noteOn.velocity=1.f;
        data.symbolicSampleSize=kSample64;
        data.numSamples=1024;
        data.inputEvents=&events;
        data.inputParameterChanges=nullptr;
        if (!check(doubleAudio->process(data)==kResultOk && buffer.silenceFlags==0 &&
                   std::all_of(doubleBlock.begin(),doubleBlock.end(),[](double x){return std::isfinite(x) && std::abs(x)<=.951;}),
                   "mono float64 rendering")) return 22;
        doubleAudio->setProcessing(false);
        another->setActive(false);
        another->terminate();
    }
    if (!check(exit(),"module exit")) return 23;
    std::cout << "VST3 host tests passed: MIDI, timestamps, state, presets, float32 stereo and float64 mono\n";
}
