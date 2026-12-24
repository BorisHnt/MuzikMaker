#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <avrt.h>
#include "Mini.hpp"
#include "Presets.hpp"

#include <array>
#include <atomic>
#include <cstdint>
#include <cwchar>
#include <string>
#include <thread>

namespace {
constexpr int rate = 48000;
constexpr int frames = 480;

constexpr std::array<unsigned, 17> keys{
    'Q','S','D','F','G','H','J','K','L','M','Z','E','T','Y','U','O','P'};
constexpr std::array<int, 17> offsets{0,2,4,5,7,9,11,12,14,16,1,3,6,8,10,13,15};
struct ScopePoint { float raw{}, out{}; };
constexpr unsigned scopeSize=480, historySize=8192;

struct Event { int note; bool down; };

class Audio {
public:
    Audio() {
        for (unsigned i = 0; i < params.size(); ++i)
            params[i].store(haineux::ranges[i].initial);
        for (auto& point : scope) point.store({});
    }
    double get(haineux::P p) const { return params[p].load(); }
    void set(haineux::P p, double value) {
        params[p].store(haineux::limit(p, value));
    }
    void applyPreset(const haineux::FactoryPreset& preset) {
        // Publish a whole patch as a single transaction to the audio thread.
        presetVersion.fetch_add(1);
        for (unsigned i=0;i<params.size();++i) {
            const auto param=static_cast<haineux::P>(i);
            if (haineux::presetControls(param)) set(param,preset.knobs[i]);
        }
        presetVersion.fetch_add(1);
    }
    void applyEffect(unsigned effect,const std::array<double,4>& knobs) {
        presetVersion.fetch_add(1);
        set(haineux::fxType,effect);
        set(haineux::fxTime,knobs[0]);
        set(haineux::fxFeedback,knobs[1]);
        set(haineux::fxColor,knobs[2]);
        set(haineux::fxMix,knobs[3]);
        presetVersion.fetch_add(1);
    }
    bool matchesPreset(const haineux::FactoryPreset& preset) const {
        for (unsigned i=0;i<params.size();++i) {
            const auto param=static_cast<haineux::P>(i);
            if (haineux::presetControls(param) && get(param)!=preset.knobs[i]) return false;
        }
        return true;
    }
    std::array<std::atomic<ScopePoint>, scopeSize> scope;
    std::atomic<unsigned> scopeVersion{0};
    std::atomic<bool> scopeCap{false};
    std::atomic<double> frequency{0}, spanMs{10};
    std::atomic<double> rail{9};
    std::atomic<bool> clipping{false};
    void start(bool stress = false) { worker = std::thread([this, stress] { play(stress); }); }
    ~Audio() {
        stop.store(true);
        if (worker.joinable()) worker.join();
    }
    void send(Event event) {
        const auto w = write.load(std::memory_order_relaxed);
        if (w - read.load(std::memory_order_acquire) >= events.size()) {
            panic.store(true, std::memory_order_release);
            return;
        }
        events[w % events.size()] = event;
        write.store(w + 1, std::memory_order_release);
    }
    void releaseAll() { send({-1, false}); }

    std::atomic<HRESULT> status{E_PENDING};
    std::atomic<unsigned> queued{0};
    std::atomic<unsigned> underruns{0};


private:
    std::array<std::atomic<double>, haineux::countParams> params;
    std::atomic<unsigned> presetVersion{0};
    template<class T>
    struct ComPtr {
        T* value = nullptr;
        ~ComPtr() { if (value) value->Release(); }
        T* operator->() const { return value; }
        void** receive() { return reinterpret_cast<void**>(&value); }
    };

    void play(bool stress) {
        const auto init = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
        if (FAILED(init)) {
            status.store(init);
            return;
        }
        const auto result = stream(stress);
        if (FAILED(result)) status.store(result);
        CoUninitialize();
    }

    HRESULT stream(bool stress) {
        ComPtr<IMMDeviceEnumerator> enumerator;
        HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL,
                                      __uuidof(IMMDeviceEnumerator), enumerator.receive());
        if (FAILED(hr)) return hr;
        ComPtr<IMMDevice> endpoint;
        hr = enumerator->GetDefaultAudioEndpoint(eRender, eMultimedia, &endpoint.value);
        if (FAILED(hr)) return hr;
        ComPtr<IAudioClient> client;
        hr = endpoint->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, client.receive());
        if (FAILED(hr)) return hr;

        WAVEFORMATEX format{};
        format.wFormatTag = WAVE_FORMAT_PCM;
        format.nChannels = 1;
        format.nSamplesPerSec = rate;
        format.wBitsPerSample = 16;
        format.nBlockAlign = 2;
        format.nAvgBytesPerSec = rate * format.nBlockAlign;
        constexpr REFERENCE_TIME reserve = 600000; // 60 ms in 100 ns units.
        hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED,
                                AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
                                reserve, 0, &format, nullptr);
        if (FAILED(hr)) return hr;

        UINT32 capacity = 0;
        hr = client->GetBufferSize(&capacity);
        if (FAILED(hr)) return hr;
        ComPtr<IAudioRenderClient> renderer;
        hr = client->GetService(__uuidof(IAudioRenderClient), renderer.receive());
        if (FAILED(hr)) return hr;

        haineux::Voice voice;
        voice.prepare(rate);
        std::array<float, frames> block{}, probe{};
        std::array<ScopePoint, historySize> history{};
        unsigned cursor=0, captureCount=0;
        bool lastTap=false;
        auto values=haineux::defaults();
        std::array<int, 128> held{};
        auto submit = [&](UINT32 count) -> HRESULT {
            BYTE* bytes = nullptr;
            auto result = renderer->GetBuffer(count, &bytes);
            if (FAILED(result)) return result;
            auto* audioSamples = reinterpret_cast<std::int16_t*>(bytes);
            UINT32 at = 0;
            while (at < count) {
                const auto version=presetVersion.load();
                if (!(version & 1)) {
                    haineux::Values next{};
                    for (unsigned i=0;i<next.size();++i)
                        next[i]=get(static_cast<haineux::P>(i));
                    if (presetVersion.load()==version) values=next;
                }
                voice.setParameters(values);
                applyEvents(voice, held);
                const auto n = std::min<UINT32>(frames, count - at);
                const bool cap = values[haineux::capTap] > .5;
                voice.render(block.data(),static_cast<int>(n),
                             cap ? haineux::Output::cap : haineux::Output::out,probe.data());
                // Accumulate past WASAPI submissions to capture low notes over several periods.
                if (cap != lastTap) {
                    history.fill({});
                    lastTap = cap;
                    captureCount = 1536;
                }
                for (unsigned i=0;i<n;++i) {
                    audioSamples[at+i] = static_cast<std::int16_t>(std::lround(32767.f * block[i]));
                    history[cursor++ % historySize] = {probe[i],block[i]};
                }
                captureCount += n;
                if (captureCount >= 1536) {
                    captureCount = 0;
                    const double hz = voice.frequency();
                    const auto window = static_cast<unsigned>(std::clamp(3*rate/hz,64.,double(historySize)));
                    scopeVersion.fetch_add(1);
                    for (unsigned i=0;i<scopeSize;++i)
                        scope[i].store(history[(cursor-window + i*(window-1)/(scopeSize-1)) % historySize],
                                       std::memory_order_relaxed);
                    scopeCap.store(cap,std::memory_order_relaxed);
                    spanMs.store(1000.*window/rate,std::memory_order_relaxed);
                    double lastCrossing=-1,span=0,shortest=window,longest=0;
                    unsigned periods=0;
                    const auto start=cursor-window;
                    float previous=history[start%historySize].out;
                    for (unsigned i=1;i<window;++i) {
                        const float next=history[(start+i)%historySize].out;
                        if (previous<=0 && next>1e-5f) {
                            const double crossing=(i-1)-previous/(next-previous);
                            if (lastCrossing>=0) {
                                const double period=crossing-lastCrossing;
                                span+=period; ++periods;
                                shortest=std::min(shortest,period);
                                longest=std::max(longest,period);
                            }
                            lastCrossing=crossing;
                        }
                        previous=next;
                    }
                    const bool steady=periods>=2 && shortest>2 && longest<shortest*1.12;
                    frequency.store(steady ? rate*periods/span : 0.,std::memory_order_relaxed);
                    scopeVersion.fetch_add(1);
                }
                rail.store(voice.railVoltage(),std::memory_order_relaxed);
                clipping.store(voice.clippingNow(),std::memory_order_relaxed);
                at += n;
            }
            result = renderer->ReleaseBuffer(count, 0);
            if (SUCCEEDED(result)) queued.fetch_add(count, std::memory_order_relaxed);
            return result;
        };

        // Prime the endpoint before starting its clock.
        hr = submit(capacity);
        if (FAILED(hr)) return hr;
        DWORD taskIndex = 0;
        const auto priority = AvSetMmThreadCharacteristicsW(L"Pro Audio", &taskIndex);
        hr = client->Start();
        if (SUCCEEDED(hr)) {
            status.store(S_OK);
            bool stressApplied = false;
            while (!stop.load()) {
                UINT32 padding = 0;
                hr = client->GetCurrentPadding(&padding);
                if (FAILED(hr)) break;
                if (padding == 0) underruns.fetch_add(1, std::memory_order_relaxed);
                if (padding < capacity) {
                    hr = submit(capacity - padding);
                    if (FAILED(hr)) break;
                }
                if (stress && !stressApplied && queued.load(std::memory_order_relaxed) >= rate / 4) {
                    Sleep(22);
                    stressApplied = true;
                } else {
                    Sleep(5);
                }
            }
            client->Stop();
        }
        if (priority) AvRevertMmThreadCharacteristics(priority);
        return hr;
    }

    void applyEvents(haineux::Voice& voice, std::array<int, 128>& held) {
        if (panic.exchange(false, std::memory_order_acq_rel)) {
            voice.allNotesOff();
            held.fill(0);
            read.store(write.load(std::memory_order_acquire), std::memory_order_release);
        }
        auto r = read.load(std::memory_order_relaxed);
        const auto w = write.load(std::memory_order_acquire);
        for (; r != w; ++r) {
            const auto e = events[r % events.size()];
            if (e.note < 0) {
                voice.allNotesOff();
                held.fill(0);
                continue;
            }
            auto& count = held[static_cast<std::size_t>(e.note)];
            if (e.down) { ++count; voice.noteOn(e.note); }
            else if (count > 0 && --count == 0) voice.noteOff(e.note);
        }
        read.store(r, std::memory_order_release);
    }

    std::array<Event, 256> events{};
    std::atomic<std::uint32_t> write{0}, read{0};
    std::atomic<bool> panic{false}, stop{false};
    std::thread worker;
};

Audio audio;
std::array<int, keys.size()> played = [] {
    std::array<int, keys.size()> notes{};
    notes.fill(-1);
    return notes;
}();
int octave = 4;


void rect(HDC dc, RECT box, COLORREF color) {
    auto brush = CreateSolidBrush(color);
    FillRect(dc, &box, brush);
    DeleteObject(brush);
}

void label(HDC dc, const wchar_t* text, RECT box, int size, COLORREF color,
           UINT flags = DT_LEFT | DT_VCENTER | DT_SINGLELINE) {
    auto font = CreateFontW(-size, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE,
                            DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
                            CLEARTYPE_QUALITY, DEFAULT_PITCH, L"Segoe UI");
    const auto old = SelectObject(dc, font);
    SetBkMode(dc, TRANSPARENT);
    SetTextColor(dc, color);
    DrawTextW(dc, text, -1, &box, flags | DT_NOPREFIX);
    SelectObject(dc, old);
    DeleteObject(font);
}

#include "Panel.hpp"

void key(HWND hwnd, unsigned code, bool down, bool repeated) {
    if (down && !repeated && (code==VK_PRIOR || code==VK_NEXT)) {
        stepPreset(hwnd,code==VK_PRIOR ? -1 : 1);
        return;
    }
    if (down && !repeated && (code == 'W' || code == 'X')) {
        octave = std::clamp(octave + (code == 'W' ? -1 : 1), 2, 7);
        InvalidateRect(hwnd, nullptr, FALSE);
        return;
    }
    const auto found = std::find(keys.begin(), keys.end(), code);
    if (found == keys.end()) return;
    const auto i = static_cast<std::size_t>(found - keys.begin());
    if (down && !repeated && played[i] < 0) {
        played[i] = 12 * (octave + 1) + offsets[i];
        audio.send({played[i], true});
    } else if (!down && played[i] >= 0) {
        audio.send({played[i], false});
        played[i] = -1;
    }
    InvalidateRect(hwnd, nullptr, FALSE);
}

LRESULT CALLBACK windowProc(HWND hwnd, UINT msg, WPARAM w, LPARAM l) {
    switch (msg) {
    case WM_ERASEBKGND: return 1;
    case WM_SIZE: InvalidateRect(hwnd,nullptr,FALSE); return 0;
    case WM_PAINT: paint(hwnd); return 0;
    case WM_PRINTCLIENT: drawPanel(hwnd,reinterpret_cast<HDC>(w)); return 0;
    case WM_KEYDOWN: key(hwnd, static_cast<unsigned>(w), true, (l & (1L << 30)) != 0); return 0;
    case WM_KEYUP: key(hwnd, static_cast<unsigned>(w), false, false); return 0;
    case WM_LBUTTONDOWN: case WM_LBUTTONDBLCLK: case WM_MOUSEMOVE:
    case WM_LBUTTONUP: case WM_CAPTURECHANGED: case WM_MOUSEWHEEL:
        panelMouse(hwnd, msg, w, l); return 0;
    case WM_KILLFOCUS:
        played.fill(-1); audio.releaseAll(); ReleaseCapture();
        InvalidateRect(hwnd, nullptr, FALSE); return 0;
    case WM_COMMAND:
        if (selectPreset(hwnd,LOWORD(w)) || selectEffect(hwnd,LOWORD(w)) || selectTimer(hwnd,LOWORD(w))) return 0;
        return DefWindowProcW(hwnd,msg,w,l);
    case WM_TIMER: InvalidateRect(hwnd, nullptr, FALSE); return 0;
    case WM_DESTROY: PostQuitMessage(0); return 0;
    default: return DefWindowProcW(hwnd, msg, w, l);
    }
}
} // namespace

int WINAPI WinMain(HINSTANCE instance, HINSTANCE, LPSTR command, int show) {
    const std::string args(command);
    const bool stress = args.find("--buffer-stress-test") != std::string::npos;
    if (stress || args.find("--smoke-test") != std::string::npos) {
        if (stress) {
            audio.set(haineux::mute,1);
            audio.set(haineux::drive,1);
            audio.set(haineux::gain,26);
            audio.set(haineux::timerProfile,static_cast<unsigned>(haineux::TimerKind::ne556));
            audio.set(haineux::timerCharacter,1);
            audio.set(haineux::fxType,static_cast<unsigned>(haineux::Ic::lm339));
            audio.set(haineux::fxOn,1);
            audio.set(haineux::fxMix,1);
            audio.send({117,true});
        }
        audio.start(stress);
        for (int i = 0; i < 140 && (audio.status.load() == E_PENDING || audio.status.load() == S_OK); ++i) {
            if (audio.queued.load() >= rate) return audio.underruns.load() == 0 ? 0 : 11;
            Sleep(25);
        }
        return audio.status.load() == S_OK ? 1 : 12;
    }

    WNDCLASSW cls{};
    cls.style = CS_DBLCLKS;
    cls.hInstance = instance;
    cls.lpszClassName = L"HAINEUX555mini";
    cls.lpfnWndProc = windowProc;
    cls.hCursor = LoadCursorW(nullptr, MAKEINTRESOURCEW(32512));
    if (!RegisterClassW(&cls)) return 1;
    constexpr DWORD style = WS_OVERLAPPEDWINDOW;
    RECT bounds{0, 0, panelWidth, panelHeight};
    AdjustWindowRect(&bounds, style, FALSE);
    RECT work{};
    double scale=1;
    if (SystemParametersInfoW(SPI_GETWORKAREA,0,&work,0)) {
        scale=std::min({1.,double(work.bottom-work.top-20)/(bounds.bottom-bounds.top),
                           double(work.right-work.left-20)/(bounds.right-bounds.left)});
    }
    const int width=static_cast<int>((bounds.right-bounds.left)*scale);
    const int height=static_cast<int>((bounds.bottom-bounds.top)*scale);
    auto hwnd = CreateWindowExW(0, cls.lpszClassName, L"HAINEUX555mini", style,
                                CW_USEDEFAULT, CW_USEDEFAULT, width,
                                height, nullptr, nullptr, instance, nullptr);
    if (!hwnd) return 2;
    if (std::string(command).find("--keyboard-test") != std::string::npos) {
        RECT client{};
        GetClientRect(hwnd, &client);
        if (client.right <= 0 || client.bottom <= 0) return 4;
        for (std::size_t i = 0; i < keys.size(); ++i) {
            SendMessageW(hwnd, WM_KEYDOWN, keys[i], 0);
            if (played[i] != 60 + offsets[i]) return 5;
            SendMessageW(hwnd, WM_KEYUP, keys[i], 0);
            if (played[i] != -1) return 6;
        }
        SendMessageW(hwnd, WM_KEYDOWN, 'Q', 0);
        SendMessageW(hwnd, WM_KEYDOWN, 'X', 0);
        SendMessageW(hwnd, WM_KEYDOWN, 'Z', 0);
        if (octave != 5 || played[0] != 60 || played[10] != 73) return 7;
        SendMessageW(hwnd, WM_KEYDOWN, 'W', 0);
        if (octave != 4) return 8;
        SendMessageW(hwnd, WM_KILLFOCUS, 0, 0);
        if (std::any_of(played.begin(), played.end(), [](int n) { return n != -1; })) return 9;
        const auto area=panelViewport(hwnd);
        const auto pointer=[&](int x,int y) {
            return MAKELPARAM(area.left+x*(area.right-area.left)/panelWidth,
                              area.top+y*(area.bottom-area.top)/panelHeight);
        };
        SendMessageW(hwnd, WM_LBUTTONDOWN, 0, pointer(187,373));
        if (audio.get(haineux::capTap)!=1 || audio.get(haineux::pulse)!=.9) return 16;
        BITMAP bitmap{};
        if (!faceplate.image || !GetObjectW(faceplate.image,sizeof bitmap,&bitmap) ||
            bitmap.bmWidth!=panelWidth || bitmap.bmHeight!=panelHeight) return 17;
        SendMessageW(hwnd,WM_LBUTTONDOWN,0,pointer(196,148));
        if (audio.get(haineux::timerOn)!=0) return 18;
        audio.set(haineux::volume,-19);
        audio.set(haineux::mute,1);
        const auto entryCount=haineux::factoryPresets.size();
        if (presetFirst+entryCount>=effectFirst) return 19;
        for (unsigned i=0;i<entryCount;++i) {
            SendMessageW(hwnd,WM_COMMAND,presetFirst+i,0);
            if (activePreset!=i || !audio.matchesPreset(haineux::factoryPresets[i])) return 19;
            if (audio.get(haineux::volume)!=-19 || audio.get(haineux::mute)!=1) return 20;
        }
        if (const auto menu=CreatePopupMenu()) {
            fillPresetMenu(menu);
            const auto gallery=GetSubMenu(menu,haineux::effectGallery);
            const auto lastId=GetMenuItemID(gallery,GetMenuItemCount(gallery)-1);
            DestroyMenu(menu);
            if (lastId!=presetFirst+entryCount-1) return 25;
        } else return 25;
        SendMessageW(hwnd,WM_KEYDOWN,VK_NEXT,0);
        if (haineux::factoryPresets[activePreset].section!=haineux::effectGallery || activePreset==entryCount-1) return 26;
        SendMessageW(hwnd,WM_KEYDOWN,VK_PRIOR,0);
        if (activePreset!=entryCount-1) return 26;
        const auto initialEffect=audio.get(haineux::fxType);
        audio.set(haineux::fxTime,.76);
        SendMessageW(hwnd,WM_COMMAND,effectFirst+static_cast<unsigned>(haineux::Ic::ad633),0);
        if (audio.get(haineux::fxType)!=static_cast<unsigned>(haineux::Ic::ad633)
            || audio.get(haineux::fxTime)!=.25 || audio.get(haineux::fxOn)!=1) return 22;
        SendMessageW(hwnd,WM_COMMAND,effectFirst+static_cast<unsigned>(initialEffect),0);
        if (audio.get(haineux::fxTime)!=.76) return 23;
        SendMessageW(hwnd,WM_LBUTTONDOWN,0,pointer(630,146));
        if (audio.get(haineux::fxOn)!=0) return 24;
        for (unsigned i=0;i<haineux::timerModels.size();++i) {
            SendMessageW(hwnd,WM_COMMAND,timerFirst+i,0);
            if (audio.get(haineux::timerProfile)!=i) return 29;
        }
        audio.set(haineux::timerCharacter,.65);
        SendMessageW(hwnd,WM_LBUTTONDOWN,0,pointer(179,233));
        if (audio.get(haineux::timerCharacter)!=1) return 30;
        SendMessageW(hwnd,WM_LBUTTONDOWN,0,pointer(179,233));
        if (audio.get(haineux::timerCharacter)!=0) return 31;
        audio.set(haineux::pulse,.22);
        if (audio.matchesPreset(haineux::factoryPresets[activePreset])) return 21;
        DestroyWindow(hwnd);
        return 0;
    }
    audio.start();
    ShowWindow(hwnd, show);
    SetTimer(hwnd, 1, 40, nullptr);
    MSG message{};
    BOOL result;
    while ((result = GetMessageW(&message, nullptr, 0, 0)) > 0) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
    }
    return result < 0 ? 3 : static_cast<int>(message.wParam);
}

