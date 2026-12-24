// Coordinates align with the embedded Penpot V3 IC Effects faceplate.

constexpr int panelWidth=917, panelHeight=568;
constexpr auto amber=RGB(231,180,93), cream=RGB(237,225,193), dim=RGB(186,201,193);
constexpr auto dark=RGB(23,36,34);
constexpr UINT center=DT_CENTER|DT_VCENTER|DT_SINGLELINE;
using namespace haineux;

struct Dial { P id; int x,y,r,readoutY; bool log=false; };
constexpr Dial dials[]{
    {tune,87,275,24,319},{pulse,174,275,17,313},{level,131,346,0,329},
    {gain,307,251,23,291},{bias,393,251,23,291},
    {drive,307,333,23,373},{tone,393,333,23,373,true},
    {fxTime,524,251,23,291},{fxFeedback,610,251,23,291},
    {fxColor,524,333,23,373},{fxMix,610,333,23,373},
    {chaos,829,219,25,263},{temperature,721,299,18,333},
    {aging,784,299,18,333},{quality,847,299,18,333},
    {attackTime,65,458,15,488,true},{decayTime,129,458,15,488,true},
    {sustain,192,458,15,488},{releaseTime,256,458,15,488,true},
    {volume,680,466,20,0}
};
constexpr RECT timerSelect{148,190,214,213};
struct Button { RECT box; const wchar_t* name; P id; int value; };
constexpr Button buttons[]{
    {{778,36,877,62},L"POWER",power,-1},
    {{88,83,168,107},L"LOCKED",pitchMode,0},
    {{175,83,255,107},L"ANALOG",pitchMode,1},
    {{262,83,342,107},L"RAW",pitchMode,2},
    {{173,134,221,161},L"TIMER",timerOn,-1},
    {timerSelect,L"SWAP",timerProfile,-1},
    {{148,223,214,246},L"CAR",timerCharacter,-1},
    {{47,362,99,385},L"OUT",capTap,0},{{104,362,156,385},L"CAP",capTap,1},
    {{162,362,215,385},L"RAMP",capTap,-2},
    {{390,134,438,161},L"AMP",ampOn,-1},
    {{607,134,655,161},L"FX",fxOn,-1},
    {{700,186,768,254},L"BEND",bendHeld,-1},
    {{699,357,779,383},L"SAG",sag,-1},{{789,357,869,383},L"GLITCH",glitch,-1},
    {{798,411,861,434},L"MUTE",mute,-1}
};
constexpr RECT ampSelect{266,187,434,217}, presetBox{430,37,607,62}, scopeBox{475,409,565,432}, icSelect{483,187,651,217};
constexpr RECT levelTrack{47,346,215,351};
constexpr double levelWidth=levelTrack.right-levelTrack.left;
constexpr wchar_t const* amps[]{L"LM741",L"TL072",L"NJM4558",L"\u041a140\u0423\u04147"};
const Dial* drag=nullptr;
double dragStart=0;
long dragY=0;

bool showPost=true;
constexpr unsigned effectFirst=2000, timerFirst=2100;
constexpr std::array<std::array<double,4>,icPanels.size()> icDefaults{{
    {{.20,.25,.50,.30}}, {{.25,0,.50,.66}}, {{.50,.50,.50,.50}},
    {{.58,.50,.50,.50}}, {{.58,.50,.50,.50}}, {{.50,.50,.50,.65}},
    {{.50,.50,.50,.60}}, {{.50,1,0,.42}}, {{.55,.50,.60,.50}}
}};

auto icMemory=icDefaults;
bool selectTimer(HWND hwnd,unsigned command) {
    if (command<timerFirst || command-timerFirst>=timerModels.size()) return false;
    audio.set(timerProfile,command-timerFirst);
    InvalidateRect(hwnd,nullptr,FALSE);
    return true;
}
bool selectEffect(HWND hwnd,unsigned command) {
    if (command<effectFirst || command-effectFirst>=icPanels.size()) return false;
    const auto selected=command-effectFirst;
    const auto current=static_cast<unsigned>(audio.get(fxType));
    if (selected!=current) {
        icMemory[current]={audio.get(fxTime),audio.get(fxFeedback),audio.get(fxColor),audio.get(fxMix)};
        audio.applyEffect(selected,icMemory[selected]);
    }
    InvalidateRect(hwnd,nullptr,FALSE);
    return true;
}
constexpr unsigned presetFirst=1000;
unsigned activePreset=0;

bool selectPreset(HWND hwnd,unsigned command) {
    if (command<presetFirst || command-presetFirst>=factoryPresets.size()) return false;
    activePreset=command-presetFirst;
    const auto& preset=factoryPresets[activePreset];
    audio.applyPreset(preset);
    showPost=preset.postScope;
    InvalidateRect(hwnd,nullptr,FALSE);
    return true;
}

void stepPreset(HWND hwnd,int direction) {
    const auto section=factoryPresets[activePreset].section;
    int index=static_cast<int>(activePreset);
    const int size=static_cast<int>(factoryPresets.size());
    do {
        index=(index+direction+size)%size;
    } while (factoryPresets[index].section!=section);
    selectPreset(hwnd,presetFirst+static_cast<unsigned>(index));
}

void appendPresetSection(HMENU parent,unsigned section,const wchar_t* name) {
    const auto menu=CreatePopupMenu();
    if (!menu) return;
    for (unsigned i=0;i<factoryPresets.size();++i) {
        const auto& preset=factoryPresets[i];
        if (preset.section!=section) continue;
        const auto flags=i==activePreset ? MF_STRING|MF_CHECKED : MF_STRING;
        AppendMenuW(menu,flags,presetFirst+i,preset.name);
    }
    if (!AppendMenuW(parent,MF_POPUP,reinterpret_cast<UINT_PTR>(menu),name))
        DestroyMenu(menu);
}

void fillPresetMenu(HMENU menu) {
    for (unsigned i=0;i<presetSections.size();++i)
        appendPresetSection(menu,i,presetSections[i]);
}

double position(const Dial& d) {
    const auto r=ranges[d.id];
    const auto v=audio.get(d.id);
    return d.log ? std::log(v/r.low)/std::log(r.high/r.low) : (v-r.low)/(r.high-r.low);
}
void setPosition(const Dial& d,double pos) {
    const auto r=ranges[d.id];
    pos=std::clamp(pos,0.,1.);
    audio.set(d.id,d.log ? r.low*std::pow(r.high/r.low,pos) : r.low+(r.high-r.low)*pos);
}
RECT dialBox(const Dial& d) {
    if (!d.r) return {levelTrack.left,329,levelTrack.right,358};
    return {d.x-d.r-5,d.y-d.r-5,d.x+d.r+5,std::max(d.y+d.r+5,d.readoutY+11)};
}
struct Faceplate {
    HBITMAP image=static_cast<HBITMAP>(LoadImageW(GetModuleHandleW(nullptr),MAKEINTRESOURCEW(101),
                                                 IMAGE_BITMAP,0,0,LR_CREATEDIBSECTION));
    ~Faceplate() { if (image) DeleteObject(image); }
};
Faceplate faceplate;

RECT panelViewport(HWND hwnd) {
    RECT client{};
    GetClientRect(hwnd,&client);
    const double scale=std::min(double(client.right)/panelWidth,double(client.bottom)/panelHeight);
    const auto width=static_cast<LONG>(panelWidth*scale),height=static_cast<LONG>(panelHeight*scale);
    const auto x=(client.right-width)/2,y=(client.bottom-height)/2;
    return {x,y,x+width,y+height};
}

void ellipse(HDC dc,RECT box,COLORREF color) {
    HBRUSH brush=CreateSolidBrush(color);
    const auto previous=SelectObject(dc,brush);
    const auto pen=SelectObject(dc,GetStockObject(NULL_PEN));
    Ellipse(dc,box.left,box.top,box.right,box.bottom);
    SelectObject(dc,pen);
    SelectObject(dc,previous);
    DeleteObject(brush);
}
void lamp(HDC dc,int x,int y,COLORREF color,bool active) {
    if (!active) color=RGB(61,56,49);
    ellipse(dc,{x-5,y-5,x+5,y+5},color);
    if (active) ellipse(dc,{x-3,y-4,x+1,y-2},cream);
}

void button(HDC dc,RECT box,const wchar_t* name,bool active) {
    InflateRect(&box,-2,-2);
    const auto top=active ? RGB(249,194,110) : RGB(96,113,113);
    const auto bottom=active ? RGB(169,101,39) : RGB(38,51,53);
    for (LONG y=box.top;y<box.bottom;++y) {
        const auto factor=double(y-box.top)/(box.bottom-box.top);
        const auto mix=[&](int a,int b){return static_cast<int>(a+(b-a)*factor);};
        rect(dc,{box.left,y,box.right,y+1},
             RGB(mix(GetRValue(top),GetRValue(bottom)),mix(GetGValue(top),GetGValue(bottom)),
                 mix(GetBValue(top),GetBValue(bottom))));
    }
    label(dc,name,box,12,active ? dark : cream,center);
}

void drawDial(HDC dc,const Dial& d) {
    const auto pos=position(d);
    wchar_t value[32]{};
    const auto v=audio.get(d.id);
    switch (d.id) {
    case attackTime: case decayTime: case releaseTime:
        std::swprintf(value,32,L"%.3g ms",v*1000); break;
    case pulse: case level: case drive: case chaos: case aging: case quality: case sustain:
        std::swprintf(value,32,L"%.0f%%",v*100); break;
    case volume: case gain: std::swprintf(value,32,L"%+.1f dB",v); break;
    case tone:
        if (v>=1000) std::swprintf(value,32,L"%.3g kHz",v/1000);
        else std::swprintf(value,32,L"%.0f Hz",v);
        break;
    case temperature: std::swprintf(value,32,L"%.0f C",v); break;
    case tune: std::swprintf(value,32,L"%+.1f st",v); break;
    case bias: std::swprintf(value,32,L"%+.0f mV",v*1000); break;
    default: break;
    }
    if (d.id>=fxTime && d.id<=fxMix) {
        const auto ic=static_cast<Ic>(static_cast<unsigned>(audio.get(fxType)));
        const auto ep=effectParameters(ic,audio.get(fxTime),audio.get(fxFeedback),audio.get(fxColor));
        const auto& spec=icPanels[static_cast<unsigned>(ic)];
        const wchar_t* name=d.id==fxTime ? spec.first : d.id==fxFeedback ? spec.second
                         : d.id==fxColor ? spec.third : L"MIX";
        label(dc,name,{d.x-42,d.readoutY-15,d.x+42,d.readoutY},11,cream,center);
        if (d.id==fxMix) std::swprintf(value,32,L"%.0f%%",v*100);
        else if (ic==Ic::pt2399 && d.id==fxTime) std::swprintf(value,32,L"%.0f ms",ep.a*1000);
        else if (ic==Ic::pt2399 && d.id==fxColor) std::swprintf(value,32,L"%.0f Hz",ep.c);
        else if ((ic==Ic::ad633 || ic==Ic::cd4066) && d.id==fxTime) std::swprintf(value,32,L"%.0f Hz",ep.a);
        else if (ic==Ic::lm13700 && d.id==fxFeedback) std::swprintf(value,32,L"%.0f \u00b5A",ep.b);
        else if (ic==Ic::cd4066 && d.id==fxColor) std::swprintf(value,32,L"%.0f \u03a9",ep.c);
        else if (ic==Ic::cd4069 && d.id==fxFeedback) {
            const auto kohm=ep.b<=1 ? 100+370*ep.b : 470+530*(ep.b-1);
            std::swprintf(value,32,L"%.0f k\u03a9",kohm);
        }
        else if ((ic==Ic::cd4069 || ic==Ic::diodes) && d.id==fxColor)
            std::swprintf(value,32,L"%+.2f V",ep.c);
        else if (ic==Ic::diodes && d.id==fxFeedback) std::swprintf(value,32,L"1 : %.1f",1+ep.b);
        else if (ic==Ic::lm13700 && d.id==fxColor) std::swprintf(value,32,L"%.0f \u00b5A",ep.c*500);
        else if (ic==Ic::lm3900 && d.id==fxFeedback) std::swprintf(value,32,L"%+.2f V",ep.b);
        else if (ic==Ic::lm339 && d.id==fxColor) std::swprintf(value,32,L"%.1f \u00b5s",ep.c*1e6);
        else if (ic==Ic::lm3900 && d.id==fxColor) std::swprintf(value,32,L"%.0f Hz",ep.c);
        else if ((ic==Ic::ad633 || ic==Ic::cd40106 || ic==Ic::lm339) && d.id!=fxTime)
            std::swprintf(value,32,L"%.2f V",d.id==fxFeedback ? ep.b : ep.c);
        else if (ic==Ic::pt2399 && d.id==fxFeedback) std::swprintf(value,32,L"%.0f%%",ep.b*100);
        else if (ic==Ic::cd4066 && d.id==fxFeedback) std::swprintf(value,32,L"%.0f%%",ep.b*100);
        else std::swprintf(value,32,L"%.0f%%",v*100);
    }
    const auto fg=d.id==gain || d.id==bias || d.id==drive || d.id==tone || (d.id>=fxTime && d.id<=fxMix) ? dim : dark;
    const int x=d.x, y=d.y, r=d.r;
    if (!r) {
        label(dc,value,{159,327,215,344},11,dark,DT_RIGHT|DT_VCENTER|DT_SINGLELINE);
        const auto tip=levelTrack.left+static_cast<int>(levelWidth*pos);
        rect(dc,{levelTrack.left,levelTrack.top,tip,levelTrack.bottom},RGB(101,69,35));
        rect(dc,{tip-4,342,tip+4,356},dark);
        rect(dc,{tip-3,343,tip+3,353},dim);
        return;
    }
    const auto angle=(pos-.5)*4.65;
    const double sn=std::sin(angle),cs=std::cos(angle);
    const auto marker=d.id==pulse ? RGB(135,86,31) : cream;
    auto pen=CreatePen(PS_SOLID,2,marker);
    const auto old=SelectObject(dc,pen);
    MoveToEx(dc,x+static_cast<int>((r-9)*sn),y-static_cast<int>((r-9)*cs),nullptr);
    LineTo(dc,x+static_cast<int>((r-3)*sn),y-static_cast<int>((r-3)*cs));
    SelectObject(dc,old);
    DeleteObject(pen);
    if (d.readoutY) label(dc,value,{x-34,d.readoutY,x+34,d.readoutY+12},11,fg,center);
}

void drawScope(HDC dc) {
    static std::array<ScopePoint,scopeSize> frame{};
    static bool cap=false;
    static double ms=10, hz=0;
    const auto before=audio.scopeVersion.load();
    if (!(before&1)) {
        auto updated=frame;
        for (unsigned i=0;i<scopeSize;++i)
            updated[i]=audio.scope[i].load(std::memory_order_relaxed);
        const bool newCap=audio.scopeCap.load();
        const double newMs=audio.spanMs.load(), newHz=audio.frequency.load();
        if (audio.scopeVersion.load()==before) {
            frame=updated; cap=newCap; ms=newMs; hz=newHz;
        }
    }
    float peak=0;
    for (const auto& sample : frame) peak=std::max(peak,std::abs(sample.out));
    const double fullScale=peak<=.05 ? .05 : peak<=.10 ? .10 : peak<=.25 ? .25 : peak<=.5 ? .5 : 1.;
    wchar_t readout[40]{};
    if (showPost) {
        std::swprintf(readout,40,L"SORTIE  \u00b1%.2g FS",fullScale);
        label(dc,readout,{326,408,470,434},15,cream);
    } else {
        label(dc,cap ? L"SONDE / CAP" : L"SONDE / OUT",{326,408,470,434},17,cream);
    }
    button(dc,scopeBox,showPost ? L"APR\u00c8S FX" : L"SONDE 555",showPost);
    std::swprintf(readout,40,L"%.1f ms",ms);
    label(dc,readout,{566,410,617,432},11,amber,DT_RIGHT|DT_VCENTER|DT_SINGLELINE);
    std::array<POINT,scopeSize> trace{};
    for (unsigned i=0;i<scopeSize;++i) {
        const auto sample=frame[i];
        const double value=showPost ? .5+sample.out*.5/fullScale : cap ? (sample.raw-2)/5. : sample.raw/9.;
        trace[i]={324+static_cast<LONG>(i*289/(scopeSize-1)),494-static_cast<LONG>(49*std::clamp(value,0.,1.))};
    }
    auto pen=CreatePen(PS_SOLID,1,RGB(255,199,112));
    if (pen) {
        const auto old=SelectObject(dc,pen);
        Polyline(dc,trace.data(),static_cast<int>(trace.size()));
        SelectObject(dc,old);
        DeleteObject(pen);
    }
    if (hz>0) std::swprintf(readout,40,L"%.1f Hz",hz);
    else std::swprintf(readout,40,L"-- Hz");
    label(dc,readout,{722,445,808,472},17,amber);
    std::swprintf(readout,40,L"%+.1f dB / %ls",audio.get(volume),cap ? L"CAP" : L"OUT");
    label(dc,readout,{722,470,809,492},11,cream);
    const double level=peak>0 ? std::clamp((20*std::log10(static_cast<double>(peak))+42)/42,0.,1.) : 0.;
    for(int i=0;i<10;++i) {
        const int y=488-(i*42+4)/9;
        rect(dc,{829,y,859,y+3},level*10>i ? amber : RGB(44,59,48));
    }
}

class DisplayBuffer {
public:
    ~DisplayBuffer() {
        if (dc) DeleteDC(dc);
        if (bitmap) DeleteObject(bitmap);
    }

    HDC fit(HDC target,int width,int height) {
        if (!dc) dc=CreateCompatibleDC(target);
        if (!dc) return nullptr;

        if (width!=bufferWidth || height!=bufferHeight) {
            const auto next=CreateCompatibleBitmap(target,width,height);
            if (!next) return nullptr;
            const auto previous=SelectObject(dc,next);
            if (!previous) {
                DeleteObject(next);
                return nullptr;
            }
            if (bitmap) DeleteObject(bitmap);
            bitmap=next;
            bufferWidth=width;
            bufferHeight=height;
        }
        return dc;
    }

private:
    HDC dc=nullptr;
    HBITMAP bitmap=nullptr;
    int bufferWidth=0,bufferHeight=0;
};

void drawPanel(HWND hwnd,HDC target) {
    RECT client{};
    GetClientRect(hwnd,&client);
    if (client.right<=0 || client.bottom<=0) return;

    static DisplayBuffer display;
    const auto frame=display.fit(target,client.right,client.bottom);
    if (!frame) return;
    HDC dc=CreateCompatibleDC(target);
    auto surface=CreateCompatibleBitmap(target,panelWidth,panelHeight);
    if (!dc || !surface) {
        if (dc) DeleteDC(dc);
        if (surface) DeleteObject(surface);
        return;
    }
    const auto old=SelectObject(dc,surface);
    HDC base=CreateCompatibleDC(target);
    if (base && faceplate.image) {
        const auto oldBitmap=SelectObject(base,faceplate.image);
        BitBlt(dc,0,0,panelWidth,panelHeight,base,0,0,SRCCOPY);
        SelectObject(base,oldBitmap);
    } else {
        rect(dc,{0,0,panelWidth,panelHeight},dark);
    }
    if (base) DeleteDC(base);

    rect(dc,{434,40,583,59},RGB(43,34,25));
    wchar_t currentPreset[64]{};
    const auto& preset=factoryPresets[activePreset];
    std::swprintf(currentPreset,64,L"%03u / %ls%ls",activePreset+1,preset.name,
                  audio.matchesPreset(preset) ? L"" : L" *");
    label(dc,currentPreset,{439,37,583,62},12,amber,DT_LEFT|DT_VCENTER|DT_SINGLELINE|DT_END_ELLIPSIS);

    const auto timer=static_cast<unsigned>(audio.get(timerProfile));
    label(dc,timerModels[timer].name,{54,188,135,222},12,cream);
    label(dc,timerModels[timer].circuit,{47,223,147,247},9,dark,DT_LEFT|DT_VCENTER|DT_SINGLELINE|DT_END_ELLIPSIS);
    label(dc,amps[static_cast<unsigned>(audio.get(ampProfile))],{274,187,407,217},14,amber);
    label(dc,L"\u25be",{407,187,434,217},13,amber,center);
    const auto fx=static_cast<unsigned>(audio.get(fxType));
    label(dc,icPanels[fx].name,{491,187,627,217},12,amber);
    label(dc,L"\u25be",{627,187,651,217},13,amber,center);
    for (const auto& d : dials) drawDial(dc,d);
    for (const auto& b : buttons) {
        const auto current=audio.get(b.id);
        switch(b.id) {
        case timerOn: case ampOn: case fxOn:
            button(dc,b.box,current>.5 ? L"ON" : L"OFF",current>.5); break;
        case power: button(dc,b.box,current>.5 ? L"POWER ON" : L"POWER OFF",current>.5); break;
        case bendHeld: case timerProfile: break;
        case timerCharacter: {
            wchar_t name[20]{};
            std::swprintf(name,20,L"CAR %.0f%%",current*100);
            button(dc,b.box,name,current>0);
            break;
        }
        default: button(dc,b.box,b.name,b.value>=0 ? current==b.value : b.value==-1 && current>.5); break;
        }
    }
    drawScope(dc);
    if (audio.get(bendHeld)>.5) {
        const auto pen=CreatePen(PS_SOLID,2,RGB(255,131,84));
        const auto previousPen=SelectObject(dc,pen);
        const auto previousBrush=SelectObject(dc,GetStockObject(NULL_BRUSH));
        Ellipse(dc,704,190,764,250);
        SelectObject(dc,previousBrush);
        SelectObject(dc,previousPen);
        DeleteObject(pen);
    }
    if (audio.clipping.load()) lamp(dc,789,422,RGB(255,102,64),true);
    wchar_t info[64]{};
    const auto status=audio.status.load();
    std::swprintf(info,64,L"%.2f V",audio.rail.load());
    label(dc,info,{716,36,770,62},13,amber,center);
    const wchar_t* state=status==S_OK ? L"WASAPI / 48 kHz" :
        status==E_PENDING ? L"Connexion audio..." : L"Sortie audio indisponible";
    label(dc,state,{50,524,248,544},11,cream);
    std::swprintf(info,64,L"OCTAVE %d     W / X",octave);
    label(dc,info,{710,524,875,544},11,cream,DT_RIGHT|DT_VCENTER|DT_SINGLELINE);

    const auto area=panelViewport(hwnd);
    rect(frame,client,RGB(16,23,22));
    SetStretchBltMode(frame,HALFTONE);
    SetBrushOrgEx(frame,0,0,nullptr);
    StretchBlt(frame,area.left,area.top,area.right-area.left,area.bottom-area.top,
               dc,0,0,panelWidth,panelHeight,SRCCOPY);
    // Present once so the cleared background never becomes visible between frames.
    BitBlt(target,0,0,client.right,client.bottom,frame,0,0,SRCCOPY);
    SelectObject(dc,old);
    DeleteObject(surface);
    DeleteDC(dc);
}

void paint(HWND hwnd) {
    PAINTSTRUCT ps{};
    const auto dc=BeginPaint(hwnd,&ps);
    drawPanel(hwnd,dc);
    EndPaint(hwnd,&ps);
}

void panelMouse(HWND hwnd,UINT msg,WPARAM w,LPARAM l) {
    POINT p{static_cast<short>(LOWORD(l)),static_cast<short>(HIWORD(l))};
    if (msg==WM_MOUSEWHEEL) ScreenToClient(hwnd,&p);
    const auto area=panelViewport(hwnd);
    p.x=(p.x-area.left)*panelWidth/std::max(1L,area.right-area.left);
    p.y=(p.y-area.top)*panelHeight/std::max(1L,area.bottom-area.top);
    if (msg==WM_LBUTTONUP || msg==WM_CAPTURECHANGED) {
        drag=nullptr;
        audio.set(bendHeld,0);
        if (msg==WM_LBUTTONUP && GetCapture()==hwnd) ReleaseCapture();
    } else if (msg==WM_MOUSEMOVE && drag) {
        setPosition(*drag,drag->r ? dragStart+(dragY-p.y)/150. : (p.x-levelTrack.left)/levelWidth);
    } else if (msg==WM_LBUTTONDOWN || msg==WM_LBUTTONDBLCLK || msg==WM_MOUSEWHEEL) {
        for (const auto& d : dials) {
            const auto box=dialBox(d);
            if (!PtInRect(&box,p)) continue;
            if (msg==WM_MOUSEWHEEL) setPosition(d,position(d)+GET_WHEEL_DELTA_WPARAM(w)/4800.);
            else if (msg==WM_LBUTTONDBLCLK) {
                const auto type=static_cast<unsigned>(audio.get(fxType));
                audio.set(d.id,d.id>=fxTime && d.id<=fxMix ? icDefaults[type][d.id-fxTime]
                                                          : ranges[d.id].initial);
            }
            else {
                drag=&d; dragStart=position(d); dragY=p.y;
                SetCapture(hwnd);
                if (!d.r) setPosition(d,(p.x-levelTrack.left)/levelWidth);
            }
            break;
        }
        if (msg==WM_LBUTTONDOWN) {
            for (const auto& b : buttons) {
                if (!PtInRect(&b.box,p)) continue;
                if (b.id==timerProfile) break;
                if (b.id==timerCharacter) {
                    const double current=audio.get(timerCharacter);
                    audio.set(timerCharacter,current<.35 ? .35 : current<.65 ? .65 : current<1 ? 1 : 0);
                    break;
                }
                if (b.id==bendHeld) { SetCapture(hwnd); audio.set(bendHeld,1); }
                else if (b.value==-2) { audio.set(capTap,1); audio.set(pulse,.9); showPost=false; }
                else {
                    audio.set(b.id,b.value>=0 ? b.value : 1-audio.get(b.id));
                    if (b.id==capTap) showPost=false;
                }
                break;
            }
            if (PtInRect(&ampSelect,p))
                audio.set(ampProfile,(static_cast<int>(audio.get(ampProfile))+1)%4);
            if (PtInRect(&scopeBox,p)) showPost=!showPost;
            const bool presetMenu=PtInRect(&presetBox,p),effectsMenu=PtInRect(&icSelect,p);
            const bool timerMenu=PtInRect(&timerSelect,p);
            if (presetMenu || effectsMenu || timerMenu) {
                if (HMENU menu=CreatePopupMenu()) {
                    if (presetMenu) {
                        fillPresetMenu(menu);
                    } else if (timerMenu) {
                        const auto selected=static_cast<unsigned>(audio.get(timerProfile));
                        for (unsigned i=0;i<timerModels.size();++i) {
                            const auto flags=i==selected ? MF_STRING|MF_CHECKED : MF_STRING;
                            AppendMenuW(menu,flags,timerFirst+i,timerModels[i].name);
                        }
                    } else {
                        const auto selected=static_cast<unsigned>(audio.get(fxType));
                        for (unsigned i=0;i<icPanels.size();++i) {
                            const auto flags=i==selected ? MF_STRING|MF_CHECKED : MF_STRING;
                            AppendMenuW(menu,flags,effectFirst+i,icPanels[i].name);
                        }
                    }
                    const auto box=presetMenu ? presetBox : timerMenu ? timerSelect : icSelect;
                    POINT anchor{area.left+box.left*(area.right-area.left)/panelWidth,
                                 area.top+box.bottom*(area.bottom-area.top)/panelHeight};
                    ClientToScreen(hwnd,&anchor);
                    const auto command=TrackPopupMenuEx(menu,TPM_RETURNCMD|TPM_NONOTIFY,
                                                        anchor.x,anchor.y,hwnd,nullptr);
                    DestroyMenu(menu);
                    if (presetMenu) selectPreset(hwnd,command);
                    else if (timerMenu) selectTimer(hwnd,command);
                    else selectEffect(hwnd,command);
                }
            }

        }
    }
    InvalidateRect(hwnd,nullptr,FALSE);
}
