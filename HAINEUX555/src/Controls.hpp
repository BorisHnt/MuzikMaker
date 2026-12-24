#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace haineux {
enum P : unsigned {
 tune, pulse, level, gain, bias, drive, tone, chaos, temperature, aging, quality,
 attackTime, decayTime, sustain, releaseTime, volume, pitchMode, ampProfile, timerProfile,
 power, timerOn, ampOn, sag, glitch, mute, capTap, bendHeld,
 fxType, fxOn, fxTime, fxFeedback, fxColor, fxMix, timerCharacter, countParams
};
struct Range { double low, high, initial; };
inline constexpr std::array<Range,countParams> ranges{{
 {-36,36,0},{.05,.95,.52},{0,1,.8},{-12,40,12},{-.5,.5,0},{0,1,.28},
 {20,20000,8000},{0,1,0},{-40,125,25},{0,1,0},{0,1,1},
 {.0001,10,.005},{.001,10,.18},{0,1,.65},{.001,20,.09},{-48,6,-6},
 {0,2,0},{0,3,2},{0,3,1},{0,1,1},{0,1,1},{0,1,1},{0,1,0},{0,1,0},{0,1,0},{0,1,0},{0,1,0},
 {0,8,0},{0,1,0},{0,1,.20},{0,1,.25},{0,1,.50},{0,1,.30},{0,1,.65}
}};
using Values = std::array<double,countParams>;
inline constexpr Values defaults() noexcept {
 Values v{};
 for(std::size_t i=0;i<v.size();++i) v[i]=ranges[i].initial;
 return v;
}
inline double limit(P p,double v) noexcept {
 auto r=ranges[p];
 return std::isfinite(v) ? std::clamp(v,r.low,r.high) : r.initial;
}
}
