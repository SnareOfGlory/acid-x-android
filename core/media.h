// ACID-X N: audio files for the core. Bytes the app keeps (samples, vocals, deck files) live in a blob directory;
// decoding runs on a worker thread and hands the result straight to the engine as a buffer (no JSON round trip);
// the microphone records into a WAV. One MediaHub per app, used by the platform's Bridge.
#pragma once
#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace wan { struct Engine; struct Buffer; }

namespace acid {

struct Decoded {
  int ch = 0, len = 0;
  float sr = 0;
  std::vector<float> data[2];
};

// wav / mp3 / flac in the common code; a platform may add more formats (Android: its media decoders)
bool decodeAudio(const uint8_t* d, size_t n, Decoded& out, std::string& err);
extern bool (*decodeFallback)(const uint8_t* d, size_t n, Decoded& out, std::string& err);
std::vector<uint8_t> wavBytes(const float* mono, size_t n, int sr);  // 16-bit PCM

class MediaHub {
 public:
  static constexpr int kNativeBase = 1 << 24;  // engine buffer ids for decoded audio (the shim's own ids start at 1)
  explicit MediaHub(std::string blobDir);
  ~MediaHub();
  // the JavaScript side's completion calls arrive through this (the platform queues it for the control thread)
  std::function<void(const std::string&)> postJs;
  // blobs
  bool put(const std::string& key, const uint8_t* d, size_t n);
  bool get(const std::string& key, std::vector<uint8_t>& out);
  void del(const std::string& key);
  std::string keysJson();
  // decoding: start() returns a job id; when done, postJs("__decodeDone(id,err)"); take() (control thread) moves the
  // result into the engine and returns {"nid","ch","len","sr"}
  int start(std::vector<uint8_t>&& bytes);
  std::string take(int job, wan::Engine* e);
  bool channel(int nid, int ch, std::vector<float>& out);
  void free(int nid, wan::Engine* e);
  void attach(wan::Engine* e);  // a new engine: give it every decoded buffer again
 private:
  std::string dir_;
  std::mutex mu_;
  int nextJob_ = 1, nextNid_ = kNativeBase;
  std::map<int, std::shared_ptr<Decoded>> done_;
  std::map<int, std::string> failed_;
  std::map<int, std::shared_ptr<wan::Buffer>> bufs_;
  std::string path(const std::string& key) const;
};

}  // namespace acid
