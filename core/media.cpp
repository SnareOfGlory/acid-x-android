#include "media.h"

#include <sys/stat.h>
#include <dirent.h>
#include <unistd.h>

#include <cstdio>
#include <cstring>

#include "wan.h"

#define DR_WAV_IMPLEMENTATION
#define DR_MP3_IMPLEMENTATION
#define DR_FLAC_IMPLEMENTATION
#define DR_WAV_NO_STDIO
#define DR_MP3_NO_STDIO
#define DR_FLAC_NO_STDIO
#include "../third_party/dr_libs/dr_wav.h"
#include "../third_party/dr_libs/dr_mp3.h"
#include "../third_party/dr_libs/dr_flac.h"

namespace acid {

bool (*decodeFallback)(const uint8_t*, size_t, Decoded&, std::string&) = nullptr;

static void split(const float* inter, size_t frames, int ch, float sr, Decoded& out) {
  out.ch = ch > 1 ? 2 : 1;
  out.len = (int)frames;
  out.sr = sr;
  for (int c = 0; c < out.ch; c++) out.data[c].resize(frames);
  for (size_t i = 0; i < frames; i++) {
    if (ch == 1) out.data[0][i] = inter[i];
    else { out.data[0][i] = inter[i * ch]; out.data[1][i] = inter[i * ch + 1]; }
  }
}

bool decodeAudio(const uint8_t* d, size_t n, Decoded& out, std::string& err) {
  unsigned int ch = 0, sr = 0;
  drwav_uint64 frames = 0;
  if (n >= 12 && (!std::memcmp(d, "RIFF", 4) || !std::memcmp(d, "RF64", 4))) {
    float* p = drwav_open_memory_and_read_pcm_frames_f32(d, n, &ch, &sr, &frames, nullptr);
    if (p) { split(p, frames, ch, (float)sr, out); drwav_free(p, nullptr); return out.len > 0; }
  }
  if (n >= 4 && !std::memcmp(d, "fLaC", 4)) {
    drflac_uint64 f = 0;
    float* p = drflac_open_memory_and_read_pcm_frames_f32(d, n, &ch, &sr, &f, nullptr);
    if (p) { split(p, f, ch, (float)sr, out); drflac_free(p, nullptr); return out.len > 0; }
  }
  if (n >= 3 && (!std::memcmp(d, "ID3", 3) || (d[0] == 0xFF && (d[1] & 0xE0) == 0xE0))) {
    drmp3_config cfg{};
    drmp3_uint64 f = 0;
    float* p = drmp3_open_memory_and_read_pcm_frames_f32(d, n, &cfg, &f, nullptr);
    if (p) { split(p, f, cfg.channels, (float)cfg.sampleRate, out); drmp3_free(p, nullptr); return out.len > 0; }
  }
  if (decodeFallback && decodeFallback(d, n, out, err)) return out.len > 0;
  if (err.empty()) err = "This audio format can't be read here (use WAV, MP3, FLAC" + std::string(decodeFallback ? ", M4A, OGG" : "") + ").";
  return false;
}

std::vector<uint8_t> wavBytes(const float* mono, size_t n, int sr) {
  std::vector<uint8_t> o(44 + n * 2);
  auto w32 = [&](size_t at, uint32_t v) { for (int i = 0; i < 4; i++) o[at + i] = (uint8_t)(v >> (8 * i)); };
  auto w16 = [&](size_t at, uint16_t v) { o[at] = (uint8_t)v; o[at + 1] = (uint8_t)(v >> 8); };
  std::memcpy(&o[0], "RIFF", 4); w32(4, (uint32_t)(36 + n * 2)); std::memcpy(&o[8], "WAVEfmt ", 8);
  w32(16, 16); w16(20, 1); w16(22, 1); w32(24, (uint32_t)sr); w32(28, (uint32_t)sr * 2); w16(32, 2); w16(34, 16);
  std::memcpy(&o[36], "data", 4); w32(40, (uint32_t)(n * 2));
  for (size_t i = 0; i < n; i++) {
    float v = mono[i] < -1 ? -1 : mono[i] > 1 ? 1 : mono[i];
    w16(44 + i * 2, (uint16_t)(int16_t)std::lround(v * 32767));
  }
  return o;
}

MediaHub::MediaHub(std::string dir) : dir_(std::move(dir)) { ::mkdir(dir_.c_str(), 0700); }
MediaHub::~MediaHub() = default;

std::string MediaHub::path(const std::string& key) const {
  static const char* hx = "0123456789abcdef";
  std::string p = dir_ + "/";
  for (unsigned char c : key) { p += hx[c >> 4]; p += hx[c & 15]; }
  return p;
}

bool MediaHub::put(const std::string& key, const uint8_t* d, size_t n) {
  std::string p = path(key), tmp = p + ".tmp";
  FILE* f = std::fopen(tmp.c_str(), "wb");
  if (!f) return false;
  bool ok = std::fwrite(d, 1, n, f) == n;
  ok = std::fclose(f) == 0 && ok;
  return ok && std::rename(tmp.c_str(), p.c_str()) == 0;
}

bool MediaHub::get(const std::string& key, std::vector<uint8_t>& out) {
  FILE* f = std::fopen(path(key).c_str(), "rb");
  if (!f) return false;
  std::fseek(f, 0, SEEK_END);
  long n = std::ftell(f);
  std::fseek(f, 0, SEEK_SET);
  out.resize(n > 0 ? (size_t)n : 0);
  bool ok = n <= 0 || std::fread(out.data(), 1, (size_t)n, f) == (size_t)n;
  std::fclose(f);
  return ok;
}

void MediaHub::del(const std::string& key) { ::unlink(path(key).c_str()); }

std::string MediaHub::keysJson() {
  std::string s = "[";
  if (DIR* d = ::opendir(dir_.c_str())) {
    while (dirent* e = ::readdir(d)) {
      std::string n = e->d_name;
      if (n.size() < 2 || n.size() % 2 || n.find('.') != std::string::npos) continue;
      std::string k;
      for (size_t i = 0; i + 1 < n.size(); i += 2) k += (char)std::stoi(n.substr(i, 2), nullptr, 16);
      std::string esc;
      for (char c : k) { if (c == '"' || c == '\\') esc += '\\'; esc += c; }
      if (s.size() > 1) s += ",";
      s += "\"" + esc + "\"";
    }
    ::closedir(d);
  }
  return s + "]";
}

int MediaHub::start(std::vector<uint8_t>&& bytes) {
  int id;
  { std::lock_guard<std::mutex> g(mu_); id = nextJob_++; }
  auto data = std::make_shared<std::vector<uint8_t>>(std::move(bytes));
  std::thread t([this, id, data]() {
    auto out = std::make_shared<Decoded>();
    std::string err;
    bool ok = decodeAudio(data->data(), data->size(), *out, err);
    if (ok && out->sr > 0 && out->len > out->sr * 60 * 12) { ok = false; err = "Audio longer than 12 minutes."; out.reset(); }
    {
      std::lock_guard<std::mutex> g(mu_);
      if (ok) done_[id] = out; else failed_[id] = err.empty() ? "Could not decode the audio." : err;
    }
    if (postJs) postJs("__decodeDone(" + std::to_string(id) + ")");
  });
  t.detach();  // the hub lives as long as the app
  return id;
}

static std::string jsonEsc(const std::string& s) {
  std::string o;
  for (char c : s) { if (c == '"' || c == '\\') o += '\\'; if ((unsigned char)c >= 0x20) o += c; }
  return o;
}

std::string MediaHub::take(int job, wan::Engine* e) {
  std::shared_ptr<Decoded> d;
  {
    std::lock_guard<std::mutex> g(mu_);
    auto f = failed_.find(job);
    if (f != failed_.end()) { std::string err = f->second; failed_.erase(f); return "{\"err\":\"" + jsonEsc(err) + "\"}"; }
    auto it = done_.find(job);
    if (it == done_.end()) return "{\"err\":\"not ready\"}";
    d = it->second;
    done_.erase(it);
  }
  auto b = std::make_shared<wan::Buffer>();
  b->ch = d->ch; b->len = d->len; b->sr = d->sr;
  for (int c = 0; c < d->ch; c++) b->data[c] = std::move(d->data[c]);
  int nid;
  { std::lock_guard<std::mutex> g(mu_); nid = nextNid_++; bufs_[nid] = b; }
  if (e) e->buffers[nid] = b;
  char out[160];
  std::snprintf(out, sizeof out, "{\"nid\":%d,\"ch\":%d,\"len\":%d,\"sr\":%g}", nid, b->ch, b->len, b->sr);
  return out;
}

bool MediaHub::channel(int nid, int ch, std::vector<float>& out) {
  std::lock_guard<std::mutex> g(mu_);
  auto it = bufs_.find(nid);
  if (it == bufs_.end() || ch < 0 || ch >= it->second->ch) return false;
  out = it->second->data[ch];
  return true;
}

void MediaHub::free(int nid, wan::Engine* e) {
  { std::lock_guard<std::mutex> g(mu_); bufs_.erase(nid); }
  if (e) e->buffers.erase(nid);
}

void MediaHub::attach(wan::Engine* e) {
  if (!e) return;
  std::lock_guard<std::mutex> g(mu_);
  for (auto& kv : bufs_) e->buffers[kv.first] = kv.second;
}

}  // namespace acid
