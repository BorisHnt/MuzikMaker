#include "Mini.hpp"
#include <iostream>
#include "SpiceBench.hpp"
#include "Presets.hpp"
#include "FxBench.hpp"
#include "TimerBench.hpp"

int main(int argc,char** argv) {
    if (argc>1 && std::string(argv[1])=="--osc-report") return timer_bench::validate(true) ? 0 : 1;
    if (argc>1 && std::string(argv[1])=="--fx-report") return fx_bench::compare(true) ? 0 : 1;
    using namespace haineux;
    double worstCents = 0;
    for (double rate : {44100., 48000., 88200., 96000., 192000.}) {
        for (double hz : {55., 110., 440., 1760., 3520., 7040., 14080.}) {
            for (double duty : {.05, .25, .5, .75, .95}) {
                Timer555 timer;
                timer.prepare(rate);
                timer.configure(hz, duty);
                int edges = 0, first = -1, last = -1;
                double sum = 0;
                for (int i = 0; i < 2 * rate; ++i) {
                    const auto v = timer.tick();
                    if (!std::isfinite(v.cap) || v.cap < 0 || v.cap > 9 || v.out < .099 || v.out > 8.501) return 1;
                    if (i < rate / 4) continue;
                    sum += v.out;
                    if (v.rising) {
                        if (first < 0) first = i;
                        last = i;
                        edges += v.rising;
                    }
                }
                if (edges < 2 || last <= first) return 2;
                const auto measured = rate * (edges - 1) / (last - first);
                const auto cents = std::abs(1200 * std::log2(measured / hz));
                worstCents = std::max(cents, worstCents);
                const auto measuredDuty = (sum / (2 * rate - rate / 4) - .1) / 8.4;
                if (cents > 2 || std::abs(measuredDuty - duty) > .02) return 3;
            }
        }
    }
    for (int size : {32, 127, 512, 1024}) {
        Voice voice;
        voice.prepare(48000);
        std::array<float, 1024> block{};
        voice.render(block.data(), size, Output::out);
        for (int i = 0; i < size; ++i) if (block[i] != 0) return 4;
        voice.noteOn(69);
        voice.noteOn(72);
        voice.noteOn(72);
        if (voice.activeNote() != 72) return 5;
        voice.noteOff(72);
        if (voice.activeNote() != 69 || voice.frequency() != 440) return 6;
        voice.setBend(2);
        if (std::abs(voice.frequency() - 440 * std::exp2(2. / 12)) > 1e-9) return 7;
        for (auto tap : {Output::out, Output::cap}) {
            voice.render(block.data(), size, tap);
            double peak = 0;
            for (int i = 0; i < size; ++i) {
                if (!std::isfinite(block[i])) return 8;
                peak = std::max(peak, std::abs(static_cast<double>(block[i])));
            }
            if (peak == 0 || peak > .751) return 9;
        }
        voice.noteOff(69);
        for (int i = 0; i < 120000 / size; ++i) voice.render(block.data(), size, Output::out);
        for (int i = 0; i < size; ++i) if (block[i] != 0) return 10;
    }
    {
        Voice contiguous, split;
        contiguous.prepare(48000);
        split.prepare(48000);
        contiguous.noteOn(69);
        split.noteOn(69);
        std::array<float, 8192> a{}, b{};
        contiguous.render(a.data(), static_cast<int>(a.size()), Output::out);
        for (int i = 0; i < static_cast<int>(b.size());) {
            const auto n = std::min(480, static_cast<int>(b.size()) - i);
            split.render(b.data() + i, n, Output::out);
            i += n;
        }
        if (a != b) return 11;
        std::cout << "Sustained note is identical across 480-frame audio blocks\n";
    }
    {
        Voice normal, bent;
        normal.prepare(48000);
        bent.prepare(48000);
        auto settings = defaults();
        settings[sag] = 1;
        settings[bendHeld] = 1;
        settings[pitchMode] = 1;
        bent.setParameters(settings);
        normal.noteOn(69);
        bent.noteOn(69);
        std::array<float, 4096> a{}, b{};
        normal.render(a.data(), static_cast<int>(a.size()), Output::out);
        bent.render(b.data(), static_cast<int>(b.size()), Output::out);
        if (a == b || bent.railVoltage() >= normal.railVoltage()) return 12;
        settings[mute] = 1;
        bent.setParameters(settings);
        bent.render(b.data(), static_cast<int>(b.size()), Output::out);
        if (std::abs(b.back()) > 1e-5) return 13;
        std::cout << "Sag, bending and mute regression passed\n";
    }
    {
        Timer555 timer;
        timer.prepare(48000);
        for (const double duty : {.52,.90}) {
            timer.reset();
            timer.configure(440,duty);
            auto previous=timer.tick().cap;
            double lo=9, hi=0;
            int up=0, down=0;
            for (int i=0;i<5000;++i) {
                const auto next=timer.tick().cap;
                if (i>=1000) {
                    up += next > previous;
                    down += next < previous;
                    lo=std::min(lo,next);
                    hi=std::max(hi,next);
                }
                previous=next;
            }
            const double fraction=double(up)/(up+down);
            if (std::abs(fraction-duty)>.02 || lo<2.99 || hi>6.01 || hi-lo<2.8) return 14;
            std::cout << "CAP 440 Hz, duty " << duty << ": " << lo << ".." << hi
                      << " V, rising fraction " << fraction << '\n';
        }
    }

    auto rms = [](int model, int note, bool push, double transpose = 0.) {
        Voice voice;
        voice.prepare(48000);
        auto p=defaults();
        p[ampProfile]=model; p[tune]=transpose; p[timerCharacter]=0;
        if (push) {
            p[drive]=1; p[gain]=26; p[level]=1; p[tone]=16000;
        }
        voice.setParameters(p);
        voice.noteOn(note);
        std::array<float, 4800> block{};
        for (int i=0;i<3;++i) voice.render(block.data(),static_cast<int>(block.size()),Output::out);
        double square=0, sum=0;
        for (auto sample : block) {
            square+=sample*sample;
            sum+=sample;
        }
        return std::sqrt(square/block.size()-std::pow(sum/block.size(),2));
    };
    for (const int note : {33,69,93,117,129}) {
        std::array<double,4> pushed{};
        std::cout << "Pushed OUT, MIDI " << note << ", RMS dBFS:";
        for (int i=0;i<4;++i) {
            pushed[i]=rms(i,std::min(note,117),true,note>117 ? 12. : 0.);
            if (!std::isfinite(pushed[i]) || pushed[i] <= 0) return 15;
            std::cout << ' ' << 20*std::log10(pushed[i]);
        }
        std::cout << '\n';
        if (note==117 && !(pushed[1]>pushed[2] && pushed[2]>pushed[0] && pushed[0]>pushed[3]
                           && pushed[1]/pushed[0]>1.15 && pushed[1]/pushed[3]>1.45)) return 16;
    }
    const auto lm741Clean=rms(0,69,false);
    const auto tl072Clean=rms(1,69,false);
    if (std::abs(20*std::log10(lm741Clean/tl072Clean)) > .5) return 17;
    {
        constexpr std::size_t sampleCount=4096;
        std::array<std::array<float,sampleCount>,factoryPresets.size()> capture{};
        for (unsigned i=0;i<factoryPresets.size();++i) {
            Voice voice;
            voice.prepare(48000);
            auto settings=factoryPresets[i].knobs;
            for (unsigned param=0;param<settings.size();++param)
                if (settings[param]!=limit(static_cast<P>(param),settings[param])) return 19;
            voice.setParameters(settings);
            voice.noteOn(69);
            auto& out=capture[i];
            const auto tap=settings[capTap]>.5 ? Output::cap : Output::out;
            for (int block=0;block<5;++block) voice.render(out.data(),sampleCount,tap);
            double rms=0;
            for (const auto sample : out) {
                if (!std::isfinite(sample) || std::abs(sample)>.951f) return 20;
                rms+=sample*sample;
            }
            if (rms<.01) {
                std::cout << "Preset " << i+1 << " is too quiet at 440 Hz, RMS " << std::sqrt(rms/sampleCount) << '\n';
                return 21;
            }
            for (unsigned other=0;other<i;++other) {
                double distance=0;
                for (std::size_t n=0;n<sampleCount;++n)
                    distance+=std::pow(out[n]-capture[other][n],2);
                if (distance<.01) return 22;
            }
        }
        std::cout << factoryPresets.size() << " curated presets: distinct bounded DSP outputs\n";
    }
    {
        std::array<unsigned,sectionCount> groups{};
        std::array<bool,icPanels.size()> icCovered{};
        for (const auto& preset : factoryPresets) {
            if (!preset.name || !*preset.name || preset.section>=groups.size()) return 24;
            ++groups[preset.section];
            if (preset.knobs[bendHeld]!=0) return 25;
            if (preset.section==effectGallery) {
                if (preset.knobs[fxOn]!=1) return 26;
                icCovered[static_cast<unsigned>(preset.knobs[fxType])]=true;
            }
        }
        if (groups[oscillator]!=timerModels.size() || groups[effectGallery]!=icPanels.size()) return 27;
        if (std::find(icCovered.begin(),icCovered.end(),false)!=icCovered.end()) return 28;
        for (unsigned i=5;i<=7;++i) {
            auto values=factoryPresets[i].knobs;
            values[timerProfile]=factoryPresets[4].knobs[timerProfile];
            if (values!=factoryPresets[4].knobs) return 29;
        }
    }
    if (!spice_bench::validate()) return 18;
    if (!timer_bench::validate()) return 32;
    if (!fx_bench::compare(false) || !fx_bench::validate()) return 23;
    std::cout << "175 tuning/duty cases passed; worst pitch error: " << worstCents << " cents\n"
              << "4 block sizes: mono priority, bend, OUT/CAP and release passed\n";
}

