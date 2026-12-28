// Runs the ACID-X app logic headless (QuickJS + prelude + shim + app + headless.js) against the native engine with a
// virtual clock, so the native app's core can be checked on a desktop. Writes the engine command log and a WAV.
// usage: headless <bundle-dir> <out.wav> <seconds> [state.json] [log.jsonl]
//   bundle-dir holds prelude.js shim.js app.js headless.js (tools/build_native_js.py writes them)
#include <cmath>
#include <unistd.h>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <map>
#include <sstream>
#include <string>
#include <vector>

#include <deque>
#include <mutex>
#include <thread>
#include <chrono>
#include "../core/jshost.h"
#include "../core/media.h"
#include "../core/reactive_meter.h"
#include "wan.h"

static std::string readFile(const std::string& p) { std::ifstream f(p, std::ios::binary); std::stringstream s; s << f.rdbuf(); return s.str(); }

struct SimBridge : acid::Bridge {
  float sr = 48000;
  wan::Engine* E = nullptr;
  double vtMs = 0;  // virtual clock
  bool running = false;
  std::map<std::string, std::string> store;
  FILE* logf = nullptr;
  long batches = 0;
  std::string infoJson() {
    char b[200];
    std::snprintf(b, sizeof b, "{\"sr\":%g,\"base\":%.6f,\"out\":0.010,\"running\":%s,\"t\":%.9f}", sr, 128.0 / sr, running ? "true" : "false", E ? E->frame / (double)sr : 0.0);
    return b;
  }
  std::string open(const std::string&) override { delete E; E = new wan::Engine(sr); E->direct = false; running = true; if (hub) hub->attach(E); return infoJson(); }
  std::string cmd(const std::string& j) override {
    if (!E) return "{}";
    double now = E->frame / (double)sr;
    if (logf && j.size() > 2 && j != "[[\"ping\"]]") { std::fprintf(logf, "{\"t\":%.6f,\"b\":%s}\n", now, j.c_str()); batches++; }
    return E->handle(j.data(), j.size(), now);
  }
  std::string info() override { return infoJson(); }
  void resume() override { running = true; }
  void suspend() override { running = false; }
  std::string analyser(int, int) override { return ""; }
  std::string recWav(int id, bool limit) override { return E ? E->recordingWav(id, limit) : ""; }
  // SAVEDIR=dir: files the app saves (recordings, projects) are written there, for tests
  bool saveFile(const std::string& n, const std::string&, const std::string& b64) override {
    std::fprintf(stderr, "[save] %s (%zu b64)\n", n.c_str(), b64.size());
    const char* dir = std::getenv("SAVEDIR");
    if (!dir) return true;
    static const std::string A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out; int val = 0, bits = -8;
    size_t comma = b64.find(','), start = (b64.rfind("data:", 0) == 0 && comma != std::string::npos) ? comma + 1 : 0;
    for (size_t i = start; i < b64.size(); i++) { size_t k = A.find(b64[i]); if (k == std::string::npos) continue; val = (val << 6) + (int)k; bits += 6; if (bits >= 0) { out.push_back(char((val >> bits) & 0xFF)); bits -= 8; } }
    std::string path = std::string(dir) + "/" + n;
    if (FILE* f = std::fopen(path.c_str(), "wb")) { std::fwrite(out.data(), 1, out.size(), f); std::fclose(f); }
    return true;
  }
  double nowMs() override { return vtMs; }
  void log_(int lv, const std::string& m) { std::fprintf(stderr, "%s %s\n", lv == 2 ? "[js:error]" : lv == 1 ? "[js:warn]" : "[js]", m.c_str()); }
  void log(int lv, const std::string& m) override { log_(lv, m); }
  bool storeGet(const std::string& k, std::string& v) override { auto it = store.find(k); if (it == store.end()) return false; v = it->second; return true; }
  void storeSet(const std::string& k, const std::string& v) override { store[k] = v; }
  void storeRemove(const std::string& k) override { store.erase(k); }
  std::string storeKeysJson() override { std::string s = "["; for (auto& kv : store) { if (s.size() > 1) s += ","; s += "\"" + kv.first + "\""; } return s + "]"; }
  // files and audio: MediaHub in STATEDIR/blobs (or a temp dir); completions queue up for the main loop
  acid::MediaHub* hub = nullptr;
  std::mutex qmu;
  std::deque<std::string> posted;
  double micT0 = -1;
  int micN = 0;
  bool blobPut(const std::string& k, const uint8_t* d, size_t n) override { return hub->put(k, d, n); }
  bool blobGet(const std::string& k, std::vector<uint8_t>& v) override { return hub->get(k, v); }
  void blobDel(const std::string& k) override { hub->del(k); }
  std::string blobKeysJson() override { return hub->keysJson(); }
  int decodeStart(std::vector<uint8_t>&& b) override { return hub->start(std::move(b)); }
  std::string decodeTake(int id) override { return hub->take(id, E); }
  bool bufData(int nid, int ch, std::vector<float>& out) override { return hub->channel(nid, ch, out); }
  void bufFree(int nid) override { hub->free(nid, E); }
  // the desktop microphone sings four syllables (a stand-in voice) for as long as it records
  std::string micStart() override { micT0 = vtMs; return ""; }
  std::string micStop() override {
    if (micT0 < 0) return "{\"err\":\"not recording\"}";
    int msr = 44100; size_t n = (size_t)((vtMs - micT0) / 1000.0 * msr); micT0 = -1;
    std::vector<float> m(n);
    for (size_t i = 0; i < n; i++) { double t = i / (double)msr, syl = std::fmod(t, 0.5); int k = (int)(t / 0.5);
      double f0 = 170 + 30 * (k % 4), env = syl > 0.05 && syl < 0.38 ? std::sin(M_PI * (syl - 0.05) / 0.33) : 0, ph = std::fmod(t * f0, 1.0);
      double v = (2 * ph - 1) * 0.35 + 0.25 * std::sin(2 * M_PI * 700 * t) * (2 * ph - 1); m[i] = (float)(v * env * 0.6); }
    auto w = acid::wavBytes(m.data(), m.size(), msr);
    std::string key = "mic/" + std::to_string(++micN); hub->put(key, w.data(), w.size());
    return "{\"key\":\"" + key + "\",\"len\":" + std::to_string(n) + ",\"sr\":" + std::to_string(msr) + "}";
  }
  double micLevel() override { return micT0 >= 0 ? 0.3 : 0; }
  void drain(acid::JsHost& js) {
    for (;;) { std::string e; { std::lock_guard<std::mutex> g(qmu); if (posted.empty()) break; e = posted.front(); posted.pop_front(); } js.call(e); }
  }
};

int main(int argc, char** argv) {
  if (argc < 4) { std::fprintf(stderr, "usage: headless <bundle-dir> <out.wav> <seconds> [state.json] [log.jsonl]\n"); return 1; }
  std::string dir = argv[1];
  double secs = std::atof(argv[3]);
  SimBridge br;
  if (const char* s = std::getenv("SR")) br.sr = std::atof(s);
  // STATEDIR keeps localStorage (store.json) and the blob files between runs
  std::string stateDir = std::getenv("STATEDIR") ? std::getenv("STATEDIR") : "";
  acid::MediaHub hub(stateDir.empty() ? "/tmp/acidx-blobs-" + std::to_string(::getpid()) : stateDir + "/blobs");
  br.hub = &hub;
  hub.postJs = [&br](const std::string& e) { std::lock_guard<std::mutex> g(br.qmu); br.posted.push_back(e); };
  if (!stateDir.empty()) { std::string j = readFile(stateDir + "/store.json"); size_t p = 0;
    while ((p = j.find("\n", p)) != std::string::npos) break;  // one "key\tvalue" per line
    std::istringstream in(j); std::string line;
    while (std::getline(in, line)) { size_t t = line.find('\t'); if (t != std::string::npos) { std::string v = line.substr(t + 1), o; for (size_t i = 0; i < v.size(); i++) { if (v[i] == '\\' && i + 1 < v.size()) { o += v[i + 1] == 'n' ? '\n' : v[i + 1]; i++; } else o += v[i]; } br.store[line.substr(0, t)] = o; } } }
  if (argc > 4 && std::string(argv[4]) != "-") br.store["acid-master-blaster-x-v3-2"] = readFile(argv[4]);
  if (argc > 5) br.logf = std::fopen(argv[5], "w");
  acid::JsHost js(&br);
  if (std::getenv("RANDCONST")) js.eval("Math.random=()=>0.5;", "rand");
  if (const char* seed = std::getenv("SEED")) js.eval(std::string("{let x=") + seed + ">>>0||1;Math.random=()=>{x^=x<<13;x>>>=0;x^=x>>>17;x^=x<<5;x>>>=0;return x/4294967296;};}", "seed");
  std::vector<std::string> files;
  { std::string l = readFile(dir + "/scripts.txt"); size_t a = 0, b;
    while ((b = l.find('\n', a)) != std::string::npos) { if (b > a) files.push_back(l.substr(a, b - a)); a = b + 1; }
    if (files.empty()) files = {"prelude.js", "shim.js", "app.js", "headless.js"}; }
  for (const std::string& fs : files) {
    const char* f = fs.c_str();
    std::string src = readFile(dir + "/" + f);
    if (src.empty()) { std::fprintf(stderr, "missing %s\n", f); return 1; }
    if (!js.eval(src, f)) { std::fprintf(stderr, "failed in %s\n", f); return 1; }
  }
  // let boot finish (loadState is async; decodes come back from their threads)
  for (int i = 0; i < 50; i++) { br.vtMs += 1; js.runTimers(); br.drain(js); }
  std::fprintf(stderr, "ready=%s\n", js.call("NATIVE.ready").c_str());
  if (const char* d = std::getenv("DUMP")) {  // "file=expr;;file=expr": writes each result (JSON) to its file
    std::string all = d; size_t a = 0;
    while (a < all.size()) { size_t b = all.find(";;", a); if (b == std::string::npos) b = all.size();
      std::string e = all.substr(a, b - a); size_t eq = e.find('=');
      if (eq != std::string::npos) { std::string out = js.call(e.substr(eq + 1)); if (FILE* f = std::fopen(e.substr(0, eq).c_str(), "w")) { std::fputs(out.c_str(), f); std::fclose(f); } }
      a = b + 2; }
  }
  if (const char* ex = std::getenv("EXPRS")) {  // ';;'-separated expressions to try after boot
    std::string all = ex; size_t a = 0;
    while (a <= all.size()) { size_t b = all.find(";;", a); if (b == std::string::npos) b = all.size();
      std::string e = all.substr(a, b - a); if (!e.empty()) std::fprintf(stderr, "> %s\n%.400s\n", e.c_str(), js.call(e).c_str()); a = b + 2; }
  }
  js.call("NATIVE.play()");
  std::vector<float> L, R;
  const double qms = 128.0 / br.sr * 1000.0;
  double nextTimer = 0;
  long quanta = (long)(secs * br.sr / 128);
  float l[128], r[128];
  // TRACE MF-uX/P1: exercise the exact Android meter against real engine output.
  // Opt-in host-only instrumentation; audio buffers remain read-only.
  acid::ReactiveMeter visualMeter;
  FILE* visualTrace = nullptr;
  uint64_t lastVisual = 0;
  double nextVisual = 0;
  if (const char* path = std::getenv("REACTIVE_TRACE")) {
    visualTrace = std::fopen(path, "w");
    if (!visualTrace) { std::perror("REACTIVE_TRACE"); return 1; }
    visualMeter.setEnabled(true);
  }
  double stopAt = std::getenv("STOPAT") ? std::atof(std::getenv("STOPAT")) : -1;
  std::vector<std::pair<double, std::string>> at;  // AT="sec:expr|sec:expr" — expressions run at those times
  if (const char* a = std::getenv("AT")) { std::string all = a; size_t p = 0;
    while (p < all.size()) { size_t e = all.find('|', p); if (e == std::string::npos) e = all.size(); std::string it = all.substr(p, e - p); size_t c = it.find(':');
      if (c != std::string::npos) at.emplace_back(std::atof(it.substr(0, c).c_str()), it.substr(c + 1)); p = e + 1; } }
  for (long q = 0; q < quanta; q++) {
    br.vtMs += qms;
    if (stopAt > 0 && br.vtMs >= stopAt * 1000 && br.vtMs - qms < stopAt * 1000) js.call("NATIVE.stop()");
    for (auto& a : at) if (br.vtMs >= a.first * 1000 && br.vtMs - qms < a.first * 1000) std::fprintf(stderr, "@%.2f %s -> %.300s\n", a.first, a.second.c_str(), js.call(a.second).c_str());
    { size_t had; { std::lock_guard<std::mutex> g(br.qmu); had = br.posted.size(); } if (had) { br.drain(js); nextTimer = br.vtMs; } }
    if (br.vtMs >= nextTimer) { double n = js.runTimers(); nextTimer = n < 0 ? br.vtMs + 1000 : br.vtMs + n; }
    if (std::getenv("WAITDECODE")) for (int w = 0; w < 200 && !br.posted.size() && js.call("globalThis.__decodePending?__decodePending():0") != "0"; w++) std::this_thread::sleep_for(std::chrono::milliseconds(5));
    if (br.E && br.running) br.E->renderQuantum(l, r); else { std::fill(l, l + 128, 0.f); std::fill(r, r + 128, 0.f); }
    if (visualTrace) {
      visualMeter.process(l, r, 128, static_cast<int>(br.sr));
      if (br.vtMs >= nextVisual) {
        nextVisual += 1000. / 30.;
        const uint64_t packed = visualMeter.snapshot();
        if (packed && packed != lastVisual) {
          std::fprintf(visualTrace, "%.6f", br.vtMs / 1000.);
          for (int b = 0; b < acid::ReactiveMeter::Bands; ++b)
            std::fprintf(visualTrace, ",%u", unsigned((packed >> (5 * b)) & 31u));
          std::fputc('\n', visualTrace);
          lastVisual = packed;
        }
      }
    }
    L.insert(L.end(), l, l + 128); R.insert(R.end(), r, r + 128);
  }
  if (visualTrace) std::fclose(visualTrace);
  std::string evs = js.call("NATIVE.events().filter(e=>e.type!=='dirty')");
  std::fprintf(stderr, "events: %.600s\n", evs.c_str());
  std::fprintf(stderr, "playhead: %s\n", js.call("NATIVE.playhead()").c_str());
  // WAV
  FILE* f = std::fopen(argv[2], "wb");
  int n = (int)L.size(), sr = (int)br.sr;
  auto w32 = [&](int v) { std::fwrite(&v, 4, 1, f); };
  auto w16 = [&](short v) { std::fwrite(&v, 2, 1, f); };
  std::fwrite("RIFF", 1, 4, f); w32(36 + n * 4); std::fwrite("WAVEfmt ", 1, 8, f); w32(16); w16(1); w16(2); w32(sr); w32(sr * 4); w16(4); w16(16);
  std::fwrite("data", 1, 4, f); w32(n * 4);
  for (int i = 0; i < n; i++) { w16((short)std::lround(std::max(-1.f, std::min(1.f, L[i])) * 32767)); w16((short)std::lround(std::max(-1.f, std::min(1.f, R[i])) * 32767)); }
  std::fclose(f);
  if (br.logf) std::fclose(br.logf);
  if (!stateDir.empty()) { std::string o; for (auto& kv : br.store) { o += kv.first + "\t"; for (char ch : kv.second) { if (ch == '\\') o += "\\\\"; else if (ch == '\n') o += "\\n"; else o += ch; } o += "\n"; }
    FILE* sf = std::fopen((stateDir + "/store.json").c_str(), "w"); if (sf) { std::fputs(o.c_str(), sf); std::fclose(sf); } }
  std::fprintf(stderr, "batches %ld\n", br.batches);
  return 0;
}
