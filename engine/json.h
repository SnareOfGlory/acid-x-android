// Small JSON reader for the bridge protocol (arrays of commands; numbers, strings, nested objects).
#pragma once
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

namespace wan {

struct Json {
  enum T { NUL, BOOL, NUM, STR, ARR, OBJ } t = NUL;
  double n = 0;
  bool b = false;
  std::string s;
  std::vector<Json> a;
  std::vector<std::pair<std::string, Json>> o;
  const Json& operator[](size_t i) const { static Json nil; return i < a.size() ? a[i] : nil; }
  const Json& get(const char* k) const { static Json nil; for (auto& p : o) if (p.first == k) return p.second; return nil; }
  bool has(const char* k) const { for (auto& p : o) if (p.first == k) return true; return false; }
  double num(double d = 0) const { return t == NUM ? n : t == BOOL ? (b ? 1 : 0) : d; }
  bool truthy() const { return t == BOOL ? b : t == NUM ? n != 0 : t == STR ? !s.empty() : t == ARR || t == OBJ; }
  bool isNum() const { return t == NUM && std::isfinite(n); }
  size_t size() const { return t == ARR ? a.size() : 0; }
};

struct JsonReader {
  const char* p;
  const char* e;
  JsonReader(const char* s, size_t len) : p(s), e(s + len) {}
  void ws() { while (p < e && (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t')) p++; }
  bool parse(Json& v) {
    ws();
    if (p >= e) return false;
    char c = *p;
    if (c == '[') {
      p++; v.t = Json::ARR; ws();
      if (p < e && *p == ']') { p++; return true; }
      for (;;) {
        v.a.emplace_back();
        if (!parse(v.a.back())) return false;
        ws();
        if (p < e && *p == ',') { p++; continue; }
        if (p < e && *p == ']') { p++; return true; }
        return false;
      }
    }
    if (c == '{') {
      p++; v.t = Json::OBJ; ws();
      if (p < e && *p == '}') { p++; return true; }
      for (;;) {
        ws(); Json k;
        if (!parse(k) || k.t != Json::STR) return false;
        ws(); if (p >= e || *p != ':') return false; p++;
        v.o.emplace_back(k.s, Json());
        if (!parse(v.o.back().second)) return false;
        ws();
        if (p < e && *p == ',') { p++; continue; }
        if (p < e && *p == '}') { p++; return true; }
        return false;
      }
    }
    if (c == '"') {
      p++; v.t = Json::STR;
      while (p < e && *p != '"') {
        if (*p == '\\' && p + 1 < e) {
          p++;
          char x = *p++;
          switch (x) {
            case 'n': v.s += '\n'; break; case 't': v.s += '\t'; break; case 'r': v.s += '\r'; break;
            case 'b': v.s += '\b'; break; case 'f': v.s += '\f'; break;
            case 'u': {
              if (e - p < 4) return false;
              unsigned cp = std::strtoul(std::string(p, 4).c_str(), nullptr, 16); p += 4;
              if (cp < 0x80) v.s += (char)cp;
              else if (cp < 0x800) { v.s += (char)(0xC0 | (cp >> 6)); v.s += (char)(0x80 | (cp & 0x3F)); }
              else { v.s += (char)(0xE0 | (cp >> 12)); v.s += (char)(0x80 | ((cp >> 6) & 0x3F)); v.s += (char)(0x80 | (cp & 0x3F)); }
              break;
            }
            default: v.s += x;
          }
        } else v.s += *p++;
      }
      if (p >= e) return false;
      p++;
      return true;
    }
    if (c == 't' && e - p >= 4 && !std::strncmp(p, "true", 4)) { p += 4; v.t = Json::BOOL; v.b = true; return true; }
    if (c == 'f' && e - p >= 5 && !std::strncmp(p, "false", 5)) { p += 5; v.t = Json::BOOL; v.b = false; return true; }
    if (c == 'n' && e - p >= 4 && !std::strncmp(p, "null", 4)) { p += 4; v.t = Json::NUL; return true; }
    // number
    char* end = nullptr;
    std::string tmp(p, std::min<size_t>(e - p, 40));
    v.n = std::strtod(tmp.c_str(), &end);
    if (end == tmp.c_str()) return false;
    p += end - tmp.c_str();
    v.t = Json::NUM;
    return true;
  }
};

inline bool parseJson(const char* s, size_t len, Json& out) { JsonReader r(s, len); return r.parse(out); }

inline std::string jsonEscape(const std::string& s) {
  std::string r = "\"";
  for (char c : s) {
    if (c == '"' || c == '\\') { r += '\\'; r += c; }
    else if (c == '\n') r += "\\n";
    else if ((unsigned char)c < 0x20) { char b[8]; std::snprintf(b, 8, "\\u%04x", c); r += b; }
    else r += c;
  }
  return r + "\"";
}

// base64 of little-endian float32 arrays (buffers and waveshaper curves)
inline std::vector<float> b64floats(const std::string& s) {
  static int T[256]; static bool init = false;
  if (!init) { for (int i = 0; i < 256; i++) T[i] = -1; const char* A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; for (int i = 0; i < 64; i++) T[(unsigned char)A[i]] = i; init = true; }
  std::vector<unsigned char> bytes; bytes.reserve(s.size() * 3 / 4);
  int val = 0, bits = -8;
  for (unsigned char c : s) { if (T[c] < 0) continue; val = (val << 6) + T[c]; bits += 6; if (bits >= 0) { bytes.push_back((val >> bits) & 0xFF); bits -= 8; } }
  std::vector<float> f(bytes.size() / 4);
  if (!f.empty()) std::memcpy(f.data(), bytes.data(), f.size() * 4);
  return f;
}

inline std::string b64encode(const unsigned char* d, size_t n) {
  const char* A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string r; r.reserve((n + 2) / 3 * 4);
  size_t i = 0;
  for (; i + 2 < n; i += 3) { unsigned v = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; r += A[v >> 18]; r += A[(v >> 12) & 63]; r += A[(v >> 6) & 63]; r += A[v & 63]; }
  if (i < n) { unsigned v = d[i] << 16; if (i + 1 < n) v |= d[i + 1] << 8; r += A[v >> 18]; r += A[(v >> 12) & 63]; r += (i + 1 < n) ? A[(v >> 6) & 63] : '='; r += '='; }
  return r;
}

}  // namespace wan
