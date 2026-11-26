#include "jshost.h"

#include <cstring>

extern "C" {
#include "quickjs.h"
}

namespace acid {

static Bridge* B(JSContext* ctx) { return static_cast<JsHost*>(JS_GetContextOpaque(ctx))->bridge(); }

static std::string str(JSContext* ctx, JSValueConst v) {
  size_t n = 0;
  const char* c = JS_ToCStringLen(ctx, &n, v);
  if (!c) return {};
  std::string s(c, n);
  JS_FreeCString(ctx, c);
  return s;
}
static JSValue jstr(JSContext* ctx, const std::string& s) { return JS_NewStringLen(ctx, s.data(), s.size()); }
static std::string arg(JSContext* ctx, int argc, JSValueConst* argv, int i) { return i < argc ? str(ctx, argv[i]) : std::string(); }
static int iarg(JSContext* ctx, int argc, JSValueConst* argv, int i) {
  int32_t v = 0;
  if (i < argc) JS_ToInt32(ctx, &v, argv[i]);
  return v;
}

// ---- __host ----
static JSValue h_log(JSContext* c, JSValueConst, int argc, JSValueConst* argv) { B(c)->log(iarg(c, argc, argv, 0), arg(c, argc, argv, 1)); return JS_UNDEFINED; }
static JSValue h_now(JSContext* c, JSValueConst, int, JSValueConst*) { return JS_NewFloat64(c, B(c)->nowMs()); }
static JSValue h_wake(JSContext* c, JSValueConst, int, JSValueConst*) { B(c)->wake(); return JS_UNDEFINED; }
static JSValue h_get(JSContext* c, JSValueConst, int argc, JSValueConst* argv) {
  std::string v;
  return B(c)->storeGet(arg(c, argc, argv, 0), v) ? jstr(c, v) : JS_UNDEFINED;
}
static JSValue h_set(JSContext* c, JSValueConst, int argc, JSValueConst* argv) { B(c)->storeSet(arg(c, argc, argv, 0), arg(c, argc, argv, 1)); return JS_UNDEFINED; }
static JSValue h_rm(JSContext* c, JSValueConst, int argc, JSValueConst* argv) { B(c)->storeRemove(arg(c, argc, argv, 0)); return JS_UNDEFINED; }
static JSValue h_keys(JSContext* c, JSValueConst, int, JSValueConst*) { return jstr(c, B(c)->storeKeysJson()); }

// ---- AcidNative (the audio bridge the shim calls) ----
static JSValue n_open(JSContext* c, JSValueConst, int argc, JSValueConst* argv) { return jstr(c, B(c)->open(arg(c, argc, argv, 0))); }
static JSValue n_cmd(JSContext* c, JSValueConst, int argc, JSValueConst* argv) { return jstr(c, B(c)->cmd(arg(c, argc, argv, 0))); }
static JSValue n_info(JSContext* c, JSValueConst, int, JSValueConst*) { return jstr(c, B(c)->info()); }
static JSValue n_resume(JSContext* c, JSValueConst, int, JSValueConst*) { B(c)->resume(); return JS_UNDEFINED; }
static JSValue n_suspend(JSContext* c, JSValueConst, int, JSValueConst*) { B(c)->suspend(); return JS_UNDEFINED; }
static JSValue n_analyser(JSContext* c, JSValueConst, int argc, JSValueConst* argv) { return jstr(c, B(c)->analyser(iarg(c, argc, argv, 0), iarg(c, argc, argv, 1))); }
static JSValue n_recWav(JSContext* c, JSValueConst, int argc, JSValueConst* argv) { return jstr(c, B(c)->recWav(iarg(c, argc, argv, 0))); }
static JSValue n_save(JSContext* c, JSValueConst, int argc, JSValueConst* argv) {
  return JS_NewBool(c, B(c)->saveFile(arg(c, argc, argv, 0), arg(c, argc, argv, 1), arg(c, argc, argv, 2)));
}
static JSValue n_midi(JSContext* c, JSValueConst, int, JSValueConst*) { return jstr(c, B(c)->midiList()); }

static void fn(JSContext* c, JSValue obj, const char* name, JSCFunction* f, int n) {
  JS_SetPropertyStr(c, obj, name, JS_NewCFunction(c, f, name, n));
}

JsHost::JsHost(Bridge* b) : b_(b) {
  rt_ = JS_NewRuntime();
  JS_SetMaxStackSize(rt_, 4 * 1024 * 1024);
  ctx_ = JS_NewContext(rt_);
  JS_SetContextOpaque(ctx_, this);
  install();
}

JsHost::~JsHost() {
  JS_FreeContext(ctx_);
  JS_FreeRuntime(rt_);
}

void JsHost::install() {
  JSValue g = JS_GetGlobalObject(ctx_);
  JSValue h = JS_NewObject(ctx_);
  fn(ctx_, h, "log", h_log, 2); fn(ctx_, h, "now", h_now, 0); fn(ctx_, h, "wake", h_wake, 0);
  fn(ctx_, h, "storeGet", h_get, 1); fn(ctx_, h, "storeSet", h_set, 2); fn(ctx_, h, "storeRemove", h_rm, 1); fn(ctx_, h, "storeKeys", h_keys, 0);
  JS_SetPropertyStr(ctx_, g, "__host", h);
  JSValue n = JS_NewObject(ctx_);
  fn(ctx_, n, "open", n_open, 1); fn(ctx_, n, "cmd", n_cmd, 1); fn(ctx_, n, "info", n_info, 0);
  fn(ctx_, n, "resume", n_resume, 0); fn(ctx_, n, "suspend", n_suspend, 0); fn(ctx_, n, "analyser", n_analyser, 2);
  fn(ctx_, n, "recWav", n_recWav, 1); fn(ctx_, n, "saveFile", n_save, 3); fn(ctx_, n, "midiList", n_midi, 0);
  JS_SetPropertyStr(ctx_, g, "AcidNative", n);
  JS_FreeValue(ctx_, g);
}

void JsHost::reportException(const std::string& where) {
  JSValue e = JS_GetException(ctx_);
  std::string msg = str(ctx_, e);
  JSValue st = JS_GetPropertyStr(ctx_, e, "stack");
  if (!JS_IsUndefined(st)) msg += "\n" + str(ctx_, st);
  JS_FreeValue(ctx_, st);
  JS_FreeValue(ctx_, e);
  b_->log(2, where + ": " + msg);
}

void JsHost::runJobs() {
  JSContext* c = nullptr;
  for (int i = 0; i < 100000; i++) {
    int r = JS_ExecutePendingJob(rt_, &c);
    if (r <= 0) {
      if (r < 0) reportException("job");
      break;
    }
  }
}

bool JsHost::eval(const std::string& src, const std::string& name) {
  JSValue v = JS_Eval(ctx_, src.c_str(), src.size(), name.c_str(), JS_EVAL_TYPE_GLOBAL);
  bool ok = !JS_IsException(v);
  if (!ok) reportException(name);
  JS_FreeValue(ctx_, v);
  runJobs();
  return ok;
}

double JsHost::runTimers() {
  JSValue g = JS_GetGlobalObject(ctx_);
  JSValue f = JS_GetPropertyStr(ctx_, g, "__runTimers");
  double next = -1;
  if (JS_IsFunction(ctx_, f)) {
    JSValue r = JS_Call(ctx_, f, g, 0, nullptr);
    if (JS_IsException(r)) reportException("timers");
    else JS_ToFloat64(ctx_, &next, r);
    JS_FreeValue(ctx_, r);
  }
  JS_FreeValue(ctx_, f);
  JS_FreeValue(ctx_, g);
  runJobs();
  return next;
}

std::string JsHost::call(const std::string& expr) {
  std::string src = "(()=>{const __r=(" + expr + ");return __r===undefined?'null':JSON.stringify(__r);})()";
  JSValue v = JS_Eval(ctx_, src.c_str(), src.size(), "<call>", JS_EVAL_TYPE_GLOBAL);
  std::string out = "null";
  if (JS_IsException(v)) reportException("call " + expr.substr(0, 80));
  else if (JS_IsString(v)) out = str(ctx_, v);
  JS_FreeValue(ctx_, v);
  runJobs();
  return out;
}

}  // namespace acid
