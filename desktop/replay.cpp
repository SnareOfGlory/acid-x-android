// Offline replay: feed a recorded bridge log (one JSON object per line: {"t":seconds,"b":[batch]})
// into the native engine and write the output as a 16-bit stereo WAV.
// usage: replay <log.jsonl> <out.wav> [sampleRate] [extraSeconds]
#include <chrono>
#include <functional>
#include <cstdlib>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "../engine/json.h"
#include "../engine/wan.h"

int main(int argc, char** argv) {
  if (argc < 3) { std::fprintf(stderr, "usage: replay log.jsonl out.wav [sr] [tail]\n"); return 1; }
  float sr = argc > 3 ? std::atof(argv[3]) : 48000;
  double tail = argc > 4 ? std::atof(argv[4]) : 1.0;
  wan::Engine E(sr);
  E.direct = true;
  std::ifstream in(argv[1]);
  std::string line;
  std::vector<float> L, R;
  float l[wan::Q], r[wan::Q];
  double cpu = 0;
  int64_t quanta = 0;
  size_t maxLive = 0;
  auto render = [&]() {
    auto a = std::chrono::steady_clock::now();
    E.renderQuantum(l, r);
    cpu += std::chrono::duration<double>(std::chrono::steady_clock::now() - a).count();
    quanta++;
    maxLive = std::max(maxLive, E.live.size());
    L.insert(L.end(), l, l + wan::Q);
    R.insert(R.end(), r, r + wan::Q);
  };
  size_t batches = 0;
  while (std::getline(in, line)) {
    wan::Json j;
    if (!wan::parseJson(line.data(), line.size(), j)) continue;
    double t = j.get("t").num(0);
    while (E.frame / (double)sr < t) render();
    // re-serialise just the batch: find "b": in the raw line
    size_t p = line.find("\"b\":");
    if (p == std::string::npos) continue;
    std::string b = line.substr(p + 4, line.size() - (p + 4) - 1);
    E.handle(b.data(), b.size(), E.frame / (double)sr);
    batches++;
  }
  int64_t endF = E.frame + (int64_t)(tail * sr);
  while (E.frame < endF) render();
#ifdef WAN_PROFILE
  { std::vector<std::pair<double, std::string>> v; double tot = 0; for (auto& kv : wan::profTable()) { v.push_back({kv.second.first, kv.first}); tot += kv.second.first; }
    std::sort(v.rbegin(), v.rend()); for (auto& x : v) std::fprintf(stderr, "%-22s %7.1f ms  %5.1f%%  calls %ld\n", x.second.c_str(), x.first * 1e3, 100 * x.first / tot, wan::profTable()[x.second].second); }
#endif
  if (getenv("WAN_DEBUG")) for (auto* n : E.live) if (n->kind == "conv" || n->kind == "delay" || n->kind == "grid" || n->kind == "zldyn") std::printf("%s id=%d peak=%.4f in=%zu out=%zu ch=%d\n", n->kind.c_str(), n->id, n->dbgPeak, n->in.size(), n->outNodes.size(), n->out.ch);
  if (getenv("WAN_TRACE")) {
    int root = std::atoi(getenv("WAN_TRACE"));
    std::function<void(wan::Node*, int)> walk = [&](wan::Node* n, int d) {
      std::printf("%*s%s id=%d peak=%.5f inputs=%zu params:", d * 2, "", n->kind.c_str(), n->id, n->dbgPeak, n->in.size());
      for (auto* p : n->params) { std::printf(" %s=%.4g(ev%zu,in%zu)", p->name.c_str(), p->value, p->ev.size(), p->inputs.size()); for (auto& e : p->ev) std::printf("[type%d t=%.4f v=%.4g tau=%.4g]", e.type, e.t, e.v, e.tau); }
      std::printf("\n");
      if (d < 5) for (auto* s : n->in) walk(s, d + 1);
    };
    auto it = E.nodes.find(root); if (it != E.nodes.end()) walk(it->second, 0);
  }
  E.collect();
  // wav
  FILE* f = std::fopen(argv[2], "wb");
  uint32_t n = (uint32_t)L.size();
  auto w32 = [&](uint32_t v) { std::fwrite(&v, 4, 1, f); };
  auto w16 = [&](uint16_t v) { std::fwrite(&v, 2, 1, f); };
  std::fwrite("RIFF", 1, 4, f); w32(36 + n * 4); std::fwrite("WAVEfmt ", 1, 8, f); w32(16); w16(1); w16(2); w32((uint32_t)sr); w32((uint32_t)sr * 4); w16(4); w16(16);
  std::fwrite("data", 1, 4, f); w32(n * 4);
  for (uint32_t i = 0; i < n; i++) {
    int16_t a = (int16_t)std::lrint(std::max(-1.f, std::min(1.f, L[i])) * 32767), b = (int16_t)std::lrint(std::max(-1.f, std::min(1.f, R[i])) * 32767);
    std::fwrite(&a, 2, 1, f); std::fwrite(&b, 2, 1, f);
  }
  std::fclose(f);
  double secs = E.frame / (double)sr;
  std::printf("{\"batches\":%zu,\"seconds\":%.2f,\"cpu_s\":%.3f,\"cpu_pct\":%.1f,\"max_live_nodes\":%zu,\"live_end\":%zu,\"nodes_map_end\":%zu}\n", batches, secs, cpu, cpu / secs * 100, maxLive, E.live.size(), E.nodes.size());
  return 0;
}
